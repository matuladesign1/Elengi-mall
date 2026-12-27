-- ELENGI · 0032 : nouvelle vitrine (grille à deux colonnes), promotions réelles, badges commerciaux et classement intelligent.
-- Règles :
-- - Une promotion baisse vraiment le prix payé : elle s'applique au prix du vendeur de chaque palier (et de chaque déclinaison),
--   les prix d'origine sont gardés et remis à la fin. Le panier et le paiement n'ont donc rien à deviner.
-- - Un badge n'est donné que si sa condition est remplie par les données de la plateforme (aucun badge déclaratif).
-- - Les seuils des badges sont des réglages (platform_settings.badges), modifiables depuis la console.
-- Rien ici ne modifie les commandes, comptes ou produits existants.

-- ============ 1. Réglages des badges ============
insert into public.platform_settings (key, value) values ('badges', jsonb_build_object(
  'new_days', 30,              -- NOUVEAUTÉ : publié depuis moins de N jours
  'top_sales_min', 50,         -- TOP VENTES : au moins N unités vendues (commandes payées)
  'popular_views_7d', 100,     -- POPULAIRE : au moins N visiteurs distincts sur 7 jours
  'fast_ship_days', 3,         -- LIVRAISON RAPIDE : délai annoncé et délai mesuré de la boutique sous N jours
  'fast_ship_min_orders', 3,   -- … mesuré sur au moins N commandes expédiées
  'best_offer_ratio', 0.85,    -- MEILLEURE OFFRE : prix ≤ 85 % du prix médian de la catégorie (même devise), note ≥ 4 si notée
  'price_drop_pct', 5,         -- PRIX RÉDUIT : baisse d'au moins N % par rapport au prix des 30 derniers jours (hors promotion)
  'repurchase_min_buyers', 5,  -- taux de réachat affiché à partir de N acheteurs
  'promo_max_pct', 90, 'promo_max_days', 60))
on conflict (key) do nothing;

create or replace function private.badge_cfg() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('new_days', 30, 'top_sales_min', 50, 'popular_views_7d', 100, 'fast_ship_days', 3, 'fast_ship_min_orders', 3,
    'best_offer_ratio', 0.85, 'price_drop_pct', 5, 'repurchase_min_buyers', 5, 'promo_max_pct', 90, 'promo_max_days', 60)
    || coalesce((select value from public.platform_settings where key = 'badges' and jsonb_typeof(value) = 'object'), '{}'::jsonb);
$$;

-- ============ 2. Promotions ============
create table public.product_promotions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  pct numeric(5,2) not null check (pct > 0 and pct < 100),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'ended', 'cancelled')),
  -- prix du vendeur avant et pendant la promotion, par palier (min_qty) et par déclinaison
  original jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ends_at > starts_at));
create unique index product_promotions_active_idx on public.product_promotions (product_id) where status = 'active';
create index product_promotions_store_idx on public.product_promotions (store_id, created_at desc);
alter table public.product_promotions enable row level security;
create policy product_promotions_read on public.product_promotions for select using (status = 'active' or (select private.is_store_member(store_id)) or (select private.has_permission('products.moderate')));
revoke insert, update, delete on public.product_promotions from anon, authenticated;

-- Historique des prix (pour « Prix réduit ») : une ligne à chaque changement du prix minimum affiché, hors promotion
create table public.product_price_history (
  product_id uuid not null references public.products(id) on delete cascade,
  price_min numeric(14,2) not null,
  in_promo boolean not null default false,
  recorded_at timestamptz not null default now());
create index product_price_history_idx on public.product_price_history (product_id, recorded_at desc);
alter table public.product_price_history enable row level security;
revoke all on public.product_price_history from anon, authenticated;

create or replace function private.track_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.price_min is not null and (tg_op = 'INSERT' or new.price_min is distinct from old.price_min) then
    insert into public.product_price_history (product_id, price_min, in_promo)
    values (new.id, new.price_min, exists (select 1 from public.product_promotions pp where pp.product_id = new.id and pp.status = 'active'));
  end if;
  return null;
end $$;
create trigger products_price_history after insert or update of price_min on public.products for each row execute function private.track_price();
-- point de départ : prix actuels
insert into public.product_price_history (product_id, price_min, recorded_at)
  select id, price_min, created_at from public.products where price_min is not null;

