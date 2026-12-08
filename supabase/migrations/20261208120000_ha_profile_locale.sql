-- Language preference on the signed-in profile.
-- Apply manually. This project does not run migrations automatically.
-- Until this file is applied, the app still stores the choice in the ha_locale
-- cookie and in localStorage (hiddenalpha:locale). The profile update fails
-- quietly and the Account page says the choice is saved on this device only.

alter table public.profiles
  add column if not exists locale text;

update public.profiles set locale = 'id' where locale is null;

alter table public.profiles
  alter column locale set default 'id';

alter table public.profiles
  alter column locale set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_locale_check'
  ) then
    alter table public.profiles
      add constraint profiles_locale_check check (locale in ('id', 'en'));
  end if;
end $$;

grant update (locale) on public.profiles to authenticated;
