-- Why a pending signal was cancelled (4 Dec 2026).
-- MISSED: price ran 0.5R toward the target and never traded the entry.
-- SL_BEFORE_ENTRY: the stop printed in a candle that did not contain the entry.
-- EXPIRED: the time cap passed (Intraday 4×15m, Swing 3×4h) with no fill.
-- Trend is not given a new cap. Apply before deploying signal-engines.

alter table public.ha_signals add column if not exists cancel_reason text;
alter table public.ha_signals drop constraint if exists ha_signals_cancel_reason_check;
alter table public.ha_signals add constraint ha_signals_cancel_reason_check
  check (cancel_reason is null or cancel_reason in ('MISSED', 'SL_BEFORE_ENTRY', 'EXPIRED'));

-- Clock fallback. A price cancel already set the reason; this only fills it in
-- when valid_until passes on some other update and the watch has not run.
create or replace function ha_private.signal_validity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'live' and new.valid_until is null then
      new.valid_until := now() + interval '60 minutes';
    end if;
    return new;
  end if;
  if new.valid_until is not null and old.status = 'PENDING' then
    if new.filled_at is not null and new.filled_at > new.valid_until then
      new.status := 'EXPIRED'; new.filled_at := null; new.closed_at := new.valid_until;
      new.exit_price := null; new.result_r := null; new.result_pct := null; new.ambiguous := false;
      if new.cancel_reason is null then new.cancel_reason := 'EXPIRED'; end if;
    elsif new.status = 'PENDING' and now() > new.valid_until then
      new.status := 'EXPIRED'; new.closed_at := new.valid_until;
      if new.cancel_reason is null then new.cancel_reason := 'EXPIRED'; end if;
    end if;
  end if;
  return new;
end;
$$;

-- New signals in one insert are one Telegram message. Status changes stay per row.
create or replace function ha_private.notify_telegram()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text := (select value from ha_private.settings where key = 'telegram_url');
begin
  if url is null or new.source is distinct from 'live' then return new; end if;
  if tg_op = 'UPDATE' and old.status is distinct from new.status and new.status in ('WIN', 'LOSS', 'TIMEOUT', 'EXPIRED') then
    begin
      perform net.http_post(
        url := url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
        body := jsonb_build_object('type', case when new.status = 'EXPIRED' then 'expired' else 'closed' end, 'id', new.id),
        timeout_milliseconds := 10000);
    exception when others then null;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists ha_signals_telegram on public.ha_signals;
create trigger ha_signals_telegram after update of status on public.ha_signals
  for each row execute function ha_private.notify_telegram();

create or replace function ha_private.notify_telegram_new_batch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  url text := (select value from ha_private.settings where key = 'telegram_url');
  ids jsonb;
begin
  if url is null then return null; end if;
  select coalesce(jsonb_agg(n.id), '[]'::jsonb) into ids
  from new_rows n
  where n.source = 'live';
  if ids = '[]'::jsonb then return null; end if;
  begin
    perform net.http_post(
      url := url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
      body := jsonb_build_object('type', 'new-batch', 'ids', ids),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return null;
end;
$$;

drop trigger if exists ha_signals_telegram_batch on public.ha_signals;
create trigger ha_signals_telegram_batch
  after insert on public.ha_signals
  referencing new table as new_rows
  for each statement execute function ha_private.notify_telegram_new_batch();
