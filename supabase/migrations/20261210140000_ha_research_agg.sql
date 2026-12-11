-- Aggregated research results (one row per run/symbol/signal/tf/exit/split). Service role only.
create table if not exists public.ha_research_agg (
  id bigserial primary key,
  run text not null,
  symbol text not null,
  signal text not null,
  tf text not null,
  exit text not null,
  split text not null,
  n int not null,
  sum_net double precision not null,
  sumsq_net double precision not null,
  sum_gross double precision not null,
  wins int not null,
  hold_bars double precision not null,
  created_at timestamptz not null default now()
);
create index if not exists ha_research_agg_run on public.ha_research_agg (run, signal, tf, exit, split);
alter table public.ha_research_agg enable row level security;
revoke all on public.ha_research_agg from anon, authenticated;
