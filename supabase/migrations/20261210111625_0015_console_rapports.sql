-- Elengi Mall · 0015 · Console globale : agrégats pour les modules (finances, assistance, marketing, système)
-- Chaque fonction vérifie la permission de la personne connectée et ne renvoie que des données réelles.
-- Montants convertis en USD au dernier taux enregistré (private.to_usd).

-- ---------- Commandes internationales (pays de livraison différent de celui de la boutique) ----------
create or replace function public.admin_orders_international(p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.has_permission('orders.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  with x as (
    select o.id, o.number, o.status, o.total, o.currency, o.created_at, s.name as store, s.country_code as store_country,
           nullif(o.shipping_address ->> 'country_code', '') as ship_country
    from public.orders o join public.stores s on s.id = o.store_id
    where nullif(o.shipping_address ->> 'country_code', '') is not null and s.country_code is not null
      and o.shipping_address ->> 'country_code' <> s.country_code)
  select jsonb_build_object('count', (select count(*) from x),
    'rows', (select coalesce(jsonb_agg(y), '[]') from (select * from x order by created_at desc
      limit least(greatest(coalesce(p_limit, 25), 1), 5000) offset greatest(coalesce(p_offset, 0), 0)) y)) into r;
  return r;
end $$;

-- ---------- Revenus des vendeurs (versements par boutique) ----------
create or replace function public.admin_seller_earnings(p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  with x as (
    select s.id, s.name, s.country_code,
      coalesce(round(sum(private.to_usd(p.amount, p.currency)) filter (where p.status = 'held'), 2), 0) as held_usd,
      coalesce(round(sum(private.to_usd(p.amount, p.currency)) filter (where p.status = 'releasable'), 2), 0) as releasable_usd,
      coalesce(round(sum(private.to_usd(p.amount, p.currency)) filter (where p.status = 'released'), 2), 0) as released_usd,
      count(p.id) as payouts, max(p.released_at) as last_release
    from public.stores s join public.payouts p on p.store_id = s.id
    group by s.id, s.name, s.country_code)
  select jsonb_build_object('count', (select count(*) from x),
    'rows', (select coalesce(jsonb_agg(y), '[]') from (select * from x order by released_usd + releasable_usd + held_usd desc
      limit least(greatest(coalesce(p_limit, 25), 1), 5000) offset greatest(coalesce(p_offset, 0), 0)) y)) into r;
  return r;
end $$;

-- ---------- Finances mois par mois (comptabilité) ----------
create or replace function public.admin_finance_monthly(p_months int default 12) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare n int := least(greatest(coalesce(p_months, 12), 1), 36);
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.month), '[]') from (
    select to_char(m, 'YYYY-MM') as month,
      (select coalesce(round(sum(private.to_usd(o.total, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and date_trunc('month', o.paid_at) = m and o.status in ('paid','preparing','shipped','delivered','completed')) as revenue_usd,
      (select coalesce(round(sum(private.to_usd(o.commission_amount, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and date_trunc('month', o.paid_at) = m and o.status in ('paid','preparing','shipped','delivered','completed')) as commission_usd,
      (select coalesce(round(sum(private.to_usd(o.tax_amount, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and date_trunc('month', o.paid_at) = m and o.status in ('paid','preparing','shipped','delivered','completed')) as tax_usd,
      (select coalesce(round(sum(private.to_usd(o.shipping_fee, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and date_trunc('month', o.paid_at) = m and o.status in ('paid','preparing','shipped','delivered','completed')) as shipping_usd,
      (select coalesce(round(sum(private.to_usd(o.discount_amount, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and date_trunc('month', o.paid_at) = m and o.status in ('paid','preparing','shipped','delivered','completed')) as discount_usd,
      (select coalesce(round(sum(private.to_usd(f.amount, f.currency)), 2), 0) from public.refunds f
        where f.status = 'processed' and date_trunc('month', coalesce(f.processed_at, f.created_at)) = m) as refunds_usd,
      (select coalesce(round(sum(private.to_usd(p.amount, p.currency)), 2), 0) from public.payouts p
        where p.status = 'released' and date_trunc('month', p.released_at) = m) as payouts_usd,
      (select count(*) from public.payments p where p.status = 'confirmed' and date_trunc('month', coalesce(p.confirmed_at, p.created_at)) = m) as payments_confirmed,
      (select count(*) from public.payments p where p.status = 'failed' and date_trunc('month', p.created_at) = m) as payments_failed
    from generate_series(date_trunc('month', now()) - make_interval(months => n - 1), date_trunc('month', now()), interval '1 month') m) x);
end $$;

-- ---------- Rapprochement : paiements confirmés et commandes payées, par moyen de paiement ----------
create or replace function public.admin_reconciliation(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d int := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.method), '[]') from (
    select p.method::text as method,
      count(*) filter (where p.status = 'confirmed') as confirmed,
      count(*) filter (where p.status = 'pending') as pending,
      count(*) filter (where p.status = 'failed') as failed,
      coalesce(round(sum(private.to_usd(p.amount, p.currency)) filter (where p.status = 'confirmed'), 2), 0) as confirmed_usd,
      coalesce(round(sum(private.to_usd(o.total, o.currency)) filter (where p.status = 'confirmed' and o.paid_at is not null), 2), 0) as orders_paid_usd,
      count(*) filter (where p.status = 'confirmed' and (o.paid_at is null or o.status = 'pending_payment')) as confirmed_unpaid_orders,
      coalesce(round(sum(p.fx_fee) filter (where p.status = 'confirmed'), 2), 0) as fx_fees
    from public.payments p left join public.orders o on o.id = p.order_id
    where p.created_at > now() - make_interval(days => d)
    group by p.method) x);
end $$;

-- ---------- Assistance : volumes et délais de première réponse ----------
create or replace function public.admin_support_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('support.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (with t as (
      select st.*, (select min(m.created_at) from public.support_messages m where m.ticket_id = st.id and m.sender_id is distinct from st.user_id) as first_reply,
        exists (select 1 from public.stores s where s.owner_id = st.user_id) as from_seller
      from public.support_tickets st)
    select jsonb_build_object(
      'total', (select count(*) from t),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from t group by status) x),
      'last_30d', (select count(*) from t where created_at > now() - interval '30 days'),
      'from_sellers', (select count(*) from t where from_seller),
      'answered', (select count(*) from t where first_reply is not null),
      'avg_first_reply_minutes', (select round(avg(extract(epoch from (first_reply - created_at)) / 60)) from t where first_reply is not null),
      'oldest_open', (select min(created_at) from t where status = 'open'),
      'agents', (select coalesce(jsonb_agg(x), '[]') from (
          select m.sender_id as id, p.full_name, count(*) as replies, max(m.created_at) as last_reply
          from public.support_messages m join public.support_tickets st on st.id = m.ticket_id and m.sender_id is distinct from st.user_id
          left join public.profiles p on p.id = m.sender_id group by m.sender_id, p.full_name order by count(*) desc limit 20) x)));
end $$;

-- Demandes d'assistance d'un type de personnes (vendeurs ou acheteurs)
create or replace function public.admin_support_tickets(p_kind text default 'sellers', p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.has_permission('support.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  with x as (
    select st.id, st.subject, st.status, st.created_at, st.updated_at, p.full_name, s.name as store
    from public.support_tickets st left join public.profiles p on p.id = st.user_id
    left join lateral (select s2.name from public.stores s2 where s2.owner_id = st.user_id order by s2.created_at limit 1) s on true
    where case when coalesce(p_kind, 'sellers') = 'sellers' then s.name is not null else s.name is null end)
  select jsonb_build_object('count', (select count(*) from x),
    'rows', (select coalesce(jsonb_agg(y), '[]') from (select * from x order by created_at desc
      limit least(greatest(coalesce(p_limit, 25), 1), 5000) offset greatest(coalesce(p_offset, 0), 0)) y)) into r;
  return r;
end $$;

-- ---------- Marketing : coupons, campagnes, mises en avant, appareils joignables ----------
create or replace function public.admin_marketing_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('marketing.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'coupons', (select count(*) from public.coupons),
    'coupons_active', (select count(*) from public.coupons where is_active and (ends_at is null or ends_at > now())),
    'coupons_platform', (select count(*) from public.coupons where store_id is null),
    'claims', (select count(*) from public.coupon_claims),
    'claims_used', (select count(*) from public.coupon_claims where used_at is not null),
    'discount_usd', (select coalesce(round(sum(private.to_usd(o.discount_amount, o.currency)), 2), 0) from public.orders o
        where o.paid_at is not null and o.status in ('paid','preparing','shipped','delivered','completed')),
    'campaigns', (select count(*) from public.ad_campaigns),
    'campaigns_active', (select count(*) from public.ad_campaigns where status = 'active'),
    'impressions', (select coalesce(sum(impressions), 0) from public.ad_campaigns),
    'clicks', (select coalesce(sum(clicks), 0) from public.ad_campaigns),
    'sponsored_products', (select count(*) from public.products where is_sponsored),
    'featured_products', (select count(*) from public.products where featured),
    'push_devices', (select coalesce(jsonb_object_agg(platform, n), '{}') from (select coalesce(platform, '?') as platform, count(*) n from public.push_tokens group by 1) x));
end $$;

-- ---------- Activité de l'équipe (journal d'audit par personne) ----------
create or replace function public.admin_staff_activity(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d int := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not private.has_permission('audit.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.actions desc, x.full_name), '[]') from (
    select u.id, u.email::text as email, p.full_name, u.last_sign_in_at,
      coalesce((select array_agg(ur.role_key order by ur.role_key) from public.user_roles ur where ur.user_id = u.id), '{}') as roles,
      (select count(*) from public.audit_log a where a.actor_id = u.id and a.created_at > now() - make_interval(days => d)) as actions,
      (select max(a.created_at) from public.audit_log a where a.actor_id = u.id) as last_action,
      (select count(*) from public.support_messages m where m.sender_id = u.id and m.created_at > now() - make_interval(days => d)) as support_replies
    from auth.users u left join public.profiles p on p.id = u.id
    where exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = u.id)) x);
end $$;

-- ---------- Stockage des fichiers (médiathèque) ----------
create or replace function public.admin_storage_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('settings.manage') or private.has_permission('catalog.moderate')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'buckets', (select coalesce(jsonb_agg(x order by x.bytes desc), '[]') from (
      select b.id as bucket, b.public, count(o.id) as files,
        coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes, max(o.created_at) as last_upload
      from storage.buckets b left join storage.objects o on o.bucket_id = b.id
      group by b.id, b.public) x),
    'recent', (select coalesce(jsonb_agg(x), '[]') from (
      select o.bucket_id as bucket, o.name, (o.metadata ->> 'size')::bigint as bytes, o.metadata ->> 'mimetype' as mime, o.created_at
      from storage.objects o order by o.created_at desc limit 30) x));
end $$;

-- ---------- Sécurité des API : RLS active sur chaque table, nombre de règles ----------
create or replace function public.admin_rls_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('settings.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.rls, x.name), '[]') from (
    select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
      (select count(*) from pg_policies pp where pp.schemaname = 'public' and pp.tablename = c.relname) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r') x);
end $$;

-- ---------- Catalogue des fonctions appelables par l'application (API) ----------
create or replace function public.admin_rpc_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('settings.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.name), '[]') from (
    select p.proname as name, pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
      p.prosecdef as security_definer,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and not exists (select 1 from pg_depend dp where dp.objid = p.oid and dp.deptype = 'e')) x);
end $$;

-- ---------- Versions de l'application en circulation (erreurs et avis envoyés par l'app) ----------
create or replace function public.admin_app_versions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('settings.manage') or private.has_permission('support.manage')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'versions', (select coalesce(jsonb_agg(x order by x.last_seen desc), '[]') from (
      select v.app_version, v.platform, sum(v.errors) as errors, sum(v.fatal) as fatal, sum(v.feedback) as feedback, max(v.last_seen) as last_seen
      from (
        select app_version, platform, 1 as errors, (fatal)::int as fatal, 0 as feedback, created_at as last_seen from public.app_errors
        union all
        select app_version, platform, 0, 0, 1, created_at from public.app_feedback) v
      group by v.app_version, v.platform) x),
    'rating', (select round(avg(rating)::numeric, 2) from public.app_feedback where rating is not null),
    'ratings', (select count(*) from public.app_feedback where rating is not null));
end $$;

revoke execute on function public.admin_orders_international(int, int), public.admin_seller_earnings(int, int), public.admin_finance_monthly(int),
  public.admin_reconciliation(int), public.admin_support_stats(), public.admin_support_tickets(text, int, int), public.admin_marketing_stats(),
  public.admin_staff_activity(int), public.admin_storage_stats(), public.admin_rls_status(), public.admin_rpc_catalog(), public.admin_app_versions()
  from public, anon;
grant execute on function public.admin_orders_international(int, int), public.admin_seller_earnings(int, int), public.admin_finance_monthly(int),
  public.admin_reconciliation(int), public.admin_support_stats(), public.admin_support_tickets(text, int, int), public.admin_marketing_stats(),
  public.admin_staff_activity(int), public.admin_storage_stats(), public.admin_rls_status(), public.admin_rpc_catalog(), public.admin_app_versions()
  to authenticated;
