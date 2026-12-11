-- Research run mover-2026-12-11 (top-mover 1:1 scalp, one position at a time). Service-only.
create table if not exists public.ha_research_mover (
  variant text not null, t bigint not null, symbol text not null, score real not null,
  r real not null, cost real not null, exit_t bigint not null
);
create index if not exists ha_research_mover_vt on public.ha_research_mover (variant, t, score desc);
alter table public.ha_research_mover enable row level security;
revoke all on public.ha_research_mover from anon, authenticated;

create table if not exists public.ha_research_mover_pick (
  variant text not null, t bigint not null, symbol text not null, score real, r real, cost real, exit_t bigint
);
alter table public.ha_research_mover_pick enable row level security;
revoke all on public.ha_research_mover_pick from anon, authenticated;

-- One position at a time: when free, take the highest-ranked candidate at the next candle close.
create or replace function ha_private.mover_select(p_variant text) returns integer
language plpgsql security definer set search_path = public as $$
declare free_at bigint := 0; rec record; n int := 0;
begin
  delete from ha_research_mover_pick where variant = p_variant;
  for rec in select distinct on (t) * from ha_research_mover where variant = p_variant order by t, score desc loop
    if rec.t >= free_at then
      insert into ha_research_mover_pick values (rec.variant, rec.t, rec.symbol, rec.score, rec.r, rec.cost, rec.exit_t);
      free_at := rec.exit_t; n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function ha_private.mover_select(text) from public, anon, authenticated;
