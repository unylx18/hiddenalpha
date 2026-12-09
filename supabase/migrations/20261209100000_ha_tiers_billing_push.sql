-- Part A (additive, safe with the frontend that is live today):
--   VIP / VVIP plans, signal tiers, manual payments (QRIS, bank, USDT),
--   web push, trial-claim bookkeeping and the read-only RPCs the new UI uses.
-- Behaviour switches (trial rules, tier-based signal access, VVIP-only chat)
-- live in 20261209110000_ha_tiers_switch.sql and ship with the new frontend.

-- 1. Plans ---------------------------------------------------------------------
-- subscriptions.plan keeps its values (trial, monthly, yearly, lifetime). VVIP is
-- vvip_until on top of an active plan, so a VVIP purchase stores monthly/yearly.

-- Price list, the single source of truth for orders (the UI mirrors it in lib/billing/plans.ts).
create or replace function ha_private.plan_price(p_plan text)
returns table(price_idr integer, months integer, tier text)
language sql immutable set search_path = '' as $$
  select v.price_idr, v.months, v.tier from (values
    ('monthly',      149000,   1, 'vip'),
    ('yearly',       1490000, 12, 'vip'),
    ('vvip_monthly', 1500000,  1, 'vvip'),
    ('vvip_yearly',  12000000, 12, 'vvip')
  ) v(plan, price_idr, months, tier) where v.plan = p_plan;
$$;

-- VVIP: an active trial/plan plus an unexpired vvip_until. Self only (service role may ask about anyone).
create or replace function public.ha_has_vvip(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select ((s.status = 'trialing' and s.trial_ends_at > now()) or (s.status = 'active' and s.current_period_end > now()))
           and s.vvip_until > now()
    from public.subscriptions s
    where s.user_id = p_user and (auth.uid() is null or auth.uid() = p_user)
  ), false);
$$;
revoke all on function public.ha_has_vvip(uuid) from public, anon;
grant execute on function public.ha_has_vvip(uuid) to authenticated, service_role;

-- 2. Signal tiers --------------------------------------------------------------
-- VVIP = the slower, stricter engines (Swing 4 jam, Trend Harian). VIP = Intraday 15m.
create or replace function ha_private.tier_for_engine(p_engine text)
returns text language sql immutable set search_path = '' as $$
  select case when p_engine in ('swing-4h', 'trend-d1') then 'vvip' else 'vip' end;
$$;

alter table public.ha_signals add column if not exists tier text
  generated always as (case when engine in ('swing-4h', 'trend-d1') then 'vvip' else 'vip' end) stored;
create index if not exists ha_signals_tier_signal_at_idx on public.ha_signals (tier, signal_at desc) where source = 'live';

-- Locked previews: live signals the caller cannot open. No symbol, side or levels.
create or replace function public.ha_signal_teasers(p_limit integer default 30)
returns table(id uuid, tier text, engine text, timeframe text, signal_at timestamptz, status text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.tier, s.engine, s.timeframe, s.signal_at, s.status
  from public.ha_signals s
  where s.source = 'live'
    and s.engine = any (ha_private.live_engines())
    and s.signal_at > now() - interval '72 hours'
    and auth.uid() is not null
    and not public.ha_is_admin()
    and not ((s.tier = 'vip' and public.ha_has_access()) or (s.tier = 'vvip' and public.ha_has_vvip()))
  order by s.signal_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;
revoke all on function public.ha_signal_teasers(integer) from public, anon;
grant execute on function public.ha_signal_teasers(integer) to authenticated;

-- Biggest finished wins (results are public in the track record already).
create or replace function public.ha_public_top_wins(p_days integer default 30, p_limit integer default 6)
returns table(id uuid, symbol text, timeframe text, side text, engine text, tier text, signal_at timestamptz,
              closed_at timestamptz, result_r numeric, result_pct numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.engine, s.tier, s.signal_at, s.closed_at, s.result_r, s.result_pct
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'TIMEOUT') and s.result_r > 0
    and s.engine = any (ha_private.live_engines())
    and s.closed_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))
  order by s.result_r desc, s.closed_at desc
  limit least(greatest(coalesce(p_limit, 6), 1), 20);
$$;
grant execute on function public.ha_public_top_wins(integer, integer) to anon, authenticated;

