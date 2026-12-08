-- Shared member discussion. Completely separate from private analyst threads.
create table public.ha_community_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  author_is_analyst boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index ha_community_messages_latest_idx on public.ha_community_messages(created_at desc, id desc);
create index ha_community_messages_author_idx on public.ha_community_messages(author_id, created_at desc);
alter table public.ha_community_messages enable row level security;
revoke all on public.ha_community_messages from public, anon, authenticated;
grant select, delete on public.ha_community_messages to authenticated;
grant insert (body) on public.ha_community_messages to authenticated;

create policy "Community: eligible members read" on public.ha_community_messages
  for select to authenticated using ((select auth.uid()) is not null and
    ((select public.ha_has_access(auth.uid())) or (select public.ha_is_admin())));
create policy "Community: eligible members write own messages" on public.ha_community_messages
  for insert to authenticated with check (author_id = (select auth.uid()) and
    ((select public.ha_has_access(auth.uid())) or (select public.ha_is_admin())));
create policy "Community: analyst moderates" on public.ha_community_messages
  for delete to authenticated using ((select auth.uid()) is not null and (select public.ha_is_admin()));

-- Author, role and timestamp are set by the server, never supplied by the client.
-- Invoker security preserves the existing profile permissions and community RLS.
create function public.ha_community_prepare_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  name text;
begin
  if me is null or not (public.ha_has_access(me) or public.ha_is_admin()) then
    raise exception 'Community access required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text, 76123));
  if exists (select 1 from public.ha_community_messages
             where author_id = me and created_at > clock_timestamp() - interval '2 seconds')
    or (select count(*) from public.ha_community_messages where author_id = me
         and created_at > clock_timestamp() - interval '1 minute') >= 10 then
    raise exception 'Community message rate limit' using errcode = 'P0001';
  end if;
  select p.display_name into name from public.profiles p where p.id = me;
  name := nullif(btrim(name), '');
  if name is null or position('@' in name) > 0 then
    name := 'Member ' || left(me::text, 6);
  end if;
  new.author_id := me;
  new.author_name := left(name, 80);
  new.author_is_analyst := public.ha_is_admin();
  new.created_at := clock_timestamp();
  new.body := btrim(new.body);
  return new;
end $$;
revoke all on function public.ha_community_prepare_message() from public, anon, authenticated;
create trigger ha_community_prepare before insert on public.ha_community_messages
for each row execute function public.ha_community_prepare_message();

alter publication supabase_realtime add table public.ha_community_messages;

