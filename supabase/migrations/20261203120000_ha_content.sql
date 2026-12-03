-- Content features: Private Analyst chat, Course library and Outlook posts.
-- Customers with an active trial or plan (ha_has_access) can read; the analyst (ha_is_admin)
-- writes. Files live in one private Storage bucket, served through short-lived signed URLs.

-- ---------- Private Analyst ----------
create table if not exists public.ha_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade, -- the customer whose thread this is
  sender text not null check (sender in ('user', 'analyst')),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists ha_chat_messages_thread_idx on public.ha_chat_messages (user_id, created_at desc);
alter table public.ha_chat_messages enable row level security;
drop policy if exists "Chat: read own thread or analyst" on public.ha_chat_messages;
create policy "Chat: read own thread or analyst" on public.ha_chat_messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ha_is_admin()));
drop policy if exists "Chat: customer writes own thread" on public.ha_chat_messages;
create policy "Chat: customer writes own thread" on public.ha_chat_messages for insert to authenticated
  with check (sender = 'user' and user_id = (select auth.uid()) and (select public.ha_has_access(auth.uid())));
drop policy if exists "Chat: analyst replies" on public.ha_chat_messages;
create policy "Chat: analyst replies" on public.ha_chat_messages for insert to authenticated
  with check (sender = 'analyst' and (select public.ha_is_admin()));
grant select, insert on public.ha_chat_messages to authenticated;

/** Marks the other side's messages in a thread as read. Customers pass nothing; the analyst passes the thread. */
create or replace function public.ha_chat_mark_read(p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then
    update public.ha_chat_messages set read_at = now()
      where user_id = auth.uid() and sender = 'analyst' and read_at is null;
  elsif public.ha_is_admin() then
    update public.ha_chat_messages set read_at = now()
      where user_id = p_user and sender = 'user' and read_at is null;
  else
    raise exception 'not allowed';
  end if;
end $$;
revoke all on function public.ha_chat_mark_read(uuid) from public, anon;
grant execute on function public.ha_chat_mark_read(uuid) to authenticated;

/** Analyst inbox: one row per customer thread, newest first. */
create or replace function public.ha_chat_inbox()
returns table (user_id uuid, email text, display_name text, last_body text, last_sender text, last_at timestamptz, unread bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'admin only'; end if;
  return query
    select m.user_id, u.email::text, p.display_name,
      (array_agg(m.body order by m.created_at desc))[1],
      (array_agg(m.sender order by m.created_at desc))[1],
      max(m.created_at),
      count(*) filter (where m.sender = 'user' and m.read_at is null)
    from public.ha_chat_messages m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    group by m.user_id, u.email, p.display_name
    order by max(m.created_at) desc;
end $$;
revoke all on function public.ha_chat_inbox() from public, anon;
grant execute on function public.ha_chat_inbox() to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.ha_chat_messages;
exception when duplicate_object then null; end $$;

-- ---------- Course ----------
create table if not exists public.ha_courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  description text check (char_length(description) <= 1000),
  level text not null default 'pemula' check (level in ('pemula', 'menengah', 'lanjutan')),
  sort integer not null default 100,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.ha_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.ha_courses (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  kind text not null check (kind in ('pdf', 'slides', 'video', 'text')),
  file_path text,          -- object in the ha-content bucket (pdf / pptx)
  video_url text check (video_url is null or video_url ~ '^https://'),
  body text check (char_length(body) <= 20000),
  minutes integer check (minutes is null or minutes between 1 and 600),
  sort integer not null default 100,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ha_lessons_course_idx on public.ha_lessons (course_id, sort);
create table if not exists public.ha_lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.ha_lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
alter table public.ha_courses enable row level security;
alter table public.ha_lessons enable row level security;
alter table public.ha_lesson_progress enable row level security;
drop policy if exists "Courses: subscribers read published" on public.ha_courses;
create policy "Courses: subscribers read published" on public.ha_courses for select to authenticated
  using ((published and (select public.ha_has_access(auth.uid()))) or (select public.ha_is_admin()));
drop policy if exists "Courses: analyst manages" on public.ha_courses;
create policy "Courses: analyst manages" on public.ha_courses for all to authenticated
  using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));
drop policy if exists "Lessons: subscribers read published" on public.ha_lessons;
create policy "Lessons: subscribers read published" on public.ha_lessons for select to authenticated
  using ((published and (select public.ha_has_access(auth.uid()))
          and exists (select 1 from public.ha_courses c where c.id = course_id and c.published))
         or (select public.ha_is_admin()));
drop policy if exists "Lessons: analyst manages" on public.ha_lessons;
create policy "Lessons: analyst manages" on public.ha_lessons for all to authenticated
  using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));
drop policy if exists "Own lesson progress" on public.ha_lesson_progress;
create policy "Own lesson progress" on public.ha_lesson_progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.ha_courses, public.ha_lessons to authenticated;
grant select, insert, delete on public.ha_lesson_progress to authenticated;

-- ---------- Outlook ----------
create table if not exists public.ha_outlooks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  bias text not null default 'netral' check (bias in ('bullish', 'bearish', 'netral')),
  horizon text not null default 'mingguan' check (horizon in ('harian', 'mingguan', 'bulanan')),
  symbols text[] not null default '{}',
  summary text check (char_length(summary) <= 400),
  body text not null check (char_length(body) between 1 and 30000),
  image_path text,
  published boolean not null default true,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ha_outlooks_published_idx on public.ha_outlooks (published_at desc);
alter table public.ha_outlooks enable row level security;
drop policy if exists "Outlook: subscribers read published" on public.ha_outlooks;
create policy "Outlook: subscribers read published" on public.ha_outlooks for select to authenticated
  using ((published and (select public.ha_has_access(auth.uid()))) or (select public.ha_is_admin()));
drop policy if exists "Outlook: analyst manages" on public.ha_outlooks;
create policy "Outlook: analyst manages" on public.ha_outlooks for all to authenticated
  using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));
grant select, insert, update, delete on public.ha_outlooks to authenticated;

-- ---------- Files ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ha-content', 'ha-content', false, 104857600, array[
  'application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types, public = false;

drop policy if exists "ha-content: subscribers read" on storage.objects;
create policy "ha-content: subscribers read" on storage.objects for select to authenticated
  using (bucket_id = 'ha-content' and ((select public.ha_has_access(auth.uid())) or (select public.ha_is_admin())));
drop policy if exists "ha-content: analyst writes" on storage.objects;
create policy "ha-content: analyst writes" on storage.objects for insert to authenticated
  with check (bucket_id = 'ha-content' and (select public.ha_is_admin()));
drop policy if exists "ha-content: analyst updates" on storage.objects;
create policy "ha-content: analyst updates" on storage.objects for update to authenticated
  using (bucket_id = 'ha-content' and (select public.ha_is_admin()));
drop policy if exists "ha-content: analyst deletes" on storage.objects;
create policy "ha-content: analyst deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'ha-content' and (select public.ha_is_admin()));
