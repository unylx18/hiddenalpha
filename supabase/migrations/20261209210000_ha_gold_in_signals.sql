-- Gold engines publish into ha_signals like the crypto engines (same feed, detail page, journey,
-- track record, push and Telegram). ha_gold_lab_signals stays as the engine's working table and
-- keeps the after-broker-spread result (net_r) next to the before-cost result.
alter table public.ha_signals drop constraint ha_signals_engine_check;
alter table public.ha_signals add constraint ha_signals_engine_check check (engine = any (array[
  'alpha-v1', 'trend-d1', 'swing-4h', 'intraday-15m', 'scalp-5m',
  'gold-grid', 'gold-scalp-15m', 'gold-scalp-5m', 'gold-ny-5m', 'gold-swing-4h', 'gold-trend-d1']));