-- Win rate and R per tier (track record).
create or replace function public.ha_public_tier_stats()
returns table(tier text, closed bigint, wins bigint, net_r numeric, first_signal timestamptz, open_now bigint)
language sql stable security definer set search_path = '' as $$
  select s.tier,
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')),
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT') and s.result_r > 0),
         round(coalesce(sum(s.result_r) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')), 0)::numeric, 2),
         min(s.signal_at),
         count(*) filter (where s.status in ('PENDING', 'OPEN'))
  from public.ha_signals s
  where s.source = 'live' and s.engine = any (ha_private.live_engines())
  group by s.tier;
$$;
grant execute on function public.ha_public_tier_stats() to anon, authenticated;

-- 3. Content tiers (Outlook and Course). Existing rows stay VIP. ------------------
alter table public.ha_outlooks add column if not exists tier text not null default 'vip';
alter table public.ha_outlooks add constraint ha_outlooks_tier_check check (tier in ('vip', 'vvip'));
alter table public.ha_courses add column if not exists tier text not null default 'vip';
alter table public.ha_courses add constraint ha_courses_tier_check check (tier in ('vip', 'vvip'));

alter policy "Outlook: subscribers read published" on public.ha_outlooks
  using ((published and ((tier = 'vip' and (select public.ha_has_access(auth.uid())))
                         or (tier = 'vvip' and (select public.ha_has_vvip(auth.uid())))))
         or (select public.ha_is_admin()));
alter policy "Courses: subscribers read published" on public.ha_courses
  using ((published and ((tier = 'vip' and (select public.ha_has_access(auth.uid())))
                         or (tier = 'vvip' and (select public.ha_has_vvip(auth.uid())))))
         or (select public.ha_is_admin()));
-- Lessons follow their course: the EXISTS below runs under the caller's RLS on ha_courses.
alter policy "Lessons: subscribers read published" on public.ha_lessons
  using ((published and (select public.ha_has_access(auth.uid()))
          and exists (select 1 from public.ha_courses c where c.id = ha_lessons.course_id and c.published))
         or (select public.ha_is_admin()));

-- 4. Trial-claim bookkeeping (used by the server route from Part B on). ---------
alter table ha_private.trial_claims add column if not exists user_id uuid references auth.users(id) on delete set null;
update ha_private.trial_claims c set user_id = u.id
  from auth.users u where c.user_id is null and ha_private.email_key(u.email) = c.email_key;

create table if not exists ha_private.trial_marks (
  kind text not null check (kind in ('device', 'ip')),
  key_hash text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, key_hash, user_id)
);
create index if not exists trial_marks_recent_idx on ha_private.trial_marks (kind, key_hash, created_at desc);
alter table ha_private.trial_marks enable row level security;

-- Grants the 6-hour VIP trial once per person. Service role only (called by
-- /api/trial/claim with the device id and the request IP).
create or replace function public.ha_claim_trial(p_user uuid, p_devices text[], p_ip text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u auth.users%rowtype;
  s public.subscriptions%rowtype;
  k text;
  dev_hashes text[];
  ip_hash text;
  others integer;
begin
  select * into u from auth.users where id = p_user;
  if not found then return 'no_user'; end if;
  if u.email_confirmed_at is null and not exists (select 1 from auth.identities i where i.user_id = p_user and i.provider <> 'email') then
    return 'unverified';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trial-claim', 0));
  select * into s from public.subscriptions where user_id = p_user for update;
  if found and (s.trial_ends_at is not null or s.current_period_end is not null or s.status = 'active') then
    return 'already';
  end if;
  if exists (select 1 from ha_private.disposable_domains d where d.domain = lower(split_part(u.email, '@', 2))) then
    return 'disposable';
  end if;
  k := ha_private.email_key(u.email);
  if exists (select 1 from ha_private.trial_claims c where c.email_key = k and c.user_id is distinct from p_user) then
    return 'identity_used';
  end if;
  select coalesce(array_agg(distinct encode(sha256(convert_to('dev:' || d, 'UTF8')), 'hex')), '{}')
    into dev_hashes
    from unnest(coalesce(p_devices, '{}')) d
    where d ~ '^[A-Za-z0-9_-]{16,80}$';
  if exists (select 1 from ha_private.trial_marks m
             where m.kind = 'device' and m.key_hash = any (dev_hashes) and m.user_id <> p_user
               and m.created_at > now() - interval '30 days') then
    return 'device_used';
  end if;
  if coalesce(p_ip, '') <> '' then
    ip_hash := encode(sha256(convert_to('ip:' || p_ip, 'UTF8')), 'hex');
    -- Mobile carriers share IPs (CGNAT), so allow two other trials per IP per week.
    select count(distinct m.user_id) into others from ha_private.trial_marks m
      where m.kind = 'ip' and m.key_hash = ip_hash and m.user_id <> p_user and m.created_at > now() - interval '7 days';
    if others >= 2 then return 'ip_limit'; end if;
  end if;

  insert into ha_private.trial_claims (email_key, user_id) values (k, p_user)
    on conflict (email_key) do update set user_id = excluded.user_id, claimed_at = now();
  insert into ha_private.trial_marks (kind, key_hash, user_id)
    select 'device', h, p_user from unnest(dev_hashes) h on conflict do nothing;
  if ip_hash is not null then
    insert into ha_private.trial_marks (kind, key_hash, user_id) values ('ip', ip_hash, p_user) on conflict do nothing;
  end if;
  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
    values (p_user, 'trial', 'trialing', now() + interval '6 hours', now())
  on conflict (user_id) do update set plan = 'trial', status = 'trialing',
    trial_ends_at = now() + interval '6 hours', updated_at = now();
  return 'granted';
end $$;
revoke all on function public.ha_claim_trial(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.ha_claim_trial(uuid, text[], text) to service_role;

-- 5. Manual payments -----------------------------------------------------------
create table if not exists public.payment_methods (
  method text primary key check (method in ('qris', 'bank', 'usdt')),
  enabled boolean not null default false,
  label text,
  bank_name text,
  account_name text,
  account_number text,
  network text,
  address text,
  qris_path text,
  usdt_rate_idr numeric,
  instructions text,
  updated_at timestamptz not null default now()
);
insert into public.payment_methods (method, label, network, usdt_rate_idr) values
  ('qris', 'QRIS', null, null),
  ('bank', 'Transfer bank', null, null),
  ('usdt', 'USDT', 'BNB Smart Chain (BEP20)', 16500)
on conflict (method) do nothing;
alter table public.payment_methods enable row level security;
create policy "Payment methods: signed-in read" on public.payment_methods for select to authenticated using (true);
create policy "Payment methods: admin writes" on public.payment_methods for update to authenticated
  using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));
revoke insert, delete on public.payment_methods from anon, authenticated;

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  plan text not null check (plan in ('monthly', 'yearly', 'vvip_monthly', 'vvip_yearly')),
  method text not null check (method in ('qris', 'bank', 'usdt')),
  base_idr integer not null check (base_idr > 0),
  unique_code integer not null check (unique_code between 0 and 999),
  amount_idr integer not null check (amount_idr > 0),
  amount_usdt numeric(12, 2),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'submitted', 'approved', 'rejected', 'expired', 'cancelled')),
  proof_path text,
  payer_name text,
  payer_note text,
  tx_ref text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reject_reason text,
  period_end timestamptz
);
create index if not exists payment_orders_user_idx on public.payment_orders (user_id, created_at desc);
create index if not exists payment_orders_status_idx on public.payment_orders (status, created_at desc);
create index if not exists payment_orders_reviewed_by_idx on public.payment_orders (reviewed_by);
alter table public.payment_orders enable row level security;
create policy "Orders: own or admin read" on public.payment_orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ha_is_admin()));
revoke insert, update, delete on public.payment_orders from anon, authenticated;

