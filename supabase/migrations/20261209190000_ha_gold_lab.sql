-- Gold Lab: experimental XAUUSDT signal engines for VIP members who opt in.
-- Kept apart from ha_signals so the crypto track record is not mixed with experiments.
-- Every closed signal stores gross R (before costs) and net R (after an assumed broker spread).

create table if not exists public.ha_gold_lab_signals (
  id uuid primary key default gen_random_uuid(),
  engine text not null check (engine in ('grid15', 'ny5', 'sc15', 'sc5', 'h4', 'd1')),
  symbol text not null default 'XAUUSDT',
  side text not null check (side in ('LONG', 'SHORT')),
  signal_at timestamptz not null,
  entry numeric not null,
  stop numeric not null,
  target numeric,
  levels jsonb,
  status text not null default 'PENDING' check (status in ('PENDING', 'OPEN', 'WIN', 'LOSS', 'EXPIRED')),
  filled_at timestamptz,
  closed_at timestamptz,
  exit_price numeric,
  exit_reason text,
  gross_r numeric,
  net_r numeric,
  state jsonb not null default '{}'::jsonb,
  checked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (engine, signal_at)
);
create index if not exists ha_gold_lab_signals_time_idx on public.ha_gold_lab_signals (signal_at desc);
create index if not exists ha_gold_lab_signals_open_idx on public.ha_gold_lab_signals (status) where status in ('PENDING', 'OPEN');
alter table public.ha_gold_lab_signals enable row level security;
create policy "Gold lab: members read" on public.ha_gold_lab_signals for select to authenticated
  using ((select public.ha_has_access()) or (select public.ha_is_admin()));

create table if not exists public.ha_gold_lab_optin (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push boolean not null default true,
  accepted_at timestamptz not null default now()
);
alter table public.ha_gold_lab_optin enable row level security;
create policy "Gold lab opt-in: own read" on public.ha_gold_lab_optin for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.ha_gold_lab_set_optin(p_on boolean, p_push boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_on then
    insert into public.ha_gold_lab_optin (user_id, push) values (auth.uid(), p_push)
    on conflict (user_id) do update set push = excluded.push;
  else
    update public.ha_gold_lab_optin set push = false where user_id = auth.uid();
  end if;
end $$;
revoke all on function public.ha_gold_lab_set_optin(boolean, boolean) from public, anon;
grant execute on function public.ha_gold_lab_set_optin(boolean, boolean) to authenticated;

-- Push targets: opted-in members with push on and an active plan.
create or replace function public.ha_gold_lab_targets()
returns table(user_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s join public.ha_gold_lab_optin o on o.user_id = s.user_id
  where o.push and s.failures < 10 and public.ha_has_access(s.user_id);
$$;
revoke all on function public.ha_gold_lab_targets() from public, anon, authenticated;
grant execute on function public.ha_gold_lab_targets() to service_role;

-- Called by the engine after inserting new signals.
create or replace function public.ha_gold_lab_notify(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  select ha_private.notify_push(jsonb_build_object('type', 'gold', 'ids', to_jsonb(p_ids)));
$$;
revoke all on function public.ha_gold_lab_notify(uuid[]) from public, anon, authenticated;
grant execute on function public.ha_gold_lab_notify(uuid[]) to service_role;

-- High-impact news within +-30 minutes blocks new entries.
create or replace function public.ha_gold_lab_news_block(p_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ha_econ_events e where e.impact = 'high'
    and e.currency in ('USD', 'EUR', 'GBP') and e.starts_at between p_at - interval '30 minutes' and p_at + interval '30 minutes');
$$;
revoke all on function public.ha_gold_lab_news_block(timestamptz) from public, anon, authenticated;
grant execute on function public.ha_gold_lab_news_block(timestamptz) to service_role;
