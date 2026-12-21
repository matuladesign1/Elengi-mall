-- Elengi Mall · 0031 · Boost : la publicité en une page, pour chaque vendeur
--
-- · Un boost met en avant un produit publié, ou la boutique, sur plusieurs endroits de l'application à la fois (fil d'accueil,
--   recherche, catégories, fiches produits, boutiques à la une). Le vendeur choisit seulement un objectif, une audience, un budget
--   par jour et une durée ; Elengi Mall choisit où et à qui le montrer.
-- · Prix : au clic réel (visites, messages, commandes) ou aux 1 000 affichages réels (notoriété). Le budget est réservé sur le crédit
--   prépayé, jamais dépassé, et ce qui n'est pas dépensé revient au crédit.
-- · Diffusion : enchère pondérée par le taux de clic constaté, l'intérêt du visiteur, l'objectif et la qualité du produit ; budget du
--   jour étalé sur la journée ; nombre d'affichages par personne limité.
-- · Résultats : personnes atteintes, affichages, visites, messages et commandes venus d'un clic dans les 7 jours, montant vendu.
-- · Audience : seules les données que la plateforme a vraiment (pays, ville, catégories regardées, lien avec la boutique).
--   Ni âge ni sexe : ils ne sont pas demandés aux clients.
-- · Corrigé au passage : une campagne au forfait s'arrêtait dès que son dernier jour était facturé, donc jusqu'à un jour trop tôt ;
--   elle dure maintenant jusqu'à sa date de fin. Et chaque affichage n'écrit plus une ligne au journal d'audit.

-- ============ 1. Réglages ============
insert into public.platform_settings (key, value) values ('boost',
  '{"enabled":true,"cpc":0.05,"cpm":0.5,"min_daily":1,"max_daily":500,"max_days":30,"auto_approve":true,"manual_above":200,"frequency":4}')
on conflict (key) do nothing;

create or replace function private.boost_cfg() returns jsonb
language sql stable security definer set search_path = '' as $$
  select '{"enabled":true,"cpc":0.05,"cpm":0.5,"min_daily":1,"max_daily":500,"max_days":30,"auto_approve":true,"manual_above":200,"frequency":4}'::jsonb
      || coalesce((select value from public.platform_settings where key = 'boost' and jsonb_typeof(value) = 'object'), '{}'::jsonb);
$$;

