-- Elengi Mall · 0012 · Console globale d'administration
-- Synthèse pour le tableau de bord global (indicateurs, évolutions, séries, répartitions), recherche globale
-- et vue sécurité (sessions actives). Montants convertis en USD au dernier taux enregistré (private.to_usd).
-- Toutes les fonctions vérifient la permission de la personne connectée.

-- ---------- Tableau de bord global ----------
create or replace function public.admin_overview(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  t_now timestamptz := now();
  cur_from timestamptz := date_trunc('day', now()) - make_interval(days => d - 1);
  prev_from timestamptz := date_trunc('day', now()) - make_interval(days => 2 * d - 1);
  paid_st public.order_status[] := array['paid','preparing','shipped','delivered','completed']::public.order_status[];
  r jsonb;
begin
  if not private.has_permission('dashboard.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;

  with days as (
    select gs::date as day from generate_series(cur_from::date, t_now::date, interval '1 day') gs
  ),
  paid as (
    select o.*, private.to_usd(o.total, o.currency) as total_usd, private.to_usd(o.commission_amount, o.currency) as comm_usd
    from public.orders o where o.paid_at is not null and o.status = any(paid_st)
  ),
  buyers as (
    select p.id, p.created_at, p.country_code from public.profiles p
    where not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key where ur.user_id = p.id and ro.is_staff)
  )
  select jsonb_build_object(
    'period', jsonb_build_object('days', d, 'from', cur_from, 'to', t_now),
    'kpis', jsonb_build_object(
      'revenue', jsonb_build_object(
        'total', (select coalesce(round(sum(total_usd), 2), 0) from paid),
        'value', (select coalesce(round(sum(total_usd), 2), 0) from paid where paid_at >= cur_from),
        'prev', (select coalesce(round(sum(total_usd), 2), 0) from paid where paid_at >= prev_from and paid_at < cur_from),
        'series', (select jsonb_agg(coalesce((select round(sum(total_usd), 2) from paid where paid_at::date = days.day), 0) order by day) from days)),
      'orders', jsonb_build_object(
        'total', (select count(*) from public.orders),
        'value', (select count(*) from public.orders where created_at >= cur_from),
        'prev', (select count(*) from public.orders where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from public.orders o where o.created_at::date = days.day) order by day) from days)),
      'customers', jsonb_build_object(
        'total', (select count(*) from buyers),
        'value', (select count(*) from buyers where created_at >= cur_from),
        'prev', (select count(*) from buyers where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from buyers b where b.created_at::date = days.day) order by day) from days)),
      'sellers', jsonb_build_object(
        'total', (select count(distinct owner_id) from public.stores),
        'value', (select count(distinct owner_id) from public.stores where created_at >= cur_from),
        'prev', (select count(distinct owner_id) from public.stores where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(distinct s.owner_id) from public.stores s where s.created_at::date = days.day) order by day) from days)),
      'stores', jsonb_build_object(
        'total', (select count(*) from public.stores),
        'verified', (select count(*) from public.stores where status = 'verified'),
        'value', (select count(*) from public.stores where created_at >= cur_from),
        'prev', (select count(*) from public.stores where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from public.stores s where s.created_at::date = days.day) order by day) from days)),
      'products', jsonb_build_object(
        'total', (select count(*) from public.products where status = 'published'),
        'all', (select count(*) from public.products),
        'value', (select count(*) from public.products where created_at >= cur_from),
        'prev', (select count(*) from public.products where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from public.products p where p.created_at::date = days.day) order by day) from days)),
      'transactions', jsonb_build_object(
        'total', (select count(*) from public.payments),
        'value', (select count(*) from public.payments where created_at >= cur_from),
        'prev', (select count(*) from public.payments where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from public.payments p where p.created_at::date = days.day) order by day) from days)),
      'commission', jsonb_build_object(
        'total', (select coalesce(round(sum(comm_usd), 2), 0) from paid),
        'value', (select coalesce(round(sum(comm_usd), 2), 0) from paid where paid_at >= cur_from),
        'prev', (select coalesce(round(sum(comm_usd), 2), 0) from paid where paid_at >= prev_from and paid_at < cur_from),
        'series', (select jsonb_agg(coalesce((select round(sum(comm_usd), 2) from paid where paid_at::date = days.day), 0) order by day) from days)),
      'withdrawals', jsonb_build_object(
        'count', (select count(*) from public.payouts where status = 'releasable'),
        'amount', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payouts where status = 'releasable'),
        'held_count', (select count(*) from public.payouts where status = 'held'),
        'held_amount', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payouts where status = 'held')),
      'employees', jsonb_build_object(
        'total', (select count(distinct ur.user_id) from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff
                    join public.profiles p on p.id = ur.user_id and p.status = 'active'),
        'active_7d', (select count(distinct ur.user_id) from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff
                    join auth.users u on u.id = ur.user_id where u.last_sign_in_at > now() - interval '7 days'))),
    'sales_daily', (select jsonb_agg(jsonb_build_object(
        'day', day,
        'cur', coalesce((select round(sum(total_usd), 2) from paid where paid_at::date = days.day), 0),
        'prev', coalesce((select round(sum(total_usd), 2) from paid where paid_at::date = days.day - d), 0)) order by day) from days),
    'monthly', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m, 'YYYY-MM'),
        'revenue', coalesce((select round(sum(total_usd), 2) from paid where date_trunc('month', paid_at) = m), 0),
        'commission', coalesce((select round(sum(comm_usd), 2) from paid where date_trunc('month', paid_at) = m), 0),
        'orders', (select count(*) from public.orders o where date_trunc('month', o.created_at) = m),
        'customers', (select count(*) from buyers b where date_trunc('month', b.created_at) = m),
        'stores', (select count(*) from public.stores s where date_trunc('month', s.created_at) = m),
        'transactions', (select count(*) from public.payments p where date_trunc('month', p.created_at) = m)) order by m)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m),
    'orders_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.orders group by status) x),
    'payments_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.payments group by status) x),
    'payments_by_method', (select coalesce(jsonb_object_agg(method, n), '{}') from (select method, count(*) n from public.payments group by method) x),
    'by_country', (select coalesce(jsonb_agg(x order by x.revenue desc, x.customers desc), '[]') from (
        select c.code, c.name, c.region, c.enabled,
          coalesce((select round(sum(p.total_usd), 2) from paid p join public.profiles b on b.id = p.buyer_id where b.country_code = c.code), 0) as revenue,
          (select count(*) from public.orders o join public.profiles b on b.id = o.buyer_id where b.country_code = c.code) as orders,
          (select count(*) from buyers b where b.country_code = c.code) as customers,
          (select count(*) from public.stores s where s.country_code = c.code) as stores
        from public.countries c) x),
    'top_products', (select coalesce(jsonb_agg(x), '[]') from (
        select p.id, p.title, s.name as store, sum(i.quantity) as sold, round(sum(private.to_usd(i.line_total, o.currency)), 2) as revenue,
          (select m.path from public.product_media m where m.product_id = p.id order by m.sort limit 1) as image
        from public.order_items i join paid o on o.id = i.order_id join public.products p on p.id = i.product_id join public.stores s on s.id = p.store_id
        group by p.id, p.title, s.name order by sum(i.quantity) desc, 5 desc limit 8) x),
    'top_sellers', (select coalesce(jsonb_agg(x), '[]') from (
        select s.id, s.name, s.country_code, s.rating, count(o.id) as orders, round(sum(o.total_usd), 2) as revenue
        from paid o join public.stores s on s.id = o.store_id
        group by s.id, s.name, s.country_code, s.rating order by sum(o.total_usd) desc limit 8) x),
    'pending', jsonb_build_object(
      'stores', (select count(*) from public.stores where status in ('pending','in_review')),
      'kyc', (select count(*) from public.kyc_documents where status = 'pending'),
      'products', (select count(*) from public.products where status = 'pending_review'),
      'certifications', (select count(*) from public.certifications where status = 'pending'),
      'payments', (select count(*) from public.payments where status = 'pending'),
      'payouts', (select count(*) from public.payouts where status = 'releasable'),
      'refunds', (select count(*) from public.refunds where status in ('requested','approved')),
      'disputes', (select count(*) from public.disputes where status in ('open','under_review')),
      'tickets', (select count(*) from public.support_tickets where status = 'open')),
    'alerts', jsonb_build_object(
      'flagged_messages_7d', (select count(*) from public.messages where risk_flag and created_at > now() - interval '7 days'),
      'message_reports', (select count(*) from public.message_reports where status = 'open'),
      'product_reports', (select count(*) from public.product_reports where status = 'open'),
      'app_errors_24h', (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
      'app_errors_fatal_24h', (select count(*) from public.app_errors where fatal and created_at > now() - interval '24 hours'),
      'failed_payments_7d', (select count(*) from public.payments where status = 'failed' and updated_at > now() - interval '7 days'),
      'suspended_users', (select count(*) from public.profiles where status = 'suspended'),
      'suspended_stores', (select count(*) from public.stores where status = 'suspended'),
      'sessions_24h', (select count(*) from auth.sessions where coalesce(refreshed_at::timestamptz, updated_at, created_at) > now() - interval '24 hours'))
  ) into r;
  return r;
