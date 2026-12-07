-- Separate write credential and server kill switch; the heartbeat token cannot publish.
create table public.ha_gold_ledger_control (
 collector text primary key check (collector='xauusd-singleton-v1'),
 token_hash text check (token_hash ~ '^[a-f0-9]{64}$'),
 enabled boolean not null default false,
 trial_start timestamptz,
 trial_end timestamptz,
 check (not enabled or (token_hash is not null and trial_start is not null and trial_end=trial_start+interval '30 days'))
);
alter table public.ha_gold_ledger_control enable row level security;
revoke all on public.ha_gold_ledger_control from public,anon,authenticated,service_role;
grant select on public.ha_gold_ledger_control to service_role;
insert into public.ha_gold_ledger_control(collector) values('xauusd-singleton-v1');
-- Serializes admission and terminal updates; no overwrite of immutable entry or terminal outcome.
create function public.ha_gold_record_trial(p jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare
 c public.ha_gold_ledger_control%rowtype;
 oldrow public.ha_gold_trial_signals%rowtype;
 v public.ha_gold_trial_signals%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(70912601);
 select * into c from public.ha_gold_ledger_control where collector='xauusd-singleton-v1';
 if c.token_hash is null then return 'disabled'; end if;
 v:=pg_catalog.jsonb_populate_record(null::public.ha_gold_trial_signals,p);
 if v.simulated is distinct from true or v.symbol is distinct from 'XAUUSD' or v.id is distinct from (v.strategy||':'||(extract(epoch from v.signal_at)*1000)::bigint::text) or v.signal_at>pg_catalog.now()+interval '2 seconds' then return 'invalid'; end if;
 select * into oldrow from public.ha_gold_trial_signals where id=v.id;
 if found then
  if (oldrow.symbol,oldrow.strategy,oldrow.side,oldrow.signal_at,oldrow.expires_at,oldrow.entry,oldrow.stop,oldrow.target,oldrow.simulated) is distinct from (v.symbol,v.strategy,v.side,v.signal_at,v.expires_at,v.entry,v.stop,v.target,v.simulated) then return 'conflict'; end if;
  if oldrow.status=v.status and oldrow.net_r is not distinct from v.net_r and oldrow.closed_at is not distinct from v.closed_at then return 'duplicate'; end if;
  if oldrow.status<>'OPEN' or v.status='OPEN' then return 'conflict'; end if;
  if v.closed_at>pg_catalog.now()+interval '2 seconds' then return 'invalid'; end if;
  update public.ha_gold_trial_signals set status=v.status,net_r=v.net_r,closed_at=v.closed_at where id=v.id;
  return 'closed';
 end if;
 if v.status<>'OPEN' then return 'missing_open'; end if;
 if not c.enabled or v.signal_at<c.trial_start or v.signal_at>=c.trial_end then return 'disabled'; end if;
 if v.signal_at<pg_catalog.now()-interval '120 seconds' then return 'stale_open'; end if;
 if exists(select 1 from public.ha_gold_trial_signals where status='OPEN') then return 'exposure_conflict'; end if;
 insert into public.ha_gold_trial_signals select v.*;
 return 'opened';
end;
$$;
revoke all on function public.ha_gold_record_trial(jsonb) from public,anon,authenticated;
grant execute on function public.ha_gold_record_trial(jsonb) to service_role;
