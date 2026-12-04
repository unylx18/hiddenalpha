-- Exit management columns (4 Dec 2026).
-- `stop` stays the initial stop. `current_stop` is the stop that is live
-- (initial, then breakeven, then the trailing stop). The engine only moves
-- `current_stop` in the profit direction.
-- Apply this before deploying the signal-engines and trend-engine functions.

alter table public.ha_signals add column if not exists current_stop numeric;
alter table public.ha_signals add column if not exists stop_phase text;
alter table public.ha_signals add column if not exists stop_updated_at timestamptz;
alter table public.ha_signals add column if not exists partial_price numeric;
alter table public.ha_signals add column if not exists partial_fraction numeric;
alter table public.ha_signals add column if not exists reached_1r boolean not null default false;

alter table public.ha_signals drop constraint if exists ha_signals_stop_phase_check;
alter table public.ha_signals add constraint ha_signals_stop_phase_check
  check (stop_phase is null or stop_phase in ('initial', 'breakeven', 'trailing'));

alter table public.ha_signals drop constraint if exists ha_signals_exit_reason_check;
alter table public.ha_signals add constraint ha_signals_exit_reason_check
  check (exit_reason is null or exit_reason in ('stop', 'channel', 'target', 'time', 'trail', 'breakeven'));

-- Swing already stored the trailed stop on exit_level. Trend uses exit_level
-- for the daily channel, so its protective stop starts at the initial stop.
update public.ha_signals set
  current_stop = case when engine = 'swing-4h' then coalesce(exit_level, stop) else stop end,
  stop_phase = case
    when engine = 'swing-4h' and exit_level is not null and exit_level is distinct from stop then 'trailing'
    else 'initial'
  end
where current_stop is null;