-- Applique un pourcentage aux prix du vendeur (paliers et déclinaisons) et recalcule les prix affichés
create or replace function private.promo_apply(p_product uuid, p_pct numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.products; v_tiers jsonb; v_vars jsonb;
begin
  select * into p from public.products where id = p_product;
  select coalesce(jsonb_agg(jsonb_build_object('min_qty', t.min_qty, 'seller', coalesce(t.seller_unit_price, t.unit_price),
           'promo', round(coalesce(t.seller_unit_price, t.unit_price) * (1 - p_pct / 100), 2)) order by t.min_qty), '[]'::jsonb)
    into v_tiers from public.price_tiers t where t.product_id = p_product;
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'seller', coalesce(v.seller_price, v.price),
           'promo', round(coalesce(v.seller_price, v.price) * (1 - p_pct / 100), 2))), '[]'::jsonb)
    into v_vars from public.product_variants v where v.product_id = p_product and v.price is not null;
  perform set_config('elengi.finance', 'on', true);
  update public.price_tiers t set seller_unit_price = (x->>'promo')::numeric,
         unit_price = private.buyer_price((x->>'promo')::numeric, p.store_id, p.id, p.currency)
    from jsonb_array_elements(v_tiers) x where t.product_id = p_product and t.min_qty = (x->>'min_qty')::int;
  update public.product_variants v set seller_price = (x->>'promo')::numeric,
         price = private.buyer_price((x->>'promo')::numeric, p.store_id, p.id, p.currency)
    from jsonb_array_elements(v_vars) x where v.id = (x->>'id')::uuid;
  perform set_config('elengi.finance', 'off', true);
  return jsonb_build_object('tiers', v_tiers, 'variants', v_vars);
end $$;

-- Remet les prix d'origine. Un prix que le vendeur a changé pendant la promotion est laissé tel qu'il l'a mis.
create or replace function private.promo_restore(p_promo uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.product_promotions; p public.products;
begin
  select * into r from public.product_promotions where id = p_promo and status = 'active' for update;
  if not found then return; end if;
  select * into p from public.products where id = r.product_id;
  perform set_config('elengi.finance', 'on', true);
  update public.price_tiers t set seller_unit_price = (x->>'seller')::numeric,
         unit_price = private.buyer_price((x->>'seller')::numeric, p.store_id, p.id, p.currency)
    from jsonb_array_elements(coalesce(r.original->'tiers', '[]'::jsonb)) x
   where t.product_id = r.product_id and t.min_qty = (x->>'min_qty')::int and t.seller_unit_price = (x->>'promo')::numeric;
  update public.product_variants v set seller_price = (x->>'seller')::numeric,
         price = private.buyer_price((x->>'seller')::numeric, p.store_id, p.id, p.currency)
    from jsonb_array_elements(coalesce(r.original->'variants', '[]'::jsonb)) x
   where v.id = (x->>'id')::uuid and v.seller_price = (x->>'promo')::numeric;
  perform set_config('elengi.finance', 'off', true);
  update public.product_promotions set status = p_status, ended_at = now() where id = r.id;
end $$;

create or replace function public.promo_start(p_product uuid, p_pct numeric, p_days int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.products; cfg jsonb := private.badge_cfg(); v_orig jsonb; v_id uuid; v_pct numeric := round(coalesce(p_pct, 0), 2);
begin
  select * into p from public.products where id = p_product and deleted_at is null;
  if not found then raise exception 'Produit introuvable' using errcode = '22023'; end if;
  if not private.is_store_member(p.store_id) then raise exception 'Seule l''équipe de la boutique peut lancer une promotion' using errcode = '42501'; end if;
  if p.status <> 'published' then raise exception 'Seul un produit en ligne peut être en promotion' using errcode = '22023'; end if;
  if v_pct < 1 or v_pct > (cfg->>'promo_max_pct')::numeric then
    raise exception 'La remise doit être comprise entre 1 et % %%', cfg->>'promo_max_pct' using errcode = '22023';
  end if;
  if coalesce(p_days, 0) < 1 or p_days > (cfg->>'promo_max_days')::int then
    raise exception 'La promotion dure de 1 à % jours', cfg->>'promo_max_days' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_promotions where product_id = p_product and status = 'active') then
    raise exception 'Une promotion est déjà en cours sur ce produit' using errcode = '22023';
  end if;
  if not exists (select 1 from public.price_tiers where product_id = p_product) then
    raise exception 'Ajoutez d''abord un prix à ce produit' using errcode = '22023';
  end if;
  v_orig := private.promo_apply(p_product, v_pct);
  insert into public.product_promotions (product_id, store_id, pct, ends_at, original, created_by)
  values (p_product, p.store_id, v_pct, now() + make_interval(days => p_days), v_orig, auth.uid()) returning id into v_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'promotion.start', 'products', p_product::text, jsonb_build_object('pct', v_pct, 'days', p_days));
  return jsonb_build_object('id', v_id, 'pct', v_pct, 'ends_at', now() + make_interval(days => p_days));
