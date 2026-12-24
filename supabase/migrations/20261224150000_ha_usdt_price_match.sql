-- USDT orders now cost the rupiah price at the current rate. Before, the amount was rounded
-- up to a whole USDT and then got up to 0.99 on top, 12-24% too much on the monthly plan.
-- Existing orders keep the amount they were created with.
create or replace function public.ha_create_payment_order(p_plan text, p_method text, p_coupon text)
returns public.payment_orders language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pr record;
  pm public.payment_methods%rowtype;
  o public.payment_orders%rowtype;
  d record;
  coupon text;
  discount integer := 0;
  pay integer;
  code integer;
  tries integer := 0;
  usdt numeric;
  usdt_base numeric;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into pr from ha_private.plan_price(p_plan);
  if not found then raise exception 'Unknown plan' using errcode = '22023'; end if;
  select * into pm from public.payment_methods where method = p_method and enabled;
  if not found then raise exception 'Payment method unavailable' using errcode = '22023'; end if;
  if pr.tier = 'vip' and exists (select 1 from public.subscriptions s where s.user_id = me and s.plan = 'lifetime' and s.status = 'active') then
    raise exception 'Lifetime members already have VIP' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null then
    select * into d from ha_private.coupon_discount(p_coupon, p_plan, me);
    coupon := d.code; discount := d.discount_idr;
  end if;
  pay := pr.price_idr - discount;

  update public.payment_orders set status = 'expired'
    where user_id = me and status = 'awaiting_payment' and expires_at <= now();
  select * into o from public.payment_orders
    where user_id = me and plan = p_plan and method = p_method and status = 'awaiting_payment' and expires_at > now()
      and coupon_code is not distinct from coupon
    order by created_at desc limit 1;
  if found then return o; end if;
  if (select count(*) from public.payment_orders where user_id = me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Too many orders today' using errcode = '54000';
  end if;

  if p_method = 'usdt' then
    -- Rupiah price at the current rate, rounded up to the cent, plus 0.01-0.30 USDT to tell orders apart.
    usdt_base := ceil(pay * 100.0 / greatest(coalesce(pm.usdt_rate_idr, 16500), 1)) / 100.0;
    loop
      code := 1 + floor(random() * 30)::integer;
      usdt := usdt_base + code / 100.0;
      tries := tries + 1;
      exit when not exists (select 1 from public.payment_orders x
        where x.status in ('awaiting_payment', 'submitted') and x.method = 'usdt' and x.amount_usdt = usdt)
        or tries > 100;
    end loop;
  else
    loop
      code := 101 + floor(random() * 899)::integer;
      tries := tries + 1;
      exit when not exists (select 1 from public.payment_orders x
        where x.status in ('awaiting_payment', 'submitted') and x.method = p_method
          and x.base_idr - x.discount_idr = pay and x.unique_code = code)
        or tries > 50;
    end loop;
  end if;

  insert into public.payment_orders (invoice_no, user_id, email, plan, method, base_idr, discount_idr, coupon_code, unique_code, amount_idr, amount_usdt)
  values (
    'HA-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6)),
    me, (select email from auth.users where id = me), p_plan, p_method, pr.price_idr, discount, coupon,
    case when p_method = 'usdt' then 0 else code end,
    pay + case when p_method = 'usdt' then 0 else code end,
    usdt)
  returning * into o;
  return o;
end $$;
revoke all on function public.ha_create_payment_order(text, text, text) from public, anon;
grant execute on function public.ha_create_payment_order(text, text, text) to authenticated;

-- Older clients call the version without a coupon: same rules, one implementation.
create or replace function public.ha_create_payment_order(p_plan text, p_method text)
returns public.payment_orders language sql security definer set search_path = '' as $$
  select public.ha_create_payment_order(p_plan, p_method, null::text);
$$;
revoke all on function public.ha_create_payment_order(text, text) from public, anon;
grant execute on function public.ha_create_payment_order(text, text) to authenticated;
