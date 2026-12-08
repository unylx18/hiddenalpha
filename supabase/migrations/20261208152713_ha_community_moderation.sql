-- Room-specific roles and sanctions, isolated from the rest of Hidden Alpha.
create schema ha_community_private;
revoke all on schema ha_community_private from public, anon, authenticated;
grant usage on schema ha_community_private to authenticated;
create table ha_community_private.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  moderator boolean not null default false,
  muted_until timestamptz,
  kicked_until timestamptz,
  updated_at timestamptz not null default now()
);
create table ha_community_private.audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  target_id uuid references auth.users(id) on delete set null,
  action text not null,
  duration_minutes integer,
  created_at timestamptz not null default now()
);
alter table ha_community_private.members enable row level security;
alter table ha_community_private.audit enable row level security;
revoke all on all tables in schema ha_community_private from public, anon, authenticated;

create function ha_community_private.is_analyst(p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from auth.users u join ha_private.admin_emails a on a.email=lower(u.email)
    where u.id=p_user and u.email_confirmed_at is not null);
$$;
create function ha_community_private.can_read()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (public.ha_is_admin() or
    (public.ha_has_access(auth.uid()) and not exists
      (select 1 from ha_community_private.members where user_id=auth.uid() and kicked_until>now())));
$$;
create function ha_community_private.can_post()
returns boolean language sql stable security definer set search_path='' as $$
  select ha_community_private.can_read() and (public.ha_is_admin() or not exists
    (select 1 from ha_community_private.members where user_id=auth.uid() and muted_until>now()));
$$;
create function ha_community_private.can_moderate()
returns boolean language sql stable security definer set search_path='' as $$
  select ha_community_private.can_read() and (public.ha_is_admin() or exists
    (select 1 from ha_community_private.members where user_id=auth.uid() and moderator));
$$;
create function ha_community_private.can_remove(p_author uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select ha_community_private.can_moderate() and (public.ha_is_admin() or
    (not ha_community_private.is_analyst(p_author) and not exists
      (select 1 from ha_community_private.members where user_id=p_author and moderator)));
$$;

create function ha_community_private.status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid := auth.uid(); m ha_community_private.members%rowtype;
begin
  if me is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into m from ha_community_private.members where user_id=me;
  return jsonb_build_object(
    'role',case when public.ha_is_admin() then 'analyst' when coalesce(m.moderator,false) then 'moderator' else 'member' end,
    'can_read',ha_community_private.can_read(),'can_post',ha_community_private.can_post(),
    'can_moderate',ha_community_private.can_moderate(),
    'muted_until',case when m.muted_until>now() then m.muted_until else null end,
    'kicked_until',case when m.kicked_until>now() then m.kicked_until else null end);
end $$;

create function ha_community_private.member_list(p_query text)
returns table(user_id uuid,display_name text,role text,muted_until timestamptz,kicked_until timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not ha_community_private.can_moderate() then raise exception 'Moderator required' using errcode='42501'; end if;
  return query
  select p.id, case when nullif(btrim(p.display_name),'') is null or position('@' in p.display_name)>0
    then 'Member '||left(p.id::text,6) else left(p.display_name,80) end,
    case when ha_community_private.is_analyst(p.id) then 'analyst' when coalesce(m.moderator,false) then 'moderator' else 'member' end,
    case when m.muted_until>now() then m.muted_until else null end,
    case when m.kicked_until>now() then m.kicked_until else null end
  from public.profiles p left join ha_community_private.members m on m.user_id=p.id
  where p.id<>auth.uid() and (public.ha_is_admin() or m.user_id is not null
    or exists(select 1 from public.ha_community_messages c where c.author_id=p.id))
    and (coalesce(p_query,'')='' or coalesce(p.display_name,'') ilike '%'||left(p_query,80)||'%' or p.id::text ilike left(p_query,80)||'%')
  order by (m.kicked_until>now() or m.muted_until>now()) desc nulls last,
    coalesce(m.moderator,false) desc, p.display_name asc nulls last, p.id
  limit 100;
end $$;

create function ha_community_private.moderate(p_target uuid,p_action text,p_minutes integer)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); admin boolean:=public.ha_is_admin(); target_mod boolean;
begin
  if me is null or not ha_community_private.can_moderate() then raise exception 'Moderator required' using errcode='42501'; end if;
  if p_target is null or p_target=me or not exists(select 1 from auth.users where id=p_target)
    or ha_community_private.is_analyst(p_target) then raise exception 'Protected account' using errcode='42501'; end if;
  if p_action not in ('mute','unmute','kick','restore','promote','demote') or p_action is null then raise exception 'Invalid action'; end if;
  -- Serialize moderation with the message creation lock and other sanctions.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target::text,76123));
  select moderator into target_mod from ha_community_private.members where user_id=p_target;
  if not admin and (coalesce(target_mod,false) or p_action in ('promote','demote')
    or (target_mod is null and not exists(select 1 from public.ha_community_messages where author_id=p_target))) then raise exception 'Admin required' using errcode='42501'; end if;
  if p_action in ('mute','kick') and (p_minutes is null or p_minutes not in (10,60,1440,10080)) then raise exception 'Invalid duration'; end if;
  insert into ha_community_private.members(user_id) values(p_target) on conflict(user_id) do nothing;
  if p_action='mute' then
    update ha_community_private.members set muted_until=now()+make_interval(mins=>p_minutes),updated_at=now() where user_id=p_target;
  elsif p_action='unmute' then
    update ha_community_private.members set muted_until=null,updated_at=now() where user_id=p_target;
  elsif p_action='kick' then
    update ha_community_private.members set kicked_until=now()+make_interval(mins=>p_minutes),updated_at=now() where user_id=p_target;
  elsif p_action='restore' then
    update ha_community_private.members set kicked_until=null,updated_at=now() where user_id=p_target;
  elsif p_action='promote' then
    update ha_community_private.members set moderator=true,updated_at=now() where user_id=p_target;
  elsif p_action='demote' then
    update ha_community_private.members set moderator=false,updated_at=now() where user_id=p_target;
  end if;
  insert into ha_community_private.audit(actor_id,target_id,action,duration_minutes)
    values(me,p_target,p_action,case when p_action in ('mute','kick') then p_minutes else null end);
