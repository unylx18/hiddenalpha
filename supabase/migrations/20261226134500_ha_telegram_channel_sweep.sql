-- Every hour: invite members who gained a plan to their channel, remove those whose plan ended.
select cron.schedule('hiddenalpha-telegram-channels', '23 * * * *', $job$
  select net.http_post(
    url := (select value from ha_private.settings where key = 'telegram_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := '{"action":"sweep"}'::jsonb,
    timeout_milliseconds := 60000);
$job$);
