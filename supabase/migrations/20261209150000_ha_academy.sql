-- Hidden Alpha Academy: 12 modules, quiz per module (10 questions, pass 8/10),
-- badges at 1/3/6/9/12 modules, practical tasks reviewed by the admin, a
-- certificate after 12 modules and a reward after the approved capstone task.
-- Questions and answers are seeded separately (not in this public repository).

alter table public.ha_courses add column if not exists academy_module smallint unique check (academy_module between 1 and 12);
update public.ha_courses set academy_module = 1
  where academy_module is null and title ilike '01%support%resistance%'
    and not exists (select 1 from public.ha_courses where academy_module = 1);

-- Modules 1–6 are VIP, 7–12 VVIP.
create or replace function ha_private.academy_can(p_module integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.ha_is_admin()
      or (p_module between 1 and 6 and public.ha_has_access())
      or (p_module between 7 and 12 and public.ha_has_vvip());
$$;

create table if not exists ha_private.academy_questions (
  module smallint not null check (module between 1 and 12),
  idx smallint not null check (idx between 1 and 50),
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  answer smallint not null,
  explanation text not null,
  primary key (module, idx)
);
alter table ha_private.academy_questions enable row level security;

create table if not exists public.ha_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module smallint not null check (module between 1 and 12),
  score smallint not null,
  total smallint not null,
  passed boolean not null,
  answers smallint[] not null,
  created_at timestamptz not null default now()
);
create index if not exists ha_quiz_attempts_user_idx on public.ha_quiz_attempts (user_id, module, created_at desc);
alter table public.ha_quiz_attempts enable row level security;
create policy "Quiz attempts: own read" on public.ha_quiz_attempts for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.ha_academy_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module smallint not null check (module between 1 and 12),
  body text not null,
  file_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  unique (user_id, module)
);
create index if not exists ha_academy_submissions_status_idx on public.ha_academy_submissions (status, updated_at desc);
create index if not exists ha_academy_submissions_reviewer_idx on public.ha_academy_submissions (reviewed_by);
alter table public.ha_academy_submissions enable row level security;
create policy "Submissions: own or admin read" on public.ha_academy_submissions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ha_is_admin()));

create table if not exists public.ha_certificates (
  code text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null check (length(full_name) between 2 and 80),
  issued_at timestamptz not null default now(),
  reward_days integer,
  reward_at timestamptz
);
alter table public.ha_certificates enable row level security;
create policy "Certificates: own or admin read" on public.ha_certificates for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ha_is_admin()));

insert into ha_private.settings (key, value) values ('academy_reward_days', '7'), ('academy_reward_tier', 'vvip')
on conflict (key) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-submissions', 'academy-submissions', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy "academy-submissions: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-submissions' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "academy-submissions: owner or admin reads" on storage.objects for select to authenticated
  using (bucket_id = 'academy-submissions' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.ha_is_admin())));

