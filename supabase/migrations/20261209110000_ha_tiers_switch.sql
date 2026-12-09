-- Part B: behaviour switch. Apply together with the frontend that ships
-- /api/trial/claim, the tier-aware signal feed and manual billing.

-- 1. No automatic trial at signup. The 6-hour VIP trial is claimed once per
--    person through /api/trial/claim (public.ha_claim_trial, service role).
create or replace function public.ha_handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name, referral_code)
  values (
    new.id,
    new.email,
    nullif(left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', ''), 80), ''),
    ha_private.new_referral_code()
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
  values (new.id, 'trial', 'expired', null, now())
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.ha_handle_new_user() from public, anon, authenticated;

-- Old clients still call this; it no longer grants anything.
create or replace function public.ha_ensure_trial()
returns void language sql security definer set search_path = '' as $$ select; $$;
revoke all on function public.ha_ensure_trial() from public, anon;
grant execute on function public.ha_ensure_trial() to authenticated;

-- 2. Referral bonus for the new user: trial extended to 24 hours (was +7 days).
create or replace function public.ha_claim_referral(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ref uuid;
  sub public.subscriptions%rowtype;
begin
  if me is null then return 'not_signed_in'; end if;
  select id into ref from public.profiles where referral_code = upper(trim(p_code));
  if ref is null then return 'unknown_code'; end if;
  if ref = me then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = me) then return 'already_claimed'; end if;
  select * into sub from public.subscriptions where user_id = me for update;
  if not found or sub.status <> 'trialing' or sub.trial_ends_at <= now()
     or (select created_at from auth.users where id = me) < now() - interval '7 days' then
    return 'not_eligible';
  end if;
  insert into public.referrals (referred_id, referrer_id) values (me, ref);
  update public.profiles set referred_by = ref where id = me;
  update public.subscriptions set trial_ends_at = greatest(trial_ends_at, now() + interval '24 hours'), updated_at = now() where user_id = me;
  return 'claimed';
end;
$$;

-- 3. Signals by tier: VIP reads VIP signals, VVIP reads everything.
alter policy "Subscribers can read signals" on public.ha_signals
  using (source = 'live' and (
    (tier = 'vip' and (select public.ha_has_access()))
    or (tier = 'vvip' and (select public.ha_has_vvip()))
    or (select public.ha_is_admin())));

-- 4. Private Analyst chat is a VVIP feature.
alter policy "Chat: customer writes own thread" on public.ha_chat_messages
  with check (sender = 'user' and user_id = (select auth.uid()) and (select public.ha_has_vvip(auth.uid())));

-- 5. Telegram: VVIP signals only reach VVIP members.
create or replace function public.ha_telegram_recipients_tier(p_tier text)
returns table(chat_id bigint) language sql stable security definer set search_path = '' as $$
  select t.chat_id from public.telegram_links t
  where case when p_tier = 'vvip' then public.ha_has_vvip(t.user_id) else public.ha_has_access(t.user_id) end;
$$;
revoke all on function public.ha_telegram_recipients_tier(text) from public, anon, authenticated;
grant execute on function public.ha_telegram_recipients_tier(text) to service_role;

-- 6. Hourly plan reminders.
select cron.schedule('hiddenalpha-push-reminders', '7 * * * *',
  $$select ha_private.notify_push(jsonb_build_object('type', 'reminders'))$$);
