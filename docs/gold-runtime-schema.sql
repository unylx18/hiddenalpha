-- Gold-only infrastructure; no edits to existing signals or user tables.
create table public.ha_gold_runtime_health (
  collector text primary key check (collector = 'xauusd-singleton-v1'),
  observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  session text not null check (session in ('ready','disconnected','new','handshake','subscribe','closed','disabled')),
  last_tick_at timestamptz,
  m1_close timestamptz, m5_close timestamptz, h1_close timestamptz, h4_close timestamptz,
  replayed integer not null default 0 check (replayed >= 0),
  h1_bars integer not null default 0 check (h1_bars >= 0),
  h4_bars integer not null default 0 check (h4_bars >= 0),
  d1_bars integer not null default 0 check (d1_bars >= 0),
  blocked integer not null default 0 check (blocked >= 0),
  publishing boolean not null default false check (publishing = false)
);
create table public.ha_gold_trial_signals (
  id text primary key,
  symbol text not null check (symbol = 'XAUUSD'),
  strategy text not null check (strategy in ('1m/h1_pullback_reclaim/ny_utc/extended','5m/trend_two_bar_rejection/ny_utc/extended','60m/wide_pullback','240m/wide_pullback','240m/vol_expansion')),
  side text not null check (side in ('LONG','SHORT')),
  status text not null check (status in ('OPEN','TARGET','STOPPED','EXPIRED','INDETERMINATE')),
  signal_at timestamptz not null, expires_at timestamptz not null,
  entry numeric not null check (entry > 0), stop numeric not null check (stop > 0), target numeric not null check (target > 0),
  net_r numeric, closed_at timestamptz, simulated boolean not null default true check (simulated),
  check (expires_at > signal_at),
  check ((side='LONG' and stop<entry and entry<target) or (side='SHORT' and target<entry and entry<stop)),
  check ((status='OPEN' and closed_at is null and net_r is null) or (status='INDETERMINATE' and closed_at is not null and net_r is null) or (status in ('TARGET','STOPPED','EXPIRED') and closed_at is not null and net_r is not null)),
  check (closed_at is null or closed_at >= signal_at)
);
alter table public.ha_gold_runtime_health enable row level security;
alter table public.ha_gold_trial_signals enable row level security;
revoke all on public.ha_gold_runtime_health,public.ha_gold_trial_signals from public,anon,authenticated,service_role;
grant select,insert,update on public.ha_gold_runtime_health,public.ha_gold_trial_signals to service_role;
create index ha_gold_trial_signals_at_idx on public.ha_gold_trial_signals(signal_at desc);
-- One atomic, monotonic health update; stale retries never overwrite newer state.
create function public.ha_gold_record_health(p jsonb) returns boolean
language sql security invoker set search_path='' as $$
 with written as (
 insert into public.ha_gold_runtime_health(collector,observed_at,session,last_tick_at,m1_close,m5_close,h1_close,h4_close,replayed,h1_bars,h4_bars,d1_bars,blocked,publishing)
 values('xauusd-singleton-v1',(p->>'observed_at')::timestamptz,p->>'session',(p->>'last_tick_at')::timestamptz,(p->>'m1_close')::timestamptz,(p->>'m5_close')::timestamptz,(p->>'h1_close')::timestamptz,(p->>'h4_close')::timestamptz,(p->>'replayed')::integer,(p->>'h1_bars')::integer,(p->>'h4_bars')::integer,(p->>'d1_bars')::integer,(p->>'blocked')::integer,false)
 on conflict(collector) do update set observed_at=excluded.observed_at,received_at=now(),session=excluded.session,last_tick_at=excluded.last_tick_at,m1_close=excluded.m1_close,m5_close=excluded.m5_close,h1_close=excluded.h1_close,h4_close=excluded.h4_close,replayed=excluded.replayed,h1_bars=excluded.h1_bars,h4_bars=excluded.h4_bars,d1_bars=excluded.d1_bars,blocked=excluded.blocked,publishing=false
 where public.ha_gold_runtime_health.observed_at<excluded.observed_at returning 1
 ) select exists(select 1 from written);
$$;
revoke all on function public.ha_gold_record_health(jsonb) from public,anon,authenticated;
grant execute on function public.ha_gold_record_health(jsonb) to service_role;