end $$;

create or replace function public.promo_stop(p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.product_promotions;
begin
  select * into r from public.product_promotions where product_id = p_product and status = 'active';
  if not found then return; end if;
  if not (private.is_store_member(r.store_id) or private.has_permission('products.moderate')) then
    raise exception 'Action réservée à la boutique' using errcode = '42501';
  end if;
  perform private.promo_restore(r.id, 'cancelled');
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'promotion.stop', 'products', p_product::text, '{}'::jsonb);
end $$;

create or replace function private.promo_tick() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.product_promotions where status = 'active' and ends_at <= now() loop
    perform private.promo_restore(r.id, 'ended'); n := n + 1;
  end loop;
  -- produit retiré de la vente ou supprimé : la promotion s'arrête
  for r in select pp.id from public.product_promotions pp join public.products p on p.id = pp.product_id
            where pp.status = 'active' and (p.status <> 'published' or p.deleted_at is not null) loop
    perform private.promo_restore(r.id, 'cancelled'); n := n + 1;
  end loop;
  delete from public.product_price_history where recorded_at < now() - interval '120 days';
  return n;
end $$;

create or replace function public.store_promotions(p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', pp.id, 'product_id', pp.product_id, 'title', p.title, 'pct', pp.pct, 'status', pp.status,
           'starts_at', pp.starts_at, 'ends_at', pp.ends_at, 'ended_at', pp.ended_at) order by pp.created_at desc), '[]'::jsonb)
  from public.product_promotions pp join public.products p on p.id = pp.product_id
  where pp.store_id = p_store and private.is_store_member(p_store) and pp.created_at > now() - interval '180 days';
$$;

-- ============ 3. Mesures réelles par produit et par boutique ============
-- Ventes, acheteurs et réacheteurs d'un produit (commandes payées, non remboursées)
create or replace function private.product_sales(p_product uuid)
returns table (sold_30d bigint, buyers bigint, repeat_buyers bigint)
language sql stable security definer set search_path = '' as $$
  with o as (
    select ord.buyer_id, ord.id, ord.paid_at, i.quantity from public.order_items i join public.orders ord on ord.id = i.order_id
     where i.product_id = p_product and ord.status in ('paid', 'preparing', 'shipped', 'delivered', 'completed'))
  select coalesce(sum(quantity) filter (where paid_at > now() - interval '30 days'), 0),
         count(distinct buyer_id),
         (select count(*) from (select buyer_id from o group by buyer_id having count(distinct id) >= 2) x)
  from o;
$$;

-- Délai d'expédition mesuré d'une boutique (médiane, en jours, sur 180 jours)
create or replace function private.store_ship_days(p_store uuid)
returns table (median_days numeric, shipped bigint)
language sql stable security definer set search_path = '' as $$
  select round((percentile_cont(0.5) within group (order by extract(epoch from (o.shipped_at - o.paid_at)) / 86400))::numeric, 1), count(*)
  from public.orders o where o.store_id = p_store and o.shipped_at is not null and o.paid_at is not null and o.shipped_at > now() - interval '180 days';
$$;