end $$;

-- ---------- Activité récente de l'équipe et du système (journal d'audit) ----------
create or replace function public.admin_recent_activity(p_limit int default 12) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('audit.read') or private.has_permission('dashboard.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x), '[]') from (
    select a.id, a.action, a.entity, a.entity_id, a.created_at, p.full_name as actor
    from public.audit_log a left join public.profiles p on p.id = a.actor_id
    order by a.created_at desc limit least(greatest(coalesce(p_limit, 12), 1), 50)) x);
end $$;

-- ---------- Recherche globale (commandes, personnes, boutiques, produits) ----------
create or replace function public.admin_search(p_q text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(trim(coalesce(p_q, '')), ''); pat text;
begin
  if not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = auth.uid()) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  if q is null or char_length(q) < 2 then return jsonb_build_object('orders', '[]'::jsonb, 'users', '[]'::jsonb, 'stores', '[]'::jsonb, 'products', '[]'::jsonb); end if;
  pat := '%' || replace(replace(q, '%', ''), '_', '') || '%';
  return jsonb_build_object(
    'orders', case when private.has_permission('orders.read') then (select coalesce(jsonb_agg(x), '[]') from (
        select o.id, o.number, o.status, o.total, o.currency, o.created_at, s.name as store
        from public.orders o join public.stores s on s.id = o.store_id
        where o.number ilike pat or o.id::text = q order by o.created_at desc limit 8) x) else '[]'::jsonb end,
    'users', case when private.has_permission('users.read') then (select coalesce(jsonb_agg(x), '[]') from (
        select u.id, u.email::text as email, p.full_name, p.status, p.country_code, u.created_at
        from auth.users u left join public.profiles p on p.id = u.id
        where u.email ilike pat or p.full_name ilike pat or p.company_name ilike pat or u.id::text = q
        order by u.created_at desc limit 8) x) else '[]'::jsonb end,
    'stores', case when private.has_permission('sellers.read') then (select coalesce(jsonb_agg(x), '[]') from (
        select s.id, s.name, s.status, s.country_code, s.city, s.created_at from public.stores s
        where s.name ilike pat or s.slug ilike pat or s.id::text = q order by s.created_at desc limit 8) x) else '[]'::jsonb end,
    'products', case when private.has_permission('catalog.moderate') then (select coalesce(jsonb_agg(x), '[]') from (
        select p.id, p.title, p.status, p.price_min, p.currency, s.name as store from public.products p join public.stores s on s.id = p.store_id
        where p.title ilike pat or p.sku ilike pat or p.id::text = q order by p.created_at desc limit 8) x) else '[]'::jsonb end);
