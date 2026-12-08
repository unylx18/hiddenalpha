-- Additive read-only API: public closed trades already exposed by
-- ha_public_closed_signals; use stable ID pagination and include actual fill time.
create or replace function public.ha_public_closed_history_page(
  p_after uuid default null, p_limit integer default 200
)
returns table(id uuid, symbol text, timeframe text, side text, entry numeric, stop numeric,
  take_profit numeric, take_profit_2 numeric, leverage integer, status text,
  signal_at timestamptz, filled_at timestamptz, closed_at timestamptz,
  exit_price numeric, result_r numeric, result_pct numeric, engine text, exit_reason text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.entry, s.stop, s.take_profit, s.take_profit_2,
         s.leverage, s.status, s.signal_at, s.filled_at, s.closed_at,
         s.exit_price, s.result_r, s.result_pct, s.engine, s.exit_reason
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'LOSS', 'TIMEOUT')
    and (p_after is null or s.id > p_after)
  order by s.id
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
revoke all on function public.ha_public_closed_history_page(uuid, integer) from public;
grant execute on function public.ha_public_closed_history_page(uuid, integer) to anon, authenticated;
comment on function public.ha_public_closed_history_page(uuid, integer) is
  'Public closed live signals only, stable ascending ID pagination, actual fill timestamps.';