create or replace function public.boost_settings_save(p_enabled boolean, p_cpc numeric, p_cpm numeric, p_min_daily numeric, p_max_daily numeric,
  p_max_days int, p_auto boolean, p_manual_above numeric, p_frequency int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if coalesce(p_cpc, 0) < 0.01 or p_cpc > 50 then raise exception 'Le prix d''une visite doit être compris entre 0,01 et 50' using errcode = '22023'; end if;
  if coalesce(p_cpm, 0) < 0.05 or p_cpm > 200 then raise exception 'Le prix de 1 000 affichages doit être compris entre 0,05 et 200' using errcode = '22023'; end if;
  if coalesce(p_min_daily, 0) < p_cpc or coalesce(p_max_daily, 0) < p_min_daily or p_max_daily > 100000 then
    raise exception 'Le budget minimum par jour doit couvrir une visite et rester sous le maximum' using errcode = '22023';
  end if;
  if coalesce(p_max_days, 0) not between 1 and 90 then raise exception 'La durée maximale est comprise entre 1 et 90 jours' using errcode = '22023'; end if;
  if coalesce(p_frequency, 0) not between 1 and 20 then raise exception 'Le nombre d''affichages par personne et par jour est compris entre 1 et 20' using errcode = '22023'; end if;
  v := jsonb_build_object('enabled', coalesce(p_enabled, false), 'cpc', round(p_cpc, 4), 'cpm', round(p_cpm, 4), 'min_daily', round(p_min_daily, 2),
    'max_daily', round(p_max_daily, 2), 'max_days', p_max_days, 'auto_approve', coalesce(p_auto, false),
    'manual_above', round(greatest(coalesce(p_manual_above, 0), 0), 2), 'frequency', p_frequency);
  insert into public.platform_settings (key, value, updated_by) values ('boost', v, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  update public.ad_placements set min_cpc = round(p_cpc, 4), min_cpm = round(p_cpm, 4), updated_at = now(), updated_by = auth.uid() where key = 'boost';
  return v;
end $$;

-- Nouveaux endroits de l'application. « boost » n'est pas un endroit : c'est le type de campagne qui choisit seul où s'afficher.
insert into public.ad_placements (key, name, description, format, billing, needs_category, needs_query, min_cpc, min_cpm, rate_daily, max_slots, per_request, is_active, sort) values
  ('boost', '{"fr":"Boost automatique","en":"Automatic boost"}', 'Produit ou boutique montré partout où il peut intéresser', 'product', array['cpc','cpm'], false, false, 0.05, 0.50, null, null, 4, true, 0),
  ('feed', '{"fr":"Fil d''accueil","en":"Home feed"}', 'Produit sponsorisé parmi les produits du fil d''accueil', 'product', array['cpc','cpm'], false, false, 0.05, 0.50, null, null, 4, false, 5),
  ('product_page', '{"fr":"Fiches produits","en":"Product pages"}', 'Produit sponsorisé sous la fiche d''un produit de la même famille', 'product', array['cpc','cpm'], false, false, 0.05, 0.50, null, null, 6, false, 25),
  ('stores', '{"fr":"Onglet Fournisseurs","en":"Suppliers tab"}', 'Boutique sponsorisée en tête de la liste des fournisseurs', 'store', array['daily','weekly'], false, false, null, null, 2, 4, 2, false, 45)
on conflict (key) do nothing;

-- ============ 2. Données ============
alter table public.ad_campaigns
  add column is_boost boolean not null default false,
  add column goal text check (goal in ('auto', 'visits', 'messages', 'orders', 'awareness')),
  add column audience jsonb,
  add column days int check (days between 1 and 366),
  add column auto_approved boolean not null default false,
  add column reach int not null default 0,
  add column messages int not null default 0,
  add column orders_count int not null default 0,
  add column follows int not null default 0,
  add column revenue_usd numeric(14,2) not null default 0,
  add column results_at timestamptz;
create index ad_campaigns_boost_idx on public.ad_campaigns (kind, status) where is_boost and status = 'active';
create index ad_campaigns_store_created_idx on public.ad_campaigns (store_id, created_at desc);
-- Un produit retiré n'efface plus l'historique de ses campagnes
alter table public.ad_campaigns drop constraint ad_campaigns_product_id_fkey;
alter table public.ad_campaigns add constraint ad_campaigns_product_id_fkey foreign key (product_id) references public.products(id) on delete set null;

-- Le journal garde les décisions (création, état, budget, prix, dates, audience), pas chaque affichage
drop trigger ad_campaigns_audit on public.ad_campaigns;
create trigger ad_campaigns_audit_insert after insert on public.ad_campaigns for each row execute function private.audit();
create trigger ad_campaigns_audit after update on public.ad_campaigns for each row
  when ((old.status, old.budget, old.daily_budget, old.bid, old.starts_at, old.ends_at, old.audience, old.goal, old.reject_reason)
        is distinct from (new.status, new.budget, new.daily_budget, new.bid, new.starts_at, new.ends_at, new.audience, new.goal, new.reject_reason))
  execute function private.audit();

alter table private.ad_impressions
  add column surface text,
  add column country text,
  add column city text,
  add column ip text,
  add column seen_at timestamptz,
  add column cost numeric(14,6) not null default 0;
update private.ad_impressions i set seen_at = served_at, surface = (select c.placement_key from public.ad_campaigns c where c.id = i.campaign_id);
create index ad_impressions_campaign_idx on private.ad_impressions (campaign_id, seen_at desc) where billable;
create index ad_impressions_ip_idx on private.ad_impressions (campaign_id, ip, seen_at desc) where billable and ip is not null;
create index ad_impressions_click_idx on private.ad_impressions (clicked_at desc) where click_billable;
create index if not exists product_views_seen_idx on public.product_views (seen_at desc);

-- Personnes atteintes par une campagne (une ligne par personne)
create table private.ad_reach (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  viewer text not null,
  first_at timestamptz not null default now(),
  primary key (campaign_id, viewer));
create index ad_reach_first_idx on private.ad_reach (first_at);
insert into private.ad_reach (campaign_id, viewer, first_at)
  select campaign_id, viewer, min(served_at) from private.ad_impressions where billable and viewer is not null group by 1, 2;
update public.ad_campaigns c set reach = x.n from (select campaign_id, count(*) n from private.ad_reach group by 1) x where x.campaign_id = c.id;

-- Résultats par endroit, pays et ville
create table public.ad_campaign_split (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  kind text not null check (kind in ('surface', 'country', 'city')),
  key text not null check (char_length(key) <= 80),
  impressions int not null default 0,
  clicks int not null default 0,
  spend numeric(18,6) not null default 0,
  primary key (campaign_id, kind, key));
alter table public.ad_campaign_split enable row level security;
create policy ad_campaign_split_read on public.ad_campaign_split for select to authenticated
  using (exists (select 1 from public.ad_campaigns c where c.id = campaign_id
                 and ((select private.is_store_member(c.store_id)) or (select private.has_permission('marketing.manage')) or (select private.has_permission('payments.read')))));
revoke insert, update, delete, truncate on public.ad_campaign_split from anon, authenticated;
grant select on public.ad_campaign_split to authenticated;
insert into public.ad_campaign_split (campaign_id, kind, key, impressions, clicks, spend)
  select id, 'surface', placement_key, impressions, clicks, spent from public.ad_campaigns where placement_key is not null and impressions > 0;

-- Messages, commandes et abonnements venus d'un clic sur une annonce
create table private.ad_conversions (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  kind text not null check (kind in ('message', 'order', 'follow')),
  ref uuid not null,
  viewer text not null,
  at timestamptz not null,
  clicked_at timestamptz not null,
  amount_usd numeric(14,2) not null default 0,
  primary key (campaign_id, kind, ref));
create index ad_conversions_at_idx on private.ad_conversions (at desc);

alter table public.ad_topups add column campaign_id uuid references public.ad_campaigns(id) on delete set null;
comment on column public.ad_topups.campaign_id is 'Boost à lancer dès que cette recharge est payée';

-- ============ 3. Outils ============
-- Adresse réseau du visiteur, brouillée et changée chaque jour : sert seulement à limiter les clics répétés sans compte
create or replace function private.ads_ip() returns text
language plpgsql stable set search_path = '' as $$
declare h jsonb; v text;
begin
  h := nullif(current_setting('request.headers', true), '')::jsonb;
  v := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
  return case when v is null then null else left(md5(v || private.ads_day()::text || 'elengi-ads'), 20) end;
exception when others then return null;
end $$;

create or replace function private.ads_day_start() returns timestamptz
language sql stable set search_path = '' as $$ select private.ads_day()::timestamp at time zone 'Africa/Kinshasa' $$;

-- Part du budget du jour déjà utilisable : elle grandit avec la journée, pour ne pas tout dépenser le matin
create or replace function private.boost_pace(p_daily numeric, p_starts timestamptz) returns numeric
language sql stable set search_path = '' as $$
  select p_daily * least(1, 0.25 + extract(epoch from now() - greatest(private.ads_day_start(), p_starts))
    / greatest(3600, extract(epoch from private.ads_day_start() + interval '1 day' - greatest(private.ads_day_start(), p_starts))));
$$;

create or replace function private.ads_split_add(p_campaign uuid, p_surface text, p_country text, p_city text, p_imp int, p_click int, p_spend numeric) returns void
language sql security definer set search_path = '' as $$
  insert into public.ad_campaign_split as s (campaign_id, kind, key, impressions, clicks, spend)
  select p_campaign, x.kind, left(x.key, 80), p_imp, p_click, coalesce(p_spend, 0)
  from (values ('surface', p_surface), ('country', p_country), ('city', p_city)) x(kind, key) where nullif(btrim(x.key), '') is not null
  on conflict (campaign_id, kind, key) do update set impressions = s.impressions + excluded.impressions, clicks = s.clicks + excluded.clicks, spend = s.spend + excluded.spend;
$$;

-- Débite la campagne sans jamais dépasser le budget total ni celui du jour. Une campagne au forfait dure jusqu'à sa date de fin,
-- même quand tout son budget est déjà facturé.
create or replace function private.ads_charge(p_campaign uuid, p_amount numeric, p_ignore_daily boolean default false) returns numeric
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_today numeric; v_charge numeric; v_day date := private.ads_day(); v_done boolean;
begin
  if p_amount <= 0 then return 0; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  select coalesce(spend, 0) into v_today from public.ad_campaign_daily where campaign_id = c.id and day = v_day;
  v_charge := least(p_amount, c.budget - c.spent);
  if not p_ignore_daily and c.daily_budget is not null then v_charge := least(v_charge, c.daily_budget - coalesce(v_today, 0)); end if;
  if v_charge <= 0 then return 0; end if;
  v_done := c.billing in ('cpc', 'cpm') and c.spent + v_charge >= c.budget;
  update public.ad_campaigns set spent = spent + v_charge,
    status = case when v_done then 'ended' else status end,
    ended_at = case when v_done then now() else ended_at end,
    end_reason = case when v_done then 'budget' else end_reason end
  where id = c.id;
  insert into public.ad_campaign_daily (campaign_id, day, spend) values (c.id, v_day, v_charge)
  on conflict (campaign_id, day) do update set spend = public.ad_campaign_daily.spend + excluded.spend;
  return v_charge;
end $$;

-- ============ 4. Diffusion ============
-- Un affichage compte quand l'annonce est vraiment à l'écran : une fois par personne et par campagne toutes les 30 minutes
create or replace function private.ads_count(p_imp uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare i private.ad_impressions; c public.ad_campaigns; v_bill boolean; v_new int := 0; v_cost numeric := 0;
begin
  select * into i from private.ad_impressions where id = p_imp for update;
  if not found or i.seen_at is not null then return false; end if;
  select * into c from public.ad_campaigns where id = i.campaign_id;
  v_bill := i.viewer is not null and c.status = 'active'
    and not exists (select 1 from private.ad_impressions x where x.viewer = i.viewer and x.campaign_id = i.campaign_id and x.billable and x.seen_at > now() - interval '30 minutes')
    and (select count(*) from (select 1 from private.ad_impressions x where x.viewer = i.viewer and x.billable and x.seen_at > now() - interval '1 hour' limit 100) q) < 100
    and (i.ip is null or i.viewer not like 'd:%'
         or (select count(*) from (select 1 from private.ad_impressions x where x.campaign_id = i.campaign_id and x.ip = i.ip and x.billable and x.seen_at > now() - interval '24 hours' limit 60) q) < 60);
  update private.ad_impressions set seen_at = now(), billable = v_bill where id = i.id;
  if not v_bill then return false; end if;
  insert into private.ad_reach (campaign_id, viewer) values (c.id, i.viewer) on conflict do nothing;
  get diagnostics v_new = row_count;
  update public.ad_campaigns set impressions = impressions + 1, reach = reach + v_new where id = c.id;
  insert into public.ad_campaign_daily (campaign_id, day, impressions) values (c.id, private.ads_day(), 1)
  on conflict (campaign_id, day) do update set impressions = public.ad_campaign_daily.impressions + 1;
  if c.billing = 'cpm' then
    v_cost := private.ads_charge(c.id, c.bid / 1000);
    if v_cost > 0 then update private.ad_impressions set cost = cost + v_cost where id = i.id; end if;
  end if;
  perform private.ads_split_add(c.id, i.surface, i.country, i.city, 1, 0, v_cost);
  return true;
end $$;

drop function public.ads_serve(text, uuid, text, text, int);
create function public.ads_serve(p_placement text, p_category uuid default null, p_query text default null, p_device text default null,
  p_limit int default null, p_country text default null, p_city text default null, p_product uuid default null, p_defer boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pl public.ad_placements; cfg jsonb := private.boost_cfg(); v_uid uuid := auth.uid(); v_viewer text := private.ads_viewer(p_device);
  v_day date := private.ads_day(); v_q text := nullif(btrim(coalesce(p_query, '')), ''); v_words text[] := '{}'; v_need int := 0; v_boost boolean; v_lim int;
  v_country text; v_city text; v_cats uuid[] := '{}'; v_known uuid[] := '{}'; v_talks boolean := false; v_buys boolean := false; v_freq int;
  v_cat uuid := p_category; v_family uuid[] := '{}'; v_ip text; v_out jsonb := '[]'::jsonb; v_imp uuid; r record;
begin
  select * into pl from public.ad_placements where key = p_placement and key <> 'boost';
  if not found then return '[]'::jsonb; end if;
  v_boost := coalesce((cfg ->> 'enabled')::boolean, false)
    and pl.key in ('search', 'category', 'home_products', 'feed', 'product_page', 'home_store', 'stores');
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
        s.name as store_name, s.logo_path, s.city as store_city, s.rating as store_rating, s.rating_count as store_rating_count,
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
      'store', jsonb_build_object('id', r.store_id, 'name', r.store_name, 'logo_path', r.logo_path, 'city', r.store_city, 'rating', r.store_rating, 'rating_count', r.store_rating_count),
      'product', case when r.product_id is null then null else jsonb_build_object('id', r.product_id, 'title', r.product_title, 'price_min', r.price_min,
                   'price_max', r.price_max, 'currency', r.product_currency, 'unit', r.unit, 'moq', r.moq, 'image', r.product_image,
                   'sold_count', r.sold_count, 'rating', r.rating, 'rating_count', r.rating_count) end,
      'banner', case when pl.format = 'banner' then jsonb_build_object('title', r.title, 'image_path', r.image_path) end);
  end loop;
  return v_out;
end $$;

-- L'application signale les annonces arrivées à l'écran
create or replace function public.ads_seen(p_tokens uuid[], p_device text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_viewer text := private.ads_viewer(p_device); t uuid; n int := 0;
begin
  if p_tokens is null or cardinality(p_tokens) > 20 then return 0; end if;
  for t in select i.id from private.ad_impressions i where i.id = any (p_tokens) and i.seen_at is null
             and i.served_at > now() - interval '2 hours' and i.viewer is not distinct from v_viewer loop
    if private.ads_count(t) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Clic : compté seulement s'il suit un affichage réel servi à ce visiteur, une fois par personne et par campagne en 24 heures
create or replace function public.ads_click(p_token uuid, p_device text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i private.ad_impressions; c public.ad_campaigns; v_viewer text := private.ads_viewer(p_device); v_bill boolean := false; v_day date := private.ads_day(); v_cost numeric := 0;
begin
  select * into i from private.ad_impressions where id = p_token;
  if not found then return null; end if;
  if i.seen_at is null and i.served_at > now() - interval '2 hours' and i.viewer is not distinct from v_viewer then perform private.ads_count(i.id); end if;
  select * into i from private.ad_impressions where id = p_token for update;
  select * into c from public.ad_campaigns where id = i.campaign_id;
  if i.clicked_at is null and i.served_at > now() - interval '2 hours' and i.viewer is not distinct from v_viewer then
    v_bill := v_viewer is not null and c.status = 'active' and now() < c.ends_at
      and (auth.uid() is null or not private.is_store_member(c.store_id))
      and not exists (select 1 from private.ad_impressions x where x.viewer = v_viewer and x.campaign_id = c.id and x.click_billable
                      and x.clicked_at > now() - interval '24 hours')
      and (i.ip is null or v_viewer not like 'd:%'
           or (select count(*) from (select 1 from private.ad_impressions x where x.campaign_id = c.id and x.ip = i.ip and x.click_billable
                                     and x.clicked_at > now() - interval '24 hours' limit 10) q) < 10);
    update private.ad_impressions set clicked_at = now(), click_billable = v_bill where id = i.id;
    if v_bill then
      update public.ad_campaigns set clicks = clicks + 1 where id = c.id;
      insert into public.ad_campaign_daily (campaign_id, day, clicks) values (c.id, v_day, 1)
      on conflict (campaign_id, day) do update set clicks = public.ad_campaign_daily.clicks + 1;
      if c.billing = 'cpc' then
        v_cost := private.ads_charge(c.id, c.bid);
        if v_cost > 0 then update private.ad_impressions set cost = cost + v_cost where id = i.id; end if;
      end if;
      perform private.ads_split_add(c.id, i.surface, i.country, i.city, 0, 1, v_cost);
    end if;
  end if;
  return jsonb_build_object('product_id', c.product_id, 'store_id', c.store_id, 'category_id', c.category_id, 'goal', c.goal, 'counted', v_bill);
end $$;

-- ============ 5. Résultats : ce que les clics ont apporté dans les 7 jours ============
create or replace function private.ads_convert() returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; k int;
begin
  -- Messages : le client qui a cliqué écrit à la boutique (une fois par discussion et par campagne)
  insert into private.ad_conversions (campaign_id, kind, ref, viewer, at, clicked_at)
  select distinct on (v.id) i.campaign_id, 'message', v.id, i.viewer, m.at, i.clicked_at
  from private.ad_impressions i join public.ad_campaigns c on c.id = i.campaign_id
  join public.conversations v on v.store_id = c.store_id and v.buyer_id = private.try_uuid(i.viewer)
  join lateral (select min(x.created_at) as at from public.messages x where x.conversation_id = v.id and x.sender_id = v.buyer_id
                and x.created_at >= i.clicked_at and x.created_at < i.clicked_at + interval '7 days') m on m.at is not null
  where i.click_billable and i.clicked_at > now() - interval '14 days'
  order by v.id, i.clicked_at desc
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;
  -- Commandes payées : celles qui contiennent le produit boosté, ou toute commande à la boutique boostée
  insert into private.ad_conversions (campaign_id, kind, ref, viewer, at, clicked_at, amount_usd)
  select distinct on (o.id) i.campaign_id, 'order', o.id, i.viewer, o.created_at, i.clicked_at,
    round(coalesce(private.to_usd(case when c.product_id is null then o.subtotal - o.discount_amount
      else (select sum(t.line_total) from public.order_items t where t.order_id = o.id and t.product_id = c.product_id) end, o.currency), 0), 2)
  from private.ad_impressions i join public.ad_campaigns c on c.id = i.campaign_id
  join public.orders o on o.store_id = c.store_id and o.buyer_id = private.try_uuid(i.viewer) and o.paid_at is not null
    and o.status not in ('cancelled', 'refunded') and o.created_at >= i.clicked_at and o.created_at < i.clicked_at + interval '7 days'
  where i.click_billable and i.clicked_at > now() - interval '21 days'
    and (c.product_id is null or exists (select 1 from public.order_items t where t.order_id = o.id and t.product_id = c.product_id))
  order by o.id, i.clicked_at desc
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;
  delete from private.ad_conversions x using public.orders o where x.kind = 'order' and o.id = x.ref and o.status in ('cancelled', 'refunded');
  -- Abonnés gagnés
  insert into private.ad_conversions (campaign_id, kind, ref, viewer, at, clicked_at)
  select distinct on (f.user_id, f.store_id) i.campaign_id, 'follow', f.user_id, i.viewer, f.created_at, i.clicked_at
  from private.ad_impressions i join public.ad_campaigns c on c.id = i.campaign_id
  join public.store_follows f on f.store_id = c.store_id and f.user_id = private.try_uuid(i.viewer)
    and f.created_at >= i.clicked_at and f.created_at < i.clicked_at + interval '7 days'
  where i.click_billable and i.clicked_at > now() - interval '14 days'
  order by f.user_id, f.store_id, i.clicked_at desc
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;
  update public.ad_campaigns c set messages = x.m, orders_count = x.o, follows = x.f, revenue_usd = x.r, results_at = now()
  from (select q.id, count(v.ref) filter (where v.kind = 'message') as m, count(v.ref) filter (where v.kind = 'order') as o,
               count(v.ref) filter (where v.kind = 'follow') as f, coalesce(sum(v.amount_usd), 0) as r
        from public.ad_campaigns q left join private.ad_conversions v on v.campaign_id = q.id
        where q.clicks > 0 group by q.id) x
  where x.id = c.id and (c.messages, c.orders_count, c.follows, c.revenue_usd) is distinct from (x.m::int, x.o::int, x.f::int, x.r::numeric(14,2));
  return n;
end $$;

-- ============ 6. Le boost : réglage, lancement, ajout de budget ============
create or replace function private.boost_audience(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_type text := coalesce(nullif(p ->> 'type', ''), 'auto'); v_co jsonb; v_ci jsonb; v_ca jsonb;
begin
  if v_type not in ('auto', 'warm', 'custom') then raise exception 'Audience inconnue' using errcode = '22023'; end if;
  if v_type <> 'custom' then return jsonb_build_object('type', v_type); end if;
  select coalesce(jsonb_agg(c.code order by c.code), '[]') into v_co from public.countries c
    where jsonb_typeof(p -> 'countries') = 'array' and p -> 'countries' ? c.code;
  select coalesce(jsonb_agg(x.v order by x.v), '[]') into v_ci from (select distinct left(btrim(e), 80) as v
    from jsonb_array_elements_text(case when jsonb_typeof(p -> 'cities') = 'array' then p -> 'cities' else '[]' end) e where btrim(e) <> '' limit 40) x;
  select coalesce(jsonb_agg(c.id order by c.sort), '[]') into v_ca from public.categories c
    where jsonb_typeof(p -> 'categories') = 'array' and p -> 'categories' ? c.id::text and c.is_active;
  if jsonb_array_length(v_co) > 60 or jsonb_array_length(v_ca) > 40 then raise exception 'Audience trop détaillée' using errcode = '22023'; end if;
  if jsonb_array_length(v_co) + jsonb_array_length(v_ci) + jsonb_array_length(v_ca) = 0 then
    raise exception 'Choisissez au moins un pays, une ville ou une catégorie' using errcode = '22023';
  end if;
  return jsonb_build_object('type', 'custom', 'countries', v_co, 'cities', v_ci, 'categories', v_ca);
end $$;

-- Lance un boost en brouillon si le crédit le couvre. Diffusion immédiate, ou vérification par l'équipe quand un point le demande.
create or replace function private.boost_submit(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; cfg jsonb := private.boost_cfg(); v_free numeric; v_why text;
begin
  select * into c from public.ad_campaigns where id = p_id and is_boost for update;
  if not found then raise exception 'Boost introuvable' using errcode = '22023'; end if;
  if c.status not in ('draft', 'rejected') then return jsonb_build_object('id', c.id, 'status', c.status, 'missing', 0); end if;
  if not coalesce((cfg ->> 'enabled')::boolean, false) then raise exception 'Le Boost est momentanément fermé' using errcode = '22023'; end if;
  if c.kind = 'sponsored_product' and not exists (select 1 from public.products where id = c.product_id and store_id = c.store_id and status = 'published') then
    raise exception 'Ce produit n''est plus en ligne : publiez-le avant de le booster' using errcode = '22023';
  end if;
  perform 1 from public.stores where id = c.store_id for update;  -- une seule réservation à la fois par boutique
  v_free := private.ads_credit(c.store_id, c.currency) - private.ads_reserved(c.store_id, c.currency, c.id);
  if v_free < c.budget then
    return jsonb_build_object('id', c.id, 'status', 'draft', 'missing', round(c.budget - greatest(v_free, 0), 2), 'available', greatest(v_free, 0), 'budget', c.budget, 'currency', c.currency);
  end if;
  v_why := case
    when not coalesce((cfg ->> 'auto_approve')::boolean, true) then 'réglage'
    when coalesce((cfg ->> 'manual_above')::numeric, 0) > 0 and c.budget > (cfg ->> 'manual_above')::numeric then 'budget élevé'
    when exists (select 1 from public.product_reports r where r.product_id = c.product_id and r.status = 'open') then 'produit signalé'
    when c.reviewed_by is not null then 'refusé une première fois'
    when exists (select 1 from public.ad_campaigns o where o.store_id = c.store_id and o.id <> c.id and o.end_reason = 'removed'
                 and o.ended_at > now() - interval '90 days') then 'annonce récemment retirée par l''équipe' end;
  update public.ad_campaigns set status = case when v_why is null then 'active' else 'pending' end, submitted_at = now(), updated_at = now(), reject_reason = null,
    starts_at = now(), ends_at = now() + make_interval(days => c.days), auto_approved = v_why is null, reviewed_at = case when v_why is null then now() end, reviewed_by = null
  where id = c.id;
  if v_why is null then
    perform private.notify_store(c.store_id, 'ad_approved', 'Boost lancé',
      format('« %s » est maintenant montré aux clients, pendant %s jour%s.', coalesce(c.title, c.name), c.days, case when c.days > 1 then 's' else '' end), jsonb_build_object('campaign_id', c.id));
  else
    perform private.notify_permission('marketing.manage', 'ad_review', 'Boost à valider (' || v_why || ')',
      (select name from public.stores where id = c.store_id) || ' : ' || coalesce(c.title, c.name) || ', ' || c.budget || ' ' || c.currency, jsonb_build_object('campaign_id', c.id));
  end if;
  return jsonb_build_object('id', c.id, 'status', case when v_why is null then 'active' else 'pending' end, 'missing', 0, 'budget', c.budget, 'currency', c.currency);
end $$;

create or replace function public.boost_launch(p_store uuid, p_product uuid, p_goal text, p_audience jsonb, p_daily numeric, p_days int, p_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := private.boost_cfg(); c public.ad_campaigns; p public.products; v_aud jsonb; v_daily numeric := round(coalesce(p_daily, 0), 2); v_bill text; v_bid numeric;
  v_title text; v_other uuid; v_id uuid; v_cat uuid;
begin
  if not private.ads_can_manage(p_store) then raise exception 'Seuls le propriétaire et les gérants de la boutique gèrent la publicité' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores where id = p_store and status = 'verified') then
    raise exception 'Votre boutique doit être vérifiée pour faire un boost' using errcode = '22023';
  end if;
  if not coalesce((cfg ->> 'enabled')::boolean, false) then raise exception 'Le Boost est momentanément fermé' using errcode = '22023'; end if;
  if coalesce(p_goal, '') not in ('auto', 'visits', 'messages', 'orders', 'awareness') then raise exception 'Choisissez un objectif' using errcode = '22023'; end if;
  if v_daily < (cfg ->> 'min_daily')::numeric or v_daily > (cfg ->> 'max_daily')::numeric then
    raise exception 'Le budget par jour doit être compris entre % et % USD', cfg ->> 'min_daily', cfg ->> 'max_daily' using errcode = '22023';
  end if;
  if coalesce(p_days, 0) not between 1 and (cfg ->> 'max_days')::int then raise exception 'La durée doit être comprise entre 1 et % jours', cfg ->> 'max_days' using errcode = '22023'; end if;
  v_aud := private.boost_audience(coalesce(p_audience, '{}'::jsonb));
  if p_product is not null then
    select * into p from public.products where id = p_product and store_id = p_store and deleted_at is null;
    if not found then raise exception 'Produit introuvable dans votre boutique' using errcode = '22023'; end if;
    if p.status <> 'published' then raise exception 'Seul un produit en ligne peut être boosté' using errcode = '22023'; end if;
    v_title := p.title; v_cat := p.category_id;
  else
    select name into v_title from public.stores where id = p_store;
  end if;
  select o.id into v_other from public.ad_campaigns o where o.store_id = p_store and o.is_boost and o.product_id is not distinct from p_product
    and o.status in ('active', 'paused', 'pending') and o.id is distinct from p_id limit 1;
  if v_other is not null then
    raise exception 'Un boost est déjà en cours : ajoutez-lui du budget ou des jours' using errcode = '22023', hint = v_other::text;
  end if;
  v_bill := case p_goal when 'awareness' then 'cpm' else 'cpc' end;
  v_bid := case v_bill when 'cpm' then (cfg ->> 'cpm')::numeric else (cfg ->> 'cpc')::numeric end;
  if p_id is not null then
    select * into c from public.ad_campaigns where id = p_id and store_id = p_store and is_boost for update;
    if not found then raise exception 'Boost introuvable' using errcode = '22023'; end if;
    if c.status not in ('draft', 'rejected') then raise exception 'Ce boost est déjà lancé' using errcode = '22023'; end if;
  else
    -- un brouillon resté sans paiement pour le même produit est repris
    select o.id into v_id from public.ad_campaigns o where o.store_id = p_store and o.is_boost and o.product_id is not distinct from p_product and o.status in ('draft', 'rejected')
      order by o.created_at desc limit 1;
  end if;
  v_id := coalesce(p_id, v_id);
  if v_id is null then
    insert into public.ad_campaigns (store_id, product_id, kind, budget, currency, starts_at, ends_at, status, name, title, placement_key, billing, bid, daily_budget, category_id,
      is_boost, goal, audience, days, created_by)
    values (p_store, p_product, case when p_product is null then 'featured_store' else 'sponsored_product' end, v_daily * p_days, 'USD', now(), now() + make_interval(days => p_days), 'draft',
      left('Boost · ' || v_title, 120), left(v_title, 80), 'boost', v_bill, v_bid, v_daily, v_cat, true, p_goal, v_aud, p_days, auth.uid())
    returning id into v_id;
  else
    update public.ad_campaigns set status = 'draft', budget = v_daily * p_days, daily_budget = v_daily, days = p_days, starts_at = now(), ends_at = now() + make_interval(days => p_days),
      billing = v_bill, bid = v_bid, goal = p_goal, audience = v_aud, name = left('Boost · ' || v_title, 120), title = left(v_title, 80), category_id = v_cat,
      reject_reason = null, updated_at = now() where id = v_id;
  end if;
  return private.boost_submit(v_id);
end $$;

-- Ajouter des jours ou changer le budget par jour d'un boost en cours. La différence est réservée sur le crédit, ou lui revient.
create or replace function public.boost_extend(p_id uuid, p_add_days int, p_daily numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; cfg jsonb := private.boost_cfg(); v_daily numeric; v_ends timestamptz; v_left numeric; v_budget numeric; v_free numeric; v_today numeric;
begin
  select * into c from public.ad_campaigns where id = p_id and is_boost for update;
  if not found or not private.ads_can_manage(c.store_id) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if c.status not in ('active', 'paused') then raise exception 'Seul un boost en cours se prolonge : relancez un boost terminé' using errcode = '22023'; end if;
  v_daily := round(coalesce(p_daily, c.daily_budget), 2);
  if v_daily < (cfg ->> 'min_daily')::numeric or v_daily > (cfg ->> 'max_daily')::numeric then
    raise exception 'Le budget par jour doit être compris entre % et % USD', cfg ->> 'min_daily', cfg ->> 'max_daily' using errcode = '22023';
  end if;
  if coalesce(p_add_days, 0) < 0 or coalesce(p_add_days, 0) > (cfg ->> 'max_days')::int then raise exception 'Ajoutez entre 0 et % jours', cfg ->> 'max_days' using errcode = '22023'; end if;
  v_ends := greatest(c.ends_at, now()) + make_interval(days => coalesce(p_add_days, 0));
  if v_ends > now() + interval '90 days' then raise exception 'Un boost ne peut pas aller au-delà de 90 jours' using errcode = '22023'; end if;
  v_left := extract(epoch from v_ends - now()) / 86400.0;
  v_budget := round(ceil(c.spent * 100) / 100 + v_daily * v_left, 2);
  perform 1 from public.stores where id = c.store_id for update;
  v_free := private.ads_credit(c.store_id, c.currency) - private.ads_reserved(c.store_id, c.currency, c.id) - (c.budget - c.posted_spend);
  if v_budget - c.budget > v_free then
    return jsonb_build_object('id', c.id, 'status', c.status, 'missing', round(v_budget - c.budget - greatest(v_free, 0), 2), 'available', greatest(v_free, 0), 'budget', v_budget, 'currency', c.currency);
  end if;
  update public.ad_campaigns set daily_budget = v_daily, ends_at = v_ends, budget = v_budget, days = least(366, greatest(1, ceil(extract(epoch from v_ends - c.starts_at) / 86400.0)::int)), updated_at = now()
  where id = c.id;
  return jsonb_build_object('id', c.id, 'status', c.status, 'missing', 0, 'budget', v_budget, 'ends_at', v_ends, 'daily', v_daily, 'currency', c.currency);
end $$;

-- Retire un boost jamais lancé
create or replace function public.boost_discard(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found or not private.ads_can_manage(c.store_id) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if c.status not in ('draft', 'rejected') or c.spent > 0 then raise exception 'Seule une publicité jamais diffusée se supprime' using errcode = '22023'; end if;
  delete from public.ad_campaigns where id = c.id;
end $$;

-- Recharge : peut porter le boost à lancer dès le paiement reçu
drop function public.ads_topup_request(uuid, numeric, text);
create function public.ads_topup_request(p_store uuid, p_amount numeric, p_currency text default 'USD', p_campaign uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups; v_min numeric; v_days int; v_amt numeric := round(coalesce(p_amount, 0), 2);
begin
  if private.store_owner(p_store) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut recharger le crédit publicitaire' using errcode = '42501';
  end if;
  if not exists (select 1 from public.currencies where code = upper(p_currency) and enabled) then raise exception 'Devise non acceptée' using errcode = '22023'; end if;
  if p_campaign is not null and not exists (select 1 from public.ad_campaigns where id = p_campaign and store_id = p_store and status = 'draft') then
    raise exception 'Boost introuvable' using errcode = '22023';
  end if;
  v_min := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5);
  if v_amt < v_min or v_amt > 100000 then
    raise exception 'La recharge doit être comprise entre % et 100 000', v_min using errcode = '22023';
  end if;
  update public.ad_topups set status = 'void', void_reason = 'Remplacée par une nouvelle demande' where store_id = p_store and status = 'open';
  v_days := coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'ads_topup_days'), 7);
  insert into public.ad_topups (store_id, amount, currency, due_at, created_by, campaign_id)
  values (p_store, v_amt, upper(p_currency), now() + make_interval(days => v_days), auth.uid(), p_campaign) returning * into t;
  perform private.notify_finance('ad_topup', 'Recharge publicitaire à encaisser',
    (select name from public.stores where id = p_store) || ' : ' || t.number || ', ' || t.amount || ' ' || t.currency, jsonb_build_object('topup_id', t.id));
  return jsonb_build_object('id', t.id, 'number', t.number, 'amount', t.amount, 'currency', t.currency, 'due_at', t.due_at);
end $$;

create or replace function private.ads_credit_topup(p_topup uuid, p_method text, p_ref text, p_provider text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups; r jsonb;
begin
  select * into t from public.ad_topups where id = p_topup for update;
  if not found or t.status <> 'open' then raise exception 'Cette recharge n''attend pas de paiement' using errcode = '22023'; end if;
  update public.ad_topups set status = 'paid', paid_at = now(), payment_method = p_method, payment_ref = p_ref,
    payment_provider = p_provider, confirmed_by = p_by where id = t.id;
  perform private.fin_post('ads_topup', 'ads_topup:' || t.id, t.currency, 'Crédit Elengi Ads (' || t.number || ')', null, t.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('platform_cash', t.currency), 'amount', t.amount),
      jsonb_build_object('account', private.fin_account('seller_ads_credit', t.currency, t.store_id), 'amount', -t.amount)),
    'ad_topups', t.id);
  perform private.notify_store(t.store_id, 'ad_topup_paid', 'Crédit publicitaire ajouté',
    format('%s %s ajoutés à votre crédit Elengi Ads (recharge %s).', t.amount, t.currency, t.number), jsonb_build_object('topup_id', t.id));
  -- Le boost préparé part tout de suite ; un souci sur le boost n'annule jamais le paiement
  if t.campaign_id is not null then
    begin
      r := private.boost_submit(t.campaign_id);
      if coalesce((r ->> 'missing')::numeric, 0) > 0 then
        perform private.notify_store(t.store_id, 'ad_topup_paid', 'Boost en attente de crédit',
          format('Il manque %s %s pour lancer votre boost.', r ->> 'missing', t.currency), jsonb_build_object('campaign_id', t.campaign_id));
      end if;
    exception when others then
      perform private.notify_store(t.store_id, 'ad_topup_paid', 'Boost à relancer', left('Votre crédit est ajouté, mais le boost n''a pas démarré : ' || sqlerrm, 300),
        jsonb_build_object('campaign_id', t.campaign_id));
    end;
  end if;
end $$;

-- Validation par l'équipe : un boost validé court pendant toute la durée payée, à partir de maintenant
create or replace function public.ads_campaign_review(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; pl public.ad_placements; v_used int; v_free numeric;
begin
  if not private.has_permission('marketing.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found or c.status <> 'pending' then raise exception 'Cette campagne n''attend pas de validation' using errcode = '22023'; end if;
  if not p_approve then
    if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'Indiquez au vendeur pourquoi la campagne est refusée' using errcode = '22023'; end if;
    update public.ad_campaigns set status = 'rejected', reject_reason = left(trim(p_reason), 300), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = c.id;
    perform private.notify_store(c.store_id, 'ad_rejected', case when c.is_boost then 'Boost refusé' else 'Campagne refusée' end,
      format('« %s » n''a pas été accepté : %s. Son budget n''est plus réservé ; vous pouvez corriger et renvoyer.', coalesce(c.name, c.title, 'sans nom'), trim(p_reason)),
      jsonb_build_object('campaign_id', c.id));
    return;
  end if;
  if not c.is_boost and c.ends_at <= now() then raise exception 'Les dates de la campagne sont passées' using errcode = '22023'; end if;
  select * into pl from public.ad_placements where key = c.placement_key;
  if not pl.is_active then raise exception 'Cet emplacement est désactivé' using errcode = '22023'; end if;
  perform 1 from public.stores where id = c.store_id for update;
  v_free := private.ads_credit(c.store_id, c.currency) - private.ads_reserved(c.store_id, c.currency, c.id);
  if v_free < c.budget - c.posted_spend then raise exception 'Le crédit de la boutique ne couvre plus ce budget' using errcode = '22023'; end if;
  if c.billing in ('daily', 'weekly', 'monthly') and pl.max_slots is not null then
    select count(*) into v_used from public.ad_campaigns o
    where o.placement_key = c.placement_key and o.id <> c.id and o.status in ('active', 'paused')
      and o.billing in ('daily', 'weekly', 'monthly') and o.category_id is not distinct from c.category_id
      and o.starts_at < c.ends_at and o.ends_at > c.starts_at;
    if v_used >= pl.max_slots then
      raise exception 'Les % places de cet emplacement sont prises sur ces dates', pl.max_slots using errcode = '22023';
    end if;
  end if;
  if c.is_boost then
    c.starts_at := now(); c.ends_at := now() + make_interval(days => coalesce(c.days, 1));
  end if;
  update public.ad_campaigns set status = 'active', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = null, updated_at = now(),
    starts_at = c.starts_at, ends_at = c.ends_at where id = c.id;
  perform private.notify_store(c.store_id, 'ad_approved', case when c.is_boost then 'Boost lancé' else 'Campagne acceptée' end,
    format('« %s » est accepté et sera montré du %s au %s.', coalesce(c.name, c.title, 'sans nom'),
      to_char(c.starts_at at time zone 'Africa/Kinshasa', 'DD/MM/YYYY'), to_char(c.ends_at at time zone 'Africa/Kinshasa', 'DD/MM/YYYY')),
    jsonb_build_object('campaign_id', c.id));
end $$;

create or replace function public.admin_ads_bulk(p_ids uuid[], p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; n int := 0; v_err jsonb := '[]'::jsonb;
begin
  if not private.has_permission('marketing.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Choisissez entre 1 et 200 campagnes' using errcode = '22023'; end if;
  if p_action not in ('approve', 'reject', 'pause', 'resume', 'end') then raise exception 'Action inconnue' using errcode = '22023'; end if;
  foreach v in array p_ids loop
    begin
      if p_action in ('approve', 'reject') then perform public.ads_campaign_review(v, p_action = 'approve', p_reason);
      else perform public.ads_campaign_set(v, p_action, p_reason); end if;
      n := n + 1;
    exception when others then
      v_err := v_err || jsonb_build_object('id', v, 'name', (select coalesce(name, title) from public.ad_campaigns where id = v), 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('done', n, 'errors', v_err);
end $$;

-- Toutes les heures : forfaits, fins de période, grand livre, résultats, bilan envoyé au vendeur
create or replace function private.ads_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_today date := private.ads_day(); d date; v_start date; v_last date; v_posted numeric := 0; n_end int := 0;
begin
  perform set_config('elengi.finance', 'on', true);
  -- Forfaits : chaque jour de diffusion est facturé au tarif de la période ramené au jour
  for c in select * from public.ad_campaigns where status = 'active' and billing in ('daily', 'weekly', 'monthly') and starts_at <= now() loop
    v_start := greatest(coalesce(c.accrued_until + 1, (c.starts_at at time zone 'Africa/Kinshasa')::date), (c.starts_at at time zone 'Africa/Kinshasa')::date);
    v_last := least(v_today, ((c.ends_at - interval '1 second') at time zone 'Africa/Kinshasa')::date);
    d := v_start;
    while d <= v_last loop
      perform private.ads_charge(c.id, c.bid / private.ads_period_days(c.billing), true);
      d := d + 1;
    end loop;
    if v_last >= v_start then update public.ad_campaigns set accrued_until = v_last where id = c.id; end if;
  end loop;
  -- Fin de période
  update public.ad_campaigns set status = 'ended', ended_at = now(), end_reason = 'date'
  where status in ('active', 'paused') and ends_at <= now();
  -- Grand livre
  for c in select * from public.ad_campaigns where spent > posted_spend loop
    v_posted := v_posted + private.ads_post_spend(c.id, c.status = 'ended');
  end loop;
  perform private.ads_convert();
  -- Bilan de chaque campagne terminée
  for c in select * from public.ad_campaigns where status = 'ended' and not end_notified loop
    perform private.notify_store(c.store_id, 'ad_ended', case when c.is_boost then 'Boost terminé' else 'Campagne terminée' end,
      format('« %s » (%s) : %s personnes atteintes, %s visites%s%s, %s %s dépensés. Le reste du budget est revenu à votre crédit publicitaire.',
        coalesce(c.title, c.name, 'sans nom'),
        case c.end_reason when 'budget' then 'budget atteint' when 'date' then 'date de fin' when 'removed' then 'retirée par l''équipe Elengi Mall' else 'arrêtée' end,
        c.reach, c.clicks, case when c.messages > 0 then ', ' || c.messages || ' message' || case when c.messages > 1 then 's' else '' end else '' end,
        case when c.orders_count > 0 then ', ' || c.orders_count || ' commande' || case when c.orders_count > 1 then 's' else '' end else '' end,
        round(c.spent, 2), c.currency),
      jsonb_build_object('campaign_id', c.id));
    update public.ad_campaigns set end_notified = true where id = c.id;
    n_end := n_end + 1;
  end loop;
  update public.ad_topups set status = 'expired' where status = 'open' and due_at <= now();
  delete from private.ad_impressions where served_at < now() - interval '90 days';
  delete from private.ad_impressions where seen_at is null and served_at < now() - interval '2 days';
  return jsonb_build_object('posted', v_posted, 'ended', n_end);
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-resultats-pub';
    perform cron.schedule('elengi-resultats-pub', '*/10 * * * *', 'select private.ads_convert()');
  end if;
end $$;

-- ============ 7. Audience et estimation, à partir des visiteurs réels ============
-- Visiteurs actifs sur 28 jours : ceux qui ont ouvert un produit ou vu une annonce
create or replace function private.ads_people() returns table (viewer text, country text, city text)
language sql stable security definer set search_path = '' as $$
  with v as (
    select viewer from public.product_views where seen_at > now() - interval '28 days'
    union select i.viewer from private.ad_impressions i where i.viewer is not null and i.served_at > now() - interval '28 days'),
  g as (select distinct on (i.viewer) i.viewer, i.country, i.city from private.ad_impressions i
        where i.viewer like 'd:%' and i.served_at > now() - interval '28 days' order by i.viewer, i.served_at desc)
  select v.viewer, coalesce(p.country_code, g.country), coalesce(nullif(btrim(p.city), ''), g.city)
  from v left join public.profiles p on p.id = private.try_uuid(v.viewer) left join g on g.viewer = v.viewer
  where p.id is null or p.status = 'active';
$$;

create or replace function private.boost_people(p_store uuid, p_audience jsonb) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int; v_type text := coalesce(p_audience ->> 'type', 'auto');
begin
  with team as (select owner_id::text as v from public.stores where id = p_store union select user_id::text from public.store_members where store_id = p_store),
  known as (
    select v.viewer from public.product_views v join public.products p on p.id = v.product_id where p.store_id = p_store and v.seen_at > now() - interval '90 days'
    union select user_id::text from public.store_follows where store_id = p_store
    union select buyer_id::text from public.conversations where store_id = p_store
    union select buyer_id::text from public.orders where store_id = p_store
    union select f.user_id::text from public.favorites f join public.products p on p.id = f.product_id where p.store_id = p_store)
  select count(distinct x.viewer) into n from private.ads_people() x
  where x.viewer not in (select v from team)
    and case v_type
      when 'warm' then x.viewer in (select viewer from known)
      when 'custom' then
        (coalesce(jsonb_array_length(p_audience -> 'countries'), 0) = 0 or p_audience -> 'countries' ? x.country)
        and (coalesce(jsonb_array_length(p_audience -> 'cities'), 0) = 0
             or exists (select 1 from jsonb_array_elements_text(p_audience -> 'cities') c where lower(c) = lower(x.city)))
        and (coalesce(jsonb_array_length(p_audience -> 'categories'), 0) = 0
             or exists (select 1 from public.product_views v join public.products p on p.id = v.product_id left join public.categories k on k.id = p.category_id
                        where v.viewer = x.viewer and v.seen_at > now() - interval '28 days'
                          and (p_audience -> 'categories' ? p.category_id::text or p_audience -> 'categories' ? k.parent_id::text)))
      else true end;
  return coalesce(n, 0);
end $$;

-- Ce qu'un budget peut apporter. Les visites viennent du prix réel ; la portée, du taux de clic constaté et des visiteurs réellement actifs.
create or replace function public.boost_estimate(p_store uuid, p_goal text, p_audience jsonb, p_daily numeric, p_days int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb := private.boost_cfg(); v_people int; v_ctr numeric; v_budget numeric := round(coalesce(p_daily, 0) * coalesce(p_days, 0), 2); v_views numeric; v_clicks numeric; v_cap numeric; v_aud jsonb;
begin
  if not private.is_store_member(p_store) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  begin v_aud := private.boost_audience(coalesce(p_audience, '{}'::jsonb)); exception when others then return jsonb_build_object('people', 0, 'invalid', sqlerrm); end;
  v_people := private.boost_people(p_store, v_aud);
  select (coalesce(sum(clicks), 0) + 2) / (coalesce(sum(impressions), 0) + 100.0) into v_ctr
  from public.ad_campaign_daily where day > private.ads_day() - 28;
  if p_goal = 'awareness' then
    v_views := floor(v_budget / (cfg ->> 'cpm')::numeric * 1000); v_clicks := round(v_views * v_ctr);
  else
    v_clicks := floor(v_budget / (cfg ->> 'cpc')::numeric); v_views := round(v_clicks / v_ctr);
  end if;
  -- une personne ne voit pas une annonce plus de quelques fois par jour : la portée ne dépasse jamais l'audience
  v_cap := v_people::numeric * coalesce((cfg ->> 'frequency')::int, 4) * greatest(coalesce(p_days, 1), 1);
  return jsonb_build_object('people', v_people, 'budget', v_budget, 'billing', case when p_goal = 'awareness' then 'cpm' else 'cpc' end,
    'price', case when p_goal = 'awareness' then (cfg ->> 'cpm')::numeric else (cfg ->> 'cpc')::numeric end, 'currency', 'USD', 'ctr', round(v_ctr * 100, 2),
    'max_clicks', v_clicks, 'max_views', v_views,
    'views_low', floor(least(v_views, v_cap) * 0.6), 'views_high', least(v_views, v_cap),
    'clicks_low', floor(least(v_views, v_cap) * v_ctr * 0.6), 'clicks_high', least(v_clicks, ceil(least(v_views, v_cap) * v_ctr)),
    'reach_low', floor(least(v_people, least(v_views, v_cap) / 2.5) * 0.6), 'reach_high', ceil(least(v_people, least(v_views, v_cap) / 1.2)),
    'small', v_cap < v_views);
end $$;

-- ============ 8. Lectures ============
create or replace function private.ads_delivery(c public.ad_campaigns) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.status <> 'active' then c.status
    when c.starts_at > now() then 'scheduled'
    when c.product_id is not null and not exists (select 1 from public.products p where p.id = c.product_id and p.status = 'published') then 'product_off'
    when c.kind = 'sponsored_product' and c.product_id is null then 'product_off'
    when c.is_boost and not coalesce((private.boost_cfg() ->> 'enabled')::boolean, false) then 'closed'
    when c.daily_budget is not null and coalesce((select d.spend from public.ad_campaign_daily d where d.campaign_id = c.id and d.day = private.ads_day()), 0) >= c.daily_budget then 'day_done'
    when exists (select 1 from private.ad_impressions i where i.campaign_id = c.id and i.billable and i.seen_at > now() - interval '24 hours') then 'running'
    when coalesce(c.reviewed_at, c.starts_at) > now() - interval '24 hours' then 'starting'
    else 'limited' end;
$$;

create or replace function private.ads_row(c public.ad_campaigns) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'store_id', c.store_id, 'store_name', s.name, 'store_logo', s.logo_path, 'is_boost', c.is_boost, 'kind', c.kind, 'goal', c.goal, 'audience', c.audience,
    'name', coalesce(c.name, c.title), 'title', coalesce(p.title, c.title, c.name), 'product_id', c.product_id, 'product_status', p.status, 'price_min', p.price_min, 'price_max', p.price_max, 'price_currency', p.currency,
    'image', coalesce((select m.path from public.product_media m where m.product_id = c.product_id and m.kind = 'image' order by m.sort, m.created_at limit 1)),
    'banner', c.image_path, 'placement_key', c.placement_key, 'placement_name', (select l.name from public.ad_placements l where l.key = c.placement_key),
    'billing', c.billing, 'bid', c.bid, 'budget', c.budget, 'daily_budget', c.daily_budget, 'days', c.days, 'currency', c.currency, 'status', c.status, 'delivery', private.ads_delivery(c),
    'starts_at', c.starts_at, 'ends_at', c.ends_at, 'ended_at', c.ended_at, 'end_reason', c.end_reason, 'reject_reason', c.reject_reason, 'auto_approved', c.auto_approved,
    'submitted_at', c.submitted_at, 'created_at', c.created_at, 'category_id', c.category_id, 'keywords', c.keywords,
    'spent', round(c.spent, 2), 'spent_today', round(coalesce((select d.spend from public.ad_campaign_daily d where d.campaign_id = c.id and d.day = private.ads_day()), 0), 2),
    'reach', c.reach, 'impressions', c.impressions, 'clicks', c.clicks, 'messages', c.messages, 'orders', c.orders_count, 'follows', c.follows, 'revenue', c.revenue_usd)
  from public.stores s left join public.products p on p.id = c.product_id where s.id = c.store_id;
$$;

-- Centre publicitaire du vendeur : crédit, bilan de la période, campagnes, produits à booster
create or replace function public.boost_center(p_store uuid, p_days int default 28) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_cur text := 'USD'; v_days int := least(greatest(coalesce(p_days, 28), 1), 365); v_from date := private.ads_day() - least(greatest(coalesce(p_days, 28), 1), 365) + 1; v_res numeric; v_cred numeric;
begin
  if not (private.is_store_member(p_store) or private.has_permission('marketing.manage')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  v_cred := private.ads_credit(p_store, v_cur); v_res := private.ads_reserved(p_store, v_cur);
  return jsonb_build_object(
    'can_manage', private.ads_can_manage(p_store), 'is_owner', private.store_owner(p_store) = auth.uid(),
    'verified', (select status = 'verified' from public.stores where id = p_store),
    'store', (select jsonb_build_object('id', id, 'name', name, 'logo_path', logo_path, 'banner_path', banner_path, 'city', city, 'followers', followers_count, 'rating', rating, 'rating_count', rating_count) from public.stores where id = p_store),
    'cfg', private.boost_cfg(), 'currency', v_cur, 'credit', v_cred, 'reserved', v_res, 'available', v_cred - v_res,
    'min_topup', coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5),
    'open_topup', (select to_jsonb(t) from public.ad_topups t where t.store_id = p_store and t.status = 'open'),
    'topups', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'number', t.number, 'amount', t.amount, 'currency', t.currency, 'status', t.status, 'created_at', t.created_at,
        'paid_at', t.paid_at, 'method', t.payment_method) order by t.created_at desc) from (select * from public.ad_topups where store_id = p_store and status in ('open', 'paid') order by created_at desc limit 12) t), '[]'::jsonb),
    'days', v_days,
    'totals', (select jsonb_build_object(
        'spend', round(coalesce(sum(d.spend) filter (where d.day >= v_from), 0), 2), 'spend_prev', round(coalesce(sum(d.spend) filter (where d.day < v_from), 0), 2),
        'impressions', coalesce(sum(d.impressions) filter (where d.day >= v_from), 0), 'impressions_prev', coalesce(sum(d.impressions) filter (where d.day < v_from), 0),
        'clicks', coalesce(sum(d.clicks) filter (where d.day >= v_from), 0), 'clicks_prev', coalesce(sum(d.clicks) filter (where d.day < v_from), 0))
      from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where c.store_id = p_store and d.day > v_from - v_days - 1)
      || (select jsonb_build_object('messages', count(*) filter (where v.kind = 'message'), 'orders', count(*) filter (where v.kind = 'order'),
            'follows', count(*) filter (where v.kind = 'follow'), 'revenue', coalesce(sum(v.amount_usd), 0))
          from private.ad_conversions v join public.ad_campaigns c on c.id = v.campaign_id where c.store_id = p_store and v.at >= v_from)
      || (select jsonb_build_object('reach', count(distinct h.viewer)) from private.ad_reach h join public.ad_campaigns c on c.id = h.campaign_id where c.store_id = p_store and h.first_at >= v_from),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('d', g.d::date, 'spend', round(coalesce(x.s, 0), 2), 'clicks', coalesce(x.c, 0), 'impressions', coalesce(x.i, 0)) order by g.d)
      from generate_series(v_from, private.ads_day(), interval '1 day') g(d)
      left join (select d.day, sum(d.spend) s, sum(d.clicks) c, sum(d.impressions) i from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id
                 where c.store_id = p_store and d.day >= v_from group by d.day) x on x.day = g.d::date), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(private.ads_row(c) order by case when c.status in ('active', 'paused', 'pending') then 0 when c.status in ('draft', 'rejected') then 1 else 2 end, c.created_at desc)
      from public.ad_campaigns c where c.id in (select o.id from public.ad_campaigns o where o.store_id = p_store and o.placement_key is not null order by o.created_at desc limit 100)), '[]'::jsonb),
    'suggestions', coalesce((select jsonb_agg(x) from (
      select p.id, p.title, p.price_min, p.price_max, p.currency, p.sold_count, p.rating, p.rating_count,
        (select m.path from public.product_media m where m.product_id = p.id and m.kind = 'image' order by m.sort, m.created_at limit 1) as image,
        (select count(*) from public.product_views v where v.product_id = p.id and v.seen_at > now() - interval '28 days') as views,
        (select count(*) from public.favorites f where f.product_id = p.id) as favorites
      from public.products p
      where p.store_id = p_store and p.status = 'published'
        and not exists (select 1 from public.ad_campaigns c where c.product_id = p.id and c.is_boost and c.status in ('active', 'paused', 'pending'))
      order by (select count(*) from public.product_views v where v.product_id = p.id and v.seen_at > now() - interval '28 days') + 5 * p.sold_count
               + 3 * (select count(*) from public.favorites f where f.product_id = p.id) desc, p.created_at desc
      limit 12) x), '[]'::jsonb));
end $$;

-- Page de création : le produit (ou la boutique), les prix, le crédit, l'audience réelle, le dernier réglage utilisé
create or replace function public.boost_start(p_store uuid, p_product uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_cur text := 'USD'; v_free numeric;
begin
  if not private.is_store_member(p_store) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  v_free := private.ads_credit(p_store, v_cur) - private.ads_reserved(p_store, v_cur);
  return jsonb_build_object(
    'can_manage', private.ads_can_manage(p_store), 'is_owner', private.store_owner(p_store) = auth.uid(),
    'verified', (select status = 'verified' from public.stores where id = p_store),
    'cfg', private.boost_cfg(), 'currency', v_cur, 'available', v_free,
    'min_topup', coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5),
    'store', (select jsonb_build_object('id', id, 'name', name, 'logo_path', logo_path, 'banner_path', banner_path, 'city', city, 'followers', followers_count, 'rating', rating, 'rating_count', rating_count) from public.stores where id = p_store),
    'product', (select jsonb_build_object('id', p.id, 'title', p.title, 'status', p.status, 'price_min', p.price_min, 'price_max', p.price_max, 'currency', p.currency, 'unit', p.unit, 'moq', p.moq,
        'sold_count', p.sold_count, 'rating', p.rating, 'rating_count', p.rating_count, 'category_id', p.category_id,
        'image', (select m.path from public.product_media m where m.product_id = p.id and m.kind = 'image' order by m.sort, m.created_at limit 1))
      from public.products p where p.id = p_product and p.store_id = p_store and p.deleted_at is null),
    'current', (select jsonb_build_object('id', c.id, 'status', c.status) from public.ad_campaigns c where c.store_id = p_store and c.is_boost and c.product_id is not distinct from p_product
      and c.status in ('active', 'paused', 'pending') limit 1),
    'last', (select jsonb_build_object('id', case when c.status in ('draft', 'rejected') and c.product_id is not distinct from p_product then c.id end, 'goal', c.goal, 'audience', c.audience, 'daily', c.daily_budget, 'days', c.days)
      from public.ad_campaigns c where c.store_id = p_store and c.is_boost
      order by (c.status in ('draft', 'rejected') and c.product_id is not distinct from p_product) desc, c.created_at desc limit 1),
    'people', jsonb_build_object('auto', private.boost_people(p_store, '{"type":"auto"}'), 'warm', private.boost_people(p_store, '{"type":"warm"}')),
    'countries', coalesce((select jsonb_agg(x order by x.n desc, x.code) from (
        select c.code, c.name, count(distinct g.viewer) as n from public.countries c left join private.ads_people() g on g.country = c.code
        where c.enabled or g.viewer is not null group by c.code, c.name) x), '[]'::jsonb),
    'cities', coalesce((select jsonb_agg(x order by x.n desc, x.city) from (
        select initcap(min(g.city)) as city, count(distinct g.viewer) as n from private.ads_people() g where g.city is not null group by lower(g.city) order by 2 desc limit 40) x), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by k.sort) from public.categories k where k.parent_id is null and k.is_active), '[]'::jsonb));
end $$;

create or replace function public.ad_campaign_stats(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_id;
  if not found then raise exception 'Campagne introuvable' using errcode = '22023'; end if;
  if not (private.is_store_member(c.store_id) or private.has_permission('marketing.manage') or private.has_permission('payments.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'campaign', to_jsonb(c) - 'posted_spend' - 'accrued_until' - 'end_notified',
    'row', private.ads_row(c),
    'can_manage', private.ads_can_manage(c.store_id),
    'cfg', private.boost_cfg(),
    'store_name', (select name from public.stores where id = c.store_id),
    'product_title', (select title from public.products where id = c.product_id),
    'placement', (select to_jsonb(p) from public.ad_placements p where p.key = c.placement_key),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'impressions', d.impressions, 'clicks', d.clicks, 'spend', round(d.spend, 2)) order by d.day)
                      from public.ad_campaign_daily d where d.campaign_id = c.id), '[]'::jsonb),
    'surfaces', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'name', l.name, 'impressions', x.impressions, 'clicks', x.clicks, 'spend', round(x.spend, 2)) order by x.impressions desc)
                      from public.ad_campaign_split x left join public.ad_placements l on l.key = x.key where x.campaign_id = c.id and x.kind = 'surface'), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'name', k.name, 'impressions', x.impressions, 'clicks', x.clicks) order by x.impressions desc)
                      from public.ad_campaign_split x left join public.countries k on k.code = x.key where x.campaign_id = c.id and x.kind = 'country'), '[]'::jsonb),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'impressions', x.impressions, 'clicks', x.clicks) order by x.impressions desc)
                      from (select * from public.ad_campaign_split where campaign_id = c.id and kind = 'city' order by impressions desc limit 12) x), '[]'::jsonb),
    'conversions', coalesce((select jsonb_agg(jsonb_build_object('kind', v.kind, 'day', (v.at at time zone 'Africa/Kinshasa')::date, 'amount', v.amount_usd) order by v.at)
                      from private.ad_conversions v where v.campaign_id = c.id), '[]'::jsonb),
    'people', case when c.is_boost then private.boost_people(c.store_id, coalesce(c.audience, '{"type":"auto"}'::jsonb)) end,
    'audience_names', case when c.audience ->> 'type' = 'custom' then (select jsonb_agg(q.n) from (
        select k.name as n from public.countries k where c.audience -> 'countries' ? k.code
        union all select jsonb_build_object('fr', x, 'en', x) from jsonb_array_elements_text(coalesce(c.audience -> 'cities', '[]'::jsonb)) x
        union all select g.name from public.categories g where c.audience -> 'categories' ? g.id::text) q) end,
    'min_topup', coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5));
