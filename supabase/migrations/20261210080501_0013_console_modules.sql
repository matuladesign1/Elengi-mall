-- Elengi Mall · 0013 · Console globale : compteurs de notifications, annuaire des personnes, performance des boutiques
-- Chaque fonction vérifie la permission de la personne connectée ; aucune ne modifie de données.

-- ---------- Compteurs de la cloche (uniquement ce que le rôle permet de voir) ----------
create or replace function public.admin_badges() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = auth.uid()) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'stores', case when private.has_permission('sellers.verify') then (select count(*) from public.stores where status in ('pending','in_review')) end,
    'kyc', case when private.has_permission('sellers.verify') then (select count(*) from public.kyc_documents where status = 'pending') end,
    'certifications', case when private.has_permission('sellers.verify') then (select count(*) from public.certifications where status = 'pending') end,
    'products', case when private.has_permission('catalog.moderate') then (select count(*) from public.products where status = 'pending_review') end,
    'product_reports', case when private.has_permission('catalog.moderate') then (select count(*) from public.product_reports where status = 'open') end,
    'payments', case when private.has_permission('payments.manage') then (select count(*) from public.payments where status = 'pending') end,
    'payouts', case when private.has_permission('payments.manage') then (select count(*) from public.payouts where status = 'releasable') end,
    'refunds', case when private.has_permission('payments.manage') then (select count(*) from public.refunds where status in ('requested','approved')) end,
    'disputes', case when private.has_permission('disputes.manage') then (select count(*) from public.disputes where status in ('open','under_review')) end,
    'tickets', case when private.has_permission('support.manage') then (select count(*) from public.support_tickets where status = 'open') end,
    'message_reports', case when private.has_permission('messages.moderate') then (select count(*) from public.message_reports where status = 'open') end,
    'app_errors', case when private.has_permission('settings.manage') then (select count(*) from public.app_errors where created_at > now() - interval '24 hours') end));
end $$;

-- ---------- Annuaire des personnes (clients, équipe, livreurs, vendeurs) ----------
-- p_kind : customers, active, suspended, no_orders, repeat, vip, sellers, staff, admins, super_admins, support, couriers, finance, logistics, moderators, unverified
create or replace function public.admin_people(p_kind text default 'customers', p_search text default null, p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare k text := coalesce(p_kind, 'customers'); s text := nullif(trim(coalesce(p_search, '')), ''); lim int := least(greatest(coalesce(p_limit, 25), 1), 5000);
  r jsonb;
begin
  if not private.has_permission('users.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  with base as (
    select u.id, u.email::text as email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
      p.full_name, p.status, p.country_code, p.city, p.lang, p.currency, p.account_type, p.company_name,
      coalesce((select array_agg(ur.role_key order by ur.role_key) from public.user_roles ur where ur.user_id = u.id), '{}') as roles,
      exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = u.id) as staff,
      (select count(*) from public.orders o where o.buyer_id = u.id) as orders,
      (select coalesce(round(sum(private.to_usd(o.total, o.currency)), 2), 0) from public.orders o
        where o.buyer_id = u.id and o.status in ('paid','preparing','shipped','delivered','completed')) as spent_usd,
      (select max(o.created_at) from public.orders o where o.buyer_id = u.id) as last_order_at,
      (select count(*) from public.stores st where st.owner_id = u.id) as stores
    from auth.users u left join public.profiles p on p.id = u.id
    where (p.status is distinct from 'deleted')
  ), filtered as (
    select * from base b where
      (s is null or b.email ilike '%' || s || '%' or b.full_name ilike '%' || s || '%' or b.company_name ilike '%' || s || '%' or b.id::text = s)
      and case k
        when 'customers' then not b.staff
        when 'active' then not b.staff and b.last_sign_in_at > now() - interval '30 days'
        when 'suspended' then b.status = 'suspended'
        when 'no_orders' then not b.staff and b.orders = 0
        when 'repeat' then b.orders >= 2
        when 'vip' then b.spent_usd > 0
        when 'unverified' then b.email_confirmed_at is null
        when 'sellers' then b.stores > 0
        when 'staff' then b.staff
        when 'admins' then 'admin' = any(b.roles)
        when 'super_admins' then 'super_admin' = any(b.roles)
        when 'support' then 'support' = any(b.roles)
        when 'couriers' then 'courier' = any(b.roles)
        when 'finance' then 'finance' = any(b.roles)
        when 'logistics' then 'logistics' = any(b.roles)
        when 'moderators' then 'moderator' = any(b.roles)
        else true end
  )
  select jsonb_build_object(
    'count', (select count(*) from filtered),
    'rows', (select coalesce(jsonb_agg(x), '[]') from (
      select * from filtered
      order by case when k = 'vip' then spent_usd end desc nulls last, case when k = 'active' then last_sign_in_at end desc nulls last, created_at desc
      limit lim offset greatest(coalesce(p_offset, 0), 0)) x)) into r;
  return r;
