-- Private Analyst: every new chat message is forwarded by the Telegram bot. Customer messages go to
-- the analyst's linked Telegram; analyst replies go to the customer's. Errors never block the insert.
create or replace function ha_private.notify_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text := (select value from ha_private.settings where key = 'telegram_url');
begin
  if url is null then return new; end if;
  begin
    perform net.http_post(
      url := url,
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
      body := jsonb_build_object('type', 'chat', 'id', new.id),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists ha_chat_telegram on public.ha_chat_messages;
create trigger ha_chat_telegram after insert on public.ha_chat_messages
  for each row execute function ha_private.notify_chat();

/** Telegram chats of the analyst accounts (service role only). */
create or replace function public.ha_admin_telegram_chats()
returns table (chat_id bigint) language sql stable security definer set search_path = '' as $$
  select t.chat_id from public.telegram_links t
  join auth.users u on u.id = t.user_id
  join ha_private.admin_emails a on a.email = lower(u.email)
  where t.chat_id is not null;
$$;
revoke all on function public.ha_admin_telegram_chats() from public, anon, authenticated;
grant execute on function public.ha_admin_telegram_chats() to service_role;
