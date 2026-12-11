-- Trading journal stored per account (was browser-only). Each member reads and writes only their own rows.
create table if not exists public.ha_journal_trades (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,24}$'),
  direction text not null check (direction in ('LONG','SHORT')),
  quantity numeric not null check (quantity > 0),
  entry numeric not null check (entry > 0),
  exit numeric not null check (exit > 0),
  fees_usd numeric not null default 0 check (fees_usd >= 0),
  opened_at timestamptz not null,
  closed_at timestamptz not null check (closed_at >= opened_at),
  risk_usd numeric check (risk_usd is null or risk_usd > 0),
  notes text not null default '' check (length(notes) <= 500),
  source text not null default 'manual' check (source in ('manual','signal','import')),
  signal_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.ha_journal_trades enable row level security;
create policy "journal own select" on public.ha_journal_trades for select to authenticated using (user_id = auth.uid());
create policy "journal own insert" on public.ha_journal_trades for insert to authenticated with check (user_id = auth.uid());
create policy "journal own update" on public.ha_journal_trades for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "journal own delete" on public.ha_journal_trades for delete to authenticated using (user_id = auth.uid());
revoke all on public.ha_journal_trades from anon;
grant select, insert, update, delete on public.ha_journal_trades to authenticated;
