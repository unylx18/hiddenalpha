-- Trade-level output of research runs (service role only). See lib/trading/sim/research-intraday.ts.
create table if not exists public.ha_research_trades (
  id bigint generated always as identity primary key,
  run text not null,
  rule text not null,
  tf text not null,
  symbol text not null,
  side text not null,
  signal_at timestamptz not null,
  gross_r numeric not null,
  net_r numeric not null,
  exit_reason text
);
create index if not exists ha_research_trades_run on public.ha_research_trades (run, rule, tf, signal_at);
alter table public.ha_research_trades enable row level security;
revoke all on public.ha_research_trades from anon, authenticated;
alter table public.ha_research_trades add column if not exists hold_h int;
