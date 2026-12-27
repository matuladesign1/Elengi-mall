-- 0036 : publicités dans le fil de l'accueil et annonces Elengi Mall
-- * Bannière sponsorisée complète : titre, description, bouton personnalisable, image ou vidéo, couleur de fond.
-- * Deux nouveaux emplacements dans la grille de l'accueil : « Accueil : bannière dans le fil » (carrousel) et
--   « Accueil : boutique dans le fil ». Tarifs repris des emplacements existants, modifiables dans la console.
-- * Annonces Elengi Mall de l'accueil (gérées dans la console, permission marketing.manage).
-- * Carte produit : certifications vérifiées et « prix le plus bas depuis N jours » calculé sur l'historique réel.
-- Rien n'est supprimé ni modifié dans les comptes, commandes, produits ou campagnes existants.

alter table public.ad_campaigns
  add column if not exists subtitle text,
  add column if not exists cta_label text,
  add column if not exists video_path text,
  add column if not exists bg_color text;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_banner_extras_check;
alter table public.ad_campaigns add constraint ad_campaigns_banner_extras_check check (
  (subtitle is null or char_length(subtitle) <= 160) and (cta_label is null or char_length(cta_label) <= 24)
  and (bg_color is null or bg_color ~ '^#[0-9A-Fa-f]{6}$') and (video_path is null or char_length(video_path) <= 300));

insert into public.ad_placements (key, name, description, format, billing, needs_category, needs_query, currency, min_cpc, min_cpm,
  rate_daily, rate_weekly, rate_monthly, max_slots, per_request, is_active, sort)
select 'feed_banner', '{"fr":"Accueil : bannière dans le fil","en":"Home: banner in the feed"}'::jsonb,
  'Grande bannière (image ou vidéo, titre, description, bouton) entre les produits de l''accueil, en carrousel', 'banner',
  array['daily','weekly','monthly'], false, false, b.currency, null, null, b.rate_daily, b.rate_weekly, b.rate_monthly, 6, 6, true, 52
from public.ad_placements b where b.key = 'home_banner'
on conflict (key) do nothing;
insert into public.ad_placements (key, name, description, format, billing, needs_category, needs_query, currency, min_cpc, min_cpm,
  rate_daily, rate_weekly, rate_monthly, max_slots, per_request, is_active, sort)
select 'feed_store', '{"fr":"Accueil : boutique dans le fil","en":"Home: store in the feed"}'::jsonb,
  'Carte de boutique ou de fournisseur entre les produits de l''accueil', 'store',
  s.billing, false, false, s.currency, s.min_cpc, s.min_cpm, s.rate_daily, s.rate_weekly, s.rate_monthly, 6, 2, true, 54
from public.ad_placements s where s.key = 'home_store'
on conflict (key) do nothing;

-- Compléments d'une bannière : modifiables tant que la campagne est en brouillon ou refusée
create or replace function public.ads_campaign_extras(p_id uuid, p_subtitle text default null, p_cta text default null,
  p_video_path text default null, p_bg text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found then raise exception 'Campagne introuvable' using errcode = '22023'; end if;
  if not private.ads_can_manage(c.store_id) then raise exception 'Seuls le propriétaire et les gérants de la boutique gèrent la publicité' using errcode = '42501'; end if;
  if c.status not in ('draft', 'rejected') then raise exception 'Seule une campagne en brouillon ou refusée se modifie' using errcode = '22023'; end if;
  if c.kind <> 'banner' then raise exception 'Ces réglages concernent une bannière' using errcode = '22023'; end if;
  if nullif(trim(coalesce(p_video_path, '')), '') is not null and split_part(p_video_path, '/', 1) <> c.store_id::text then
    raise exception 'La vidéo doit être envoyée depuis votre boutique' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_bg, '')), '') is not null and p_bg !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Couleur invalide' using errcode = '22023'; end if;
  update public.ad_campaigns set subtitle = left(nullif(trim(coalesce(p_subtitle, '')), ''), 160), cta_label = left(nullif(trim(coalesce(p_cta, '')), ''), 24),
    video_path = nullif(trim(coalesce(p_video_path, '')), ''), bg_color = nullif(trim(coalesce(p_bg, '')), ''), updated_at = now()
  where id = p_id;