end $$;

-- Les listes de la formule détaillée ne proposent pas « boost », qui a sa propre page
create or replace function public.seller_ads(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_cur text := 'USD';
begin
  if not (private.is_store_member(p_store) or private.has_permission('marketing.manage') or private.has_permission('payments.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_manage', private.ads_can_manage(p_store),
    'is_owner', private.store_owner(p_store) = auth.uid(),
    'verified', (select status = 'verified' from public.stores where id = p_store),
    'credit', private.ads_credit(p_store, v_cur),
    'reserved', private.ads_reserved(p_store, v_cur),
    'available', private.ads_credit(p_store, v_cur) - private.ads_reserved(p_store, v_cur),
    'currency', v_cur,
    'min_topup', coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5),
    'open_topup', (select to_jsonb(t) from public.ad_topups t where t.store_id = p_store and t.status = 'open'),
    'topups', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select * from public.ad_topups where store_id = p_store
                  order by created_at desc limit 20) t), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select c.id, c.name, c.placement_key, c.billing, c.bid, c.budget, c.daily_budget, c.currency, c.status, c.starts_at, c.ends_at,
          c.impressions, c.clicks, round(c.spent, 2) as spent, c.product_id, c.category_id, c.keywords, c.title, c.image_path, c.is_boost, c.goal,
          c.reject_reason, c.end_reason, c.created_at, p.title as product_title,
          coalesce((select d.spend from public.ad_campaign_daily d where d.campaign_id = c.id and d.day = private.ads_day()), 0) as spent_today
        from public.ad_campaigns c left join public.products p on p.id = c.product_id
        where c.store_id = p_store and c.placement_key is not null order by c.created_at desc limit 100) x), '[]'::jsonb),
    'placements', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.ad_placements p where p.is_active and p.key <> 'boost'), '[]'::jsonb),
    'pay_to', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