end $$;

revoke all on all functions in schema ha_community_private from public, anon, authenticated;
grant execute on function ha_community_private.can_read(),ha_community_private.can_post(),ha_community_private.can_moderate(),
 ha_community_private.can_remove(uuid),ha_community_private.status(),ha_community_private.member_list(text),
 ha_community_private.moderate(uuid,text,integer) to authenticated;

-- Exposed RPCs are invoker wrappers; sensitive state and definer code remain private.
create function public.ha_community_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select ha_community_private.status();
$$;
create function public.ha_community_members(p_query text default '')
returns table(user_id uuid,display_name text,role text,muted_until timestamptz,kicked_until timestamptz)
language sql stable security invoker set search_path='' as $$ select * from ha_community_private.member_list(p_query); $$;
create function public.ha_community_moderate(p_target uuid,p_action text,p_minutes integer default null)
returns void language sql security invoker set search_path='' as $$ select ha_community_private.moderate(p_target,p_action,p_minutes); $$;
revoke all on function public.ha_community_status(),public.ha_community_members(text),public.ha_community_moderate(uuid,text,integer) from public,anon;
grant execute on function public.ha_community_status(),public.ha_community_members(text),public.ha_community_moderate(uuid,text,integer) to authenticated;

alter table public.ha_community_messages add column author_is_moderator boolean not null default false;
alter policy "Community: eligible members read" on public.ha_community_messages using ((select ha_community_private.can_read()));
alter policy "Community: eligible members write own messages" on public.ha_community_messages
  with check (author_id=(select auth.uid()) and (select ha_community_private.can_post()));
alter policy "Community: analyst moderates" on public.ha_community_messages using (ha_community_private.can_remove(author_id));

create or replace function public.ha_community_prepare_message()
returns trigger language plpgsql security invoker set search_path='' as $$
declare me uuid:=auth.uid(); name text;
begin
  if me is null then raise exception 'Community access required' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,76123));
  if not ha_community_private.can_post() then raise exception 'Community posting restricted' using errcode='42501'; end if;
  if exists(select 1 from public.ha_community_messages where author_id=me and created_at>clock_timestamp()-interval '2 seconds')
    or (select count(*) from public.ha_community_messages where author_id=me and created_at>clock_timestamp()-interval '1 minute')>=10 then
    raise exception 'Community message rate limit' using errcode='P0001';
  end if;
  select p.display_name into name from public.profiles p where p.id=me;
  name:=nullif(btrim(name),'');
  if name is null or position('@' in name)>0 then name:='Member '||left(me::text,6); end if;
  new.author_id:=me; new.author_name:=left(name,80); new.author_is_analyst:=public.ha_is_admin();
  new.author_is_moderator:=not new.author_is_analyst and ha_community_private.can_moderate();
  new.created_at:=clock_timestamp(); new.body:=btrim(new.body);
  return new;
end $$;
