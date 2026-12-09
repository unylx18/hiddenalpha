-- Gold Lab: run the gold-lab edge function every 5 minutes (one minute after each 5m close).
create or replace function ha_private.trigger_gold_lab()
returns bigint
language sql
security definer
set search_path to ''
as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/gold-lab',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$$;
revoke all on function ha_private.trigger_gold_lab() from public, anon, authenticated;

select cron.schedule('hiddenalpha-gold-lab', '1-59/5 * * * *', $$select ha_private.trigger_gold_lab()$$);