-- ============ 9. Console de l'équipe ============
create or replace function public.admin_ads_overview(p_days int default 28) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_days int := least(greatest(coalesce(p_days, 28), 1), 365); v_to date := private.ads_day(); v_from date; v_prev date; t0 timestamptz; t1 timestamptz;
begin
  if not (private.has_permission('marketing.manage') or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  v_from := v_to - v_days + 1; v_prev := v_from - v_days;
  t0 := v_from::timestamp at time zone 'Africa/Kinshasa'; t1 := v_prev::timestamp at time zone 'Africa/Kinshasa';
  return jsonb_build_object('days', v_days, 'from', v_from, 'to', v_to, 'currency', 'USD', 'cfg', private.boost_cfg(),
    'kpis', (select jsonb_build_object(
        'spend', round(coalesce(sum(d.spend) filter (where d.day >= v_from), 0), 2), 'spend_prev', round(coalesce(sum(d.spend) filter (where d.day < v_from), 0), 2),
        'impressions', coalesce(sum(d.impressions) filter (where d.day >= v_from), 0), 'impressions_prev', coalesce(sum(d.impressions) filter (where d.day < v_from), 0),
        'clicks', coalesce(sum(d.clicks) filter (where d.day >= v_from), 0), 'clicks_prev', coalesce(sum(d.clicks) filter (where d.day < v_from), 0),
        'advertisers', count(distinct c.store_id) filter (where d.day >= v_from and (d.impressions > 0 or d.spend > 0)), 'advertisers_prev', count(distinct c.store_id) filter (where d.day < v_from and (d.impressions > 0 or d.spend > 0)))
      from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where d.day >= v_prev)
      || (select jsonb_build_object('reach', count(distinct viewer) filter (where first_at >= t0), 'reach_prev', count(distinct viewer) filter (where first_at < t0)) from private.ad_reach where first_at >= t1)
      || (select jsonb_build_object('messages', count(*) filter (where kind = 'message' and at >= t0), 'messages_prev', count(*) filter (where kind = 'message' and at < t0),
            'orders', count(*) filter (where kind = 'order' and at >= t0), 'orders_prev', count(*) filter (where kind = 'order' and at < t0),
            'revenue', coalesce(sum(amount_usd) filter (where at >= t0), 0), 'revenue_prev', coalesce(sum(amount_usd) filter (where at < t0), 0))
          from private.ad_conversions where at >= t1)
      || (select jsonb_build_object('launched', count(*) filter (where submitted_at >= t0), 'launched_prev', count(*) filter (where submitted_at < t0)) from public.ad_campaigns where submitted_at >= t1)
      || (select jsonb_build_object('topups', coalesce(sum(amount) filter (where paid_at >= t0), 0), 'topups_prev', coalesce(sum(amount) filter (where paid_at < t0), 0)) from public.ad_topups where status = 'paid' and paid_at >= t1),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('d', g.d::date, 'spend', round(coalesce(x.s, 0), 2), 'boost', round(coalesce(x.b, 0), 2), 'clicks', coalesce(x.c, 0), 'impressions', coalesce(x.i, 0)) order by g.d)
      from generate_series(v_from, v_to, interval '1 day') g(d)
      left join (select d.day, sum(d.spend) s, sum(d.spend) filter (where c.is_boost) b, sum(d.clicks) c, sum(d.impressions) i from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id
                 where d.day >= v_from group by d.day) x on x.day = g.d::date), '[]'::jsonb),
    'goals', coalesce((select jsonb_agg(x order by x.spend desc) from (
        select case when c.is_boost then c.goal else 'classic' end as key, count(distinct c.id) as campaigns, round(sum(d.spend), 2) as spend, sum(d.impressions) as impressions, sum(d.clicks) as clicks
        from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where d.day >= v_from group by 1) x), '[]'::jsonb),
    'surfaces', coalesce((select jsonb_agg(x order by x.impressions desc) from (
        select i.surface as key, l.name, count(*) as impressions, count(*) filter (where i.click_billable) as clicks, round(sum(i.cost), 2) as spend
        from private.ad_impressions i left join public.ad_placements l on l.key = i.surface where i.billable and i.seen_at >= t0 group by 1, 2) x), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(x order by x.impressions desc) from (
        select coalesce(i.country, '??') as key, k.name, count(*) as impressions, count(*) filter (where i.click_billable) as clicks, count(distinct i.viewer) as reach
        from private.ad_impressions i left join public.countries k on k.code = i.country where i.billable and i.seen_at >= t0 group by 1, 2 order by 3 desc limit 12) x), '[]'::jsonb),
    'top_campaigns', coalesce((select jsonb_agg(private.ads_row(c) || jsonb_build_object('period_spend', round(x.s, 2), 'period_clicks', x.k, 'period_impressions', x.i) order by x.s desc, x.k desc)
      from (select campaign_id, sum(spend) s, sum(clicks) k, sum(impressions) i from public.ad_campaign_daily where day >= v_from group by 1 order by 2 desc, 3 desc limit 8) x join public.ad_campaigns c on c.id = x.campaign_id), '[]'::jsonb),
    'todo', jsonb_build_object(
        'pending', (select count(*) from public.ad_campaigns where status = 'pending' and placement_key is not null),
        'active', (select count(*) from public.ad_campaigns where status = 'active' and placement_key is not null),
        'paused', (select count(*) from public.ad_campaigns where status = 'paused' and placement_key is not null),
        'limited', (select count(*) from public.ad_campaigns c where c.status = 'active' and private.ads_delivery(c) in ('limited', 'product_off')),
        'ending', (select count(*) from public.ad_campaigns where status = 'active' and ends_at < now() + interval '24 hours'),
        'topups', (select count(*) from public.ad_topups where status = 'open'), 'topups_amount', (select coalesce(sum(amount), 0) from public.ad_topups where status = 'open')),
    'money', (select jsonb_build_object('revenue_total', coalesce(-sum(e.amount) filter (where a.kind = 'ads_revenue'), 0), 'credit_owed', coalesce(-sum(e.amount) filter (where a.kind = 'seller_ads_credit'), 0))
      from public.fin_accounts a join public.fin_entries e on e.account_id = a.id where a.kind in ('ads_revenue', 'seller_ads_credit') and a.currency = 'USD'),
    'reserved', (select coalesce(sum(budget - posted_spend), 0) from public.ad_campaigns where status in ('pending', 'active', 'paused') and currency = 'USD'));
