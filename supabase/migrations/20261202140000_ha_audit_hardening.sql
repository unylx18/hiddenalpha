-- Audit hardening (2 Dec 2026).
-- Trigger function must not be callable through the REST API.
revoke execute on function public.ha_handle_new_user() from public, anon, authenticated;

-- Users may only ask about their own access; trusted callers (service role,
-- SQL editor, other definer functions run by them) have no auth.uid().
create or replace function public.ha_has_access(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (s.status = 'trialing' and s.trial_ends_at > now())
        or (s.status = 'active' and s.current_period_end > now())
    from public.subscriptions s
    where s.user_id = p_user and (auth.uid() is null or auth.uid() = p_user)
  ), false);
$$;

-- Covering indexes for foreign keys (advisor 0001).
create index if not exists promo_codes_created_by_idx on ha_private.promo_codes (created_by);
create index if not exists promo_redemptions_user_idx on ha_private.promo_redemptions (user_id);
create index if not exists telegram_link_codes_user_idx on ha_private.telegram_link_codes (user_id);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);

-- Public uptime check: is the scanner still running? (no user data)
-- last_scan_at = last successful cron run; last_scan_status = HTTP status of the
-- most recent Edge Function response recorded by pg_net.
create or replace function public.ha_scanner_health()
returns table (last_scan_at timestamptz, last_scan_status integer, last_signal_at timestamptz, open_signals bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
      where j.jobname = 'hiddenalpha-signal-scan' and d.status = 'succeeded'),
    (select r.status_code from net._http_response r order by r.created desc limit 1),
    (select max(s.created_at) from public.ha_signals s where s.source = 'live'),
    (select count(*) from public.ha_signals s where s.source = 'live' and s.status in ('PENDING', 'OPEN'));
$$;
grant execute on function public.ha_scanner_health() to anon, authenticated;
