-- Elengi Mall · 0018 · Tableau de bord de l'espace vendeur
-- Synthèse d'une boutique pour ses membres : ventes, commandes, demandes de devis, visites des fiches, acheteurs,
-- reversements, assistant IA et ce qui attend une action. Montants en USD au dernier taux enregistré
-- (private.to_usd) ; les ventes dans une devise sans taux connu sont comptées à part, jamais inventées.

create or replace function public.seller_overview(p_store uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  t_now timestamptz := now();
  cur_from timestamptz := date_trunc('day', now()) - make_interval(days => d - 1);
  prev_from timestamptz := date_trunc('day', now()) - make_interval(days => 2 * d - 1);
  paid_st public.order_status[] := array['paid','preparing','shipped','delivered','completed']::public.order_status[];
  st public.stores;
  r jsonb;
begin
  if p_store is null or not private.is_store_member(p_store) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  select * into st from public.stores where id = p_store;

  with days as (
    select gs::date as day from generate_series(cur_from::date, t_now::date, interval '1 day') gs
  ),
  o as (select * from public.orders where store_id = p_store),
  paid as (
    select o.id, o.buyer_id, o.paid_at, o.currency, private.to_usd(o.total, o.currency) as usd,
      private.to_usd(o.total - o.commission_amount, o.currency) as net_usd
    from o where o.paid_at is not null and o.status = any(paid_st)
  ),
  rq as (select * from public.rfqs where store_id = p_store),
  vw as (
    select v.day, v.product_id from public.product_views v join public.products p on p.id = v.product_id
    where p.store_id = p_store and v.day >= prev_from::date
  ),
  conv as (select * from public.conversations where store_id = p_store),
  ai as (
    select m.conversation_id, m.created_at from public.messages m join conv c on c.id = m.conversation_id
    where m.ai_generated and m.created_at >= prev_from
  ),
  po as (select p.*, private.to_usd(p.amount, p.currency) as usd from public.payouts p where p.store_id = p_store)
  select jsonb_build_object(
    'period', jsonb_build_object('days', d, 'from', cur_from, 'to', t_now),
    'store', jsonb_build_object('id', st.id, 'name', st.name, 'status', st.status, 'status_note', st.status_note,
      'verified_at', st.verified_at, 'created_at', st.created_at, 'rating', st.rating, 'rating_count', st.rating_count,
      'followers', st.followers_count, 'buyers', st.buyers_count, 'repeat_buyers', st.repeat_buyers, 'ai_assistant', st.ai_assistant),
    'kpis', jsonb_build_object(
      'revenue', jsonb_build_object(
        'total', (select coalesce(round(sum(usd), 2), 0) from paid),
        'value', (select coalesce(round(sum(usd), 2), 0) from paid where paid_at >= cur_from),
        'prev', (select coalesce(round(sum(usd), 2), 0) from paid where paid_at >= prev_from and paid_at < cur_from),
        'net', (select coalesce(round(sum(net_usd), 2), 0) from paid where paid_at >= cur_from),
        'unknown_rate', (select count(*) from paid where paid_at >= cur_from and usd is null),
        'series', (select jsonb_agg(coalesce((select round(sum(usd), 2) from paid where paid_at::date = days.day), 0) order by day) from days)),
      'orders', jsonb_build_object(
        'total', (select count(*) from o),
        'value', (select count(*) from o where created_at >= cur_from),
        'prev', (select count(*) from o where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from o where o.created_at::date = days.day) order by day) from days)),
      'rfqs', jsonb_build_object(
        'total', (select count(*) from rq),
        'value', (select count(*) from rq where created_at >= cur_from),
        'prev', (select count(*) from rq where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from rq where rq.created_at::date = days.day) order by day) from days)),
      'views', jsonb_build_object(
        'value', (select count(*) from vw where day >= cur_from::date),
        'prev', (select count(*) from vw where day < cur_from::date),
        'series', (select jsonb_agg((select count(*) from vw where vw.day = days.day) order by day) from days)),
      'conversations', jsonb_build_object(
        'total', (select count(*) from conv),
        'value', (select count(*) from conv where created_at >= cur_from),
        'prev', (select count(*) from conv where created_at >= prev_from and created_at < cur_from),
        'series', (select jsonb_agg((select count(*) from conv where conv.created_at::date = days.day) order by day) from days)),
      'buyers', jsonb_build_object(
        'value', (select count(distinct buyer_id) from paid where paid_at >= cur_from),
        'prev', (select count(distinct buyer_id) from paid where paid_at >= prev_from and paid_at < cur_from))),
    'sales_daily', (select jsonb_agg(jsonb_build_object(
        'day', day,
        'cur', coalesce((select round(sum(usd), 2) from paid where paid_at::date = days.day), 0),
        'prev', coalesce((select round(sum(usd), 2) from paid where paid_at::date = days.day - d), 0)) order by day) from days),
    'orders_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from o group by status) x),
    'products', jsonb_build_object(
      'total', (select count(*) from public.products where store_id = p_store),
      'published', (select count(*) from public.products where store_id = p_store and status = 'published'),
      'pending', (select count(*) from public.products where store_id = p_store and status = 'pending_review'),
      'rejected', (select count(*) from public.products where store_id = p_store and status = 'rejected'),
      'draft', (select count(*) from public.products where store_id = p_store and status = 'draft')),
    'top_products', (select coalesce(jsonb_agg(x), '[]') from (
        select p.id, p.title, sum(i.quantity) as sold, round(sum(private.to_usd(i.line_total, ord.currency)), 2) as revenue,
          (select m.path from public.product_media m where m.product_id = p.id order by m.sort limit 1) as image
        from public.order_items i join paid ord on ord.id = i.order_id join public.products p on p.id = i.product_id
        where ord.paid_at >= cur_from
        group by p.id, p.title order by sum(i.quantity) desc, 4 desc nulls last limit 6) x),
    'most_viewed', (select coalesce(jsonb_agg(x), '[]') from (
        select p.id, p.title, count(*) as views from vw join public.products p on p.id = vw.product_id
        where vw.day >= cur_from::date group by p.id, p.title order by count(*) desc limit 6) x),
    'recent_orders', (select coalesce(jsonb_agg(x), '[]') from (
        select o.id, o.number, o.status, o.total, o.currency, o.created_at from o order by o.created_at desc limit 6) x),
    'payouts', jsonb_build_object(
      'held', jsonb_build_object('count', (select count(*) from po where status = 'held'), 'usd', (select coalesce(round(sum(usd), 2), 0) from po where status = 'held')),
      'releasable', jsonb_build_object('count', (select count(*) from po where status = 'releasable'), 'usd', (select coalesce(round(sum(usd), 2), 0) from po where status = 'releasable')),
      'released', jsonb_build_object('count', (select count(*) from po where status = 'released' and released_at >= cur_from),
                                     'usd', (select coalesce(round(sum(usd), 2), 0) from po where status = 'released' and released_at >= cur_from)),
      'unknown_rate', (select count(*) from po where status in ('held','releasable') and usd is null)),
    'pending', jsonb_build_object(
      'unread_messages', (select coalesce(sum(store_unread), 0) from conv),
      'open_rfqs', (select count(*) from rq where status = 'open'),
      'to_prepare', (select count(*) from o where status = 'paid'),
      'to_ship', (select count(*) from o where status = 'preparing'),
      'quote_changes', (select count(*) from public.quotes q where q.store_id = p_store and q.status = 'change_requested'),
      'products_rejected', (select count(*) from public.products where store_id = p_store and status = 'rejected'),
      'docs_rejected', (select count(*) from public.kyc_documents where store_id = p_store and status = 'rejected')),
    'ai', jsonb_build_object(
      'enabled', st.ai_assistant, 'verified', st.status = 'verified',
      'replies', (select count(*) from ai where created_at >= cur_from),
      'replies_prev', (select count(*) from ai where created_at < cur_from),
      'conversations', (select count(distinct conversation_id) from ai where created_at >= cur_from),
      'last_at', (select max(created_at) from ai),
      'faqs', (select count(*) from public.store_faqs f where f.store_id = p_store),
      'series', (select jsonb_agg((select count(*) from ai where ai.created_at::date = days.day) order by day) from days))
  ) into r;
  return r;
end $$;

revoke execute on function public.seller_overview(uuid, int) from public, anon;
grant execute on function public.seller_overview(uuid, int) to authenticated;
