-- Native-mid paper experiment is not the frozen paired-candle model.
alter table public.ha_gold_trial_signals add column model text not null default 'gold-forward-conservative-v1',add column decision_at timestamptz;
alter table public.ha_gold_trial_signals add constraint ha_gold_trial_model_check check (
 (model='gold-forward-conservative-v1' and (decision_at is null or decision_at=signal_at))
 or (model='gold-native-mid-paper-v1' and decision_at is not null and signal_at>decision_at and signal_at<=decision_at+interval '3 minutes' and strategy in ('60m/wide_pullback','240m/wide_pullback','240m/vol_expansion') and mod(extract(epoch from decision_at),case when strategy like '60m/%' then 3600 else 14400 end)=0)
);
create unique index ha_gold_trial_native_decision_uq on public.ha_gold_trial_signals(strategy,decision_at) where model='gold-native-mid-paper-v1';
-- Only the verified admin account API can request initial provisioning.
-- No token replacement or activation through the heartbeat endpoint.
grant update(token_hash,enabled,trial_start,trial_end) on public.ha_gold_ledger_control to service_role;
create function public.ha_gold_provision_ledger(p_hash text) returns boolean
language sql security invoker set search_path='' as $$
 with updated as (
 update public.ha_gold_ledger_control set token_hash=p_hash, enabled=true, trial_start=pg_catalog.now(),trial_end=pg_catalog.now()+interval '30 days'
 where collector='xauusd-singleton-v1' and token_hash is null and not enabled and p_hash ~ '^[a-f0-9]{64}$' returning 1
 ) select exists(select 1 from updated);
$$;
revoke all on function public.ha_gold_provision_ledger(text) from public,anon,authenticated;
grant execute on function public.ha_gold_provision_ledger(text) to service_role;
create or replace function public.ha_gold_record_trial(p jsonb) returns text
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
 v.model:=coalesce(v.model,'gold-forward-conservative-v1');
 v.decision_at:=coalesce(v.decision_at,v.signal_at);
 if v.simulated is distinct from true or v.symbol is distinct from 'XAUUSD' or v.id is distinct from (v.strategy||':'||(extract(epoch from v.signal_at)*1000)::bigint::text) or v.signal_at>pg_catalog.now()+interval '2 seconds' then return 'invalid'; end if;
 select * into oldrow from public.ha_gold_trial_signals where id=v.id;
 if found then
  if (oldrow.symbol,oldrow.strategy,oldrow.side,oldrow.signal_at,oldrow.expires_at,oldrow.entry,oldrow.stop,oldrow.target,oldrow.simulated,oldrow.model,oldrow.decision_at) is distinct from (v.symbol,v.strategy,v.side,v.signal_at,v.expires_at,v.entry,v.stop,v.target,v.simulated,v.model,v.decision_at) then return 'conflict'; end if;
  if oldrow.status=v.status and oldrow.net_r is not distinct from v.net_r and oldrow.closed_at is not distinct from v.closed_at then return 'duplicate'; end if;
  if oldrow.status<>'OPEN' or v.status='OPEN' then return 'conflict'; end if;
  if v.closed_at>pg_catalog.now()+interval '2 seconds' then return 'invalid'; end if;
  update public.ha_gold_trial_signals set status=v.status,net_r=v.net_r,closed_at=v.closed_at where id=v.id;
  return 'closed';
 end if;
 if v.status<>'OPEN' then return 'missing_open'; end if;
 if v.model<>'gold-native-mid-paper-v1' then return 'disabled'; end if;
 if not c.enabled or v.signal_at<c.trial_start or v.signal_at>=c.trial_end then return 'disabled'; end if;
 if v.signal_at<pg_catalog.now()-interval '120 seconds' then return 'stale_open'; end if;
 if exists(select 1 from public.ha_gold_trial_signals where model=v.model and strategy=v.strategy and decision_at=v.decision_at) then return 'conflict'; end if;
 if exists(select 1 from public.ha_gold_trial_signals where status='OPEN') then return 'exposure_conflict'; end if;
 insert into public.ha_gold_trial_signals select v.*;
 return 'opened';
end;
$$;
revoke all on function public.ha_gold_record_trial(jsonb) from public,anon,authenticated;
grant execute on function public.ha_gold_record_trial(jsonb) to service_role;
