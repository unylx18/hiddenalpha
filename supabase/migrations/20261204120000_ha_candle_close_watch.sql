-- Candle-close entries and a one-minute exit watch (4 Dec 2026).
--
-- DEPLOY THE signal-engines EDGE FUNCTION BEFORE APPLYING THIS FILE.
-- An older function treats every mode other than "fast" as a full swing scan.
-- If this migration runs first, `watch` would fire that scan every minute.
--
-- What actually publishes and manages live signals (not GitHub Actions):
--   hiddenalpha-signals-swing   1 minute after each 4h close (00:01, 04:01, ... UTC)
--   hiddenalpha-signals-intra   1 minute after each 15m close
--   hiddenalpha-signals-watch   every minute: 1m-candle stop / breakeven / partial / trail
--   hiddenalpha-trend-engine    hourly at :05 (daily channel exit and the daily scan)
-- The retired hiddenalpha-signal-scan job is not part of this path.
-- /api/cron/signals on Vercel is only a manual backup of the old alpha scanner.

select cron.unschedule('hiddenalpha-signals-slow') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-slow');
select cron.unschedule('hiddenalpha-signals-swing') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-swing');
select cron.schedule('hiddenalpha-signals-swing', '1 0,4,8,12,16,20 * * *', $$select ha_private.trigger_signal_engines('publish-swing')$$);

select cron.unschedule('hiddenalpha-signals-fast') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-fast');
select cron.unschedule('hiddenalpha-signals-intra') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-intra');
select cron.schedule('hiddenalpha-signals-intra', '1,16,31,46 * * * *', $$select ha_private.trigger_signal_engines('publish-intra')$$);

select cron.unschedule('hiddenalpha-signals-watch') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-watch');
select cron.schedule('hiddenalpha-signals-watch', '* * * * *', $$select ha_private.trigger_signal_engines('watch')$$);

-- Uptime: any live signal job, not the retired alpha-v1 scanner.
create or replace function public.ha_scanner_health()
returns table (last_scan_at timestamptz, last_scan_status integer, last_signal_at timestamptz, open_signals bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
      where j.jobname in (
        'hiddenalpha-signals-watch', 'hiddenalpha-signals-swing', 'hiddenalpha-signals-intra',
        'hiddenalpha-signals-fast', 'hiddenalpha-signals-slow', 'hiddenalpha-trend-engine'
      ) and d.status = 'succeeded'),
    (select r.status_code from net._http_response r order by r.created desc limit 1),
    (select max(s.created_at) from public.ha_signals s where s.source = 'live'),
    (select count(*) from public.ha_signals s where s.source = 'live' and s.status in ('PENDING', 'OPEN'));
$$;
