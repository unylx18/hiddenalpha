-- One continuous strategy record: reconstructed history (ha_sim_signals) plus live
-- signals for engines that still publish. Crypto and gold each keep their own
-- $30,000 reference account at 1% risk. Retired engines stay out of both accounts.
-- Apply this after the earlier ha_sim_signals and journal import migrations.

create or replace function public.ha_public_track_record()
returns table(closed bigint, wins bigint, losses bigint, net_r numeric, since timestamptz, active bigint)
language sql stable security definer set search_path = '' as $$
  with engines as (
    select array['trend-d1','swing-4h','gold-grid','gold-ny-5m','gold-swing-4h','gold-trend-d1']::text[] as ids
  ),
  closed_rows as (
    select s.result_r, s.signal_at
    from public.ha_signals s
    cross join engines e
    where s.source = 'live'
      and s.status in ('WIN', 'LOSS', 'TIMEOUT')
      and s.engine = any (e.ids)
    union all
    select h.result_r, h.signal_at
    from public.ha_sim_signals h
    cross join engines e
    where h.status in ('WIN', 'LOSS', 'TIMEOUT')
      and h.filled_at is not null
      and h.closed_at is not null
      and h.result_r is not null
      and h.engine = any (e.ids)
      and not exists (select 1 from public.ha_signals s where s.id = h.id)
  )
  select
    (select count(*) from closed_rows),
    (select count(*) from closed_rows where result_r > 0),
    (select count(*) from closed_rows where coalesce(result_r, 0) <= 0),
    (select round(coalesce(sum(result_r), 0)::numeric, 2) from closed_rows),
    (select coalesce(min(signal_at), now()) from closed_rows),
    (select count(*)
     from public.ha_signals s
     cross join engines e
     where s.source = 'live' and s.status in ('PENDING', 'OPEN') and s.engine = any (e.ids));
$$;

comment on function public.ha_public_track_record() is
  'Closed results for active engines, reconstructed history and live signals together, plus signals still open.';

-- Journal import is the same continuous book. Historical rows keep their existing ids
-- (sim- + md5 of engine, symbol and signal time) so a second import does not duplicate them.
create or replace function public.ha_journal_import_signals() returns integer
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mkt text;
  rec record;
  engines text[];
  base numeric;
  running numeric;
  pnl numeric;
  risk numeric;
  qty numeric;
  d int;
  ex numeric;
  n int;
  added int := 0;
  c int;
  trade_id text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  create temp table if not exists _ha_journal_done(seq int, at timestamptz, total numeric) on commit drop;
  for mkt in select unnest(array['crypto','gold']) loop
    delete from _ha_journal_done;
    running := 0;
    n := 0;
    engines := case when mkt = 'gold'
      then array['gold-grid','gold-ny-5m','gold-swing-4h','gold-trend-d1']
      else array['swing-4h','trend-d1'] end;
    for rec in
      select * from (
        select s.id, s.engine, s.symbol, s.side, s.entry, s.stop, s.signal_at, s.filled_at, s.closed_at, s.result_r,
               'live'::text as origin
        from ha_signals s
        where s.source = 'live' and s.status in ('WIN','LOSS','TIMEOUT')
          and s.result_r is not null and s.closed_at is not null
          and s.engine = any (engines)
        union all
        select h.id, h.engine, h.symbol, h.side, h.entry, h.stop, h.signal_at, h.filled_at, h.closed_at, h.result_r,
               'history'::text
        from ha_sim_signals h
        where h.status in ('WIN','LOSS','TIMEOUT')
          and h.result_r is not null and h.closed_at is not null and h.filled_at is not null
          and h.engine = any (engines)
          and not exists (select 1 from ha_signals s where s.id = h.id)
      ) u
      order by closed_at, id::text
    loop
      base := 30000 + coalesce((select total from _ha_journal_done where at <= coalesce(rec.filled_at, rec.signal_at) order by seq desc limit 1), 0);
      risk := greatest(base, 0) * 0.01;
      pnl := rec.result_r * risk;
      running := running + pnl;
      n := n + 1;
      insert into _ha_journal_done values (n, rec.closed_at, running);
      if risk <= 0 or rec.entry = rec.stop then continue; end if;
      d := case when rec.side = 'LONG' then 1 else -1 end;
      qty := risk / abs(rec.entry - rec.stop);
      ex := rec.entry + d * pnl / qty;
      if ex <= 0 then continue; end if;
      trade_id := case when rec.origin = 'live' then 'sig-' || rec.id::text
        else 'sim-' || left(md5(rec.engine || rec.symbol || rec.signal_at::text), 24) end;
      insert into ha_journal_trades (user_id, id, symbol, direction, quantity, entry, exit, fees_usd, opened_at, closed_at, risk_usd, notes, source, signal_id)
      values (uid, trade_id, rec.symbol, rec.side, round(qty, 8), rec.entry, round(ex, 8), 0,
        coalesce(rec.filled_at, rec.signal_at), rec.closed_at, round(risk, 2),
        'Hidden Alpha · ' || case when mkt = 'gold' then 'Gold XAU' else 'Crypto' end || ' · ' || to_char(rec.result_r, 'FMSG990.00')
          || 'R. Ukuran: risiko 1% dari saldo akun acuan $30.000. Exit = harga efektif'
          || case when rec.origin = 'live' then ' (termasuk TP1 50% bila ada)' else '' end
          || ', sebelum biaya.',
        case when rec.origin = 'live' then 'signal' else 'simulation' end,
        case when rec.origin = 'live' then rec.id else null end)
      on conflict (user_id, id) do nothing;
      get diagnostics c = row_count;
      added := added + c;
    end loop;
  end loop;
  return added;
end $$;

revoke all on function public.ha_journal_import_signals() from public, anon;
grant execute on function public.ha_journal_import_signals() to authenticated;

-- Older clients called this name. It now imports the same continuous book.
create or replace function public.ha_journal_import_simulation() returns integer
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  return public.ha_journal_import_signals();
end $$;

revoke all on function public.ha_journal_import_simulation() from public, anon;
grant execute on function public.ha_journal_import_simulation() to authenticated;

-- Existing journal notes that still carry the old label.
update public.ha_journal_trades
set notes = replace(
  regexp_replace(notes, '^SIMULASI \(backtest, bukan trade live\) · ', 'Hidden Alpha · '),
  'saldo journey simulasi $30.000',
  'saldo akun acuan $30.000'
)
where notes like 'SIMULASI (backtest, bukan trade live)%'
   or notes like '%saldo journey simulasi $30.000%';
