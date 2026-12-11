-- Adds every finished live Hidden Alpha signal to the caller's journal, sized like the public journeys:
-- crypto and gold each start at $30,000 and risk 1% of the journey balance at entry (results before costs).
-- Exit is the effective price that gives the signal's result (it folds in a 50% TP1 when there was one).
-- Existing journal ids are left untouched. Returns the number of trades added.
create or replace function public.ha_journal_import_signals() returns integer
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mkt text; rec record; base numeric; running numeric; pnl numeric; risk numeric; qty numeric; d int; ex numeric; n int; added int := 0; c int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  create temp table if not exists _ha_journal_done(seq int, at timestamptz, total numeric) on commit drop;
  for mkt in select unnest(array['crypto','gold']) loop
    delete from _ha_journal_done;
    running := 0; n := 0;
    for rec in
      select * from ha_signals
      where source = 'live' and status in ('WIN','LOSS','TIMEOUT') and result_r is not null and closed_at is not null
        and case when mkt = 'gold' then engine like 'gold-%' else engine in ('trend-d1','swing-4h','intraday-15m') end
      order by closed_at, id::text
    loop
      base := 30000 + coalesce((select total from _ha_journal_done where at <= coalesce(rec.filled_at, rec.signal_at) order by seq desc limit 1), 0);
      risk := greatest(base, 0) * 0.01;
      pnl := rec.result_r * risk;
      running := running + pnl; n := n + 1;
      insert into _ha_journal_done values (n, rec.closed_at, running);
      if risk <= 0 or rec.entry = rec.stop then continue; end if;
      d := case when rec.side = 'LONG' then 1 else -1 end;
      qty := risk / abs(rec.entry - rec.stop);
      ex := rec.entry + d * pnl / qty;
      if ex <= 0 then continue; end if;
      insert into ha_journal_trades (user_id, id, symbol, direction, quantity, entry, exit, fees_usd, opened_at, closed_at, risk_usd, notes, source, signal_id)
      values (uid, 'sig-' || rec.id, rec.symbol, rec.side, round(qty, 8), rec.entry, round(ex, 8), 0,
        coalesce(rec.filled_at, rec.signal_at), rec.closed_at, round(risk, 2),
        'Sinyal Hidden Alpha · ' || case when mkt = 'gold' then 'Gold XAU' else 'Crypto' end || ' · ' || to_char(rec.result_r, 'FMSG990.00')
          || 'R. Ukuran: risiko 1% dari saldo journey $30.000. Exit = harga efektif (termasuk TP1 50% bila ada), sebelum biaya.',
        'signal', rec.id)
      on conflict (user_id, id) do nothing;
      get diagnostics c = row_count; added := added + c;
    end loop;
  end loop;
  return added;
end $$;
revoke all on function public.ha_journal_import_signals() from public, anon;
grant execute on function public.ha_journal_import_signals() to authenticated;
