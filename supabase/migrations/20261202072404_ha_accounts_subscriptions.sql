-- Accounts, 7-day trial, subscriptions and payments for Hidden Alpha.
-- Applied to project gnmwktrldlbvtcmnixwh on 2026-12-02 (kept here as the record).
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text check (char_length(display_name) <= 80),
  onboarding jsonb not null default '{}'::jsonb,
  onboarded_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'trial' check (plan in ('trial', 'monthly', 'yearly')),
  status text not null default 'trialing' check (status in ('trialing', 'active', 'expired', 'canceled')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text not null unique,
  plan text not null check (plan in ('monthly', 'yearly')),
  amount integer not null check (amount > 0),
  currency text not null default 'IDR',
  status text not null default 'PENDING' check (status in ('PENDING', 'PAID', 'EXPIRED', 'FAILED')),
  xendit_invoice_id text unique,
  invoice_url text,
  paid_at timestamptz,
  payment_method text,
  created_at timestamptz not null default now()
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;

create policy "Own profile is readable" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Own profile is editable" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Own subscription is readable" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "Own payments are readable" on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- Users may only edit their name and onboarding answers; plan data is server-only.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, onboarding, onboarded_at) on public.profiles to authenticated;
revoke insert, update, delete on public.subscriptions, public.payments from anon, authenticated;

-- New account => profile + 7-day trial.
create or replace function public.ha_handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', ''), 80), ''))
  on conflict (id) do nothing;
  insert into public.subscriptions (user_id, plan, status, trial_ends_at)
  values (new.id, 'trial', 'trialing', now() + interval '7 days')
  on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists ha_on_auth_user_created on auth.users;
create trigger ha_on_auth_user_created after insert on auth.users
  for each row execute function public.ha_handle_new_user();

-- Single source of truth for paid access.
create or replace function public.ha_has_access(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (s.status = 'trialing' and s.trial_ends_at > now())
        or (s.status = 'active' and s.current_period_end > now())
    from public.subscriptions s where s.user_id = p_user
  ), false);
$$;
revoke execute on function public.ha_has_access(uuid) from public, anon;
grant execute on function public.ha_has_access(uuid) to authenticated, service_role;

-- Idempotent payment application (called by the Xendit webhook with the service role).
create or replace function public.ha_apply_paid_invoice(p_external_id text, p_invoice_id text, p_amount integer, p_paid_at timestamptz, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments%rowtype;
  base timestamptz;
  span interval;
begin
  select * into pay from public.payments where external_id = p_external_id for update;
  if not found then return 'unknown_payment'; end if;
  if pay.status = 'PAID' then return 'already_applied'; end if;
  if pay.amount <> p_amount then return 'amount_mismatch'; end if;

  update public.payments set status = 'PAID', xendit_invoice_id = coalesce(p_invoice_id, xendit_invoice_id),
    paid_at = coalesce(p_paid_at, now()), payment_method = p_method where id = pay.id;

  span := case pay.plan when 'yearly' then interval '1 year' else interval '1 month' end;
  select greatest(now(), coalesce(s.current_period_end, now()), coalesce(s.trial_ends_at, now())) into base
    from public.subscriptions s where s.user_id = pay.user_id;
  insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (pay.user_id, pay.plan, 'active', coalesce(base, now()) + span, now())
  on conflict (user_id) do update set plan = excluded.plan, status = 'active',
    current_period_end = excluded.current_period_end, updated_at = now();
  return 'applied';
end;
$$;
revoke execute on function public.ha_apply_paid_invoice(text, text, integer, timestamptz, text) from public, anon, authenticated;
grant execute on function public.ha_apply_paid_invoice(text, text, integer, timestamptz, text) to service_role;

-- Signals are a paid feature: only accounts with access can read them.
drop policy if exists "Signals are publicly readable" on public.ha_signals;
create policy "Subscribers can read signals" on public.ha_signals for select to authenticated using ((select public.ha_has_access()));

-- Aggregate, anonymous track record for the public landing page.
create or replace function public.ha_public_track_record()
returns table (closed bigint, wins bigint, losses bigint, net_r numeric, since timestamptz, active bigint)
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT')),
         count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT') and result_r > 0),
         count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT') and coalesce(result_r, 0) <= 0),
         round(coalesce(sum(result_r) filter (where status in ('WIN', 'LOSS', 'TIMEOUT')), 0)::numeric, 2),
         min(signal_at),
         count(*) filter (where status in ('PENDING', 'OPEN'))
  from public.ha_signals where source = 'live';
$$;
grant execute on function public.ha_public_track_record() to anon, authenticated;
