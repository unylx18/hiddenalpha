-- TP1 (partial) time and per-signal lifecycle events (Gold Grid stage plan and fills) for the member page.
alter table public.ha_signals add column if not exists partial_at timestamptz;
alter table public.ha_signals add column if not exists events jsonb not null default '[]'::jsonb;
