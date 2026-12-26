-- Telegram also hears when an entry fills, when TP1 is taken and when the stop moves to breakeven.
-- One update sends at most one message: a close wins, then the fill, then TP1, then breakeven.
create or replace function ha_private.notify_telegram()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  url text;
  kind text;
begin
  if new.source is distinct from 'live' then return new; end if;
  kind := case
    when old.status is distinct from new.status and new.status in ('WIN', 'LOSS', 'TIMEOUT') then 'closed'
    when old.status is distinct from new.status and new.status = 'EXPIRED' then 'expired'
    when new.status <> 'OPEN' then null
    when old.status = 'PENDING' then 'opened'
    when old.partial_price is null and new.partial_price is not null then 'tp1'
    when new.partial_price is null and new.stop_phase = 'breakeven' and old.stop_phase is distinct from 'breakeven' then 'breakeven'
  end;
  if kind is null then return new; end if;
  select value into url from ha_private.settings where key = 'telegram_url';
  if url is null then return new; end if;
  begin
    perform net.http_post(
      url := url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
      body := jsonb_build_object('type', kind, 'id', new.id),
      timeout_milliseconds := 30000);
  exception when others then null;
  end;
  return new;
end;
$$;
revoke all on function ha_private.notify_telegram() from public, anon, authenticated;

drop trigger if exists ha_signals_telegram on public.ha_signals;
create trigger ha_signals_telegram after update of status, partial_price, stop_phase on public.ha_signals
  for each row
  when (old.status is distinct from new.status or old.partial_price is distinct from new.partial_price or old.stop_phase is distinct from new.stop_phase)
  execute function ha_private.notify_telegram();