-- ============ 4. Carte produit enrichie ============
-- Une seule fonction calcule les informations commerciales et les badges d'un produit, pour la grille comme pour la fiche.
create or replace function private.product_card(p public.products, p_cfg jsonb, p_live uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.stores; pr public.product_promotions; v_sales record; v_ship record; v_views bigint; v_med numeric;
  v_old_min numeric; v_old_max numeric; v_ref numeric; v_badges text[] := '{}'; v_img text; v_rr numeric; v_cert boolean;
begin
  select * into s from public.stores where id = p.store_id;
  select * into pr from public.product_promotions where product_id = p.id and status = 'active';
  select * into v_sales from private.product_sales(p.id);
  select * into v_ship from private.store_ship_days(p.store_id);
  select count(distinct v.viewer) into v_views from public.product_views v where v.product_id = p.id and v.day > current_date - 7;
  select m.path into v_img from public.product_media m where m.product_id = p.id and coalesce(m.kind, 'image') <> 'video' order by m.sort limit 1;
  v_cert := exists (select 1 from public.certifications ce where ce.status = 'verified' and (ce.product_id = p.id or (ce.product_id is null and ce.store_id = p.store_id)));
  if pr.id is not null then
    select min(private.buyer_price((x->>'seller')::numeric, p.store_id, p.id, p.currency)), max(private.buyer_price((x->>'seller')::numeric, p.store_id, p.id, p.currency))
      into v_old_min, v_old_max from jsonb_array_elements(coalesce(pr.original->'tiers', '[]'::jsonb)) x;
    if v_old_min is not null and v_old_min > p.price_min then v_badges := array_append(v_badges, 'sale'); else v_old_min := null; v_old_max := null; end if;
  end if;
  if p_live is not null then v_badges := array_append(v_badges, 'live'); end if;
  if s.status = 'verified' then v_badges := array_append(v_badges, 'verified'); end if;
  if p.sold_count >= (p_cfg->>'top_sales_min')::int then v_badges := array_append(v_badges, 'top_sales'); end if;
  if p.created_at > now() - make_interval(days => (p_cfg->>'new_days')::int) then v_badges := array_append(v_badges, 'new'); end if;
  if v_views >= (p_cfg->>'popular_views_7d')::int then v_badges := array_append(v_badges, 'popular'); end if;
  if coalesce(p.lead_max_days, 999) <= (p_cfg->>'fast_ship_days')::int and coalesce(p.stock, 0) >= greatest(p.moq, 1)
     and v_ship.shipped >= (p_cfg->>'fast_ship_min_orders')::int and v_ship.median_days <= (p_cfg->>'fast_ship_days')::numeric then
    v_badges := array_append(v_badges, 'fast_shipping');
  end if;
  -- Prix réduit : plus bas qu'au cours des 30 derniers jours, hors promotion
  if pr.id is null then
    select max(h.price_min) into v_ref from public.product_price_history h
     where h.product_id = p.id and not h.in_promo and h.recorded_at > now() - interval '30 days' and h.recorded_at < now() - interval '1 day';
    if v_ref is not null and p.price_min <= v_ref * (1 - (p_cfg->>'price_drop_pct')::numeric / 100) then
      v_badges := array_append(v_badges, 'price_drop'); v_old_min := v_ref;
    end if;
  end if;
  -- Meilleure offre : nettement sous le prix médian de la catégorie, et bien noté s'il a des avis
  if p.category_id is not null and p.price_min is not null and (p.rating_count = 0 or p.rating >= 4) then
    select percentile_cont(0.5) within group (order by q.price_min) into v_med from public.products q
     where q.category_id = p.category_id and q.currency = p.currency and q.unit = p.unit and q.status = 'published' and q.deleted_at is null and q.price_min is not null
     having count(*) >= 5;
    if v_med is not null and p.price_min <= v_med * (p_cfg->>'best_offer_ratio')::numeric then v_badges := array_append(v_badges, 'best_offer'); end if;
  end if;
  if v_sales.buyers >= (p_cfg->>'repurchase_min_buyers')::int then v_rr := round(v_sales.repeat_buyers::numeric / v_sales.buyers, 3); end if;
  return jsonb_build_object(
    'id', p.id, 'title', p.title, 'image', v_img, 'currency', p.currency, 'unit', p.unit, 'moq', p.moq,
    'price_min', p.price_min, 'price_max', p.price_max, 'old_price_min', v_old_min, 'old_price_max', v_old_max,
    'discount_pct', case when v_old_min > 0 and v_old_min > p.price_min then round((1 - p.price_min / v_old_min) * 100) end,
    'promo_ends_at', pr.ends_at, 'stock', p.stock,
    'sold_count', p.sold_count, 'rating', p.rating, 'rating_count', p.rating_count, 'repurchase_rate', v_rr,
    'lead_min_days', p.lead_min_days, 'lead_max_days', p.lead_max_days, 'certified', v_cert,
    'live_stream_id', p_live, 'badges', to_jsonb(v_badges), 'category_id', p.category_id,
    'store', jsonb_build_object('id', s.id, 'name', s.name, 'verified', s.status = 'verified', 'created_at', s.created_at,
      'country_code', s.country_code, 'logo_path', s.logo_path, 'rating', s.rating, 'response_rate', s.response_rate));
end $$;

-- ============ 5. Fil de la vitrine : modes de classement et algorithme ============
-- p_mode : all, promotions, best_offers, best_sellers, new, popular, verified, fast_shipping, sponsored, live
-- Score (mode « all » et recherche) : pertinence, ventes des 30 jours, qualité et réactivité du vendeur, satisfaction,
-- avis vérifiés, stock réel, rapport qualité-prix, réachat, rapidité d'expédition et préférences de navigation.
-- Les produits sponsorisés ne gagnent rien ici : ils sont servis à part par Elengi Ads, toujours marqués « Sponsorisé ».
create or replace function public.feed_cards(p_mode text default 'all', p_query text default null, p_category uuid default null,
  p_country text default null, p_store uuid default null, p_limit int default 20, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb := private.badge_cfg(); v_q text := nullif(trim(coalesce(p_query, '')), ''); v_mode text := coalesce(p_mode, 'all');
  v_out jsonb; v_lim int := least(greatest(coalesce(p_limit, 20), 1), 40); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  with aff as (
    select p.category_id, sum(x.w) as w from (
      select v.product_id, 1 as w from public.product_views v where auth.uid() is not null and v.viewer = auth.uid()::text and v.seen_at > now() - interval '60 days'
      union all select f.product_id, 3 from public.favorites f where f.user_id = auth.uid()
      union all select i.product_id, 5 from public.order_items i join public.orders o on o.id = i.order_id where o.buyer_id = auth.uid() and i.product_id is not null) x
    join public.products p on p.id = x.product_id where p.category_id is not null group by p.category_id),
  lives as (
    select distinct on (lp.product_id) lp.product_id, ls.id as stream_id
    from public.live_products lp join public.live_streams ls on ls.id = lp.stream_id
    where ls.status = 'live' and ls.visibility = 'public' order by lp.product_id, ls.started_at desc),
  boosted as (
    select distinct c.product_id from public.ad_campaigns c
     where c.status = 'active' and c.product_id is not null and c.starts_at <= now() and (c.ends_at is null or c.ends_at > now())),
  base as (
    select p, l.stream_id,
      (case when v_q is null then 0 else
         ts_rank(p.search, websearch_to_tsquery('simple', v_q)) * 4 + extensions.similarity(p.title, v_q) * 3 end) as rel,
      (select coalesce(sum(i.quantity), 0) from public.order_items i join public.orders o on o.id = i.order_id
        where i.product_id = p.id and o.status in ('paid','preparing','shipped','delivered','completed') and o.paid_at > now() - interval '30 days') as s30,
      s.rating as srating, s.rating_count as src, coalesce(s.response_rate, 0) as resp, s.status as sstatus,
      coalesce((select a.w from aff a where a.category_id = p.category_id), 0) as affw,
      exists (select 1 from public.product_promotions pp where pp.product_id = p.id and pp.status = 'active') as promo,
      (select count(distinct v.viewer) from public.product_views v where v.product_id = p.id and v.day > current_date - 7) as v7,
      exists (select 1 from boosted bb where bb.product_id = p.id) as boosted
    from public.products p join public.stores s on s.id = p.store_id
    left join lives l on l.product_id = p.id
    where p.status = 'published' and s.status = 'verified' and p.deleted_at is null
      and (p_store is null or p.store_id = p_store)
      and (p_category is null or p.category_id = p_category or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
      and (v_q is null or p.search @@ websearch_to_tsquery('simple', v_q) or p.title operator(extensions.%) v_q or p.title ilike '%' || v_q || '%')
      and (case v_mode
             when 'promotions' then exists (select 1 from public.product_promotions pp where pp.product_id = p.id and pp.status = 'active')
             when 'new' then p.created_at > now() - make_interval(days => (cfg->>'new_days')::int)
             when 'best_sellers' then p.sold_count > 0
             when 'verified' then exists (select 1 from public.certifications ce where ce.status = 'verified' and ce.store_id = p.store_id) or s.trademark_verified
             when 'fast_shipping' then coalesce(p.lead_max_days, 999) <= (cfg->>'fast_ship_days')::int and coalesce(p.stock, 0) >= greatest(p.moq, 1)
             when 'sponsored' then p.id in (select b.product_id from boosted b)
             when 'live' then l.stream_id is not null
             when 'local' then p_country is null or s.country_code = p_country
             else true end)),
  scored as (
    select b.*, (
      b.rel
      + ln(1 + b.s30) * 1.2 + ln(1 + (b.p).sold_count) * 0.4
      + (case when b.src > 0 then (b.srating - 3) * 0.5 else 0 end) + b.resp / 100 * 0.6
      + (case when (b.p).rating_count > 0 then ((b.p).rating - 3) * 0.6 else 0 end) + ln(1 + (b.p).rating_count) * 0.5
      + (case when coalesce((b.p).stock, 0) >= greatest((b.p).moq, 1) then 0.8 when (b.p).stock is null then 0 else -2 end)
      + (case when b.promo then 0.5 else 0 end)
      + (case when coalesce((b.p).lead_max_days, 30) <= 3 then 0.4 when coalesce((b.p).lead_max_days, 30) <= 7 then 0.2 else 0 end)
      + least(b.affw, 20) * 0.15 + ln(1 + b.v7) * 0.3
      + (case when b.stream_id is not null then 0.6 else 0 end)
      + (case when (b.p).created_at > now() - interval '14 days' then 0.4 else 0 end)) as score
    from base b),
  page as (
    select * from scored
    order by
      case when v_mode = 'best_sellers' then (p).sold_count end desc nulls last,
      case when v_mode = 'new' then (p).created_at end desc nulls last,
      case when v_mode = 'popular' then v7 end desc nulls last,
      case when v_mode = 'best_offers' then (case when (p).rating_count = 0 or (p).rating >= 4 then 0 else 1 end) end asc nulls last,
      case when v_mode = 'best_offers' then (p).price_min end asc nulls last,
      score desc, (p).id
    limit v_lim offset v_off)
  -- Un produit boosté porte toujours la mention « Sponsorisé »
  select coalesce(jsonb_agg(private.product_card(pg.p, cfg, pg.stream_id) || jsonb_build_object('sponsored', pg.boosted) order by pg.ord), '[]'::jsonb) into v_out
  from (select page.*, row_number() over () as ord from page) pg;
  -- Meilleures offres : seuls les produits qui portent vraiment le badge
  if v_mode = 'best_offers' then
    select coalesce(jsonb_agg(c), '[]'::jsonb) into v_out from jsonb_array_elements(v_out) c where c->'badges' ? 'best_offer' or c->'badges' ? 'sale' or c->'badges' ? 'price_drop';
  elsif v_mode = 'popular' then
    select coalesce(jsonb_agg(c), '[]'::jsonb) into v_out from jsonb_array_elements(v_out) c where c->'badges' ? 'popular' or (c->>'sold_count')::int > 0;
  end if;
  return v_out;
end $$;

-- Informations commerciales d'un produit (fiche produit) : la même carte, plus les paliers d'avant promotion
create or replace function public.product_commerce(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.products; pr public.product_promotions; v_live uuid; v_card jsonb; v_ship record; v_old jsonb;
begin
  select * into p from public.products where id = p_product and deleted_at is null
    and (status = 'published' or private.is_store_member(store_id) or private.has_permission('products.moderate'));
  if not found then return null; end if;
  select ls.id into v_live from public.live_products lp join public.live_streams ls on ls.id = lp.stream_id
   where lp.product_id = p.id and ls.status = 'live' and ls.visibility = 'public' order by ls.started_at desc limit 1;
  v_card := private.product_card(p, private.badge_cfg(), v_live);
  select * into pr from public.product_promotions where product_id = p.id and status = 'active';
  if pr.id is not null then
    select jsonb_agg(jsonb_build_object('min_qty', (x->>'min_qty')::int, 'price', private.buyer_price((x->>'seller')::numeric, p.store_id, p.id, p.currency)) order by (x->>'min_qty')::int)
      into v_old from jsonb_array_elements(coalesce(pr.original->'tiers', '[]'::jsonb)) x;
  end if;
  select * into v_ship from private.store_ship_days(p.store_id);
  return v_card || jsonb_build_object('old_tiers', v_old, 'promo_pct', pr.pct,
    'store_ship_median_days', case when v_ship.shipped >= 3 then v_ship.median_days end, 'store_shipped', v_ship.shipped);
end $$;

-- ============ 6. Tâche planifiée et droits ============
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-promotions';
    perform cron.schedule('elengi-promotions', '*/15 * * * *', 'select private.promo_tick()');
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.promo_start(uuid, numeric, int)', 'public.promo_stop(uuid)', 'public.store_promotions(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.feed_cards(text, text, uuid, text, uuid, int, int)', 'public.product_commerce(uuid)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  foreach f in array array['private.badge_cfg()', 'private.promo_apply(uuid, numeric)', 'private.promo_restore(uuid, text)', 'private.promo_tick()',
    'private.product_sales(uuid)', 'private.store_ship_days(uuid)', 'private.product_card(public.products, jsonb, uuid)', 'private.track_price()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
