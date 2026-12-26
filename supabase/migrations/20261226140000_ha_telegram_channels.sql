-- Private Telegram channels: one for VIP, one for VVIP. Members may only react; the bot posts.
-- ha_private.settings: telegram_mode ('dm' until the owner switches to 'channel'),
-- telegram_channel_<tier> (chat id) and telegram_invite_<tier> (join-request link).
create table if not exists ha_private.telegram_channel_members (
  chat_id bigint not null,
  tier text not null check (tier in ('vip', 'vvip')),
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (chat_id, tier)
);
alter table ha_private.telegram_channel_members enable row level security;
revoke all on ha_private.telegram_channel_members from public, anon, authenticated;

create or replace function public.ha_telegram_config()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', 'dm') || coalesce(jsonb_object_agg(replace(key, 'telegram_', ''), value), '{}'::jsonb)
  from ha_private.settings
  where key in ('telegram_mode', 'telegram_channel_vip', 'telegram_channel_vvip', 'telegram_invite_vip', 'telegram_invite_vvip');
$$;

create or replace function public.ha_telegram_set_channel(p_tier text, p_chat bigint, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_tier not in ('vip', 'vvip') then raise exception 'unknown tier'; end if;
  delete from ha_private.settings where key in ('telegram_channel_' || p_tier, 'telegram_invite_' || p_tier);
  insert into ha_private.settings (key, value) values ('telegram_channel_' || p_tier, p_chat::text), ('telegram_invite_' || p_tier, p_link);
end $$;

create or replace function public.ha_telegram_channel_mark(p_chat bigint, p_tier text, p_event text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event = 'removed' then
    delete from ha_private.telegram_channel_members where chat_id = p_chat and tier = p_tier;
  else
    insert into ha_private.telegram_channel_members (chat_id, tier, joined_at)
    values (p_chat, p_tier, case when p_event = 'joined' then now() end)
    on conflict (chat_id, tier) do update set joined_at = coalesce(excluded.joined_at, ha_private.telegram_channel_members.joined_at);
  end if;
end $$;

/** What the hourly job has to do: who needs an invitation, and who no longer has the plan for a channel. */
create or replace function public.ha_telegram_channel_plan()
returns table (chat_id bigint, tier text, action text) language sql stable security definer set search_path = '' as $$
  with plan as (
    select l.chat_id, case when public.ha_has_vvip(l.user_id) then 'vvip' when public.ha_has_access(l.user_id) then 'vip' end as tier
    from public.telegram_links l
  ), member as (select * from ha_private.telegram_channel_members)
  select p.chat_id, p.tier, 'invite' from plan p
  where p.tier is not null and not exists (select 1 from member m where m.chat_id = p.chat_id and m.tier = p.tier)
  union all
  select m.chat_id, m.tier, 'remove' from member m left join plan p on p.chat_id = m.chat_id
  where m.chat_id not in (select a.chat_id from public.ha_admin_telegram_chats() a)
    and (p.tier is null
      or (m.tier = 'vvip' and p.tier <> 'vvip')
      or (m.tier = 'vip' and p.tier = 'vvip' and exists (select 1 from member v where v.chat_id = m.chat_id and v.tier = 'vvip' and v.joined_at is not null)));
$$;

revoke all on function public.ha_telegram_config() from public, anon, authenticated;
revoke all on function public.ha_telegram_set_channel(text, bigint, text) from public, anon, authenticated;
revoke all on function public.ha_telegram_channel_mark(bigint, text, text) from public, anon, authenticated;
revoke all on function public.ha_telegram_channel_plan() from public, anon, authenticated;
grant execute on function public.ha_telegram_config() to service_role;
grant execute on function public.ha_telegram_set_channel(text, bigint, text) to service_role;
grant execute on function public.ha_telegram_channel_mark(bigint, text, text) to service_role;
grant execute on function public.ha_telegram_channel_plan() to service_role;
