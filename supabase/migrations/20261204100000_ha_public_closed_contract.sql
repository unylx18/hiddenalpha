-- Public closed-signal contract (4 Dec 2026).
-- /track-record reads ONLY this function. /signals reads ha_signals for a signed-in
-- subscriber and treats WIN, LOSS and TIMEOUT as closed — the same predicate below.
-- EXPIRED stays out, so a signal that never filled is not a track-record result.
-- result_pct is returned beside result_r so both pages can show percent from the row
-- the engine stored, not from a second calculation.

drop function if exists public.ha_public_closed_signals(integer);
create function public.ha_public_closed_signals(p_limit integer default 200)
returns table(id uuid, symbol text, timeframe text, side text, entry numeric, stop numeric, take_profit numeric,
  take_profit_2 numeric, leverage integer, status text, signal_at timestamptz, closed_at timestamptz,
  exit_price numeric, result_r numeric, result_pct numeric, engine text, exit_reason text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.entry, s.stop, s.take_profit, s.take_profit_2, s.leverage,
         s.status, s.signal_at, s.closed_at, s.exit_price, s.result_r, s.result_pct, s.engine, s.exit_reason
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'LOSS', 'TIMEOUT')
  order by s.closed_at desc nulls last
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

grant execute on function public.ha_public_closed_signals(integer) to anon, authenticated;

comment on function public.ha_public_closed_signals(integer) is
  'Closed live signals for the public track record. Same statuses as the subscriber feed: WIN, LOSS, TIMEOUT. Includes every live engine.';