end $$;

-- ---------- Segments de clients (fidélité) ----------
create or replace function public.admin_customer_segments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('users.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (with c as (
      select p.id, p.country_code, p.account_type,
        (select count(*) from public.orders o where o.buyer_id = p.id and o.status in ('paid','preparing','shipped','delivered','completed')) as paid_orders,
        (select max(o.created_at) from public.orders o where o.buyer_id = p.id) as last_order
      from public.profiles p
      where p.status = 'active' and not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = p.id))
    select jsonb_build_object(
      'total', (select count(*) from c),
      'never_ordered', (select count(*) from c where paid_orders = 0),
      'one_order', (select count(*) from c where paid_orders = 1),
      'repeat', (select count(*) from c where paid_orders between 2 and 4),
      'loyal', (select count(*) from c where paid_orders >= 5),
      'inactive_90d', (select count(*) from c where paid_orders > 0 and (last_order is null or last_order < now() - interval '90 days')),
      'business', (select count(*) from c where account_type = 'business'),
      'individual', (select count(*) from c where account_type is distinct from 'business'),
      'by_country', (select coalesce(jsonb_object_agg(coalesce(country_code, '?'), n), '{}') from (select country_code, count(*) n from c group by country_code) x)));
end $$;

-- ---------- Performance des boutiques ----------
create or replace function public.admin_store_performance(p_search text default null, p_status text default null, p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s text := nullif(trim(coalesce(p_search, '')), ''); r jsonb;
begin
  if not private.has_permission('sellers.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  with st as (
    select s2.id, s2.name, s2.status, s2.country_code, s2.city, s2.seller_type, s2.rating, s2.rating_count, s2.response_rate,
      s2.followers_count, s2.buyers_count, s2.repeat_buyers, s2.created_at, s2.verified_at, s2.ai_assistant,
      (select count(*) from public.products p where p.store_id = s2.id and p.status = 'published') as products,
      (select count(*) from public.orders o where o.store_id = s2.id) as orders,
      (select coalesce(round(sum(private.to_usd(o.total, o.currency)), 2), 0) from public.orders o
        where o.store_id = s2.id and o.status in ('paid','preparing','shipped','delivered','completed')) as revenue_usd,
      (select coalesce(round(sum(private.to_usd(o.commission_amount, o.currency)), 2), 0) from public.orders o
        where o.store_id = s2.id and o.status in ('paid','preparing','shipped','delivered','completed')) as commission_usd,
      (select count(*) from public.disputes d join public.orders o on o.id = d.order_id where o.store_id = s2.id) as disputes,
      (select count(*) from public.coupons c where c.store_id = s2.id and c.is_active) as coupons,
      exists (select 1 from public.store_media m where m.store_id = s2.id) as has_media,
      (select count(*) from public.store_faqs f where f.store_id = s2.id) as faqs,
      (s2.logo_path is not null) as has_logo, (s2.banner_path is not null) as has_banner
    from public.stores s2
    where (s is null or s2.name ilike '%' || s || '%' or s2.id::text = s)
      and (p_status is null or s2.status::text = p_status)
  )
  select jsonb_build_object('count', (select count(*) from st),
    'rows', (select coalesce(jsonb_agg(x), '[]') from (select * from st order by revenue_usd desc, orders desc, created_at desc
      limit least(greatest(coalesce(p_limit, 25), 1), 5000) offset greatest(coalesce(p_offset, 0), 0)) x)) into r;
  return r;
end $$;

-- ---------- Taille des tables (surveillance de la base) ----------
create or replace function public.admin_database_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('settings.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'tables', (select coalesce(jsonb_agg(x order by x.bytes desc), '[]') from (
      select c.relname as name, c.reltuples::bigint as rows_estimate, pg_total_relation_size(c.oid) as bytes
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r') x),
    'connections', (select count(*) from pg_stat_activity where datname = current_database()),
    'version', version());
end $$;

revoke execute on function public.admin_badges(), public.admin_people(text, text, int, int), public.admin_customer_segments(),
  public.admin_store_performance(text, text, int, int), public.admin_database_stats() from public, anon;
grant execute on function public.admin_badges(), public.admin_people(text, text, int, int), public.admin_customer_segments(),
  public.admin_store_performance(text, text, int, int), public.admin_database_stats() to authenticated;
