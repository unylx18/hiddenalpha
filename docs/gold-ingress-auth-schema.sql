create table public.ha_gold_ingress_key (
 collector text primary key check (collector='xauusd-singleton-v1'),
 token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now()
);
alter table public.ha_gold_ingress_key enable row level security;
revoke all on public.ha_gold_ingress_key from public,anon,authenticated,service_role;
grant select,insert,update on public.ha_gold_ingress_key to service_role;
