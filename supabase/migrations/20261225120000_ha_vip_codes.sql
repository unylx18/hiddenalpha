-- VIP is no longer free for every new account.
--   * Signing up gives a free account: Radar and the signal results log.
--   * A short VIP code (a free_days coupon for VIP, up to 7 days) opens VIP for that many days.
--   * A friend's invite link opens VIP for 3 days.
-- Accounts that already had the automatic 72-hour trial are not touched.

create or replace function ha_private.referral_trial_hours()
returns integer language sql immutable set search_path = '' as $$ select 72 $$;
revoke all on function ha_private.referral_trial_hours() from public, anon, authenticated;

-- 1. Which coupons count as a try-out. Longer gifts and VVIP keep the old path. --
create or replace function ha_private.is_trial_coupon(c ha_private.coupons)
returns boolean language sql immutable set search_path = '' as $$
  select c.kind = 'free_days' and c.tier = 'vip' and c.value <= 7
$$;
revoke all on function ha_private.is_trial_coupon(ha_private.coupons) from public, anon, authenticated;

-- 2. Redeem a try-out code: once per email and device in 30 days. No limit per IP,
-- because phones on one mobile network share addresses; max_uses caps the total.
create or replace function public.ha_redeem_trial_code(p_user uuid, p_code text, p_devices text[])
returns text language plpgsql security definer set search_path = '' as $$
declare
  u auth.users%rowtype;
  c ha_private.coupons%rowtype;
  s public.subscriptions%rowtype;
  k text;
  dev_hashes text[];
  v_end timestamptz;
begin
  select * into u from auth.users where id = p_user;
  if not found then return 'not_signed_in'; end if;
  select * into c from ha_private.coupons where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or not ha_private.is_trial_coupon(c) then return 'not_trial_code'; end if;
  if not c.active then return 'invalid'; end if;
  if c.expires_at is not null and c.expires_at < now() then return 'expired'; end if;
  if c.uses >= c.max_uses then return 'used_up'; end if;
  if u.email_confirmed_at is null and not exists (select 1 from auth.identities i where i.user_id = p_user and i.provider <> 'email') then
    return 'unverified';
  end if;
  if exists (select 1 from ha_private.disposable_domains d where d.domain = lower(split_part(u.email, '@', 2))) then
    return 'disposable';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trial-claim', 0));
  select * into s from public.subscriptions where user_id = p_user for update;
  if s.plan = 'lifetime' or (s.status = 'active' and s.current_period_end > now()) then return 'has_plan'; end if;

  k := ha_private.email_key(u.email);
  if exists (select 1 from ha_private.coupon_uses x where x.code = c.code and x.email_key = k) then return 'already_redeemed'; end if;
  if exists (select 1 from ha_private.coupon_uses x join ha_private.coupons o on o.code = x.code
             where x.email_key = k and ha_private.is_trial_coupon(o) and x.used_at > now() - interval '30 days')
     or exists (select 1 from public.referrals r where r.referred_id = p_user and s.trial_ends_at > now() - interval '30 days') then
    return 'trial_used';
  end if;

  select coalesce(array_agg(distinct encode(sha256(convert_to('dev:' || d, 'UTF8')), 'hex')), '{}')
    into dev_hashes
    from unnest(coalesce(p_devices, '{}')) d
    where d ~ '^[A-Za-z0-9_-]{16,80}$';
  if cardinality(dev_hashes) = 0 then return 'failed'; end if;
  -- Devices that only had the old automatic trial may still use one code.
  if exists (select 1 from ha_private.trial_marks m
             where m.kind = 'device' and m.key_hash = any (dev_hashes) and m.user_id <> p_user
               and m.created_at > greatest(now() - interval '30 days', timestamptz '2026-12-25 04:00:00+00')) then
    return 'device_used';
  end if;

  insert into ha_private.coupon_uses (code, user_id, email_key) values (c.code, p_user, k);
  update ha_private.coupons set uses = uses + 1 where code = c.code;
  insert into ha_private.trial_claims (email_key, user_id) values (k, p_user)
    on conflict (email_key) do update set user_id = excluded.user_id, claimed_at = now();
  insert into ha_private.trial_marks (kind, key_hash, user_id)
    select 'device', h, p_user from unnest(dev_hashes) h
    on conflict (kind, key_hash, user_id) do update set created_at = now();

  v_end := now() + make_interval(days => c.value);
  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
    values (p_user, 'trial', 'trialing', v_end, now())
  on conflict (user_id) do update set plan = 'trial', status = 'trialing', trial_ends_at = v_end, updated_at = now();
  return 'redeemed_days_vip_' || c.value;
end $$;
revoke all on function public.ha_redeem_trial_code(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.ha_redeem_trial_code(uuid, text, text[]) to service_role;

-- 3. Everything else still goes through ha_redeem_code. -------------------------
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
    -- Short VIP codes need the device check, which only /api/redeem can do.
    if ha_private.is_trial_coupon(c) then return 'use_app'; end if;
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
revoke all on function public.ha_redeem_code(text) from public, anon;
grant execute on function public.ha_redeem_code(text) to authenticated;

-- 4. The sign-up trial now needs an invite. -------------------------------------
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
  -- Since 25 Dec 2026 only invited friends get VIP by signing up. Everyone else needs a code or a plan.
  if not exists (select 1 from public.referrals r where r.referred_id = p_user) then return 'no_invite'; end if;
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

  v_hours := ha_private.referral_trial_hours();
  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
    values (p_user, 'trial', 'trialing', now() + make_interval(hours => v_hours), now())
  on conflict (user_id) do update set plan = 'trial', status = 'trialing',
    trial_ends_at = now() + make_interval(hours => v_hours), updated_at = now();
  return 'granted';
end $$;
revoke all on function public.ha_claim_trial(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.ha_claim_trial(uuid, text[], text) to service_role;

-- 5. An invite only records the link; ha_claim_trial grants the days. -----------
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

  return 'claimed';
end;
$$;
revoke all on function public.ha_claim_referral(text) from public, anon;
grant execute on function public.ha_claim_referral(text) to authenticated;

-- 6. Reminders: invited friends now follow the same 3-day timing. ---------------
create or replace function public.ha_push_reminders()
returns table(user_id uuid, kind text, ends_at timestamptz, endpoint text, p256dh text, auth text, chat_id bigint)
language sql stable security definer set search_path = '' as $$
  with due as (
    select s.user_id, 'trial_welcome'::text as kind, s.trial_ends_at as ends_at from public.subscriptions s
      where s.status = 'trialing' and s.trial_ends_at between now() + interval '68 hours' and now() + interval '74 hours'
    union all
    select s.user_id, 'trial_mid', s.trial_ends_at from public.subscriptions s
      where s.status = 'trialing' and s.trial_ends_at between now() + interval '33 hours' and now() + interval '39 hours'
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