end $$;

-- ---------- Sécurité : sessions ouvertes et dernières connexions ----------
create or replace function public.admin_sessions(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('users.manage') or private.has_permission('audit.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sessions', (select coalesce(jsonb_agg(x), '[]') from (
        select s.id, s.user_id, u.email::text as email, p.full_name, s.created_at,
               coalesce(s.refreshed_at::timestamptz, s.updated_at) as last_seen, s.user_agent, host(s.ip) as ip, s.aal::text as aal,
               exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = s.user_id) as staff
        from auth.sessions s join auth.users u on u.id = s.user_id left join public.profiles p on p.id = s.user_id
        where s.not_after is null or s.not_after > now()
        order by coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at) desc
        limit least(greatest(coalesce(p_limit, 100), 1), 500)) x),
    'mfa_users', (select count(distinct f.user_id) from auth.mfa_factors f where f.status = 'verified'),
    'staff_without_mfa', (select count(distinct ur.user_id) from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff
        where not exists (select 1 from auth.mfa_factors f where f.user_id = ur.user_id and f.status = 'verified')),
    'last_sign_ins', (select coalesce(jsonb_agg(x), '[]') from (
        select u.id, u.email::text as email, p.full_name, u.last_sign_in_at
        from auth.users u left join public.profiles p on p.id = u.id where u.last_sign_in_at is not null
        order by u.last_sign_in_at desc limit 50) x));
end $$;

revoke execute on function public.admin_overview(int), public.admin_recent_activity(int), public.admin_search(text), public.admin_sessions(int) from public, anon;
grant execute on function public.admin_overview(int), public.admin_recent_activity(int), public.admin_search(text), public.admin_sessions(int) to authenticated;
