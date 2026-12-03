-- Crons for the signal-engines Edge Function: Swing 4J hourly at :03, Intraday 15m every 5 minutes.
select cron.unschedule('hiddenalpha-signals-slow') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-slow');
select cron.schedule('hiddenalpha-signals-slow', '3 * * * *', $$select ha_private.trigger_signal_engines('slow')$$);
select cron.unschedule('hiddenalpha-signals-fast') where exists (select 1 from cron.job where jobname = 'hiddenalpha-signals-fast');
select cron.schedule('hiddenalpha-signals-fast', '2-59/5 * * * *', $$select ha_private.trigger_signal_engines('fast')$$);