-- Storage: QRIS image (public) and payment proofs (private, per-user folder).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-assets', 'payment-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "payment-assets: admin writes" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-assets' and (select public.ha_is_admin()));
create policy "payment-assets: admin updates" on storage.objects for update to authenticated
  using (bucket_id = 'payment-assets' and (select public.ha_is_admin()));
create policy "payment-assets: admin deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-assets' and (select public.ha_is_admin()));
create policy "payment-proofs: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "payment-proofs: owner or admin reads" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.ha_is_admin())));

-- Create (or reuse) an order. Amount = price + a 3-digit code so a transfer is easy to match.
create or replace function public.ha_create_payment_order(p_plan text, p_method text)
returns public.payment_orders language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pr record;
  pm public.payment_methods%rowtype;
  o public.payment_orders%rowtype;
  code integer;
  tries integer := 0;
  usdt numeric;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into pr from ha_private.plan_price(p_plan);
  if not found then raise exception 'Unknown plan' using errcode = '22023'; end if;
  select * into pm from public.payment_methods where method = p_method and enabled;
  if not found then raise exception 'Payment method unavailable' using errcode = '22023'; end if;
  if pr.tier = 'vip' and exists (select 1 from public.subscriptions s where s.user_id = me and s.plan = 'lifetime' and s.status = 'active') then
    raise exception 'Lifetime members already have VIP' using errcode = '22023';
  end if;

  update public.payment_orders set status = 'expired'
    where user_id = me and status = 'awaiting_payment' and expires_at <= now();
  select * into o from public.payment_orders
    where user_id = me and plan = p_plan and method = p_method and status = 'awaiting_payment' and expires_at > now()
    order by created_at desc limit 1;
  if found then return o; end if;
  if (select count(*) from public.payment_orders where user_id = me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Too many orders today' using errcode = '54000';
  end if;

  loop
    code := 101 + floor(random() * 899)::integer;
    tries := tries + 1;
    exit when not exists (select 1 from public.payment_orders x
      where x.status in ('awaiting_payment', 'submitted') and x.method = p_method and x.base_idr = pr.price_idr and x.unique_code = code)
      or tries > 50;
  end loop;
  if p_method = 'usdt' then
    usdt := ceil(pr.price_idr / greatest(coalesce(pm.usdt_rate_idr, 16500), 1)) + (code % 100) / 100.0;
  end if;

  insert into public.payment_orders (invoice_no, user_id, email, plan, method, base_idr, unique_code, amount_idr, amount_usdt)
  values (
    'HA-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6)),
    me, (select email from auth.users where id = me), p_plan, p_method, pr.price_idr,
    case when p_method = 'usdt' then 0 else code end,
    pr.price_idr + case when p_method = 'usdt' then 0 else code end,
    usdt)
  returning * into o;
  return o;
end $$;
revoke all on function public.ha_create_payment_order(text, text) from public, anon;
grant execute on function public.ha_create_payment_order(text, text) to authenticated;

create or replace function public.ha_submit_payment(p_order uuid, p_proof_path text, p_payer_name text, p_note text, p_tx_ref text)
returns public.payment_orders language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); o public.payment_orders%rowtype;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into o from public.payment_orders where id = p_order and user_id = me for update;
  if not found then raise exception 'Order not found' using errcode = '22023'; end if;
  if o.status not in ('awaiting_payment', 'rejected', 'expired') then raise exception 'Order cannot be submitted' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_proof_path, '')), '') is null and nullif(btrim(coalesce(p_tx_ref, '')), '') is null then
    raise exception 'Proof or transaction hash required' using errcode = '22023';
  end if;
  if p_proof_path is not null and split_part(p_proof_path, '/', 1) <> me::text then
    raise exception 'Invalid proof path' using errcode = '42501';
  end if;
  update public.payment_orders set status = 'submitted', submitted_at = now(),
    proof_path = coalesce(nullif(btrim(p_proof_path), ''), proof_path),
    payer_name = left(nullif(btrim(p_payer_name), ''), 120),
    payer_note = left(nullif(btrim(p_note), ''), 500),
    tx_ref = left(nullif(btrim(p_tx_ref), ''), 200),
    reject_reason = null
  where id = o.id returning * into o;
  return o;
