-- Telegram alerts, referrals, trial-abuse limits, self-service account
-- deletion and a public per-signal track record.

-- 1. Payment records outlive the account (tax/accounting), without the user link.
alter table public.payments alter column user_id drop not null;
alter table public.payments drop constraint payments_user_id_fkey;
alter table public.payments add constraint payments_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- 2. One free trial per real mailbox. Only a SHA-256 of the normalized email is
-- kept, so the table holds no readable personal data.
create or replace function ha_private.email_key(p_email text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(
    case when d in ('gmail.com', 'googlemail.com')
      then replace(split_part(l, '+', 1), '.', '') || '@gmail.com'
      else split_part(l, '+', 1) || '@' || d end, 'UTF8')), 'hex')
  from (select lower(split_part(coalesce(p_email, ''), '@', 1)) as l,
               lower(split_part(coalesce(p_email, ''), '@', 2)) as d) x;
$$;

create table if not exists ha_private.trial_claims (
  email_key text primary key,
  claimed_at timestamptz not null default now()
);
create table if not exists ha_private.disposable_domains (domain text primary key);
insert into ha_private.disposable_domains (domain) values
  ('mailinator.com'), ('guerrillamail.com'), ('guerrillamail.net'), ('sharklasers.com'), ('grr.la'),
  ('10minutemail.com'), ('10minutemail.net'), ('tempmail.com'), ('temp-mail.org'), ('temp-mail.io'),
  ('tempmailo.com'), ('tempr.email'), ('throwawaymail.com'), ('yopmail.com'), ('yopmail.net'),
  ('getnada.com'), ('nada.email'), ('dispostable.com'), ('maildrop.cc'), ('mintemail.com'),
  ('trashmail.com'), ('trashmail.de'), ('fakeinbox.com'), ('emailondeck.com'), ('mohmal.com'),
  ('mailnesia.com'), ('spamgourmet.com'), ('moakt.com'), ('tmail.ws'), ('tmpmail.org'),
  ('tmpmail.net'), ('burnermail.io'), ('mail.tm'), ('mail.gw'), ('inboxkitten.com'),
  ('emailfake.com'), ('generator.email'), ('luxusmail.org'), ('dropmail.me'), ('minuteinbox.com')
on conflict do nothing;

-- 3. Referrals: every profile gets a code; a referred user gets 7 extra trial
-- days, and the referrer gets 30 days when that user makes their first payment.
alter table public.profiles add column if not exists referral_code text unique;
alter table public.profiles add column if not exists referred_by uuid references auth.users(id) on delete set null;

create or replace function ha_private.new_referral_code()
returns text language plpgsql volatile set search_path = '' as $$
declare c text;
begin
  loop
    c := substr(translate(upper(encode(extensions.gen_random_bytes(8), 'base64')), '+/=0O1I', ''), 1, 7);
    exit when length(c) = 7 and not exists (select 1 from public.profiles where referral_code = c);
  end loop;
  return c;
end;
$$;
update public.profiles set referral_code = ha_private.new_referral_code() where referral_code is null;

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users(id) on delete cascade,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);
alter table public.referrals enable row level security;
create policy "Referrers see their referrals" on public.referrals for select to authenticated
  using (referrer_id = (select auth.uid()));
revoke insert, update, delete on public.referrals from anon, authenticated;

-- New account => profile, referral code, and a 7-day trial unless the mailbox
-- already had one or uses a throwaway domain.
create or replace function public.ha_handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k text := ha_private.email_key(new.email);
  eligible boolean := true;
