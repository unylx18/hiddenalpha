-- Telegram: also announce signals that expired without an entry ("Batal"), so channel readers
-- are never left with a signal that silently disappears. Same error-swallowing as before.
create or replace function ha_private.notify_telegram()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text := (select value from ha_private.settings where key = 'telegram_url');
begin
  if url is null or new.source is distinct from 'live' then return new; end if;
  if tg_op = 'INSERT' or (old.status is distinct from new.status and new.status in ('WIN', 'LOSS', 'TIMEOUT', 'EXPIRED')) then
    begin
      perform net.http_post(
        url := url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
        body := jsonb_build_object('type', case when tg_op = 'INSERT' then 'new' when new.status = 'EXPIRED' then 'expired' else 'closed' end, 'id', new.id),
        timeout_milliseconds := 10000);
    exception when others then null;
    end;
  end if;
  return new;
end;
$$;
