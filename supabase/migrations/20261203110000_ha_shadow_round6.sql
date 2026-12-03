-- Forward test round 6: swing 4h (SW4), intraday 15m (IN15) and scalp 5m (SC5) candidates run
-- hidden from customers. F1/D2 shadow rules are retired (round 5 showed F1 is noise and the daily
-- breakout is now the live trend-d1 engine). No F1/D2 shadow rows existed, so nothing is lost.

alter table public.ha_shadow_signals alter column take_profit drop not null;
alter table public.ha_shadow_signals
  add column if not exists timeframe text,
  add column if not exists stop_current numeric,
  add column if not exists extreme numeric,
  add column if not exists checked_until timestamptz,
  add column if not exists exit_reason text;
create index if not exists ha_shadow_signals_active_idx on public.ha_shadow_signals (rule, status) where status in ('PENDING', 'OPEN');

-- Promotion gate (pre-registered 3 Dec 2026): >= 50 closed trades, average net R > 0 and
-- profit factor >= 1.1 after fees and funding. The summary reports everything the gate needs.
drop function if exists public.ha_shadow_summary();
create function public.ha_shadow_summary()
returns table (rule text, closed bigint, wins bigint, avg_net_r numeric, net_r numeric, profit_factor numeric,
               t_stat numeric, open_now bigint, first_signal timestamptz, last_closed timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() and auth.uid() is not null then raise exception 'admin only'; end if;
  return query
    with c as (
      select s.rule, s.status, s.signal_at, s.closed_at,
             case when s.status in ('WIN', 'LOSS', 'TIMEOUT') then s.result_r - coalesce(s.fee_r, 0) - coalesce(s.funding_r, 0) end as net
      from public.ha_shadow_signals s
    )
    select c.rule,
      count(c.net),
      count(*) filter (where c.net > 0),
      round(avg(c.net), 3),
      round(coalesce(sum(c.net), 0), 2),
      case when coalesce(sum(-c.net) filter (where c.net < 0), 0) > 0
           then round(sum(c.net) filter (where c.net > 0) / sum(-c.net) filter (where c.net < 0), 2) end,
      case when count(c.net) > 2 and stddev_samp(c.net) > 0
           then round(avg(c.net) / (stddev_samp(c.net) / sqrt(count(c.net))), 2) end,
      count(*) filter (where c.status in ('PENDING', 'OPEN')),
      min(c.signal_at),
      max(c.closed_at) filter (where c.net is not null)
    from c group by c.rule order by c.rule;
end;
$$;
revoke execute on function public.ha_shadow_summary() from public, anon;
grant execute on function public.ha_shadow_summary() to authenticated, service_role;

drop function if exists ha_private.trigger_shadow_scan();
-- Hourly run (minute 2): swing 4h. Every 5 minutes (minute 1, 6, 11, ...): 5m and 15m rules.
create or replace function ha_private.trigger_shadow_scan(p_mode text default 'slow')
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/shadow-scan',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := jsonb_build_object('mode', p_mode),
    timeout_milliseconds := 120000);
$$;
select cron.unschedule('hiddenalpha-shadow-scan') where exists (select 1 from cron.job where jobname = 'hiddenalpha-shadow-scan');
select cron.schedule('hiddenalpha-shadow-scan', '2 * * * *', $$select ha_private.trigger_shadow_scan('slow')$$);
select cron.unschedule('hiddenalpha-shadow-fast') where exists (select 1 from cron.job where jobname = 'hiddenalpha-shadow-fast');
select cron.schedule('hiddenalpha-shadow-fast', '1-59/5 * * * *', $$select ha_private.trigger_shadow_scan('fast')$$);