begin
  if exists (select 1 from ha_private.disposable_domains d where d.domain = lower(split_part(new.email, '@', 2))) then
    eligible := false;
  elsif exists (select 1 from ha_private.trial_claims c where c.email_key = k) then
    eligible := false;
  else
    insert into ha_private.trial_claims (email_key) values (k) on conflict do nothing;
  end if;

  insert into public.profiles (id, email, display_name, referral_code)
  values (new.id, new.email,
          nullif(left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', ''), 80), ''),
          ha_private.new_referral_code())
  on conflict (id) do nothing;
  insert into public.subscriptions (user_id, plan, status, trial_ends_at)
  values (new.id, 'trial', 'trialing', case when eligible then now() + interval '7 days' else now() end)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Called once by a new user (from onboarding) with the code they arrived with.
create or replace function public.ha_claim_referral(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ref uuid;
  sub public.subscriptions%rowtype;
begin
  if me is null then return 'not_signed_in'; end if;
  select id into ref from public.profiles where referral_code = upper(trim(p_code));
  if ref is null then return 'unknown_code'; end if;
  if ref = me then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = me) then return 'already_claimed'; end if;
  select * into sub from public.subscriptions where user_id = me for update;
  if not found or sub.status <> 'trialing' or sub.trial_ends_at <= now()
     or (select created_at from auth.users where id = me) < now() - interval '7 days' then
    return 'not_eligible';
  end if;
  insert into public.referrals (referred_id, referrer_id) values (me, ref);
  update public.profiles set referred_by = ref where id = me;
  update public.subscriptions set trial_ends_at = trial_ends_at + interval '7 days', updated_at = now() where user_id = me;
  return 'claimed';
end;
$$;
revoke execute on function public.ha_claim_referral(text) from public, anon;
grant execute on function public.ha_claim_referral(text) to authenticated;

-- Payment application now also rewards the referrer on the first paid invoice.
create or replace function public.ha_apply_paid_invoice(p_external_id text, p_invoice_id text, p_amount integer, p_paid_at timestamptz, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments%rowtype;
  base timestamptz;
  span interval;
  r public.referrals%rowtype;
begin
  select * into pay from public.payments where external_id = p_external_id for update;
  if not found then return 'unknown_payment'; end if;
  if pay.status = 'PAID' then return 'already_applied'; end if;
  if pay.amount <> p_amount then return 'amount_mismatch'; end if;
  if pay.user_id is null then return 'account_deleted'; end if;

  update public.payments set status = 'PAID', xendit_invoice_id = coalesce(p_invoice_id, xendit_invoice_id),
    paid_at = coalesce(p_paid_at, now()), payment_method = p_method where id = pay.id;

  span := case pay.plan when 'yearly' then interval '1 year' else interval '1 month' end;
  select greatest(now(), coalesce(s.current_period_end, now()), coalesce(s.trial_ends_at, now())) into base
    from public.subscriptions s where s.user_id = pay.user_id;
  insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (pay.user_id, pay.plan, 'active', coalesce(base, now()) + span, now())
  on conflict (user_id) do update set
    plan = case when public.subscriptions.plan = 'lifetime' then 'lifetime' else excluded.plan end,
    status = 'active', current_period_end = excluded.current_period_end, updated_at = now();

  select * into r from public.referrals where referred_id = pay.user_id and rewarded_at is null for update;
  if found then
    update public.subscriptions s set
      current_period_end = greatest(now(), coalesce(s.current_period_end, now()), coalesce(s.trial_ends_at, now())) + interval '30 days',
      plan = case when s.plan in ('trial', 'lifetime') then (case when s.plan = 'trial' then 'monthly' else 'lifetime' end) else s.plan end,
      status = 'active', updated_at = now()
    where s.user_id = r.referrer_id;
    update public.referrals set rewarded_at = now() where referred_id = r.referred_id;
  end if;
  return 'applied';
end;
$$;
revoke execute on function public.ha_apply_paid_invoice(text, text, integer, timestamptz, text) from public, anon, authenticated;
grant execute on function public.ha_apply_paid_invoice(text, text, integer, timestamptz, text) to service_role;

-- 4. Self-service account deletion (UU PDP right to erasure). Profile,
-- subscription, Telegram link and referrals cascade; payments keep amounts only.
create or replace function public.ha_delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.ha_delete_my_account() from public, anon;
grant execute on function public.ha_delete_my_account() to authenticated;

-- 5. Telegram alerts.
create table if not exists public.telegram_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique,
  username text,
  linked_at timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
create policy "Own Telegram link is readable" on public.telegram_links for select to authenticated using (user_id = (select auth.uid()));
create policy "Own Telegram link can be removed" on public.telegram_links for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.telegram_links from anon, authenticated;
grant delete on public.telegram_links to authenticated;

create table if not exists ha_private.telegram_link_codes (
  code text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);

create or replace function public.ha_telegram_link_code()
returns text language plpgsql security definer set search_path = '' as $$
declare c text := encode(extensions.gen_random_bytes(12), 'hex');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from ha_private.telegram_link_codes where user_id = auth.uid() or expires_at < now();
  insert into ha_private.telegram_link_codes (code, user_id) values (c, auth.uid());
  return c;
end;
$$;
revoke execute on function public.ha_telegram_link_code() from public, anon;
grant execute on function public.ha_telegram_link_code() to authenticated;

-- Used by the telegram-bot Edge Function (service role only).
create or replace function public.ha_telegram_redeem(p_code text, p_chat_id bigint, p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  delete from ha_private.telegram_link_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then return 'invalid'; end if;
  delete from public.telegram_links where chat_id = p_chat_id and user_id <> uid;
  insert into public.telegram_links (user_id, chat_id, username) values (uid, p_chat_id, p_username)
  on conflict (user_id) do update set chat_id = excluded.chat_id, username = excluded.username, linked_at = now();
  return 'linked';
end;
$$;
create or replace function public.ha_telegram_unlink_chat(p_chat_id bigint)
returns void language sql security definer set search_path = '' as $$
  delete from public.telegram_links where chat_id = p_chat_id;
$$;
create or replace function public.ha_telegram_recipients()
returns table (chat_id bigint) language sql stable security definer set search_path = '' as $$
  select t.chat_id from public.telegram_links t where public.ha_has_access(t.user_id);
$$;
revoke execute on function public.ha_telegram_redeem(text, bigint, text) from public, anon, authenticated;
revoke execute on function public.ha_telegram_unlink_chat(bigint) from public, anon, authenticated;
revoke execute on function public.ha_telegram_recipients() from public, anon, authenticated;
grant execute on function public.ha_telegram_redeem(text, bigint, text) to service_role;
grant execute on function public.ha_telegram_unlink_chat(bigint) to service_role;
grant execute on function public.ha_telegram_recipients() to service_role;

-- New live signals and their results are pushed to the bot. The scanner must
-- never fail because of alerts, so every error is swallowed here.
create or replace function ha_private.notify_telegram()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text := (select value from ha_private.settings where key = 'telegram_url');
begin
  if url is null or new.source is distinct from 'live' then return new; end if;
  if tg_op = 'INSERT' or (old.status is distinct from new.status and new.status in ('WIN', 'LOSS', 'TIMEOUT')) then
    begin
      perform net.http_post(
        url := url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select value from ha_private.settings where key = 'cron_secret')),
        body := jsonb_build_object('type', case when tg_op = 'INSERT' then 'new' else 'closed' end, 'id', new.id),
        timeout_milliseconds := 10000);
    exception when others then null;
    end;
  end if;
  return new;
end;
$$;
drop trigger if exists ha_signals_telegram on public.ha_signals;
create trigger ha_signals_telegram after insert or update of status on public.ha_signals
  for each row execute function ha_private.notify_telegram();

-- 6. Public per-signal track record (closed live signals only; open ones stay paid).
create or replace function public.ha_public_closed_signals(p_limit integer default 200)
returns table (id uuid, symbol text, timeframe text, side text, entry numeric, stop numeric,
               take_profit numeric, take_profit_2 numeric, leverage integer, status text,
               signal_at timestamptz, closed_at timestamptz, exit_price numeric, result_r numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.symbol, s.timeframe, s.side, s.entry, s.stop, s.take_profit, s.take_profit_2, s.leverage,
         s.status, s.signal_at, s.closed_at, s.exit_price, s.result_r
  from public.ha_signals s
  where s.source = 'live' and s.status in ('WIN', 'LOSS', 'TIMEOUT')
  order by s.closed_at desc nulls last
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
grant execute on function public.ha_public_closed_signals(integer) to anon, authenticated;


-- 7. Premium codes (bulanan / tahunan / permanen) the owner can generate.
alter table public.subscriptions drop constraint subscriptions_plan_check;
alter table public.subscriptions add constraint subscriptions_plan_check
  check (plan in ('trial', 'monthly', 'yearly', 'lifetime'));

-- Admins are listed by verified email; add one in the SQL editor with
--   insert into ha_private.admin_emails (email) values ('you@example.com');
create table if not exists ha_private.admin_emails (email text primary key check (email = lower(email)));

create table if not exists ha_private.promo_codes (
  code text primary key,
  kind text not null check (kind in ('monthly', 'yearly', 'lifetime')),
  max_uses integer not null default 1 check (max_uses > 0),
  uses integer not null default 0,
  expires_at timestamptz,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists ha_private.promo_redemptions (
  code text not null references ha_private.promo_codes(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code, user_id)
);

create or replace function public.ha_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join ha_private.admin_emails a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;
revoke execute on function public.ha_is_admin() from public, anon;
grant execute on function public.ha_is_admin() to authenticated;

-- Admin only: returns the new codes, e.g. HA-7KQ2-M9XP-4TRW.
create or replace function public.ha_create_promo_codes(p_kind text, p_count integer default 1,
  p_max_uses integer default 1, p_expires_days integer default null, p_note text default null)
returns table (code text, kind text, max_uses integer, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  i integer;
  c text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
begin
  if not public.ha_is_admin() and auth.uid() is not null then raise exception 'admin only'; end if;
  if p_kind not in ('monthly', 'yearly', 'lifetime') then raise exception 'kind must be monthly, yearly or lifetime'; end if;
  if p_count < 1 or p_count > 200 then raise exception 'count must be 1-200'; end if;
  for i in 1..p_count loop
    loop
      raw := extensions.gen_random_bytes(12);
      c := 'HA-';
      for j in 0..11 loop
        c := c || substr(alphabet, (get_byte(raw, j) % 32) + 1, 1);
        if j in (3, 7) then c := c || '-'; end if;
      end loop;
      exit when not exists (select 1 from ha_private.promo_codes p where p.code = c);
    end loop;
    insert into ha_private.promo_codes (code, kind, max_uses, expires_at, note, created_by)
    values (c, p_kind, greatest(p_max_uses, 1),
            case when p_expires_days is null then null else now() + make_interval(days => p_expires_days) end,
            nullif(left(p_note, 200), ''), auth.uid());
    code := c; kind := p_kind; max_uses := greatest(p_max_uses, 1);
    expires_at := case when p_expires_days is null then null else now() + make_interval(days => p_expires_days) end;
    return next;
  end loop;
end;
$$;
-- auth.uid() is null only for the SQL editor / service role, which are trusted.
revoke execute on function public.ha_create_promo_codes(text, integer, integer, integer, text) from public, anon;
grant execute on function public.ha_create_promo_codes(text, integer, integer, integer, text) to authenticated, service_role;

create or replace function public.ha_list_promo_codes()
returns table (code text, kind text, max_uses integer, uses integer, expires_at timestamptz, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ha_is_admin() then raise exception 'admin only'; end if;
  return query select p.code, p.kind, p.max_uses, p.uses, p.expires_at, p.note, p.created_at
    from ha_private.promo_codes p order by p.created_at desc limit 300;
end;
$$;
revoke execute on function public.ha_list_promo_codes() from public, anon;
grant execute on function public.ha_list_promo_codes() to authenticated;

-- Any signed-in user. Monthly/yearly codes stack on top of remaining time;
-- lifetime gives permanent access.
create or replace function public.ha_redeem_code(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pc ha_private.promo_codes%rowtype;
  base timestamptz;
  normalized text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me is null then return 'not_signed_in'; end if;
  if length(normalized) <> 14 or left(normalized, 2) <> 'HA' then return 'invalid'; end if;
  normalized := 'HA-' || substr(normalized, 3, 4) || '-' || substr(normalized, 7, 4) || '-' || substr(normalized, 11, 4);
  select * into pc from ha_private.promo_codes where code = normalized for update;
  if not found then return 'invalid'; end if;
  if pc.expires_at is not null and pc.expires_at < now() then return 'expired'; end if;
  if pc.uses >= pc.max_uses then return 'used_up'; end if;
  if exists (select 1 from ha_private.promo_redemptions where code = pc.code and user_id = me) then return 'already_redeemed'; end if;

  insert into ha_private.promo_redemptions (code, user_id) values (pc.code, me);
  update ha_private.promo_codes set uses = uses + 1 where code = pc.code;

  if pc.kind = 'lifetime' then
    insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (me, 'lifetime', 'active', now() + interval '100 years', now())
    on conflict (user_id) do update set plan = 'lifetime', status = 'active',
      current_period_end = now() + interval '100 years', updated_at = now();
  else
    select greatest(now(), coalesce(s.current_period_end, now()), coalesce(s.trial_ends_at, now())) into base
      from public.subscriptions s where s.user_id = me;
    insert into public.subscriptions (user_id, plan, status, current_period_end, updated_at)
    values (me, pc.kind, 'active', coalesce(base, now()) + case pc.kind when 'yearly' then interval '1 year' else interval '1 month' end, now())
    on conflict (user_id) do update set
      plan = case when public.subscriptions.plan = 'lifetime' then 'lifetime' else excluded.plan end,
      status = 'active', current_period_end = excluded.current_period_end, updated_at = now();
  end if;
  return 'redeemed_' || pc.kind;
end;
$$;
revoke execute on function public.ha_redeem_code(text) from public, anon;
grant execute on function public.ha_redeem_code(text) to authenticated;
