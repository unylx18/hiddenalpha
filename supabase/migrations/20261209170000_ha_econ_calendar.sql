-- Economic calendar: high-impact releases with push reminders 30 minutes before.
-- Events are entered by the admin or synced from a licensed provider later (source/source_id).
-- Seeded with official US schedules: FOMC decisions (federalreserve.gov), CPI and Employment
-- Situation (bls.gov). Times are stored in UTC; the UI shows WIB/WITA/WIT.

create table if not exists public.ha_econ_events (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  title text not null check (length(title) between 3 and 120),
  impact text not null default 'high' check (impact in ('high', 'medium', 'low')),
  forecast text,
  previous text,
  actual text,
  note text,
  source text not null default 'admin',
  source_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ha_econ_events_starts_idx on public.ha_econ_events (starts_at);
alter table public.ha_econ_events enable row level security;
create policy "Econ events: signed-in read" on public.ha_econ_events for select to authenticated using (true);
create policy "Econ events: admin insert" on public.ha_econ_events for insert to authenticated with check ((select public.ha_is_admin()));
create policy "Econ events: admin update" on public.ha_econ_events for update to authenticated using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));

alter table public.push_subscriptions add column if not exists econ boolean not null default true;

create table if not exists ha_private.econ_sent (
  event_id uuid primary key references public.ha_econ_events(id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table ha_private.econ_sent enable row level security;

-- High-impact events starting in the next 25–40 minutes that were not announced yet; marks them sent.
create or replace function public.ha_push_econ_due()
returns table(id uuid, starts_at timestamptz, currency text, title text, forecast text, previous text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select e.* from public.ha_econ_events e
    where e.impact = 'high' and e.starts_at between now() + interval '20 minutes' and now() + interval '40 minutes'
      and not exists (select 1 from ha_private.econ_sent s where s.event_id = e.id)
  ), mark as (insert into ha_private.econ_sent (event_id) select due.id from due on conflict do nothing returning event_id)
  select d.id, d.starts_at, d.currency, d.title, d.forecast, d.previous from due d where d.id in (select event_id from mark);
end $$;
revoke all on function public.ha_push_econ_due() from public, anon, authenticated;
grant execute on function public.ha_push_econ_due() to service_role;

create or replace function public.ha_push_econ_targets()
returns table(user_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, s.endpoint, s.p256dh, s.auth from public.push_subscriptions s where s.econ and s.failures < 10;
$$;
revoke all on function public.ha_push_econ_targets() from public, anon, authenticated;
grant execute on function public.ha_push_econ_targets() to service_role;

select cron.schedule('hiddenalpha-econ-reminders', '*/5 * * * *', $$select ha_private.notify_push('{"type":"econ"}'::jsonb)$$);

-- Seed (official schedules; ET converted with the New York time zone, so DST is handled).
insert into public.ha_econ_events (starts_at, currency, title, impact, note, source, source_id)
select (d::timestamp at time zone 'America/New_York'), 'USD', t, 'high', n, 'official', sid from (values
  ('2026-12-09 14:00', 'FOMC: keputusan suku bunga Fed', 'Konferensi pers Ketua Fed 14:30 ET', 'fomc-2026-12'),
  ('2027-01-27 14:00', 'FOMC: keputusan suku bunga Fed', 'Konferensi pers Ketua Fed 14:30 ET', 'fomc-2027-01'),
  ('2027-03-17 14:00', 'FOMC: keputusan suku bunga Fed + proyeksi ekonomi', 'Konferensi pers Ketua Fed 14:30 ET', 'fomc-2027-03'),
  ('2027-04-28 14:00', 'FOMC: keputusan suku bunga Fed', 'Konferensi pers Ketua Fed 14:30 ET', 'fomc-2027-04'),
  ('2027-06-09 14:00', 'FOMC: keputusan suku bunga Fed + proyeksi ekonomi', 'Konferensi pers Ketua Fed 14:30 ET', 'fomc-2027-06'),
  ('2026-12-10 08:30', 'CPI AS (inflasi) November', null, 'cpi-2026-11'),
  ('2027-01-13 08:30', 'CPI AS (inflasi) Desember', null, 'cpi-2026-12'),
  ('2027-02-11 08:30', 'CPI AS (inflasi) Januari', null, 'cpi-2027-01'),
  ('2027-03-10 08:30', 'CPI AS (inflasi) Februari', null, 'cpi-2027-02'),
  ('2027-04-13 08:30', 'CPI AS (inflasi) Maret', null, 'cpi-2027-03'),
  ('2027-05-12 08:30', 'CPI AS (inflasi) April', null, 'cpi-2027-04'),
  ('2027-06-10 08:30', 'CPI AS (inflasi) Mei', null, 'cpi-2027-05'),
  ('2027-01-08 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS Desember', null, 'nfp-2026-12'),
  ('2027-02-05 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS Januari', null, 'nfp-2027-01'),
  ('2027-03-05 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS Februari', null, 'nfp-2027-02'),
  ('2027-04-02 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS Maret', null, 'nfp-2027-03'),
  ('2027-05-07 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS April', null, 'nfp-2027-04'),
  ('2027-06-04 08:30', 'Non-Farm Payrolls (NFP) & pengangguran AS Mei', null, 'nfp-2027-05')
) v(d, t, n, sid)
on conflict (source_id) do nothing;
