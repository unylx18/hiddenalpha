-- 1. Signals stay valid for one 1h candle (60 min) after publication.
create or replace function ha_private.signal_validity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'live' and new.valid_until is null then
      new.valid_until := now() + interval '60 minutes';
    end if;
    return new;
  end if;
  if new.valid_until is not null and old.status = 'PENDING' then
    if new.filled_at is not null and new.filled_at > new.valid_until then
      new.status := 'EXPIRED'; new.filled_at := null; new.closed_at := new.valid_until;
      new.exit_price := null; new.result_r := null; new.result_pct := null; new.ambiguous := false;
    elsif new.status = 'PENDING' and now() > new.valid_until then
      new.status := 'EXPIRED'; new.closed_at := new.valid_until;
    end if;
  end if;
  return new;
end;
$$;

-- 2. Subscribers only ever see live signals (shadow/replay rows stay internal).
drop policy if exists "Subscribers can read signals" on public.ha_signals;
create policy "Subscribers can read signals" on public.ha_signals for select to authenticated
  using ((select public.ha_has_access()) and source = 'live');

-- 3. "Follow this signal": a subscriber marks that they are taking the trade.
create table if not exists public.signal_follows (
  signal_id uuid not null references public.ha_signals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  followed_at timestamptz not null default now(),
  primary key (signal_id, user_id)
);
create index if not exists signal_follows_user_idx on public.signal_follows (user_id);
alter table public.signal_follows enable row level security;
create policy "Own follows are readable" on public.signal_follows for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Follow an active live signal" on public.signal_follows for insert to authenticated
  with check (
    user_id = (select auth.uid()) and (select public.ha_has_access())
    and exists (select 1 from public.ha_signals s where s.id = signal_id and s.source = 'live' and s.status in ('PENDING', 'OPEN'))
  );
create policy "Unfollow own" on public.signal_follows for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.signal_follows from anon;
grant select, insert, delete on public.signal_follows to authenticated;

create or replace function public.ha_signal_follow_counts(p_ids uuid[])
returns table (signal_id uuid, followers bigint)
language sql stable security definer set search_path = '' as $$
  select f.signal_id, count(*) from public.signal_follows f
  where f.signal_id = any(p_ids) and public.ha_has_access()
  group by f.signal_id;
$$;
revoke execute on function public.ha_signal_follow_counts(uuid[]) from public, anon;
grant execute on function public.ha_signal_follow_counts(uuid[]) to authenticated;

-- 4. Forward test ("shadow mode"): candidate rules run live but are never shown
-- to customers. Written only by the shadow-scan Edge Function (service role).
create table if not exists public.ha_shadow_signals (
  id uuid primary key default gen_random_uuid(),
  rule text not null,
  symbol text not null,
  side text not null check (side in ('LONG', 'SHORT')),
  entry numeric not null, stop numeric not null, take_profit numeric not null,
  signal_at timestamptz not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'OPEN', 'WIN', 'LOSS', 'TIMEOUT', 'EXPIRED')),
  filled_at timestamptz, closed_at timestamptz, exit_price numeric,
  result_r numeric, fee_r numeric, funding_r numeric,
  context jsonb,
  created_at timestamptz not null default now(),
  unique (rule, symbol, signal_at)
);
alter table public.ha_shadow_signals enable row level security;
revoke all on public.ha_shadow_signals from anon, authenticated;

create or replace function public.ha_shadow_summary()
returns table (rule text, closed bigint, wins bigint, avg_net_r numeric, net_r numeric, open_now bigint, first_signal timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() and auth.uid() is not null then raise exception 'admin only'; end if;
  return query
    select s.rule,
      count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')),
      count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT') and s.result_r - s.fee_r - s.funding_r > 0),
      round(avg(s.result_r - s.fee_r - s.funding_r) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')), 3),
      round(coalesce(sum(s.result_r - s.fee_r - s.funding_r) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')), 0), 2),
      count(*) filter (where s.status in ('PENDING', 'OPEN')),
      min(s.signal_at)
    from public.ha_shadow_signals s group by s.rule order by s.rule;
end;
$$;
revoke execute on function public.ha_shadow_summary() from public, anon;
grant execute on function public.ha_shadow_summary() to authenticated, service_role;

-- Hourly trigger (minute 2, after the 1h candle has closed).
create or replace function ha_private.trigger_shadow_scan()
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/shadow-scan',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$$;
select cron.unschedule('hiddenalpha-shadow-scan') where exists (select 1 from cron.job where jobname = 'hiddenalpha-shadow-scan');
select cron.schedule('hiddenalpha-shadow-scan', '2 * * * *', 'select ha_private.trigger_shadow_scan()');
