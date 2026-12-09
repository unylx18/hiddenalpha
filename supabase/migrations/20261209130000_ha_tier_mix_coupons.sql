-- Part C: mixed signal tiers and coupons.
-- (Written without DROP/DELETE: the MCP client auto-cancels destructive confirmations.)

-- 1. Mixed tiers. VVIP still reads everything. About 1 in 4 Intraday signals is VVIP-only,
--    and about 1 in 3 Swing 4J / Trend Harian signals is also open to VIP. The pick is a
--    fixed hash of the signal id (not a quality filter), so it never changes after publish.
alter table public.ha_signals alter column tier set expression as (
  case when engine in ('swing-4h', 'trend-d1')
       then case when ('x' || substr(md5(id::text), 1, 7))::bit(28)::int % 3 = 0 then 'vip' else 'vvip' end
       else case when ('x' || substr(md5(id::text), 1, 7))::bit(28)::int % 4 = 0 then 'vvip' else 'vip' end end);

-- Finished results with their tier (public track record).
create or replace function public.ha_public_closed_signals_tier(p_limit integer default 200)
returns table(id uuid, symbol text, timeframe text, side text, entry numeric, stop numeric, take_profit numeric, take_profit_2 numeric,
              leverage integer, status text, signal_at timestamptz, closed_at timestamptz, exit_price numeric, result_r numeric,
              result_pct numeric, engine text, exit_reason text, tier text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.entry, s.stop, s.take_profit, s.take_profit_2, s.leverage,
         s.status, s.signal_at, s.closed_at, s.exit_price, s.result_r, s.result_pct, s.engine, s.exit_reason, s.tier
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'LOSS', 'TIMEOUT')
  order by s.closed_at desc nulls last
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
grant execute on function public.ha_public_closed_signals_tier(integer) to anon, authenticated;

-- 2. Coupons -------------------------------------------------------------------
--   percent    : discount on a payment order (1–90%), for VIP, VVIP or any plan
--   free_days  : redeemed in the "kode premium" box, grants VIP or VVIP days
create table if not exists ha_private.coupons (
  code text primary key check (code ~ '^[A-Z0-9-]{3,24}$'),
  kind text not null check (kind in ('percent', 'free_days')),
  value integer not null check (value > 0),
  tier text not null default 'any' check (tier in ('any', 'vip', 'vvip')),
  max_uses integer not null default 100 check (max_uses > 0),
  uses integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  check ((kind = 'percent' and value between 1 and 90) or (kind = 'free_days' and value between 1 and 365 and tier in ('vip', 'vvip')))
);
alter table ha_private.coupons enable row level security;

create table if not exists ha_private.coupon_uses (
  code text not null references ha_private.coupons(code),
  user_id uuid references auth.users(id) on delete set null,
  email_key text not null,
  order_id uuid,
  used_at timestamptz not null default now(),
  primary key (code, email_key)
);
alter table ha_private.coupon_uses enable row level security;

alter table public.payment_orders add column if not exists coupon_code text;
alter table public.payment_orders add column if not exists discount_idr integer not null default 0;

-- Shared check. Returns the discount in rupiah for a plan, or raises with a reason.
create or replace function ha_private.coupon_discount(p_code text, p_plan text, p_user uuid)
returns table(code text, percent integer, discount_idr integer)
language plpgsql stable security definer set search_path = '' as $$
declare c ha_private.coupons%rowtype; pr record; k text;
begin
  select * into c from ha_private.coupons where coupons.code = upper(btrim(coalesce(p_code, '')));
  if not found or not c.active then raise exception 'coupon_invalid' using errcode = '22023'; end if;
  if c.kind <> 'percent' then raise exception 'coupon_not_discount' using errcode = '22023'; end if;
  if c.expires_at is not null and c.expires_at < now() then raise exception 'coupon_expired' using errcode = '22023'; end if;
  if c.uses >= c.max_uses then raise exception 'coupon_used_up' using errcode = '22023'; end if;
  select * into pr from ha_private.plan_price(p_plan);
  if not found then raise exception 'Unknown plan' using errcode = '22023'; end if;
  if c.tier <> 'any' and c.tier <> pr.tier then raise exception 'coupon_wrong_plan' using errcode = '22023'; end if;
  k := ha_private.email_key((select email from auth.users where id = p_user));
  if exists (select 1 from ha_private.coupon_uses u where u.code = c.code and u.email_key = k) then
    raise exception 'coupon_already_used' using errcode = '22023';
  end if;
  return query select c.code, c.value, (pr.price_idr * c.value / 100)::integer;
