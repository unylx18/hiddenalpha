-- 6-month backtest replay of the live engines. Kept apart from ha_signals so it never
-- reaches the live feed, push, Telegram, tiers or the live track record.
create table if not exists public.ha_sim_signals (
  id uuid primary key default gen_random_uuid(),
  engine text not null,
  symbol text not null,
  timeframe text not null,
  side text not null check (side in ('LONG','SHORT')),
  entry numeric not null,
  stop numeric not null,
  take_profit numeric,
  leverage int,
  signal_at timestamptz not null,
  filled_at timestamptz,
  closed_at timestamptz,
  status text not null check (status in ('WIN','LOSS','TIMEOUT','EXPIRED','OPEN')),
  exit_price numeric,
  exit_reason text,
  result_r numeric,
  result_pct numeric,
  cancel_reason text,
  partial_price numeric,
  reasons text[] not null default '{}',
  created_at timestamptz not null default now()
);
comment on table public.ha_sim_signals is 'Hidden Alpha backtest (simulation) of the live engines on past Bybit candles. Not live results. Public read.';
create index if not exists ha_sim_signals_engine_closed on public.ha_sim_signals (engine, closed_at);
alter table public.ha_sim_signals enable row level security;
create policy "sim signals are public" on public.ha_sim_signals for select to anon, authenticated using (true);
grant select on public.ha_sim_signals to anon, authenticated;

-- Staging for the replay (service role only).
create table if not exists public.ha_sim_candidates (
  id bigint generated always as identity primary key,
  engine text not null,
  symbol text not null,
  signal_at timestamptz not null,
  row jsonb not null
);
create index if not exists ha_sim_candidates_engine on public.ha_sim_candidates (engine, symbol, signal_at);
alter table public.ha_sim_candidates enable row level security;
revoke all on public.ha_sim_candidates from anon, authenticated;

create or replace function ha_private.trigger_sim(p_body jsonb)
returns bigint language sql security definer set search_path to '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/sim-backfill',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := p_body,
    timeout_milliseconds := 300000);
$$;
revoke all on function ha_private.trigger_sim(jsonb) from public, anon, authenticated;

-- Job queue for the backfill. Drive it with `select ha_private.sim_pump(8);` until every job is done.
create table if not exists ha_private.sim_jobs (
  id bigint generated always as identity primary key,
  body jsonb not null,
  stage int not null default 1,
  request_id bigint,
  status text not null default 'pending',
  attempts int not null default 0,
  result text,
  updated_at timestamptz not null default now()
);

create or replace function ha_private.sim_pump(p_parallel int default 3)
returns int language plpgsql security definer set search_path to '' as $$
declare j record; inflight int; started int := 0; cur_stage int;
begin
  for j in select s.id, r.status_code, left(r.content::text, 300) c from ha_private.sim_jobs s
           join net._http_response r on r.id = s.request_id where s.status = 'running' loop
    if j.status_code = 200 then
      update ha_private.sim_jobs set status = 'done', result = j.c, updated_at = now() where id = j.id;
    else
      update ha_private.sim_jobs set status = case when attempts >= 5 then 'failed' else 'pending' end,
        request_id = null, result = j.c, updated_at = now() where id = j.id;
    end if;
  end loop;
  update ha_private.sim_jobs set status = 'pending', request_id = null, updated_at = now()
   where status = 'running' and updated_at < now() - interval '6 minutes';
  select min(stage) into cur_stage from ha_private.sim_jobs where status in ('pending','running');
  if cur_stage is null then return 0; end if;
  select count(*) into inflight from ha_private.sim_jobs where status = 'running';
  for j in select id, body from ha_private.sim_jobs where status = 'pending' and stage = cur_stage order by id limit greatest(0, p_parallel - inflight) loop
    update ha_private.sim_jobs set status = 'running', attempts = attempts + 1, updated_at = now(),
      request_id = ha_private.trigger_sim(j.body) where id = j.id;
    started := started + 1;
  end loop;
  return started;
end $$;
revoke all on function ha_private.sim_pump(int) from public, anon, authenticated;