end $$;
revoke execute on function public.ads_campaign_extras(uuid, text, text, text, text) from public, anon;
grant execute on function public.ads_campaign_extras(uuid, text, text, text, text) to authenticated;

-- Annonces Elengi Mall (accueil) : choisies par l'équipe marketing, jamais présentées comme une boutique
create table if not exists public.home_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  subtitle text check (subtitle is null or char_length(subtitle) <= 160),
  cta_label text check (cta_label is null or char_length(cta_label) <= 24),
  image_path text check (image_path is null or image_path like 'home/%'),
  bg_color text check (bg_color is null or bg_color ~ '^#[0-9A-Fa-f]{6}$'),
  link_kind text not null check (link_kind in ('mode', 'category', 'store', 'product', 'live', 'search', 'url')),
  link_value text check (link_value is null or char_length(link_value) <= 300),
  starts_at timestamptz, ends_at timestamptz,
  sort int not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (link_kind <> 'url' or link_value ~ '^https://')
);
alter table public.home_banners enable row level security;
drop policy if exists home_banners_admin on public.home_banners;
create policy home_banners_admin on public.home_banners for all to authenticated
  using ((select private.has_permission('marketing.manage'))) with check ((select private.has_permission('marketing.manage')));

create or replace function public.home_banners_active() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'subtitle', b.subtitle, 'cta_label', b.cta_label, 'image_path', b.image_path,
    'bg_color', b.bg_color, 'link_kind', b.link_kind, 'link_value', b.link_value) order by b.sort, b.created_at), '[]'::jsonb)
  from public.home_banners b
  where b.is_active and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now());
$$;
grant execute on function public.home_banners_active() to anon, authenticated;

-- Images des annonces Elengi Mall : store-assets/home/… (équipe marketing seulement)
drop policy if exists home_banner_media_insert on storage.objects;
create policy home_banner_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'store-assets' and split_part(name, '/', 1) = 'home' and (select private.has_permission('marketing.manage')));
drop policy if exists home_banner_media_update on storage.objects;
create policy home_banner_media_update on storage.objects for update to authenticated
  using (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'home' and (select private.has_permission('marketing.manage')))
  with check (bucket_id = 'store-assets' and split_part(name, '/', 1) = 'home' and (select private.has_permission('marketing.manage')));
drop policy if exists home_banner_media_delete on storage.objects;
create policy home_banner_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'store-assets' and split_part(name, '/', 1) = 'home' and (select private.has_permission('marketing.manage')));

-- Vidéos des bannières sponsorisées : product-media accepte déjà les vidéos des boutiques ({boutique}/…)