end $$;

create or replace function public.ha_check_coupon(p_code text, p_plan text)
returns table(code text, percent integer, discount_idr integer, price_idr integer)
language plpgsql stable security definer set search_path = '' as $$
declare d record;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into d from ha_private.coupon_discount(p_code, p_plan, auth.uid());
  return query select d.code, d.percent, d.discount_idr, (select pp.price_idr from ha_private.plan_price(p_plan) pp) - d.discount_idr;
end $$;
revoke all on function public.ha_check_coupon(text, text) from public, anon;
grant execute on function public.ha_check_coupon(text, text) to authenticated;

-- Orders with an optional coupon. The 2-argument version stays for older clients.
create or replace function public.ha_create_payment_order(p_plan text, p_method text, p_coupon text)
returns public.payment_orders language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pr record;
  pm public.payment_methods%rowtype;
  o public.payment_orders%rowtype;
  d record;
  coupon text;
  discount integer := 0;
  pay integer;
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
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null then
    select * into d from ha_private.coupon_discount(p_coupon, p_plan, me);
    coupon := d.code; discount := d.discount_idr;
  end if;
  pay := pr.price_idr - discount;

  update public.payment_orders set status = 'expired'
    where user_id = me and status = 'awaiting_payment' and expires_at <= now();
  select * into o from public.payment_orders
    where user_id = me and plan = p_plan and method = p_method and status = 'awaiting_payment' and expires_at > now()
      and coupon_code is not distinct from coupon
    order by created_at desc limit 1;
  if found then return o; end if;
  if (select count(*) from public.payment_orders where user_id = me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Too many orders today' using errcode = '54000';
  end if;

  loop
    code := 101 + floor(random() * 899)::integer;
    tries := tries + 1;
    exit when not exists (select 1 from public.payment_orders x
      where x.status in ('awaiting_payment', 'submitted') and x.method = p_method
        and x.base_idr - x.discount_idr = pay and x.unique_code = code)
      or tries > 50;
  end loop;
  if p_method = 'usdt' then
    usdt := ceil(pay / greatest(coalesce(pm.usdt_rate_idr, 16500), 1)) + (code % 100) / 100.0;
  end if;

  insert into public.payment_orders (invoice_no, user_id, email, plan, method, base_idr, discount_idr, coupon_code, unique_code, amount_idr, amount_usdt)
  values (
    'HA-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6)),
    me, (select email from auth.users where id = me), p_plan, p_method, pr.price_idr, discount, coupon,
    case when p_method = 'usdt' then 0 else code end,
    pay + case when p_method = 'usdt' then 0 else code end,
    usdt)
  returning * into o;
  return o;
end $$;
revoke all on function public.ha_create_payment_order(text, text, text) from public, anon;
grant execute on function public.ha_create_payment_order(text, text, text) to authenticated;

-- Approval also books the coupon use (once per mailbox).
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

  if o.coupon_code is not null then
    insert into ha_private.coupon_uses (code, user_id, email_key, order_id)
    values (o.coupon_code, o.user_id, ha_private.email_key(coalesce(o.email, (select email from auth.users where id = o.user_id))), o.id)
    on conflict do nothing;
    if found then update ha_private.coupons set uses = uses + 1 where code = o.coupon_code; end if;
  end if;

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

-- Free-days coupons go through the existing "kode premium" box.
create or replace function public.ha_redeem_code(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pc ha_private.promo_codes%rowtype;
  c ha_private.coupons%rowtype;
  base timestamptz;
  k text;
  span interval;
  normalized text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  raw text := upper(btrim(coalesce(p_code, '')));
begin
  if me is null then return 'not_signed_in'; end if;

  -- Named coupon (free days)?
  select * into c from ha_private.coupons where code = raw for update;
  if found then
    if not c.active then return 'invalid'; end if;
    if c.kind = 'percent' then return 'coupon_checkout'; end if;
    if c.expires_at is not null and c.expires_at < now() then return 'expired'; end if;
    if c.uses >= c.max_uses then return 'used_up'; end if;
    k := ha_private.email_key((select email from auth.users where id = me));
    if exists (select 1 from ha_private.coupon_uses u where u.code = c.code and u.email_key = k) then return 'already_redeemed'; end if;
    insert into ha_private.coupon_uses (code, user_id, email_key) values (c.code, me, k);
    update ha_private.coupons set uses = uses + 1 where code = c.code;
    span := make_interval(days => c.value);
    insert into public.subscriptions (user_id, plan, status, current_period_end, vvip_until, updated_at)
    values (me, 'monthly', 'active', now() + span, case when c.tier = 'vvip' then now() + span end, now())
    on conflict (user_id) do update set
      plan = case when public.subscriptions.plan in ('lifetime', 'yearly', 'monthly') then public.subscriptions.plan else 'monthly' end,
      status = 'active',
      current_period_end = case when public.subscriptions.plan = 'lifetime' then public.subscriptions.current_period_end
        else greatest(now(), coalesce(case when public.subscriptions.status = 'active' then public.subscriptions.current_period_end end, now())) + span end,
      vvip_until = case when c.tier = 'vvip' then greatest(now(), coalesce(public.subscriptions.vvip_until, now())) + span else public.subscriptions.vvip_until end,
      updated_at = now();
    return 'redeemed_days_' || c.tier || '_' || c.value;
  end if;

  if length(normalized) <> 14 or left(normalized, 2) <> 'HA' then return 'invalid'; end if;
  normalized := 'HA-' || substr(normalized, 3, 4) || '-' || substr(normalized, 7, 4) || '-' || substr(normalized, 11, 4);
  select * into pc from ha_private.promo_codes where code = normalized for update;
  if not found then return 'invalid'; end if;
  if pc.expires_at is not null and pc.expires_at < now() then return 'expired'; end if;
  if pc.uses >= pc.max_uses then return 'used_up'; end if;
  if exists (select 1 from ha_private.promo_redemptions where code = pc.code and user_id = me) then return 'already_redeemed'; end if;

  insert into ha_private.promo_redemptions (code, user_id) values (pc.code, me);
  update ha_private.promo_codes set uses = uses + 1 where code = pc.code;

  if pc.kind = 'lifetime' then
    insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (me, 'lifetime', 'active', now() + interval '100 years', now())
    on conflict (user_id) do update set plan = 'lifetime', status = 'active',
      current_period_end = now() + interval '100 years', updated_at = now();
  else
    select greatest(now(), coalesce(s.current_period_end, now()), coalesce(s.trial_ends_at, now())) into base
      from public.subscriptions s where s.user_id = me;
    insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (me, pc.kind, 'active', coalesce(base, now()) + case pc.kind when 'yearly' then interval '1 year' else interval '1 month' end, now())
    on conflict (user_id) do update set
      plan = case when public.subscriptions.plan = 'lifetime' then 'lifetime' else excluded.plan end,
      status = 'active', current_period_end = excluded.current_period_end, updated_at = now();
  end if;
  return 'redeemed_' || pc.kind;
end;
$$;

-- Admin: create, list, switch off.
create or replace function public.ha_admin_coupons()
returns table(code text, kind text, value integer, tier text, max_uses integer, uses integer, expires_at timestamptz,
              active boolean, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return query select c.code, c.kind, c.value, c.tier, c.max_uses, c.uses, c.expires_at, c.active, c.note, c.created_at
    from ha_private.coupons c order by c.created_at desc limit 200;
end $$;
revoke all on function public.ha_admin_coupons() from public, anon;
grant execute on function public.ha_admin_coupons() to authenticated;

create or replace function public.ha_admin_save_coupon(p_code text, p_kind text, p_value integer, p_tier text,
  p_max_uses integer, p_expires_days integer, p_note text, p_active boolean default true)
returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(btrim(coalesce(p_code, '')));
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  insert into ha_private.coupons (code, kind, value, tier, max_uses, expires_at, note, active)
  values (c, p_kind, p_value, coalesce(p_tier, 'any'), greatest(coalesce(p_max_uses, 100), 1),
          case when p_expires_days > 0 then now() + make_interval(days => p_expires_days) end, left(p_note, 200), coalesce(p_active, true))
  on conflict (code) do update set active = excluded.active, max_uses = excluded.max_uses,
    expires_at = excluded.expires_at, note = excluded.note;
  return c;
end $$;
revoke all on function public.ha_admin_save_coupon(text, text, integer, text, integer, integer, text, boolean) from public, anon;
grant execute on function public.ha_admin_save_coupon(text, text, integer, text, integer, integer, text, boolean) to authenticated;

create or replace function public.ha_admin_coupon_active(p_code text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  update ha_private.coupons set active = p_active where code = upper(btrim(p_code));
end $$;
revoke all on function public.ha_admin_coupon_active(text, boolean) from public, anon;
grant execute on function public.ha_admin_coupon_active(text, boolean) to authenticated;