-- Quiz without answers.
create or replace function public.ha_academy_quiz(p_module integer)
returns table(idx smallint, question text, options jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not ha_private.academy_can(p_module) then raise exception 'academy_locked' using errcode = '42501'; end if;
  return query select q.idx, q.question, q.options from ha_private.academy_questions q where q.module = p_module order by q.idx;
end $$;
revoke all on function public.ha_academy_quiz(integer) from public, anon;
grant execute on function public.ha_academy_quiz(integer) to authenticated;

-- Grade on the server. After a failed attempt wait 10 minutes; at most 15 attempts a day.
create or replace function public.ha_academy_submit_quiz(p_module integer, p_answers smallint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  last public.ha_quiz_attempts%rowtype;
  total integer;
  score integer := 0;
  results jsonb := '[]'::jsonb;
  q record;
  given smallint;
  pass boolean;
  passed_modules integer;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not ha_private.academy_can(p_module) then raise exception 'academy_locked' using errcode = '42501'; end if;
  select * into last from public.ha_quiz_attempts where user_id = me and module = p_module order by created_at desc limit 1;
  if found and not last.passed and last.created_at > now() - interval '10 minutes' then
    raise exception 'academy_cooldown:%', ceil(extract(epoch from (last.created_at + interval '10 minutes' - now())) / 60) using errcode = '22023';
  end if;
  if (select count(*) from public.ha_quiz_attempts where user_id = me and created_at > now() - interval '24 hours') >= 15 then
    raise exception 'academy_daily_limit' using errcode = '54000';
  end if;
  select count(*) into total from ha_private.academy_questions where module = p_module;
  if total = 0 then raise exception 'academy_no_quiz' using errcode = '22023'; end if;
  if coalesce(array_length(p_answers, 1), 0) <> total then raise exception 'academy_incomplete' using errcode = '22023'; end if;

  for q in select * from ha_private.academy_questions where module = p_module order by idx loop
    given := p_answers[q.idx];
    if given = q.answer then score := score + 1; end if;
    results := results || jsonb_build_object('idx', q.idx, 'given', given, 'answer', q.answer, 'correct', given = q.answer, 'explanation', q.explanation);
  end loop;
  pass := score * 10 >= total * 8;
  insert into public.ha_quiz_attempts (user_id, module, score, total, passed, answers) values (me, p_module, score, total, pass, p_answers);
  select count(distinct module) into passed_modules from public.ha_quiz_attempts where user_id = me and passed;
  return jsonb_build_object('score', score, 'total', total, 'passed', pass, 'results', results, 'passed_modules', passed_modules);
end $$;
revoke all on function public.ha_academy_submit_quiz(integer, smallint[]) from public, anon;
grant execute on function public.ha_academy_submit_quiz(integer, smallint[]) to authenticated;

-- Everything the Academy page needs for the signed-in user.
create or replace function public.ha_academy_progress()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'modules', coalesce((select jsonb_agg(jsonb_build_object('module', m, 'best', best, 'passed', passed, 'attempts', attempts, 'last_at', last_at,
                          'last_passed', last_passed, 'task', task, 'feedback', feedback) order by m)
      from (select g.m,
                   (select max(a.score) from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.module = g.m) best,
                   coalesce((select bool_or(a.passed) from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.module = g.m), false) passed,
                   (select count(*) from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.module = g.m) attempts,
                   (select max(a.created_at) from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.module = g.m) last_at,
                   (select a.passed from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.module = g.m order by a.created_at desc limit 1) last_passed,
                   (select s.status from public.ha_academy_submissions s where s.user_id = auth.uid() and s.module = g.m) task,
                   (select s.feedback from public.ha_academy_submissions s where s.user_id = auth.uid() and s.module = g.m) feedback
            from generate_series(1, 12) g(m)) x), '[]'::jsonb),
    'passed_count', (select count(distinct a.module) from public.ha_quiz_attempts a where a.user_id = auth.uid() and a.passed),
    'certificate', (select jsonb_build_object('code', c.code, 'full_name', c.full_name, 'issued_at', c.issued_at, 'reward_days', c.reward_days, 'reward_at', c.reward_at)
                    from public.ha_certificates c where c.user_id = auth.uid()),
    'reward_days', (select value::integer from ha_private.settings where key = 'academy_reward_days'),
    'reward_tier', (select value from ha_private.settings where key = 'academy_reward_tier'),
    'graduates', (select count(*) from public.ha_certificates))
  where auth.uid() is not null;
$$;
revoke all on function public.ha_academy_progress() from public, anon;
grant execute on function public.ha_academy_progress() to authenticated;

-- Practical task (one per module; resubmitting resets it to pending).
create or replace function public.ha_academy_submit_task(p_module integer, p_body text, p_file_path text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not ha_private.academy_can(p_module) then raise exception 'academy_locked' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_body, ''))) < 40 then raise exception 'academy_task_short' using errcode = '22023'; end if;
  if p_file_path is not null and split_part(p_file_path, '/', 1) <> me::text then raise exception 'Invalid file path' using errcode = '42501'; end if;
  insert into public.ha_academy_submissions (user_id, module, body, file_path)
  values (me, p_module, left(btrim(p_body), 6000), nullif(btrim(p_file_path), ''))
  on conflict (user_id, module) do update set body = excluded.body,
    file_path = coalesce(excluded.file_path, public.ha_academy_submissions.file_path),
    status = case when public.ha_academy_submissions.status = 'approved' then 'approved' else 'pending' end,
    updated_at = now();
  return 'submitted';
end $$;
revoke all on function public.ha_academy_submit_task(integer, text, text) from public, anon;
grant execute on function public.ha_academy_submit_task(integer, text, text) to authenticated;

