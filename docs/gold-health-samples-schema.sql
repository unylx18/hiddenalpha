-- Seven-day diagnostic history; no raw market data, user data or credentials.
create table public.ha_gold_health_samples (
 observed_at timestamptz primary key,
 received_at timestamptz not null,
 session text not null,
 last_tick_at timestamptz,
 m1_close timestamptz,
 m5_close timestamptz,
 h1_close timestamptz,
 h4_close timestamptz,
 h1_bars integer not null,
 h4_bars integer not null,
 d1_bars integer not null,
 replayed integer not null,
 blocked integer not null
);
alter table public.ha_gold_health_samples enable row level security;
revoke all on public.ha_gold_health_samples from public,anon,authenticated,service_role;
grant select,insert,delete on public.ha_gold_health_samples to service_role;
create function public.ha_gold_capture_health_sample() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.ha_gold_health_samples(observed_at,received_at,session,last_tick_at,m1_close,m5_close,h1_close,h4_close,h1_bars,h4_bars,d1_bars,replayed,blocked)
 values(new.observed_at,new.received_at,new.session,new.last_tick_at,new.m1_close,new.m5_close,new.h1_close,new.h4_close,new.h1_bars,new.h4_bars,new.d1_bars,new.replayed,new.blocked)
 on conflict(observed_at) do nothing;
 delete from public.ha_gold_health_samples where observed_at < pg_catalog.now()-interval '7 days';
 return new;
end;
$$;
revoke all on function public.ha_gold_capture_health_sample() from public,anon,authenticated;
grant execute on function public.ha_gold_capture_health_sample() to service_role;
create trigger ha_gold_health_sample_trigger after insert or update on public.ha_gold_runtime_health
for each row execute function public.ha_gold_capture_health_sample();
insert into public.ha_gold_health_samples(observed_at,received_at,session,last_tick_at,m1_close,m5_close,h1_close,h4_close,h1_bars,h4_bars,d1_bars,replayed,blocked)
select observed_at,received_at,session,last_tick_at,m1_close,m5_close,h1_close,h4_close,h1_bars,h4_bars,d1_bars,replayed,blocked from public.ha_gold_runtime_health
on conflict(observed_at) do nothing;
