-- 72-hour VIP trial, referral claims that work before the trial exists,
-- and a one-shot 2-hour VIP grace window after a payment proof is submitted.
-- Durations live in ha_private so the app constants (lib/billing/plans.ts) have one DB twin.

create or replace function ha_private.trial_hours()
returns integer language sql immutable set search_path = '' as $$ select 72 $$;
create or replace function ha_private.referral_trial_hours()
returns integer language sql immutable set search_path = '' as $$ select 168 $$;
create or replace function ha_private.payment_grace_hours()
returns integer language sql immutable set search_path = '' as $$ select 2 $$;
revoke all on function ha_private.trial_hours() from public, anon, authenticated;
revoke all on function ha_private.referral_trial_hours() from public, anon, authenticated;
revoke all on function ha_private.payment_grace_hours() from public, anon, authenticated;

-- 1. Trial length: 72 hours, or 7 days when a referral was already recorded. ----
create or replace function public.ha_claim_trial(p_user uuid, p_devices text[], p_ip text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u auth.users%rowtype;
  s public.subscriptions%rowtype;
  k text;
  dev_hashes text[];
  ip_hash text;
  others integer;
  v_hours integer;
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

  v_hours := case
    when exists (select 1 from public.referrals r where r.referred_id = p_user) then ha_private.referral_trial_hours()
    else ha_private.trial_hours()
  end;
  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
    values (p_user, 'trial', 'trialing', now() + make_interval(hours => v_hours), now())
  on conflict (user_id) do update set plan = 'trial', status = 'trialing',
    trial_ends_at = now() + make_interval(hours => v_hours), updated_at = now();
  return 'granted';
end $$;
revoke all on function public.ha_claim_trial(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.ha_claim_trial(uuid, text[], text) to service_role;

-- 2. Referral: record the link even when the trial is not active yet. ----------
-- Onboarding runs before /api/trial/claim, so requiring status = 'trialing'
-- dropped every new signup. The row is what pays the referrer later.
create or replace function public.ha_claim_referral(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ref uuid;
  sub public.subscriptions%rowtype;
  created timestamptz;
begin
  if me is null then return 'not_signed_in'; end if;
  select id into ref from public.profiles where referral_code = upper(trim(p_code));
  if ref is null then return 'unknown_code'; end if;
  if ref = me then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = me) then return 'already_claimed'; end if;
  select created_at into created from auth.users where id = me;
  if created is null or created < now() - interval '7 days' then return 'not_eligible'; end if;
  select * into sub from public.subscriptions where user_id = me for update;
  if not found then return 'not_eligible'; end if;
  if sub.plan = 'lifetime' or (sub.status = 'active' and sub.plan <> 'trial' and sub.current_period_end > now()) then
    return 'not_eligible';
  end if;

  insert into public.referrals (referred_id, referrer_id) values (me, ref);
  update public.profiles set referred_by = ref where id = me and referred_by is null;

  -- Trial already running: extend it to the referral length. Otherwise
  -- ha_claim_trial reads the row above and grants the longer trial itself.
  if sub.status = 'trialing' and sub.trial_ends_at > now() then
    update public.subscriptions
      set trial_ends_at = greatest(trial_ends_at, now() + make_interval(hours => ha_private.referral_trial_hours())),
          updated_at = now()
      where user_id = me;
  end if;
  return 'claimed';
end;
$$;
revoke all on function public.ha_claim_referral(text) from public, anon;
grant execute on function public.ha_claim_referral(text) to authenticated;

-- 3. Two-hour VIP grace after one payment proof, at most once per 7 days. -----
alter table public.subscriptions
  add column if not exists payment_grace_until timestamptz,
  add column if not exists payment_grace_used_at timestamptz,
  add column if not exists payment_grace_order uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'subscriptions_payment_grace_order_fkey'
  ) then
    alter table public.subscriptions
      add constraint subscriptions_payment_grace_order_fkey
      foreign key (payment_grace_order) references public.payment_orders(id) on delete set null;
  end if;
end $$;

create or replace function ha_private.grant_payment_grace(p_user uuid, p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.subscriptions%rowtype;
  access_end timestamptz;
begin
  select * into s from public.subscriptions where user_id = p_user for update;
  if not found or s.plan = 'lifetime' then return; end if;
  if s.payment_grace_used_at is not null and s.payment_grace_used_at > now() - interval '7 days' then
    return;
  end if;
  access_end := greatest(
    coalesce(case when s.status = 'trialing' then s.trial_ends_at end, '-infinity'::timestamptz),
    coalesce(case when s.status = 'active' then s.current_period_end end, '-infinity'::timestamptz)
  );
  -- Still covered for longer than the grace window: do not burn the one use.
  if access_end > now() + make_interval(hours => ha_private.payment_grace_hours()) then
    return;
  end if;
  update public.subscriptions set
    payment_grace_until = now() + make_interval(hours => ha_private.payment_grace_hours()),
    payment_grace_used_at = now(),
    payment_grace_order = p_order,
    updated_at = now()
  where user_id = p_user;
end $$;
revoke all on function ha_private.grant_payment_grace(uuid, uuid) from public, anon, authenticated;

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
  perform ha_private.grant_payment_grace(me, o.id);
  return o;
end $$;
revoke all on function public.ha_submit_payment(uuid, text, text, text, text) from public, anon;
grant execute on function public.ha_submit_payment(uuid, text, text, text, text) to authenticated;

-- Leaving "submitted" (approved, rejected, cancelled) ends the grace immediately.
create or replace function ha_private.clear_payment_grace()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'submitted' and new.status is distinct from 'submitted' then
    update public.subscriptions
      set payment_grace_until = null, payment_grace_order = null, updated_at = now()
      where user_id = new.user_id and payment_grace_order = new.id;
  end if;
  return new;
end $$;
revoke all on function ha_private.clear_payment_grace() from public, anon, authenticated;

drop trigger if exists payment_orders_grace on public.payment_orders;
create trigger payment_orders_grace
  after update of status on public.payment_orders
  for each row execute function ha_private.clear_payment_grace();

create or replace function public.ha_has_access(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (s.status = 'trialing' and s.trial_ends_at > now())
        or (s.status = 'active' and s.current_period_end > now())
        or (
          s.payment_grace_until > now()
          and exists (
            select 1 from public.payment_orders o
            where o.id = s.payment_grace_order
              and o.user_id = s.user_id
              and o.status = 'submitted'
          )
        )
    from public.subscriptions s
    where s.user_id = p_user and (auth.uid() is null or auth.uid() = p_user)
  ), false);
$$;
revoke all on function public.ha_has_access(uuid) from public, anon;
grant execute on function public.ha_has_access(uuid) to authenticated, service_role;

-- 4. Locked previews may show pair, side, time and a rounded risk multiple. ----
-- Entry, stop and target stay hidden. Drop is required: the return row changes.
drop function if exists public.ha_signal_teasers(integer);
create function public.ha_signal_teasers(p_limit integer default 30)
returns table(id uuid, tier text, engine text, timeframe text, signal_at timestamptz, status text,
              symbol text, side text, rr numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.tier, s.engine, s.timeframe, s.signal_at, s.status, s.symbol, s.side,
    case
      when s.take_profit is null or s.entry = s.stop then null
      else round((abs(s.take_profit - s.entry) / nullif(abs(s.entry - s.stop), 0))::numeric, 1)
    end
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

-- 5. Trial reminders: welcome, midpoint, 1 hour, and the existing expiry note. -
create or replace function public.ha_push_reminders()
returns table(user_id uuid, kind text, ends_at timestamptz, endpoint text, p256dh text, auth text, chat_id bigint)
language sql stable security definer set search_path = '' as $$
  with due as (
    select s.user_id, 'trial_welcome'::text as kind, s.trial_ends_at as ends_at from public.subscriptions s
      where s.status = 'trialing' and (
        (exists (select 1 from public.referrals r where r.referred_id = s.user_id)
          and s.trial_ends_at between now() + interval '164 hours' and now() + interval '170 hours')
        or (not exists (select 1 from public.referrals r where r.referred_id = s.user_id)
          and s.trial_ends_at between now() + interval '68 hours' and now() + interval '74 hours')
      )
    union all
    select s.user_id, 'trial_mid', s.trial_ends_at from public.subscriptions s
      where s.status = 'trialing' and (
        (exists (select 1 from public.referrals r where r.referred_id = s.user_id)
          and s.trial_ends_at between now() + interval '81 hours' and now() + interval '87 hours')
        or (not exists (select 1 from public.referrals r where r.referred_id = s.user_id)
          and s.trial_ends_at between now() + interval '33 hours' and now() + interval '39 hours')
      )
    union all
    select s.user_id, 'trial_1h', s.trial_ends_at from public.subscriptions s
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
        and (s.payment_grace_until is null or s.payment_grace_until <= now())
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
