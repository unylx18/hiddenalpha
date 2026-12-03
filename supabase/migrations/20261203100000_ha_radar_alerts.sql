-- Radar alerts: a server-side watchlist (Radar favourites), per-user alert preferences,
-- and a send log so each alert goes out at most once per day per symbol and direction.

create table if not exists public.ha_watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,24}USDT$'),
  created_at timestamptz not null default now(),
  primary key (user_id, symbol)
);
alter table public.ha_watchlist enable row level security;
drop policy if exists "Own watchlist" on public.ha_watchlist;
create policy "Own watchlist" on public.ha_watchlist for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.ha_watchlist to authenticated;

create table if not exists public.ha_alert_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- favourite moves at least this much in 24h (percent); null = off
  move_pct numeric check (move_pct is null or move_pct between 1 and 50) default 5,
  -- favourite reaches extreme funding (|rate| >= 0.05% per 8h)
  funding_on boolean not null default true,
  -- whole-market alert: BTC moves 5% or more in 24h
  market_on boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.ha_alert_prefs enable row level security;
drop policy if exists "Own alert prefs" on public.ha_alert_prefs;
create policy "Own alert prefs" on public.ha_alert_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.ha_alert_prefs to authenticated;

create table if not exists public.ha_alert_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.ha_alert_log enable row level security; -- no policies: service role only

/** Everyone who should get Radar alerts: Telegram linked, active trial or plan. */
create or replace function public.ha_alert_targets()
returns table(user_id uuid, chat_id bigint, move_pct numeric, funding_on boolean, market_on boolean, symbols text[])
language sql stable security definer set search_path = '' as $$
  select t.user_id, t.chat_id,
         coalesce(p.move_pct, case when p.user_id is null then 5 end),
         coalesce(p.funding_on, true), coalesce(p.market_on, true),
         coalesce((select array_agg(w.symbol order by w.created_at) from public.ha_watchlist w where w.user_id = t.user_id), '{}')
  from public.telegram_links t
  left join public.ha_alert_prefs p on p.user_id = t.user_id
  where t.chat_id is not null and public.ha_has_access(t.user_id);
$$;
revoke all on function public.ha_alert_targets() from public, anon, authenticated;

/** Claims an alert key; returns true only the first time (dedupe across overlapping runs). */
create or replace function public.ha_claim_alert(p_user uuid, p_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ha_alert_log (user_id, key) values (p_user, p_key);
  return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.ha_claim_alert(uuid, text) from public, anon, authenticated;

create or replace function ha_private.trigger_radar_alerts()
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/radar-alerts',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$$;
select cron.unschedule('hiddenalpha-radar-alerts') where exists (select 1 from cron.job where jobname = 'hiddenalpha-radar-alerts');
select cron.schedule('hiddenalpha-radar-alerts', '*/10 * * * *', 'select ha_private.trigger_radar_alerts()');
-- keep the send log small
select cron.unschedule('hiddenalpha-alert-log-cleanup') where exists (select 1 from cron.job where jobname = 'hiddenalpha-alert-log-cleanup');
select cron.schedule('hiddenalpha-alert-log-cleanup', '23 4 * * *', $$delete from public.ha_alert_log where sent_at < now() - interval '14 days'$$);
grant execute on function public.ha_alert_targets() to service_role;
grant execute on function public.ha_claim_alert(uuid, text) to service_role;
