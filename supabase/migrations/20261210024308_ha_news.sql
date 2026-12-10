-- Separates factual research/news from forward-looking paid Outlook.
create table public.ha_news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 180),
  category text not null check (category in ('daily','macro','market','breaking')),
  impact text not null default 'medium' check (impact in ('low','medium','high')),
  symbols text[] not null default '{}' check (cardinality(symbols) <= 12),
  summary text not null check (char_length(trim(summary)) between 1 and 500),
  body text not null check (char_length(trim(body)) between 1 and 20000),
  source_name text check (char_length(source_name) <= 120),
  source_url text check (char_length(source_url) <= 2048 and source_url ~ '^https://[^[:space:]]+$'),
  image_path text check (char_length(image_path) <= 300),
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not published or published_at is not null)
);
create index ha_news_published_idx on public.ha_news (published_at desc) where published;
alter table public.ha_news enable row level security;
revoke all on public.ha_news from anon, authenticated;
grant select, insert, update, delete on public.ha_news to authenticated;
grant all on public.ha_news to service_role;
create policy "News: signed-in readers see published" on public.ha_news
  for select to authenticated using (published and (select auth.uid()) is not null);
create policy "News: admin manages" on public.ha_news
  for all to authenticated using ((select public.ha_is_admin())) with check ((select public.ha_is_admin()));

-- Separate private media bucket: unlike premium course covers, all signed-in
-- readers can view media associated with published news. Drafts remain private.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ha-news', 'ha-news', false, 5242880, array['image/png','image/jpeg','image/webp']);
create policy "News media: admin reads" on storage.objects for select to authenticated
  using (bucket_id = 'ha-news' and (select public.ha_is_admin()));
create policy "News media: admin uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'ha-news' and (select public.ha_is_admin()));
create policy "News media: admin removes" on storage.objects for delete to authenticated
  using (bucket_id = 'ha-news' and (select public.ha_is_admin()));
create policy "News media: published articles" on storage.objects for select to authenticated
  using (bucket_id = 'ha-news' and (select auth.uid()) is not null and exists (
    select 1 from public.ha_news n where n.published and n.image_path = storage.objects.name
  ));
create index ha_news_image_path_idx on public.ha_news(image_path) where published;