-- Diffusion : la bannière renvoie ses compléments, la boutique ses informations de carte
CREATE OR REPLACE FUNCTION public.ads_serve(p_placement text, p_category uuid DEFAULT NULL::uuid, p_query text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_limit integer DEFAULT NULL::integer, p_country text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_product uuid DEFAULT NULL::uuid, p_defer boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pl public.ad_placements; cfg jsonb := private.boost_cfg(); v_uid uuid := auth.uid(); v_viewer text := private.ads_viewer(p_device);
  v_day date := private.ads_day(); v_q text := nullif(btrim(coalesce(p_query, '')), ''); v_words text[] := '{}'; v_need int := 0; v_boost boolean; v_lim int;
  v_country text; v_city text; v_cats uuid[] := '{}'; v_known uuid[] := '{}'; v_talks boolean := false; v_buys boolean := false; v_freq int;
  v_cat uuid := p_category; v_family uuid[] := '{}'; v_ip text; v_out jsonb := '[]'::jsonb; v_imp uuid; r record;
begin
  select * into pl from public.ad_placements where key = p_placement and key <> 'boost';
  if not found then return '[]'::jsonb; end if;
  v_boost := coalesce((cfg ->> 'enabled')::boolean, false)
    and pl.key in ('search', 'category', 'home_products', 'feed', 'product_page', 'home_store', 'stores', 'feed_store');
  if not pl.is_active and not v_boost then return '[]'::jsonb; end if;
  if pl.needs_query and v_q is null then return '[]'::jsonb; end if;
  if (pl.needs_category or pl.key = 'category') and p_category is null then return '[]'::jsonb; end if;
  if pl.key = 'product_page' then
    select category_id into v_cat from public.products where id = p_product;
    if v_cat is null then return '[]'::jsonb; end if;
  end if;
  -- rien en cours pour cet endroit : réponse immédiate
  if not exists (select 1 from public.ad_campaigns c where c.status = 'active' and now() >= c.starts_at and now() < c.ends_at
      and ((c.placement_key = pl.key and pl.is_active) or (v_boost and c.is_boost and c.kind = case pl.format when 'store' then 'featured_store' else 'sponsored_product' end))) then
    return '[]'::jsonb;
  end if;
  v_lim := least(greatest(coalesce(p_limit, pl.per_request), 1), pl.per_request);
  v_freq := greatest(coalesce((cfg ->> 'frequency')::int, 4), 1);
  v_ip := private.ads_ip();

  -- Le visiteur : pays et ville du profil, sinon ceux choisis dans l'application ; ce qu'il regarde ; les boutiques qu'il connaît
  if v_uid is not null then
    select country_code, city into v_country, v_city from public.profiles where id = v_uid;
    v_talks := exists (select 1 from public.conversations where buyer_id = v_uid);
    v_buys := exists (select 1 from public.orders where buyer_id = v_uid and paid_at is not null);
  end if;
  v_country := upper(coalesce(nullif(p_country, ''), v_country)); v_city := coalesce(nullif(btrim(v_city), ''), nullif(btrim(p_city), ''));
  if v_country !~ '^[A-Z]{2}$' then v_country := null; end if;
  if v_viewer is not null and v_boost then
    select coalesce(array_agg(distinct x.c), '{}') into v_cats from (
      select unnest(array[p.category_id, k.parent_id]) as c from public.product_views v join public.products p on p.id = v.product_id
        left join public.categories k on k.id = p.category_id
      where v.viewer = v_viewer and v.seen_at > now() - interval '28 days') x where x.c is not null;
    select coalesce(array_agg(distinct x.s), '{}') into v_known from (
      select p.store_id as s from public.product_views v join public.products p on p.id = v.product_id where v.viewer = v_viewer and v.seen_at > now() - interval '90 days'
      union all select store_id from public.store_follows where user_id = v_uid
      union all select store_id from public.conversations where buyer_id = v_uid
      union all select store_id from public.orders where buyer_id = v_uid
      union all select p.store_id from public.favorites f join public.products p on p.id = f.product_id where f.user_id = v_uid) x;
  end if;
  if pl.key = 'category' then
    select array_agg(id) into v_family from public.categories where id = p_category or parent_id = p_category;
  elsif pl.key = 'product_page' then
    select array_agg(id) into v_family from public.categories
    where id = v_cat or parent_id = (select parent_id from public.categories where id = v_cat);
  end if;
  if v_q is not null then
    select coalesce(array_agg(distinct w), '{}') into v_words from regexp_split_to_table(lower(v_q), '[^[:alnum:]]+') w
    where char_length(w) >= 3 and w not in ('les', 'des', 'une', 'pour', 'avec', 'sans', 'dans', 'sur', 'par', 'the', 'and', 'for', 'with');
    v_need := ceil(cardinality(v_words) / 2.0);
  end if;

  for r in
    with cand as (
      select c.id, c.store_id, c.product_id, c.billing, c.bid, c.title, c.image_path, c.is_boost, c.goal,
        c.subtitle, c.cta_label, c.video_path, c.bg_color,
        s.name as store_name, s.logo_path, s.city as store_city, s.rating as store_rating, s.rating_count as store_rating_count,
        s.banner_path as store_banner, s.followers_count as store_followers, s.created_at as store_created, s.country_code as store_country, s.description as store_description,
        p.title as product_title, p.price_min, p.price_max, p.currency as product_currency, p.unit, p.moq, p.sold_count, p.rating, p.rating_count,
        (case c.billing when 'cpc' then c.bid * 1000 * (c.clicks + 2) / (c.impressions + 100.0)
                        when 'cpm' then c.bid
                        else c.bid / private.ads_period_days(c.billing) end)
        * case when not c.is_boost then 1 else
            (case when p.category_id = any (v_cats) then 1.6 else 1 end)
          * (case when c.store_id = any (v_known) then 1.3 else 1 end)
          * (case when v_city is not null and lower(s.city) = lower(v_city) then 1.15 else 1 end)
          * (case when coalesce(p.rating_count, s.rating_count, 0) >= 3 and coalesce(p.rating, s.rating, 0) >= 4 then 1.1 else 1 end)
          * (case when pl.key = 'product_page' and p.category_id = v_cat then 1.5 else 1 end)
          * (case coalesce(c.goal, 'auto')
               when 'messages' then case when v_talks then 1.5 else 0.8 end
               when 'orders' then case when v_buys then 1.6 else 0.8 end
               when 'awareness' then case when exists (select 1 from private.ad_reach h where h.campaign_id = c.id and h.viewer = v_viewer) then 0.6 else 1.5 end
               when 'visits' then 1
               else case when v_talks or v_buys then 1.2 else 1 end end)
          * (case when v_viewer is not null and exists (select 1 from private.ad_impressions i where i.viewer = v_viewer and i.campaign_id = c.id and i.billable
                        and i.seen_at > now() - interval '30 minutes') then 0.3 else 1 end)
          end as weight
      from public.ad_campaigns c
      join public.stores s on s.id = c.store_id and s.status = 'verified'
      left join public.products p on p.id = c.product_id
      left join public.ad_campaign_daily d on d.campaign_id = c.id and d.day = v_day
      where c.status = 'active' and now() >= c.starts_at and now() < c.ends_at
        and (c.billing not in ('cpc', 'cpm') or c.spent < c.budget)
        and (c.product_id is null or p.status = 'published')
        and (pl.format <> 'product' or p.id is not null)
        and (v_uid is null or not private.is_store_member(c.store_id))
        and (p_product is null or c.product_id is distinct from p_product)
        and case when c.is_boost then
              v_boost and c.kind = case pl.format when 'store' then 'featured_store' else 'sponsored_product' end
              and (c.daily_budget is null or coalesce(d.spend, 0) < private.boost_pace(c.daily_budget, c.starts_at))
              and (v_viewer is null or (select count(*) from private.ad_impressions i where i.viewer = v_viewer and i.campaign_id = c.id and i.billable
                                        and i.seen_at >= private.ads_day_start()) < v_freq)
              and (pl.key not in ('category', 'product_page') or p.category_id = any (v_family))
              and (pl.key <> 'search' or (v_need > 0 and (select count(*) from unnest(v_words) w where p.search @@ to_tsquery('simple', w || ':*')) >= v_need))
              and case coalesce(c.audience ->> 'type', 'auto')
                    when 'warm' then c.store_id = any (v_known)
                    when 'custom' then
                      (coalesce(jsonb_array_length(c.audience -> 'countries'), 0) = 0 or (v_country is not null and c.audience -> 'countries' ? v_country))
                      and (coalesce(jsonb_array_length(c.audience -> 'cities'), 0) = 0
                           or exists (select 1 from jsonb_array_elements_text(c.audience -> 'cities') x where lower(x) = lower(v_city)))
                      and (coalesce(jsonb_array_length(c.audience -> 'categories'), 0) = 0
                           or exists (select 1 from jsonb_array_elements_text(c.audience -> 'categories') x where x::uuid = any (v_cats) or x::uuid = v_cat))
                    else true end
            else
              pl.is_active and c.placement_key = pl.key
              and (c.daily_budget is null or coalesce(d.spend, 0) < c.daily_budget)
              and (not pl.needs_category or c.category_id = p_category)
              and (pl.key not in ('category', 'product_page') or coalesce(c.category_id, p.category_id) = any (v_family))
              and (not pl.needs_query or (
                    (cardinality(c.keywords) > 0 and exists (select 1 from unnest(c.keywords) k where lower(v_q) like '%' || k || '%'))
                    or (cardinality(c.keywords) = 0 and p.id is not null and (p.search @@ websearch_to_tsquery('simple', v_q) or p.title ilike '%' || v_q || '%'))))
            end)
    select cand.*, (select m.path from public.product_media m where m.product_id = cand.product_id and m.kind = 'image' order by m.sort, m.created_at limit 1) as product_image
    from cand
    -- tirage pondéré : une annonce qui intéresse vraiment sort plus souvent, sans jamais cacher les autres
    order by -ln(greatest(random(), 1e-9)) / greatest(cand.weight, 1e-6)
    limit v_lim
  loop
    insert into private.ad_impressions (campaign_id, viewer, surface, country, city, ip)
    values (r.id, v_viewer, pl.key, v_country, left(v_city, 80), v_ip) returning id into v_imp;
    if not coalesce(p_defer, false) then perform private.ads_count(v_imp); end if;
    v_out := v_out || jsonb_build_object(
      'token', v_imp, 'campaign_id', r.id, 'placement', pl.key, 'format', pl.format, 'label', 'Sponsorisé', 'boost', r.is_boost, 'goal', r.goal,
      'store', jsonb_build_object('id', r.store_id, 'name', r.store_name, 'logo_path', r.logo_path, 'city', r.store_city, 'rating', r.store_rating, 'rating_count', r.store_rating_count,
        'banner_path', r.store_banner, 'followers', r.store_followers, 'created_at', r.store_created, 'country_code', r.store_country, 'verified', true,
        'description', left(r.store_description, 140)),
      'product', case when r.product_id is null then null else jsonb_build_object('id', r.product_id, 'title', r.product_title, 'price_min', r.price_min,
                   'price_max', r.price_max, 'currency', r.product_currency, 'unit', r.unit, 'moq', r.moq, 'image', r.product_image,
                   'sold_count', r.sold_count, 'rating', r.rating, 'rating_count', r.rating_count) end,
      'banner', case when pl.format = 'banner' then jsonb_build_object('title', r.title, 'image_path', r.image_path, 'subtitle', r.subtitle,
                  'cta_label', r.cta_label, 'video_path', r.video_path, 'bg_color', r.bg_color) end);
  end loop;
  return v_out;
end $function$;

-- Carte produit : certifications et prix le plus bas depuis N jours
CREATE OR REPLACE FUNCTION private.product_card(p public.products, p_cfg jsonb, p_live uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.stores; pr public.product_promotions; v_sales record; v_ship record; v_views bigint; v_med numeric;
  v_old_min numeric; v_old_max numeric; v_ref numeric; v_badges text[] := '{}'; v_img text; v_rr numeric; v_cert boolean;
  v_certs text[]; v_since timestamptz; v_low int;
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
  -- Certifications vérifiées (au plus deux noms) et « prix le plus bas depuis N jours » (historique réel d'au moins 30 jours)
  select coalesce(array_agg(x.name), '{}') into v_certs from (
    select distinct on (lower(ce.name)) ce.name from public.certifications ce
     where ce.status = 'verified' and (ce.valid_until is null or ce.valid_until >= current_date)
       and (ce.product_id = p.id or (ce.product_id is null and ce.store_id = p.store_id))
     order by lower(ce.name), (ce.product_id is null) limit 2) x;
  if p.price_min is not null then
    select min(h.recorded_at) into v_since from public.product_price_history h where h.product_id = p.id and h.recorded_at > now() - interval '180 days';
    if v_since is not null and v_since < now() - interval '30 days' and not exists (
        select 1 from public.product_price_history h where h.product_id = p.id and h.recorded_at > now() - interval '180 days' and h.price_min < p.price_min) then
      v_low := floor(extract(epoch from (now() - v_since)) / 86400)::int;
    end if;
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
    'lead_min_days', p.lead_min_days, 'lead_max_days', p.lead_max_days, 'certified', v_cert, 'certs', to_jsonb(v_certs), 'lowest_days', v_low,
    'live_stream_id', p_live, 'badges', to_jsonb(v_badges), 'category_id', p.category_id,
    'store', jsonb_build_object('id', s.id, 'name', s.name, 'verified', s.status = 'verified', 'created_at', s.created_at,
      'country_code', s.country_code, 'logo_path', s.logo_path, 'rating', s.rating, 'response_rate', s.response_rate));
end $function$;
