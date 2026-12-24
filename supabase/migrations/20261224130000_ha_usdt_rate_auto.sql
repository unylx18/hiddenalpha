-- USDT/IDR rate for manual USDT payments, refreshed every 30 minutes from Indodax with
-- CoinGecko as cross-check. pg_net is asynchronous: each run applies the answers of the
-- previous run and then asks again. An existing order keeps the amount it was created with.
-- To go back to a hand-set rate: update ha_private.settings set value = 'off' where key = 'usdt_rate_auto';
insert into ha_private.settings (key, value) values ('usdt_rate_auto', 'on') on conflict (key) do nothing;

create or replace function ha_private.refresh_usdt_rate() returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  a numeric; b numeric; rate numeric; cur numeric;
begin
  if coalesce((select value from ha_private.settings where key = 'usdt_rate_auto'), 'off') <> 'on' then return null; end if;
  begin
    select (r.content::jsonb -> 'ticker' ->> 'last')::numeric into a from net._http_response r
    where r.id = (select value::bigint from ha_private.settings where key = 'usdt_rate_req_indodax')
      and r.status_code = 200 and r.created > now() - interval '2 hours';
  exception when others then a := null; end;
  begin
    select (r.content::jsonb -> 'tether' ->> 'idr')::numeric into b from net._http_response r
    where r.id = (select value::bigint from ha_private.settings where key = 'usdt_rate_req_coingecko')
      and r.status_code = 200 and r.created > now() - interval '2 hours';
  exception when others then b := null; end;

  select usdt_rate_idr into cur from public.payment_methods where method = 'usdt';
  if a is not null and b is not null and abs(a - b) / b <= 0.03 then
    rate := a;                                   -- both sources agree
  elsif (a is null) <> (b is null) and cur > 0 and abs(coalesce(a, b) - cur) / cur <= 0.05 then
    rate := coalesce(a, b);                      -- one source only: accept small moves
  end if;                                        -- otherwise keep the last good rate
  if rate between 5000 and 100000 then
    update public.payment_methods set usdt_rate_idr = round(rate), updated_at = now() where method = 'usdt';
  end if;

  insert into ha_private.settings (key, value) values
    ('usdt_rate_req_indodax', net.http_get('https://indodax.com/api/ticker/usdtidr', timeout_milliseconds := 8000)::text),
    ('usdt_rate_req_coingecko', net.http_get('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=idr',
      headers := '{"User-Agent":"hiddenalpha/1.0"}'::jsonb, timeout_milliseconds := 8000)::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return rate;
end $$;

revoke all on function ha_private.refresh_usdt_rate() from public, anon, authenticated;

select cron.schedule('hiddenalpha-usdt-rate', '*/30 * * * *', 'select ha_private.refresh_usdt_rate()');