end $$;

create or replace function public.admin_ads_list(p_status text default null, p_kind text default null, p_goal text default null, p_search text default null,
  p_sort text default 'recent', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not (private.has_permission('marketing.manage') or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return (
    with f as (
      select c.* from public.ad_campaigns c join public.stores s on s.id = c.store_id left join public.products p on p.id = c.product_id
      where c.placement_key is not null
        and (p_kind is null or (p_kind = 'boost') = c.is_boost)
        and (p_goal is null or c.goal = p_goal)
        and (v_q is null or s.name ilike '%' || v_q || '%' or c.name ilike '%' || v_q || '%' or c.title ilike '%' || v_q || '%' or p.title ilike '%' || v_q || '%' or p.sku ilike v_q || '%')),
    g as (select * from f where p_status is null or f.status = p_status or (p_status = 'limited' and f.status = 'active' and private.ads_delivery((select x from public.ad_campaigns x where x.id = f.id)) in ('limited', 'product_off'))),
    o as (select g.id, row_number() over (order by
        case when p_sort = 'spend' then g.spent end desc nulls last, case when p_sort = 'clicks' then g.clicks end desc nulls last,
        case when p_sort = 'ctr' then g.clicks::numeric / nullif(g.impressions, 0) end desc nulls last, case when p_sort = 'orders' then g.orders_count end desc nulls last,
        case when p_sort = 'ending' and g.status = 'active' then g.ends_at end asc nulls last,
        case g.status when 'pending' then 0 when 'active' then 1 when 'paused' then 2 else 3 end, g.created_at desc) as n from g)
    select jsonb_build_object('total', (select count(*) from g),
      'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from f group by status) x),
      'rows', coalesce((select jsonb_agg(private.ads_row(c) order by o.n) from o join public.ad_campaigns c on c.id = o.id
        where o.n > greatest(coalesce(p_offset, 0), 0) and o.n <= greatest(coalesce(p_offset, 0), 0) + least(greatest(coalesce(p_limit, 50), 1), 1000)), '[]'::jsonb)));
end $$;

create or replace function public.admin_ads_advertisers(p_days int default 28, p_search text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_days int := least(greatest(coalesce(p_days, 28), 1), 365); v_from date := private.ads_day() - least(greatest(coalesce(p_days, 28), 1), 365) + 1; v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not (private.has_permission('marketing.manage') or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.spend desc, x.credit desc, x.name) from (
    select s.id, s.name, s.logo_path, s.city, s.status, private.ads_credit(s.id, 'USD') as credit, private.ads_reserved(s.id, 'USD') as reserved,
      (select count(*) from public.ad_campaigns c where c.store_id = s.id and c.placement_key is not null) as campaigns,
      (select count(*) from public.ad_campaigns c where c.store_id = s.id and c.status = 'active') as active,
      coalesce((select round(sum(d.spend), 2) from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where c.store_id = s.id and d.day >= v_from), 0) as spend,
      coalesce((select sum(d.impressions) from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where c.store_id = s.id and d.day >= v_from), 0) as impressions,
      coalesce((select sum(d.clicks) from public.ad_campaign_daily d join public.ad_campaigns c on c.id = d.campaign_id where c.store_id = s.id and d.day >= v_from), 0) as clicks,
      (select count(*) from private.ad_conversions v join public.ad_campaigns c on c.id = v.campaign_id where c.store_id = s.id and v.kind = 'message' and v.at >= v_from) as messages,
      (select count(*) from private.ad_conversions v join public.ad_campaigns c on c.id = v.campaign_id where c.store_id = s.id and v.kind = 'order' and v.at >= v_from) as orders,
      coalesce((select sum(v.amount_usd) from private.ad_conversions v join public.ad_campaigns c on c.id = v.campaign_id where c.store_id = s.id and v.at >= v_from), 0) as revenue,
      coalesce((select sum(t.amount) from public.ad_topups t where t.store_id = s.id and t.status = 'paid'), 0) as topped_up,
      (select max(c.created_at) from public.ad_campaigns c where c.store_id = s.id) as last_at
    from public.stores s
    where (v_q is null or s.name ilike '%' || v_q || '%')
      and (exists (select 1 from public.ad_campaigns c where c.store_id = s.id and c.placement_key is not null) or exists (select 1 from public.ad_topups t where t.store_id = s.id))
    limit 500) x), '[]'::jsonb);
end $$;

-- ============ 10. Droits ============
do $$ declare f text; begin
  foreach f in array array[
    'public.boost_settings_save(boolean, numeric, numeric, numeric, numeric, int, boolean, numeric, int)',
    'public.boost_launch(uuid, uuid, text, jsonb, numeric, int, uuid)', 'public.boost_extend(uuid, int, numeric)', 'public.boost_discard(uuid)',
    'public.boost_estimate(uuid, text, jsonb, numeric, int)', 'public.boost_center(uuid, int)', 'public.boost_start(uuid, uuid)',
    'public.ads_topup_request(uuid, numeric, text, uuid)', 'public.admin_ads_bulk(uuid[], text, text)', 'public.admin_ads_overview(int)',
    'public.admin_ads_list(text, text, text, text, text, int, int)', 'public.admin_ads_advertisers(int, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['private.boost_cfg()', 'private.ads_ip()', 'private.ads_day_start()', 'private.boost_pace(numeric, timestamptz)',
    'private.ads_split_add(uuid, text, text, text, int, int, numeric)', 'private.ads_count(uuid)', 'private.ads_convert()', 'private.boost_audience(jsonb)',
    'private.boost_submit(uuid)', 'private.ads_people()', 'private.boost_people(uuid, jsonb)', 'private.ads_delivery(public.ad_campaigns)', 'private.ads_row(public.ad_campaigns)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke execute on function public.ads_serve(text, uuid, text, text, int, text, text, uuid, boolean) from public;
grant execute on function public.ads_serve(text, uuid, text, text, int, text, text, uuid, boolean) to anon, authenticated;
revoke execute on function public.ads_seen(uuid[], text) from public;
grant execute on function public.ads_seen(uuid[], text) to anon, authenticated;
