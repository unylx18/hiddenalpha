-- 10 Dec 2026: Intraday 15m stops publishing; VIP is now Swing 4 Jam + Gold.
-- Swing 4 Jam is fully VIP (VVIP still reads everything). Trend Harian stays mostly VVIP.
-- Gold and the retired Intraday keep the 3/4 VIP, 1/4 VVIP split.
alter table public.ha_signals alter column tier set expression as (
  case
    when engine = 'swing-4h' then 'vip'
    when engine = 'trend-d1' then
      case when ((('x' || substr(md5(id::text), 1, 7))::bit(28))::integer % 3) = 0 then 'vip' else 'vvip' end
    else
      case when ((('x' || substr(md5(id::text), 1, 7))::bit(28))::integer % 4) = 0 then 'vvip' else 'vip' end
  end
);
-- No new Intraday signals. Open ones keep being managed by the minute watch job.
select cron.unschedule('hiddenalpha-signals-intra');
