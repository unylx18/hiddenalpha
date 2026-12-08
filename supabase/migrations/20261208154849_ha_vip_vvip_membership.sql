-- Membership level is independent of the existing billing period and price.
-- Existing subscriptions keep their access and become VIP by default.
alter table public.subscriptions add column vvip_until timestamptz;
-- Admin-only grants, not a change to billing or the subscription end date.
create function ha_community_private.has_vvip()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1 from public.subscriptions s where s.user_id=auth.uid()
      and ((s.status='active' and s.current_period_end>now()) or (s.status='trialing' and s.trial_ends_at>now())) and s.vvip_until>now()
  );
$$;
revoke all on function ha_community_private.has_vvip() from public,anon,authenticated;
create or replace function ha_community_private.can_read()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (public.ha_is_admin() or
    (ha_community_private.has_vvip() and not exists
      (select 1 from ha_community_private.members where user_id=auth.uid() and kicked_until>now())));
$$;
create or replace function ha_community_private.status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid := auth.uid(); m ha_community_private.members%rowtype;
begin
  if me is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into m from ha_community_private.members where user_id=me;
  return jsonb_build_object(
    'role',case when public.ha_is_admin() then 'analyst' when coalesce(m.moderator,false) then 'moderator' else 'member' end,
    'membership',case when public.ha_is_admin() then 'admin' when ha_community_private.has_vvip() then 'vvip' when public.ha_has_access(me) then 'vip' else 'none' end,
    'can_read',ha_community_private.can_read(),'can_post',ha_community_private.can_post(),
    'can_moderate',ha_community_private.can_moderate(),
    'muted_until',case when m.muted_until>now() then m.muted_until else null end,
    'kicked_until',case when m.kicked_until>now() then m.kicked_until else null end);
end $$;

create function ha_community_private.membership_list(p_query text)
returns table(user_id uuid, display_name text, plan text, status text, paid_until timestamptz, vvip_until timestamptz, membership text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.ha_is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  return query select p.id,
    case when nullif(btrim(p.display_name),'') is null or position('@' in p.display_name)>0 then 'Member '||left(p.id::text,8) else left(p.display_name,80) end,
    s.plan,s.status,s.current_period_end,s.vvip_until,
    case when ((s.status='active' and s.current_period_end>now()) or (s.status='trialing' and s.trial_ends_at>now())) and s.vvip_until>now() then 'vvip'
    when (s.status='active' and s.current_period_end>now()) or (s.status='trialing' and s.trial_ends_at>now()) then 'vip' else 'none' end
  from public.profiles p join public.subscriptions s on s.user_id=p.id
  where not ha_community_private.is_analyst(p.id)
    and (coalesce(p_query,'')='' or coalesce(p.display_name,'') ilike '%'||left(p_query,80)||'%' or p.id::text ilike left(p_query,80)||'%')
  order by (s.vvip_until>now()) desc nulls last,p.display_name,p.id limit 100;
end $$;
create function ha_community_private.set_vvip(p_target uuid,p_days integer)
returns void language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; me uuid:=auth.uid();
begin
  if me is null or not public.ha_is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  if p_target is null or p_target=me or ha_community_private.is_analyst(p_target) then raise exception 'Protected account' using errcode='42501'; end if;
  if p_days is null or p_days not in (0,30,90,365) then raise exception 'Invalid duration'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target::text,76123));
  select * into s from public.subscriptions where user_id=p_target for update;
  if not found then raise exception 'Subscription not found'; end if;
  if p_days>0 and not coalesce((s.status='active' and s.current_period_end>now()) or (s.status='trialing' and s.trial_ends_at>now()),false) then
    raise exception 'Active VIP access required';
  end if;
  update public.subscriptions set vvip_until=case when p_days=0 then null else now()+make_interval(days=>p_days) end, updated_at=now() where user_id=p_target;
  insert into ha_community_private.audit(actor_id,target_id,action,duration_minutes)
    values(me,p_target,case when p_days=0 then 'vvip_revoke' else 'vvip_grant' end,case when p_days=0 then null else p_days*1440 end);
end $$;
revoke all on function ha_community_private.membership_list(text),ha_community_private.set_vvip(uuid,integer) from public,anon,authenticated;
grant execute on function ha_community_private.membership_list(text),ha_community_private.set_vvip(uuid,integer) to authenticated;
create function public.ha_membership_members(p_query text default '')
returns table(user_id uuid, display_name text, plan text, status text, paid_until timestamptz, vvip_until timestamptz, membership text)
language sql stable security invoker set search_path='' as $$ select * from ha_community_private.membership_list(p_query); $$;
create function public.ha_membership_set_vvip(p_target uuid,p_days integer)
returns void language sql security invoker set search_path='' as $$ select ha_community_private.set_vvip(p_target,p_days); $$;
revoke all on function public.ha_membership_members(text),public.ha_membership_set_vvip(uuid,integer) from public,anon;
grant execute on function public.ha_membership_members(text),public.ha_membership_set_vvip(uuid,integer) to authenticated;
-- Existing message RLS and moderation RPCs inherit the new gate via can_read().
