-- More signal categories (3 Dec 2026, owner's decision): besides the daily trend engine,
-- publish Swing 4J (round 5 T4) and Intraday 15m (round 3 G2) to customers so there are
-- signals every day. Their backtests are roughly break-even (Swing 4J) and slightly negative
-- (Intraday) after costs; every result stays visible per category in the track record.
-- Scalp 5m is allowed in the schema but not published (worst backtest).

alter table public.ha_signals drop constraint if exists ha_signals_engine_check;
alter table public.ha_signals add constraint ha_signals_engine_check
  check (engine in ('alpha-v1', 'trend-d1', 'swing-4h', 'intraday-15m', 'scalp-5m'));
alter table public.ha_signals drop constraint if exists ha_signals_exit_reason_check;
alter table public.ha_signals add constraint ha_signals_exit_reason_check
  check (exit_reason is null or exit_reason in ('stop', 'channel', 'target', 'time', 'trail'));
-- Swing 4J trails its stop from the best price since entry.
alter table public.ha_signals add column if not exists extreme numeric;

-- Engines whose signals customers see (comma separated). trend-d1 stays the headline engine.
insert into ha_private.settings (key, value) values ('signal_engines', 'trend-d1,swing-4h,intraday-15m')
on conflict (key) do update set value = excluded.value;

create or replace function ha_private.live_engines()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(string_to_array((select value from ha_private.settings where key = 'signal_engines'), ','),
                  array[(select value from ha_private.settings where key = 'signal_engine')]);
$$;

/*
 * Guard: each engine's rows are written only by that engine's Edge Function, identified by the
 * PostgREST request header x-engine. The retired scanner can no longer insert live alpha-v1 rows.
 */
create or replace function ha_private.signal_engine_guard()
returns trigger language plpgsql set search_path = '' as $$
declare hdr text := (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-engine');
begin
  if current_user <> 'service_role' then return new; end if;
  if tg_op = 'INSERT' then
    if new.source = 'live' and new.engine = 'alpha-v1' then return null; end if;
    if new.engine <> 'alpha-v1' and hdr is distinct from new.engine then return null; end if;
    return new;
  end if;
  if old.engine <> 'alpha-v1' and hdr is distinct from old.engine then return null; end if;
  return new;
end $$;

-- Public track record: all live categories together (per-category numbers via ha_public_engine_stats).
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
  where source = 'live' and engine = any (ha_private.live_engines());
$$;

create or replace function public.ha_public_engine_stats()
returns table(engine text, active_engine boolean, closed bigint, wins bigint, net_r numeric, first_signal timestamptz, last_signal timestamptz, open_now bigint)
language sql stable security definer set search_path = '' as $$
  select s.engine,
         s.engine = any (ha_private.live_engines()),
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')),
         count(*) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT') and s.result_r > 0),
         round(coalesce(sum(s.result_r) filter (where s.status in ('WIN', 'LOSS', 'TIMEOUT')), 0)::numeric, 2),
         min(s.signal_at), max(s.signal_at),
         count(*) filter (where s.status in ('PENDING', 'OPEN'))
  from public.ha_signals s where s.source = 'live' group by s.engine;
$$;
grant execute on function public.ha_public_engine_stats() to anon, authenticated;

-- Hourly at minute 3 (Swing 4J) and every 5 minutes at 2, 7, 12 … (Intraday 15m).
create or replace function ha_private.trigger_signal_engines(p_mode text)
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/signal-engines',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := jsonb_build_object('mode', p_mode),
    timeout_milliseconds := 120000);
$$;
