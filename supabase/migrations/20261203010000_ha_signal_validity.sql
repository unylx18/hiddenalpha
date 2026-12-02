-- Signals are actionable for 10 minutes after they are published.
-- If price does not reach the entry inside that window the signal EXPIRES and
-- is never counted in the track record, so results only include trades a
-- subscriber could actually have taken after the alert.
alter table public.ha_signals add column if not exists valid_until timestamptz;

create or replace function ha_private.signal_validity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'live' and new.valid_until is null then
      new.valid_until := now() + interval '10 minutes';
    end if;
    return new;
  end if;
  -- Only the PENDING -> * transition is policed; later updates keep their state.
  if new.valid_until is not null and old.status = 'PENDING' then
    if new.filled_at is not null and new.filled_at > new.valid_until then
      new.status := 'EXPIRED'; new.filled_at := null; new.closed_at := new.valid_until;
      new.exit_price := null; new.result_r := null; new.result_pct := null; new.ambiguous := false;
    elsif new.status = 'PENDING' and now() > new.valid_until then
      new.status := 'EXPIRED'; new.closed_at := new.valid_until;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ha_signals_validity on public.ha_signals;
create trigger ha_signals_validity before insert or update on public.ha_signals
  for each row execute function ha_private.signal_validity();