end $$;
revoke all on function public.ha_submit_payment(uuid, text, text, text, text) from public, anon;
grant execute on function public.ha_submit_payment(uuid, text, text, text, text) to authenticated;

create or replace function public.ha_cancel_payment(p_order uuid)
returns void language sql security definer set search_path = '' as $$
  update public.payment_orders set status = 'cancelled'
  where id = p_order and user_id = auth.uid() and status = 'awaiting_payment';
$$;
revoke all on function public.ha_cancel_payment(uuid) from public, anon;
grant execute on function public.ha_cancel_payment(uuid) to authenticated;

-- Admin: list and review.
create or replace function public.ha_admin_payment_orders(p_status text default null)
returns table(id uuid, invoice_no text, user_id uuid, email text, plan text, method text, amount_idr integer,
              amount_usdt numeric, status text, proof_path text, payer_name text, payer_note text, tx_ref text,
              created_at timestamptz, submitted_at timestamptz, reviewed_at timestamptz, reject_reason text,
              period_end timestamptz, membership text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return query
  select o.id, o.invoice_no, o.user_id, o.email, o.plan, o.method, o.amount_idr, o.amount_usdt, o.status, o.proof_path,
         o.payer_name, o.payer_note, o.tx_ref, o.created_at, o.submitted_at, o.reviewed_at, o.reject_reason, o.period_end,
         case when s.vvip_until > now() and ((s.status = 'active' and s.current_period_end > now()) or (s.status = 'trialing' and s.trial_ends_at > now())) then 'vvip'
              when (s.status = 'active' and s.current_period_end > now()) or (s.status = 'trialing' and s.trial_ends_at > now()) then 'vip'
              else 'none' end
  from public.payment_orders o left join public.subscriptions s on s.user_id = o.user_id
  where p_status is null or o.status = p_status
  order by (o.status = 'submitted') desc, coalesce(o.submitted_at, o.created_at) desc
  limit 200;
end $$;
revoke all on function public.ha_admin_payment_orders(text) from public, anon;
grant execute on function public.ha_admin_payment_orders(text) to authenticated;

create or replace function public.ha_admin_review_payment(p_order uuid, p_approve boolean, p_reason text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o public.payment_orders%rowtype;
  pr record;
  s public.subscriptions%rowtype;
  span interval;
  new_end timestamptz;
  new_vvip timestamptz;
  r public.referrals%rowtype;
begin
  if me is null or not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  select * into o from public.payment_orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  if o.status = 'approved' then return 'already_approved'; end if;
  if o.status = 'cancelled' then return 'cancelled'; end if;
  if not p_approve then
    update public.payment_orders set status = 'rejected', reviewed_at = now(), reviewed_by = me,
      reject_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Pembayaran belum ditemukan'), 300)
    where id = o.id;
    return 'rejected';
  end if;
  if o.user_id is null then return 'account_deleted'; end if;
  select * into pr from ha_private.plan_price(o.plan);
  span := make_interval(months => pr.months);

  select * into s from public.subscriptions where user_id = o.user_id for update;
  new_end := greatest(now(), coalesce(case when s.status = 'active' then s.current_period_end end, now())) + span;
  new_vvip := case when pr.tier = 'vvip' then greatest(now(), coalesce(s.vvip_until, now())) + span else s.vvip_until end;
  insert into public.subscriptions (user_id, plan, status, current_period_end, vvip_until, updated_at)
    values (o.user_id, case o.plan when 'vvip_yearly' then 'yearly' when 'vvip_monthly' then 'monthly' else o.plan end,
            'active', new_end, new_vvip, now())
  on conflict (user_id) do update set
    plan = case when public.subscriptions.plan = 'lifetime' then 'lifetime' else excluded.plan end,
    status = 'active',
    current_period_end = case when public.subscriptions.plan = 'lifetime' then public.subscriptions.current_period_end else excluded.current_period_end end,
    vvip_until = excluded.vvip_until,
    updated_at = now();

  update public.payment_orders set status = 'approved', reviewed_at = now(), reviewed_by = me, reject_reason = null,
    period_end = case when pr.tier = 'vvip' then new_vvip else new_end end
  where id = o.id;

  -- Referral reward: 30 days for the referrer on the referred user's first payment.
  select * into r from public.referrals where referred_id = o.user_id and rewarded_at is null for update;
  if found then
    update public.subscriptions x set
      current_period_end = greatest(now(), coalesce(x.current_period_end, now()), coalesce(x.trial_ends_at, now())) + interval '30 days',
      plan = case when x.plan = 'trial' then 'monthly' else x.plan end,
      status = 'active', updated_at = now()
    where x.user_id = r.referrer_id and x.plan <> 'lifetime';
    update public.referrals set rewarded_at = now() where referred_id = r.referred_id;
  end if;
  return 'approved';
end $$;
revoke all on function public.ha_admin_review_payment(uuid, boolean, text) from public, anon;
grant execute on function public.ha_admin_review_payment(uuid, boolean, text) to authenticated;

-- 6. Web push ------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  signals text not null default 'all' check (signals in ('all', 'vvip', 'none')),
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "Own push subscriptions" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table if not exists ha_private.push_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
create index if not exists push_log_recent_idx on ha_private.push_log (user_id, kind, sent_at desc);
alter table ha_private.push_log enable row level security;

-- Who gets a push for a new signal: full details for members of that tier,
-- a locked teaser (throttled) for everyone else who has push turned on.
create or replace function public.ha_push_signal_targets(p_signal uuid)
returns table(user_id uuid, endpoint text, p256dh text, auth text, mode text)
language sql stable security definer set search_path = '' as $$
  with sig as (select s.tier from public.ha_signals s where s.id = p_signal and s.source = 'live'),
  subs as (
    select p.*, public.ha_has_access(p.user_id) as vip, public.ha_has_vvip(p.user_id) as vvip
    from public.push_subscriptions p where p.signals <> 'none' and p.failures < 10
  )
  select x.user_id, x.endpoint, x.p256dh, x.auth,
         case when (sig.tier = 'vip' and x.vip) or (sig.tier = 'vvip' and x.vvip) then 'full' else 'teaser' end
  from subs x cross join sig
  where case
    when (sig.tier = 'vip' and x.vip) or (sig.tier = 'vvip' and x.vvip) then x.signals = 'all' or sig.tier = 'vvip'
    else not exists (select 1 from ha_private.push_log l where l.user_id = x.user_id and l.kind = 'teaser'
                     and l.sent_at > now() - case when x.vip then interval '3 hours' else interval '20 hours' end)
  end;
$$;
revoke all on function public.ha_push_signal_targets(uuid) from public, anon, authenticated;
grant execute on function public.ha_push_signal_targets(uuid) to service_role;

create or replace function public.ha_push_admin_targets()
returns table(user_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.endpoint, p.p256dh, p.auth
  from public.push_subscriptions p join auth.users u on u.id = p.user_id
  join ha_private.admin_emails a on a.email = lower(u.email) where u.email_confirmed_at is not null and p.failures < 10;
$$;
revoke all on function public.ha_push_admin_targets() from public, anon, authenticated;
grant execute on function public.ha_push_admin_targets() to service_role;

-- Plan reminders: trial ending within the hour, paid plan H-3 / H-1, and just expired.
create or replace function public.ha_push_reminders()
returns table(user_id uuid, kind text, ends_at timestamptz, endpoint text, p256dh text, auth text, chat_id bigint)
language sql stable security definer set search_path = '' as $$
  with due as (
    select s.user_id, 'trial_1h'::text as kind, s.trial_ends_at as ends_at from public.subscriptions s
      where s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '65 minutes'
    union all
    select s.user_id, 'h3', s.current_period_end from public.subscriptions s
      where s.status = 'active' and s.plan <> 'lifetime' and s.current_period_end between now() + interval '2 days' and now() + interval '3 days'
    union all
    select s.user_id, 'h1', s.current_period_end from public.subscriptions s
      where s.status = 'active' and s.plan <> 'lifetime' and s.current_period_end between now() and now() + interval '1 day'
    union all
    select s.user_id, 'expired', coalesce(s.current_period_end, s.trial_ends_at) from public.subscriptions s
      where coalesce(s.current_period_end, s.trial_ends_at) between now() - interval '24 hours' and now()
        and not ((s.status = 'active' and s.current_period_end > now()) or (s.status = 'trialing' and s.trial_ends_at > now()))
    union all
    select s.user_id, 'vvip_h3', s.vvip_until from public.subscriptions s
      where s.vvip_until between now() + interval '2 days' and now() + interval '3 days'
  )
  select d.user_id, d.kind, d.ends_at, p.endpoint, p.p256dh, p.auth, t.chat_id
  from due d
  left join public.push_subscriptions p on p.user_id = d.user_id and p.failures < 10
  left join public.telegram_links t on t.user_id = d.user_id
  where not exists (select 1 from ha_private.push_log l where l.user_id = d.user_id and l.kind = 'remind_' || d.kind and l.ref = d.ends_at::text)
    and (p.endpoint is not null or t.chat_id is not null);
$$;
revoke all on function public.ha_push_reminders() from public, anon, authenticated;
grant execute on function public.ha_push_reminders() to service_role;

create or replace function public.ha_push_record(p_user_ids uuid[], p_kind text, p_ref text)
returns void language sql security definer set search_path = '' as $$
  insert into ha_private.push_log (user_id, kind, ref)
  select distinct u, p_kind, coalesce(p_ref, now()::text) from unnest(p_user_ids) u
  on conflict (user_id, kind, ref) do update set sent_at = now();
$$;
revoke all on function public.ha_push_record(uuid[], text, text) from public, anon, authenticated;
grant execute on function public.ha_push_record(uuid[], text, text) to service_role;

-- Delivery bookkeeping. Dead endpoints (410/404 or 10 failures in a row) are
-- parked with failures >= 10 and skipped by every target query.
create or replace function public.ha_push_result(p_endpoint text, p_ok boolean, p_gone boolean)
returns void language sql security definer set search_path = '' as $$
  update public.push_subscriptions set
    last_success_at = case when p_ok then now() else last_success_at end,
    failures = case when p_gone then 99 when p_ok then 0 else failures + 1 end
  where endpoint = p_endpoint;
$$;
revoke all on function public.ha_push_result(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.ha_push_result(text, boolean, boolean) to service_role;

insert into ha_private.settings (key, value)
values ('push_url', 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/push-notify')
on conflict (key) do nothing;

create or replace function ha_private.notify_push(p_body jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare url text := (select value from ha_private.settings where key = 'push_url');
begin
  if url is null then return; end if;
  begin
    perform net.http_post(url := url,
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
      body := p_body, timeout_milliseconds := 10000);
  exception when others then null;
  end;
end $$;

create or replace function ha_private.push_new_signals()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ids jsonb;
begin
  select coalesce(jsonb_agg(n.id), '[]'::jsonb) into ids from new_rows n where n.source = 'live';
  if ids <> '[]'::jsonb then perform ha_private.notify_push(jsonb_build_object('type', 'signals', 'ids', ids)); end if;
  return null;
end $$;
create trigger ha_signals_push after insert on public.ha_signals
  referencing new table as new_rows for each statement execute function ha_private.push_new_signals();

create or replace function ha_private.push_payment_submitted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    perform ha_private.notify_push(jsonb_build_object('type', 'payment', 'id', new.id));
  end if;
  if new.status in ('approved', 'rejected') and old.status is distinct from new.status then
    perform ha_private.notify_push(jsonb_build_object('type', 'payment_result', 'id', new.id));
  end if;
  return null;
end $$;
create trigger payment_orders_push after update of status on public.payment_orders
  for each row execute function ha_private.push_payment_submitted();

-- Service-role helpers for the push function.
create or replace function public.ha_push_payment_info(p_order uuid)
returns table(invoice_no text, user_id uuid, email text, plan text, method text, amount_idr integer, amount_usdt numeric, status text, reject_reason text)
language sql stable security definer set search_path = '' as $$
  select o.invoice_no, o.user_id, o.email, o.plan, o.method, o.amount_idr, o.amount_usdt, o.status, o.reject_reason
  from public.payment_orders o where o.id = p_order;
$$;
revoke all on function public.ha_push_payment_info(uuid) from public, anon, authenticated;
grant execute on function public.ha_push_payment_info(uuid) to service_role;

-- 8. VAPID keys for web push. The keys themselves are set once, outside git:
--   insert into ha_private.settings (key, value) values
--     ('vapid_public', '<public>'), ('vapid_private', '<private>'), ('vapid_subject', 'https://hiddenalpha.vercel.app');
create or replace function public.ha_push_config()
returns table(public_key text, private_key text, subject text)
language sql stable security definer set search_path = '' as $$
  select (select value from ha_private.settings where key = 'vapid_public'),
         (select value from ha_private.settings where key = 'vapid_private'),
         (select value from ha_private.settings where key = 'vapid_subject');
$$;
revoke all on function public.ha_push_config() from public, anon, authenticated;
grant execute on function public.ha_push_config() to service_role;