-- Certificate after all 12 modules are passed.
create or replace function public.ha_academy_claim_certificate(p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select code into c from public.ha_certificates where user_id = me;
  if found then return c; end if;
  if (select count(distinct module) from public.ha_quiz_attempts where user_id = me and passed) < 12 then
    raise exception 'academy_not_complete' using errcode = '22023';
  end if;
  if length(n) < 2 or length(n) > 80 then raise exception 'academy_bad_name' using errcode = '22023'; end if;
  c := 'HA-ACAD-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
  insert into public.ha_certificates (code, user_id, full_name) values (c, me, n);
  return c;
end $$;
revoke all on function public.ha_academy_claim_certificate(text) from public, anon;
grant execute on function public.ha_academy_claim_certificate(text) to authenticated;

-- Public check of a certificate code (name and date only).
create or replace function public.ha_verify_certificate(p_code text)
returns table(code text, full_name text, issued_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.code, c.full_name, c.issued_at from public.ha_certificates c where c.code = upper(btrim(coalesce(p_code, '')));
$$;
grant execute on function public.ha_verify_certificate(text) to anon, authenticated;

-- Admin review.
create or replace function public.ha_admin_academy_submissions(p_status text default null)
returns table(id uuid, user_id uuid, email text, module smallint, body text, file_path text, status text, feedback text,
              updated_at timestamptz, passed_modules bigint, certificate text, reward_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return query
  select s.id, s.user_id, u.email::text, s.module, s.body, s.file_path, s.status, s.feedback, s.updated_at,
         (select count(distinct a.module) from public.ha_quiz_attempts a where a.user_id = s.user_id and a.passed),
         c.code, c.reward_at
  from public.ha_academy_submissions s join auth.users u on u.id = s.user_id
  left join public.ha_certificates c on c.user_id = s.user_id
  where p_status is null or s.status = p_status
  order by (s.status = 'pending') desc, s.updated_at desc limit 200;
end $$;
revoke all on function public.ha_admin_academy_submissions(text) from public, anon;
grant execute on function public.ha_admin_academy_submissions(text) to authenticated;

-- Approving the module-12 capstone of a certified graduate grants the reward once
-- (academy_reward_days of academy_reward_tier access, on top of what is left).
create or replace function public.ha_admin_review_submission(p_id uuid, p_approve boolean, p_feedback text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  s public.ha_academy_submissions%rowtype;
  cert public.ha_certificates%rowtype;
  days integer := coalesce((select value::integer from ha_private.settings where key = 'academy_reward_days'), 0);
  tier text := coalesce((select value from ha_private.settings where key = 'academy_reward_tier'), 'vvip');
  span interval;
begin
  if me is null or not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  select * into s from public.ha_academy_submissions where id = p_id for update;
  if not found then return 'not_found'; end if;
  update public.ha_academy_submissions set status = case when p_approve then 'approved' else 'rejected' end,
    feedback = left(nullif(btrim(p_feedback), ''), 1000), reviewed_at = now(), reviewed_by = me, updated_at = now()
  where id = p_id;
  if not p_approve then return 'rejected'; end if;
  if s.module <> 12 or days <= 0 then return 'approved'; end if;
  select * into cert from public.ha_certificates where user_id = s.user_id for update;
  if not found then return 'approved_no_certificate'; end if;
  if cert.reward_at is not null then return 'approved'; end if;
  span := make_interval(days => days);
  insert into public.subscriptions (user_id, plan, status, current_period_end, vvip_until, updated_at)
  values (s.user_id, 'monthly', 'active', now() + span, case when tier = 'vvip' then now() + span end, now())
  on conflict (user_id) do update set
    plan = case when public.subscriptions.plan in ('lifetime', 'yearly', 'monthly') then public.subscriptions.plan else 'monthly' end,
    status = 'active',
    current_period_end = case when public.subscriptions.plan = 'lifetime' then public.subscriptions.current_period_end
      else greatest(now(), coalesce(case when public.subscriptions.status = 'active' then public.subscriptions.current_period_end end, now())) + span end,
    vvip_until = case when tier = 'vvip' then greatest(now(), coalesce(public.subscriptions.vvip_until, now())) + span else public.subscriptions.vvip_until end,
    updated_at = now();
  update public.ha_certificates set reward_days = days, reward_at = now() where user_id = s.user_id;
  return 'approved_rewarded';
end $$;
revoke all on function public.ha_admin_review_submission(uuid, boolean, text) from public, anon;
grant execute on function public.ha_admin_review_submission(uuid, boolean, text) to authenticated;

create or replace function public.ha_admin_academy_settings(p_reward_days integer, p_reward_tier text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  if p_reward_days < 0 or p_reward_days > 365 or p_reward_tier not in ('vip', 'vvip') then raise exception 'Invalid' using errcode = '22023'; end if;
  insert into ha_private.settings (key, value) values ('academy_reward_days', p_reward_days::text), ('academy_reward_tier', p_reward_tier)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.ha_admin_academy_settings(integer, text) from public, anon;
grant execute on function public.ha_admin_academy_settings(integer, text) to authenticated;
