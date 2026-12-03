-- Signal engine reset (3 Dec 2026).
-- The original engine ("alpha-v1", 1h rules) lost money in research and live. It is retired:
-- its rows stay visible as an archive, nothing is deleted. A new engine "trend-d1"
-- (daily 20-day breakout, 2 ATR stop, exit on a 10-day channel; rule T1 in
-- docs/signal-engine-replay.md) publishes from the `trend-engine` Edge Function.

alter table public.ha_signals add column if not exists engine text not null default 'alpha-v1';
alter table public.ha_signals drop constraint if exists ha_signals_engine_check;
alter table public.ha_signals add constraint ha_signals_engine_check check (engine in ('alpha-v1', 'trend-d1'));
-- Trend trades have no fixed target; they exit on a trailing channel.
alter table public.ha_signals alter column take_profit drop not null;
alter table public.ha_signals add column if not exists exit_level numeric;
alter table public.ha_signals add column if not exists exit_reason text;
alter table public.ha_signals drop constraint if exists ha_signals_exit_reason_check;
alter table public.ha_signals add constraint ha_signals_exit_reason_check check (exit_reason is null or exit_reason in ('stop', 'channel', 'target', 'time'));
alter table public.ha_signals drop constraint if exists ha_signals_timeframe_check;
alter table public.ha_signals add constraint ha_signals_timeframe_check check (timeframe in ('5m', '15m', '1h', '4h', '1d'));
create index if not exists ha_signals_engine_status_idx on public.ha_signals (engine, status);

insert into ha_private.settings (key, value) values ('signal_engine', 'trend-d1')
on conflict (key) do update set value = excluded.value;

/*
 * Guard for the shared table:
 *  - the retired scanner (signals-scan, still running so its last open trades resolve)
 *    can no longer insert live alpha-v1 rows;
 *  - only the trend engine (PostgREST request header x-engine: trend-d1) may update
 *    trend rows, so the old scanner's fixed-target lifecycle never touches them.
 * Direct SQL as postgres (maintenance) is not affected.
 */
create or replace function ha_private.signal_engine_guard()
returns trigger language plpgsql set search_path = '' as $$
declare hdr text := (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-engine');
begin
  if current_user <> 'service_role' then return new; end if;
  if tg_op = 'INSERT' then
    if new.source = 'live' and new.engine = 'alpha-v1' then return null; end if;
    if new.engine = 'trend-d1' and hdr is distinct from 'trend-d1' then return null; end if;
    return new;
  end if;
  if old.engine = 'trend-d1' and hdr is distinct from 'trend-d1' then return null; end if;
  return new;
end $$;
drop trigger if exists ha_signals_engine_guard on public.ha_signals;
create trigger ha_signals_engine_guard before insert or update on public.ha_signals
  for each row execute function ha_private.signal_engine_guard();

-- Public track record: the active engine only. Archive stats come from ha_public_engine_stats().
create or replace function public.ha_public_track_record()
returns table(closed bigint, wins bigint, losses bigint, net_r numeric, since timestamptz, active bigint)
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT')),
         count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT') and result_r > 0),
         count(*) filter (where status in ('WIN', 'LOSS', 'TIMEOUT') and coalesce(result_r, 0) <= 0),
         round(coalesce(sum(result_r) filter (where status in ('WIN', 'LOSS', 'TIMEOUT')), 0)::numeric, 2),
         coalesce(min(signal_at), (select now())),
         count(*) filter (where status in ('PENDING', 'OPEN'))
  from public.ha_signals
  where source = 'live'
    and engine = coalesce((select value from ha_private.settings where key = 'signal_engine'), 'alpha-v1');
$$;

drop function if exists public.ha_public_closed_signals(integer);
create function public.ha_public_closed_signals(p_limit integer default 200)
returns table(id uuid, symbol text, timeframe text, side text, entry numeric, stop numeric, take_profit numeric,
  take_profit_2 numeric, leverage integer, status text, signal_at timestamptz, closed_at timestamptz,
  exit_price numeric, result_r numeric, engine text, exit_reason text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.entry, s.stop, s.take_profit, s.take_profit_2, s.leverage,
         s.status, s.signal_at, s.closed_at, s.exit_price, s.result_r, s.engine, s.exit_reason
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'LOSS', 'TIMEOUT')
  order by s.closed_at desc nulls last
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
grant execute on function public.ha_public_closed_signals(integer) to anon, authenticated;

create or replace function public.ha_public_engine_stats()
returns table(engine text, active_engine boolean, closed bigint, wins bigint, net_r numeric, first_signal timestamptz, last_signal timestamptz, open_now bigint)
language sql stable security definer set search_path = '' as $$
  select s.engine,
         s.engine = coalesce((select value from ha_private.settings where key = 'signal_engine'), 'alpha-v1'),
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')),
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT') and s.result_r > 0),
         round(coalesce(sum(s.result_r) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')), 0)::numeric, 2),
         min(s.signal_at), max(s.signal_at),
         count(*) filter (where s.status in ('PENDING', 'OPEN'))
  from public.ha_signals s where s.source = 'live' group by s.engine;
$$;
grant execute on function public.ha_public_engine_stats() to anon, authenticated;

-- Hourly run at minute 5: settles open trend trades on closed 1h candles; after the
-- 00:00 UTC daily close it also scans for new breakouts.
create or replace function ha_private.trigger_trend_engine()
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/trend-engine',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$$;
select cron.unschedule('hiddenalpha-trend-engine') where exists (select 1 from cron.job where jobname = 'hiddenalpha-trend-engine');
select cron.schedule('hiddenalpha-trend-engine', '5 * * * *', 'select ha_private.trigger_trend_engine()');
