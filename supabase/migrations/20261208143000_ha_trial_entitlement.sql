-- Every new account gets a 7-day trial.
-- Apply manually in the Supabase SQL editor. This project does not run migrations automatically.
--
-- The previous ha_handle_new_user set trial_ends_at = now() when the mailbox
-- looked ineligible (repeat claim, disposable domain, or a null email that
-- hashed to the same key). The row stayed status 'trialing' with an end time
-- of "right now", so the app showed "Tidak ada paket aktif · Berakhir <today>"
-- and sent the user to /billing?reason=expired before the trial started.
-- This file always grants 7 days, repairs those rows, and lets the app call
-- ha_ensure_trial() on the first confirmed session if the trigger missed.

create or replace function public.ha_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Bookkeeping only. A failure here must not block the account or the trial.
  begin
    insert into ha_private.trial_claims (email_key)
    values (ha_private.email_key(new.email))
    on conflict do nothing;
  exception
    when others then
      null;
  end;

  insert into public.profiles (id, email, display_name, referral_code)
  values (
    new.id,
    new.email,
    nullif(left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', ''), 80), ''),
    ha_private.new_referral_code()
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
  values (new.id, 'trial', 'trialing', now() + interval '7 days', now())
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.ha_handle_new_user() from public, anon, authenticated;

-- Signed-in user only. Repairs a missing row or a trial that was stamped at
-- signup (trial_ends_at within 6 hours of auth.users.created_at). A trial that
-- actually ran for 7 days does not match, and a paid period is left alone.
create or replace function public.ha_ensure_trial()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  created timestamptz;
  email text;
  meta jsonb;
begin
  if me is null then
    return;
  end if;

  select u.created_at, u.email, u.raw_user_meta_data
    into created, email, meta
  from auth.users u
  where u.id = me;

  if not found then
    return;
  end if;

  begin
    insert into public.profiles (id, email, display_name, referral_code)
    values (
      me,
      email,
      nullif(left(coalesce(meta->>'full_name', meta->>'display_name', ''), 80), ''),
      ha_private.new_referral_code()
    )
    on conflict (id) do nothing;
  exception
    when others then
      null;
  end;

  insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
  values (me, 'trial', 'trialing', now() + interval '7 days', now())
  on conflict (user_id) do update
    set plan = 'trial',
        status = 'trialing',
        trial_ends_at = now() + interval '7 days',
        updated_at = now()
    where public.subscriptions.plan = 'trial'
      and public.subscriptions.status in ('trialing', 'expired')
      and public.subscriptions.current_period_end is null
      and (
        public.subscriptions.trial_ends_at is null
        or public.subscriptions.trial_ends_at <= coalesce(created, now()) + interval '6 hours'
      );
end;
$$;

revoke all on function public.ha_ensure_trial() from public, anon;
grant execute on function public.ha_ensure_trial() to authenticated;

-- Repair accounts that already exist. Safe to run more than once.
insert into public.profiles (id, email, display_name, referral_code)
select u.id,
       u.email,
       nullif(left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'display_name', ''), 80), ''),
       ha_private.new_referral_code()
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

insert into public.subscriptions (user_id, plan, status, trial_ends_at, updated_at)
select u.id, 'trial', 'trialing', now() + interval '7 days', now()
from auth.users u
where not exists (select 1 from public.subscriptions s where s.user_id = u.id)
  and not exists (
    select 1 from public.payments p
    where p.user_id = u.id and p.status = 'PAID'
  );

update public.subscriptions s
set plan = 'trial',
    status = 'trialing',
    trial_ends_at = now() + interval '7 days',
    updated_at = now()
from auth.users u
where s.user_id = u.id
  and s.plan = 'trial'
  and s.status in ('trialing', 'expired')
  and s.current_period_end is null
  and (
    s.trial_ends_at is null
    or s.trial_ends_at <= u.created_at + interval '6 hours'
  )
  and not exists (
    select 1 from public.payments p
    where p.user_id = u.id and p.status = 'PAID'
  );
