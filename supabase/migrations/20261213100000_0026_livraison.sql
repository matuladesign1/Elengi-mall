-- Elengi Mall · 0026 · Livraison Elengi (tarifs, livreurs, portefeuille livreur)
--
-- · Facultatif et désactivé au départ : tant que la livraison Elengi n'est pas ouverte (réglage delivery_enabled) et
--   qu'aucune zone et aucun tarif ne sont actifs, rien ne change : le vendeur livre lui-même et garde les frais, comme avant.
-- · Tarifs par zone (pays, ville, commune), par service (standard, express, international), en une devise :
--   prix de base + prix par kg (poids facturé = poids réel ou poids volumique L×l×H/5000, le plus grand)
--   + prix par km (distance de la zone depuis le dépôt), avec un minimum. Aucune conversion de devise.
-- · Coût du transporteur fixé par le tarif (pourcentage du prix ou montant fixe), ou par le partenaire.
--   Prix facturé − coût du transporteur = marge d'Elengi Mall.
-- · Au paiement : les frais de livraison ne vont ni au vendeur ni dans les revenus. Ils restent « Livraison encaissée,
--   à effectuer » (dette). À la livraison prouvée (photo), ils passent au livreur (en attente) et la marge en Revenus logistiques.
--   Après le délai de sécurité, la part du livreur devient disponible ; il la retire vers un compte déclaré il y a plus de 72 heures,
--   et la finance la paie avec une référence.

insert into public.platform_settings (key, value) values ('delivery_enabled', 'false') on conflict (key) do nothing;
insert into public.platform_settings (key, value) values ('delivery_release_days', '2') on conflict (key) do nothing;
insert into public.platform_settings (key, value) values ('delivery_volumetric_divisor', '5000') on conflict (key) do nothing;

-- ============ 0. Comptes et types d'écritures ============
alter table public.fin_accounts drop constraint fin_accounts_kind_check;
alter table public.fin_accounts add constraint fin_accounts_kind_check check (kind in (
  'platform_cash', 'commission_revenue', 'subscription_revenue', 'ads_revenue', 'logistics_revenue', 'refunds_payable',
  'seller_pending', 'seller_available', 'seller_blocked', 'seller_ads_credit', 'courier_pending', 'courier_available',
  'delivery_held', 'suspense'));
alter table public.fin_transactions drop constraint fin_transactions_kind_check;
alter table public.fin_transactions add constraint fin_transactions_kind_check check (kind in (
  'order_payment', 'payout_releasable', 'payout_paid', 'payout_cancelled', 'dispute_block', 'dispute_unblock',
  'refund', 'subscription', 'ads', 'ads_topup', 'logistics', 'delivery_release', 'courier_payout', 'adjustment', 'opening'));

-- ============ 1. Zones, tarifs, partenaires ============
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.countries(code),
  city text check (char_length(city) between 2 and 120),           -- vide : tout le pays (international)
  commune text check (char_length(commune) between 2 and 120),     -- vide : toute la ville
  name text not null check (char_length(name) between 2 and 120),
  distance_km numeric(8,2) not null default 0 check (distance_km >= 0),  -- distance depuis le dépôt de la ville
  is_active boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  check (commune is null or city is not null));
create unique index delivery_zones_place on public.delivery_zones (country_code, lower(coalesce(city, '')), lower(coalesce(commune, '')));
alter table public.delivery_zones enable row level security;
create policy delivery_zones_read on public.delivery_zones for select to anon, authenticated using (true);
revoke insert, update, delete on public.delivery_zones from anon, authenticated;
create trigger delivery_zones_audit after insert or update on public.delivery_zones for each row execute function private.audit();

create table public.delivery_rates (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.delivery_zones(id) on delete cascade,
  service text not null check (service in ('standard', 'express', 'international')),
  currency text not null references public.currencies(code),
  base_price numeric(14,2) not null check (base_price >= 0),
  per_kg numeric(14,2) not null default 0 check (per_kg >= 0),
  per_km numeric(14,2) not null default 0 check (per_km >= 0),
  min_price numeric(14,2) not null default 0 check (min_price >= 0),
  max_weight_kg numeric(10,3) check (max_weight_kg > 0),
  cost_mode text not null default 'percent' check (cost_mode in ('percent', 'fixed')),
  cost_value numeric(14,4) not null check (cost_value >= 0),          -- pourcentage (0,80 = 80 %) ou montant fixe
  lead_min_days int not null default 0 check (lead_min_days >= 0),
  lead_max_days int not null default 1 check (lead_max_days >= lead_min_days),
  is_active boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  check (cost_mode = 'fixed' or cost_value <= 1),
  unique (zone_id, service, currency));
alter table public.delivery_rates enable row level security;
create policy delivery_rates_read on public.delivery_rates for select to authenticated
  using ((select private.has_permission('orders.read')) or (select private.has_permission('monetization.manage')));
revoke insert, update, delete on public.delivery_rates from anon, authenticated;
create trigger delivery_rates_audit after insert or update on public.delivery_rates for each row execute function private.audit();

-- Partenaire : livreur indépendant ou société de livraison. Son compte (user_id) reçoit les courses et le portefeuille.
create table public.delivery_partners (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('courier', 'company')),
  name text not null check (char_length(name) between 2 and 120),
  user_id uuid not null unique references auth.users(id),
  phone text check (phone ~ '^\+[0-9]{9,15}$'),
  cities text[] not null default '{}',
  services text[] not null default array['standard']::text[] check (services <@ array['standard', 'express', 'international']::text[]),
  cost_mode text check (cost_mode in ('percent', 'fixed')),           -- facultatif : remplace le coût prévu par le tarif
  cost_value numeric(14,4) check (cost_value >= 0),
  status text not null default 'active' check (status in ('active', 'suspended')),
  note text check (char_length(note) <= 500),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((cost_mode is null) = (cost_value is null)),
  check (cost_mode is distinct from 'percent' or cost_value <= 1));
alter table public.delivery_partners enable row level security;
create policy delivery_partners_read on public.delivery_partners for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('orders.read')));
revoke insert, update, delete on public.delivery_partners from anon, authenticated;
create trigger delivery_partners_audit after insert or update on public.delivery_partners for each row execute function private.audit();

create or replace function private.my_partner() returns public.delivery_partners
language sql stable security definer set search_path = '' as $$
  select * from public.delivery_partners where user_id = auth.uid()
$$;

-- ============ 2. Commandes et envois ============
alter table public.orders
  add column delivery_mode text not null default 'seller' check (delivery_mode in ('seller', 'elengi')),
  add column delivery_service text check (delivery_service in ('standard', 'express', 'international')),
  add column delivery_zone_id uuid references public.delivery_zones(id),
  add column delivery_rate_id uuid references public.delivery_rates(id),
  add column delivery_cost numeric(14,2) check (delivery_cost >= 0),
  add column delivery_quote jsonb;
alter table public.orders add constraint orders_delivery_consistent check (
  (delivery_mode = 'seller' and delivery_service is null and delivery_rate_id is null and delivery_cost is null)
  or (delivery_mode = 'elengi' and delivery_service is not null and delivery_rate_id is not null and delivery_cost is not null));

alter table public.shipments
  add column partner_id uuid references public.delivery_partners(id),
  add column price numeric(14,2) check (price >= 0),
  add column cost numeric(14,2) check (cost >= 0),
  add column currency text references public.currencies(code),
  add column assigned_at timestamptz,
  add column assigned_by uuid references auth.users(id),
  add column delivered_at timestamptz,
  add column released_at timestamptz;
create index shipments_partner_idx on public.shipments (partner_id, status);
create index shipments_release_idx on public.shipments (delivered_at) where partner_id is not null and released_at is null;

-- Les champs de livraison Elengi ne changent que par les fonctions du serveur
create or replace function private.guard_order_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.in_finance() or coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if (new.delivery_mode, new.delivery_service, new.delivery_zone_id, new.delivery_rate_id, new.delivery_cost, new.delivery_quote)
     is distinct from (old.delivery_mode, old.delivery_service, old.delivery_zone_id, old.delivery_rate_id, old.delivery_cost, old.delivery_quote)
     or (old.delivery_mode = 'elengi' and new.shipping_fee is distinct from old.shipping_fee) then
    raise exception 'La livraison Elengi d''une commande se règle seulement au panier' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger orders_guard_delivery before update on public.orders for each row execute function private.guard_order_delivery();

-- Envoi Elengi : affectation, statut et montants seulement par les fonctions de livraison
create or replace function private.guard_shipment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_elengi boolean;
begin
  if private.in_finance() or coalesce(auth.role(), '') = 'service_role' or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' then
    v_elengi := new.partner_id is not null or exists (select 1 from public.orders where id = new.order_id and delivery_mode = 'elengi');
  elsif tg_op = 'UPDATE' then
    v_elengi := old.partner_id is not null or new.partner_id is not null
      or exists (select 1 from public.orders where id = new.order_id and delivery_mode = 'elengi');
  else
    v_elengi := old.partner_id is not null;
  end if;
  if v_elengi then
    raise exception 'Cet envoi est confié à la livraison Elengi : il se suit depuis l''espace livreur' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger shipments_guard before insert or update or delete on public.shipments for each row execute function private.guard_shipment();

create or replace function private.guard_shipment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.in_finance() or coalesce(auth.role(), '') = 'service_role' or pg_trigger_depth() > 1 then return new; end if;
  if exists (select 1 from public.shipments where id = new.shipment_id and partner_id is not null) then
    raise exception 'Cet envoi est confié à la livraison Elengi : il se suit depuis l''espace livreur' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger shipment_events_guard before insert on public.shipment_events for each row execute function private.guard_shipment_event();

-- Les étapes d'une commande en livraison Elengi viennent du livreur, pas du changement de statut de la commande
create or replace function private.order_shipping_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ship uuid;
begin
  if new.status not in ('shipped','delivered') then return null; end if;
  if new.delivery_mode = 'elengi' then return null; end if;
  insert into public.shipments (order_id, status, delivery_address)
  values (new.id, case when new.status = 'shipped' then 'in_transit' else 'delivered' end::public.shipment_status, new.shipping_address)
  on conflict (order_id) do nothing;
  select id into v_ship from public.shipments where order_id = new.id;
  insert into public.shipment_events (shipment_id, status, note)
  values (v_ship, case when new.status = 'shipped' then 'in_transit' else 'delivered' end::public.shipment_status,
          case when new.status = 'shipped' then 'Expédiée par le vendeur' else 'Livraison confirmée' end);
  return null;
end $$;

-- Le vendeur ne marque pas « expédiée » une commande en livraison Elengi : c'est la prise en charge par le livreur
create or replace function public.update_order_status(p_order uuid, p_status public.order_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v_seller boolean; v_buyer boolean; v_staff boolean; v_owner uuid;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Commande introuvable' using errcode = '22023'; end if;
  v_seller := private.is_store_member(o.store_id);
  v_buyer := o.buyer_id = auth.uid();
  v_staff := private.has_permission('orders.manage');
  if o.delivery_mode = 'elengi' and p_status = 'shipped' and not v_staff then
    raise exception 'Livraison Elengi : la commande passe « expédiée » quand le livreur prend le colis' using errcode = '42501';
  end if;
  if not ((v_seller and ((o.status = 'paid' and p_status = 'preparing') or (o.status = 'preparing' and p_status = 'shipped')
                         or (o.status = 'pending_payment' and p_status = 'cancelled')))
       or (v_buyer and ((o.status = 'shipped' and p_status = 'delivered') or (o.status = 'pending_payment' and p_status = 'cancelled')))
       or (v_staff and p_status not in ('paid','refunded','pending_payment'))) then
    raise exception 'Changement de statut non autorisé' using errcode = '42501';
  end if;
  update public.orders set status = p_status,
         shipped_at = case when p_status = 'shipped' then now() else shipped_at end,
         delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
         completed_at = case when p_status = 'completed' then now() else completed_at end
   where id = o.id;
  select owner_id into v_owner from public.stores where id = o.store_id;
  perform private.notify(case when v_buyer then v_owner else o.buyer_id end, 'order_status',
                         'Commande ' || o.number, p_note, jsonb_build_object('order_id', o.id, 'status', p_status));
end $$;

-- ============ 3. Calcul du prix de livraison ============
create or replace function private.delivery_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.platform_settings where key = 'delivery_enabled'), false)
$$;

-- Zone active la plus précise pour une adresse : commune, sinon ville, sinon pays
create or replace function private.delivery_zone_for(p_country text, p_city text, p_commune text) returns public.delivery_zones
language sql stable security definer set search_path = '' as $$
  select z.* from public.delivery_zones z
  where z.is_active and z.country_code = upper(coalesce(nullif(btrim(p_country), ''), 'CD'))
    and (z.city is null or lower(z.city) = lower(btrim(coalesce(p_city, ''))))
    and (z.commune is null or lower(z.commune) = lower(btrim(coalesce(p_commune, ''))))
  order by (z.commune is not null) desc, (z.city is not null) desc
  limit 1
$$;

-- Poids volumique d'un article d'après « L x l x H » en cm (renvoie 0 si les dimensions ne sont pas lisibles)
create or replace function private.volumetric_kg(p_dimensions text) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare m text[]; v_div numeric;
begin
  m := regexp_match(coalesce(p_dimensions, ''), '([0-9]+(?:[.,][0-9]+)?)\s*[x×*]\s*([0-9]+(?:[.,][0-9]+)?)\s*[x×*]\s*([0-9]+(?:[.,][0-9]+)?)');
  if m is null then return 0; end if;
  v_div := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'delivery_volumetric_divisor'), 5000);
  return replace(m[1], ',', '.')::numeric * replace(m[2], ',', '.')::numeric * replace(m[3], ',', '.')::numeric / nullif(v_div, 0);
end $$;

-- Prix et coût pour une adresse, un service, une devise et un poids facturé. Null si aucun tarif actif ne convient.
create or replace function private.delivery_quote_calc(p_origin_country text, p_country text, p_city text, p_commune text,
  p_service text, p_currency text, p_weight_kg numeric) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare z public.delivery_zones; r public.delivery_rates; v_w numeric := greatest(coalesce(p_weight_kg, 0), 0); v_price numeric; v_cost numeric;
  v_intl boolean;
begin
  v_intl := upper(coalesce(nullif(btrim(p_country), ''), 'CD')) <> upper(coalesce(nullif(btrim(p_origin_country), ''), 'CD'));
  if (p_service = 'international') <> v_intl then return null; end if;
  z := private.delivery_zone_for(p_country, p_city, p_commune);
  if z.id is null then return null; end if;
  select * into r from public.delivery_rates where zone_id = z.id and service = p_service and currency = p_currency and is_active;
  if not found then return null; end if;
  if r.max_weight_kg is not null and v_w > r.max_weight_kg then
    return jsonb_build_object('error', 'too_heavy', 'max_weight_kg', r.max_weight_kg, 'weight_kg', round(v_w, 3));
  end if;
  v_price := private.money_round(greatest(r.base_price + r.per_kg * ceil(v_w * 2) / 2 + r.per_km * z.distance_km, r.min_price), p_currency);
  v_cost := private.money_round(case when r.cost_mode = 'percent' then v_price * r.cost_value else r.cost_value end, p_currency);
  return jsonb_build_object('zone_id', z.id, 'zone', z.name, 'rate_id', r.id, 'service', r.service, 'currency', r.currency,
    'weight_kg', round(v_w, 3), 'distance_km', z.distance_km, 'price', v_price, 'cost', v_cost,
    'lead_min_days', r.lead_min_days, 'lead_max_days', r.lead_max_days);
end $$;

-- Options de livraison Elengi pour les articles choisis du panier, boutique par boutique (affichage au panier)
create or replace function public.delivery_options(p_items uuid[], p_address jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); s record; v_opts jsonb; v_svc text; q jsonb; v_out jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not private.delivery_open() then return jsonb_build_object('enabled', false, 'stores', '[]'::jsonb); end if;
  for s in
    select p.store_id, st.name, st.country_code, min(p.currency) as currency, count(distinct p.currency) as n_cur,
           sum(greatest(coalesce(p.weight_kg, 0), private.volumetric_kg(p.dimensions_cm)) * ci.qty) as weight
    from public.cart_items ci join public.products p on p.id = ci.product_id join public.stores st on st.id = p.store_id
    where ci.user_id = v_uid and ci.id = any (p_items) group by p.store_id, st.name, st.country_code
  loop
    v_opts := '[]'::jsonb;
    if s.n_cur = 1 then
      foreach v_svc in array array['standard', 'express', 'international'] loop
        q := private.delivery_quote_calc(s.country_code, p_address ->> 'country_code', p_address ->> 'city', p_address ->> 'commune',
                                         v_svc, s.currency, s.weight);
        if q is not null and not q ? 'error' then
          v_opts := v_opts || jsonb_build_object('service', v_svc, 'price', q -> 'price', 'currency', q -> 'currency',
            'lead_min_days', q -> 'lead_min_days', 'lead_max_days', q -> 'lead_max_days', 'zone', q -> 'zone');
        end if;
      end loop;
    end if;
    v_out := v_out || jsonb_build_object('store_id', s.store_id, 'store_name', s.name, 'currency', s.currency,
      'weight_kg', round(s.weight, 3), 'options', v_opts);
  end loop;
  return jsonb_build_object('enabled', true, 'stores', v_out);
end $$;

-- ============ 4. Panier : livraison Elengi au choix (sans ce choix, rien ne change) ============
drop function if exists public.checkout_cart(uuid[], jsonb, jsonb);
create or replace function public.checkout_cart(p_items uuid[], p_address jsonb, p_coupons jsonb default '{}'::jsonb,
  p_delivery text default null)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_rate numeric; v_orders uuid[] := '{}'; v_store uuid; v_owner uuid; v_order uuid;
  v_cur text; v_sub numeric(14,2); v_disc numeric(14,2); v_price numeric(14,2); v_claim uuid; c public.coupons%rowtype; r record;
  v_addr jsonb; v_weight numeric; v_store_country text; v_store_name text; q jsonb; v_fee numeric(14,2);
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if coalesce(cardinality(p_items), 0) = 0 then raise exception 'Choisissez au moins un article' using errcode = '22023'; end if;
  if p_delivery is not null and p_delivery not in ('standard', 'express', 'international') then
    raise exception 'Service de livraison inconnu' using errcode = '22023';
  end if;
  if p_delivery is not null and not private.delivery_open() then
    raise exception 'La livraison Elengi n''est pas encore ouverte' using errcode = '22023';
  end if;
  v_addr := jsonb_strip_nulls(jsonb_build_object(
    'full_name', left(btrim(p_address ->> 'full_name'), 120), 'phone', left(btrim(p_address ->> 'phone'), 40),
    'country_code', upper(coalesce(nullif(btrim(p_address ->> 'country_code'), ''), 'CD')),
    'city', left(btrim(p_address ->> 'city'), 120), 'commune', left(btrim(p_address ->> 'commune'), 120),
    'street', left(btrim(p_address ->> 'street'), 200), 'details', left(btrim(p_address ->> 'details'), 300)));
  if coalesce(v_addr ->> 'full_name', '') = '' or coalesce(v_addr ->> 'phone', '') = '' or coalesce(v_addr ->> 'city', '') = '' then
    raise exception 'Adresse de livraison incomplète : nom, téléphone et ville sont requis' using errcode = '22023';
  end if;
  select coalesce((value #>> '{}')::numeric, 0) into v_rate from public.platform_settings where key = 'commission_rate';
  v_rate := coalesce(v_rate, 0);
  for v_store in
    select distinct p.store_id from public.cart_items ci join public.products p on p.id = ci.product_id
     where ci.user_id = v_uid and ci.id = any (p_items) order by p.store_id
  loop
    select owner_id, country_code, name into v_owner, v_store_country, v_store_name from public.stores where id = v_store and status = 'verified';
    if not found then raise exception 'Une boutique de votre sélection est indisponible' using errcode = '22023'; end if;
    if private.is_store_member(v_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
    v_order := null; v_cur := null; v_sub := 0; v_weight := 0;
    for r in select ci.id, ci.qty, ci.variant_id, pv.name as variant_name, p.id as product_id, p.title, p.moq, p.currency, p.status,
                    p.weight_kg, p.dimensions_cm
               from public.cart_items ci
               join public.products p on p.id = ci.product_id
               left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
              where ci.user_id = v_uid and ci.id = any (p_items) and p.store_id = v_store order by ci.created_at loop
      if r.status <> 'published' then raise exception '« % » n''est plus disponible', r.title using errcode = '22023'; end if;
      if r.variant_id is not null and r.variant_name is null then raise exception 'Option invalide pour « % »', r.title using errcode = '22023'; end if;
      if r.qty < r.moq then raise exception 'Commande minimale pour « % » : %', r.title, r.moq using errcode = '22023'; end if;
      if v_cur is null then v_cur := r.currency;
      elsif v_cur <> r.currency then raise exception 'Produits en devises différentes : commandez-les séparément' using errcode = '22023'; end if;
      v_price := null;
      select unit_price into v_price from public.price_tiers where product_id = r.product_id and min_qty <= r.qty order by min_qty desc limit 1;
      if v_price is null then raise exception 'Prix indisponible pour « % »', r.title using errcode = '22023'; end if;
      if v_order is null then
        insert into public.orders (buyer_id, store_id, currency, subtotal, total, commission_rate, shipping_address)
        values (v_uid, v_store, v_cur, 0, 0, v_rate, v_addr) returning id into v_order;
      end if;
      insert into public.order_items (order_id, product_id, description, quantity, unit_price)
      values (v_order, r.product_id, left(r.title || coalesce(' — ' || r.variant_name, ''), 300), r.qty, v_price);
      v_sub := v_sub + round(r.qty * v_price, 2);
      v_weight := v_weight + greatest(coalesce(r.weight_kg, 0), private.volumetric_kg(r.dimensions_cm)) * r.qty;
    end loop;
    -- Coupon de cette boutique (facultatif) : validé ici, jamais sur la parole de l'application
    v_disc := 0; c := null;
    v_claim := private.try_uuid(p_coupons ->> v_store::text);
    if v_claim is not null then
      select cp.* into c from public.coupon_claims cc join public.coupons cp on cp.id = cc.coupon_id
       where cc.id = v_claim and cc.user_id = v_uid and cc.order_id is null for update of cc;
      if not found then raise exception 'Coupon indisponible' using errcode = '22023'; end if;
      if c.store_id is distinct from v_store then raise exception 'Ce coupon ne s''applique pas à cette boutique' using errcode = '22023'; end if;
      if not private.coupon_open(c) then raise exception 'Ce coupon a expiré' using errcode = '22023'; end if;
      if c.currency is not null and c.currency <> v_cur then
        raise exception 'Ce coupon est en % : il ne s''applique pas à une commande en %', c.currency, v_cur using errcode = '22023';
      end if;
      if v_sub < c.min_order then raise exception 'Commande minimale du coupon : % %', c.min_order, coalesce(c.currency, v_cur) using errcode = '22023'; end if;
      v_disc := case when c.discount_type = 'percent' then round(v_sub * c.value / 100, 2) else least(c.value, v_sub) end;
      update public.coupon_claims set order_id = v_order, used_at = now() where id = v_claim;
      update public.coupons set used_count = used_count + 1 where id = c.id;
    end if;
    update public.orders set subtotal = v_sub, discount_amount = v_disc, total = v_sub - v_disc,
           commission_amount = round((v_sub - v_disc) * v_rate, 2), coupon_id = c.id
     where id = v_order;
    -- Livraison Elengi : prix calculé ici, d'après le tarif actif (jamais d'après l'application)
    if p_delivery is not null then
      q := private.delivery_quote_calc(v_store_country, v_addr ->> 'country_code', v_addr ->> 'city', v_addr ->> 'commune',
                                       p_delivery, v_cur, v_weight);
      if q is null then
        raise exception 'Livraison Elengi indisponible depuis « % » vers % en %', v_store_name, v_addr ->> 'city', v_cur using errcode = '22023';
      end if;
      if q ? 'error' then
        raise exception 'Colis trop lourd pour la livraison Elengi depuis « % » : % kg (maximum % kg)', v_store_name,
          q ->> 'weight_kg', q ->> 'max_weight_kg' using errcode = '22023';
      end if;
      v_fee := (q ->> 'price')::numeric;
      perform set_config('elengi.finance', 'on', true);
      update public.orders set delivery_mode = 'elengi', delivery_service = p_delivery, delivery_zone_id = (q ->> 'zone_id')::uuid,
             delivery_rate_id = (q ->> 'rate_id')::uuid, delivery_cost = (q ->> 'cost')::numeric, delivery_quote = q,
             shipping_fee = v_fee, total = v_sub - v_disc + v_fee
       where id = v_order;
      perform set_config('elengi.finance', 'off', true);
    end if;
    delete from public.cart_items ci using public.products p
     where ci.product_id = p.id and ci.user_id = v_uid and ci.id = any (p_items) and p.store_id = v_store;
    perform private.notify(v_owner, 'order_created', 'Nouvelle commande', null, jsonb_build_object('order_id', v_order));
    v_orders := v_orders || v_order;
  end loop;
  if cardinality(v_orders) = 0 then raise exception 'Articles introuvables dans votre panier' using errcode = '22023'; end if;
  return v_orders;
end $$;
revoke execute on function public.checkout_cart(uuid[], jsonb, jsonb, text) from public, anon;
grant execute on function public.checkout_cart(uuid[], jsonb, jsonb, text) to authenticated;

-- ============ 5. Règlement : les frais de livraison Elengi restent à part ============
-- débit Trésorerie (total) / crédit Vendeur en attente (net) / crédit Commissions / crédit Livraison encaissée, à effectuer
create or replace function private.settle_paid_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_comm numeric; v_base numeric; v_net numeric; v_ship numeric;
begin
  perform set_config('elengi.finance', 'on', true);
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Commande introuvable' using errcode = '22023'; end if;
  if exists (select 1 from public.fin_transactions where idem_key = 'order_payment:' || o.id) then return; end if;
  if not exists (select 1 from public.order_commission_lines where order_id = o.id) then
    insert into public.order_commission_lines (order_id, order_item_id, product_id, base, rate, amount, rule_id, rule_scope, rule_label)
    select o.id, c.order_item_id, c.product_id, c.base, c.rate, c.amount, c.rule_id, c.rule_scope, c.rule_label
    from private.compute_order_commission(o.id, coalesce(o.paid_at, now())) c;
  end if;
  v_ship := case when o.delivery_mode = 'elengi' then o.shipping_fee else 0 end;
  select coalesce(sum(amount), 0), coalesce(sum(base), 0) into v_comm, v_base from public.order_commission_lines where order_id = o.id;
  v_comm := least(v_comm, o.total - v_ship);
  update public.orders set commission_amount = v_comm,
    commission_rate = case when v_base > 0 then least(round(v_comm / v_base, 4), 0.9999) else 0 end
  where id = o.id;
  v_net := o.total - v_comm - v_ship;
  insert into public.payouts (store_id, order_id, amount, currency, status)
  values (o.store_id, o.id, v_net, o.currency, 'held') on conflict (order_id) do nothing;
  perform private.fin_post('order_payment', 'order_payment:' || o.id, o.currency, 'Paiement de la commande ' || o.number, o.id, o.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', o.total),
      jsonb_build_object('account', private.fin_account('seller_pending', o.currency, o.store_id), 'amount', -v_net),
      jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', -v_comm),
      jsonb_build_object('account', private.fin_account('delivery_held', o.currency), 'amount', -v_ship)),
    'orders', o.id);
end $$;

create or replace function private.fin_order_balance(p_order uuid, p_kind text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(-sum(e.amount), 0) from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where e.order_id = p_order and a.kind = p_kind;
$$;

-- Remboursement : réparti au prorata entre la part du vendeur, la livraison et la commission.
-- La part livraison est prise sur la livraison encaissée tant qu'elle n'est pas faite ; après la livraison,
-- c'est la plateforme qui la supporte (Revenus logistiques), le livreur ayant fait la course.
create or replace function private.fin_on_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_owed numeric; v_from_owed numeric; v_rest numeric; v_seller numeric; v_comm numeric; v_ship numeric;
  v_fee numeric; v_lines jsonb := '[]'::jsonb; k text; v_bal numeric; v_take numeric; v_left numeric;
begin
  if new.status <> 'processed' or (tg_op = 'UPDATE' and old.status = 'processed') then return null; end if;
  select * into o from public.orders where id = new.order_id;
  if not exists (select 1 from public.fin_transactions where idem_key = 'order_payment:' || o.id) then return null; end if;
  v_fee := case when o.delivery_mode = 'elengi' then o.shipping_fee else 0 end;
  -- Déjà dû à l'acheteur pour cette commande
  v_owed := private.fin_order_balance(o.id, 'refunds_payable');
  v_from_owed := least(greatest(v_owed, 0), new.amount);
  v_rest := new.amount - v_from_owed;
  if v_from_owed > 0 then
    v_lines := v_lines || jsonb_build_object('account', private.fin_account('refunds_payable', o.currency), 'amount', v_from_owed);
  end if;
  if v_rest > 0 then
    if exists (select 1 from public.payouts where order_id = o.id and status = 'cancelled') then
      -- La part du vendeur est déjà passée en « dû à l'acheteur » : le reste se partage entre livraison et commission
      v_seller := 0;
      v_ship := coalesce(private.money_round(v_rest * v_fee / nullif(v_fee + o.commission_amount, 0), o.currency), 0);
    else
      v_seller := private.money_round(v_rest * (o.total - o.commission_amount - v_fee) / nullif(o.total, 0), o.currency);
      v_ship := private.money_round(v_rest * v_fee / nullif(o.total, 0), o.currency);
    end if;
    v_comm := v_rest - v_seller - v_ship;
    -- Part du vendeur : prise sur ce que la commande a encore (bloqué, en attente, disponible) ; s'il a déjà été payé,
    -- son disponible devient négatif (somme due par le vendeur, retenue sur ses prochains revenus).
    v_left := v_seller;
    foreach k in array array['seller_blocked', 'seller_pending', 'seller_available'] loop
      exit when v_left <= 0;
      v_bal := private.fin_order_seller_balance(o.id, k);
      v_take := least(greatest(v_bal, 0), v_left);
      if v_take > 0 then
        v_lines := v_lines || jsonb_build_object('account', private.fin_account(k, o.currency, o.store_id), 'amount', v_take);
        v_left := v_left - v_take;
      end if;
    end loop;
    if v_left > 0 then
      v_lines := v_lines || jsonb_build_object('account', private.fin_account('seller_available', o.currency, o.store_id), 'amount', v_left);
    end if;
    if v_ship > 0 then
      v_take := least(greatest(private.fin_order_balance(o.id, 'delivery_held'), 0), v_ship);
      if v_take > 0 then
        v_lines := v_lines || jsonb_build_object('account', private.fin_account('delivery_held', o.currency), 'amount', v_take);
      end if;
      if v_ship - v_take > 0 then
        v_lines := v_lines || jsonb_build_object('account', private.fin_account('logistics_revenue', o.currency), 'amount', v_ship - v_take);
      end if;
    end if;
    if v_comm <> 0 then
      v_lines := v_lines || jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', v_comm);
    end if;
  end if;
  v_lines := v_lines || jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', -new.amount);
  perform private.fin_post('refund', 'refund:' || new.id, o.currency, 'Remboursement de la commande ' || o.number, o.id, o.store_id,
    v_lines, 'refunds', new.id);
  return null;
end $$;

-- ============ 6. Affectation et suivi par le livreur ============
create or replace function private.partner_cost(p public.delivery_partners, p_price numeric, p_default numeric, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p.cost_mode = 'percent' then private.money_round(p_price * p.cost_value, p_currency)
              when p.cost_mode = 'fixed' then p.cost_value
              else p_default end
$$;

-- Confier une commande payée en livraison Elengi à un partenaire (équipe logistique)
create or replace function public.delivery_assign(p_order uuid, p_partner uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.orders; p public.delivery_partners; s public.shipments; v_cost numeric; v_id uuid; v_store public.stores;
begin
  if not private.has_permission('orders.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.delivery_mode <> 'elengi' then raise exception 'Cette commande n''est pas en livraison Elengi' using errcode = '22023'; end if;
  if o.status not in ('paid', 'preparing') then
    raise exception 'Seule une commande payée, pas encore prise en charge, peut être confiée à un livreur' using errcode = '22023';
  end if;
  select * into p from public.delivery_partners where id = p_partner;
  if not found or p.status <> 'active' then raise exception 'Partenaire de livraison indisponible' using errcode = '22023'; end if;
  if not (o.delivery_service = any (p.services)) then
    raise exception 'Ce partenaire ne fait pas la livraison « % »', o.delivery_service using errcode = '22023';
  end if;
  select * into s from public.shipments where order_id = o.id for update;
  if found and s.status not in ('pending', 'ready') then
    raise exception 'Le colis a déjà été pris en charge : il ne change plus de livreur' using errcode = '22023';
  end if;
  select * into v_store from public.stores where id = o.store_id;
  v_cost := private.partner_cost(p, o.shipping_fee, o.delivery_cost, o.currency);
  perform set_config('elengi.finance', 'on', true);
  insert into public.shipments (order_id, carrier, courier_id, partner_id, pickup_address, delivery_address, status, eta,
                                price, cost, currency, assigned_at, assigned_by)
  values (o.id, p.name, p.user_id, p.id,
          jsonb_strip_nulls(jsonb_build_object('store', v_store.name, 'city', v_store.city, 'province', v_store.province,
                                               'country_code', v_store.country_code, 'contact', v_store.contact_name)),
          o.shipping_address, 'pending', current_date + coalesce((o.delivery_quote ->> 'lead_max_days')::int, 1),
          o.shipping_fee, v_cost, o.currency, now(), auth.uid())
  on conflict (order_id) do update set carrier = excluded.carrier, courier_id = excluded.courier_id, partner_id = excluded.partner_id,
    pickup_address = excluded.pickup_address, cost = excluded.cost, price = excluded.price, currency = excluded.currency,
    assigned_at = excluded.assigned_at, assigned_by = excluded.assigned_by, updated_at = now()
  returning id into v_id;
  insert into public.shipment_events (shipment_id, status, note, created_by)
  values (v_id, 'pending', 'Confié à ' || p.name, auth.uid());
  perform private.notify(p.user_id, 'delivery_assigned', 'Nouvelle course : commande ' || o.number,
    v_store.name || ' → ' || coalesce(o.shipping_address ->> 'commune', o.shipping_address ->> 'city', ''), jsonb_build_object('shipment_id', v_id, 'order_id', o.id));
  perform private.notify_store(o.store_id, 'delivery_assigned', 'Commande ' || o.number || ' : livreur désigné',
    p.name || ' viendra récupérer le colis.', jsonb_build_object('order_id', o.id));
  perform set_config('elengi.finance', 'off', true);
  return v_id;
end $$;

-- La course est faite : la livraison encaissée passe au livreur (en attente) et la marge en Revenus logistiques.
-- Si la livraison a déjà été remboursée à l'acheteur, la plateforme paie quand même la course faite.
create or replace function private.delivery_post_done(p_shipment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.shipments; p public.delivery_partners; o public.orders; v_held numeric;
begin
  select * into s from public.shipments where id = p_shipment;
  select * into p from public.delivery_partners where id = s.partner_id;
  select * into o from public.orders where id = s.order_id;
  v_held := least(greatest(private.fin_order_balance(o.id, 'delivery_held'), 0), s.price);
  return private.fin_post('logistics', 'delivery_done:' || s.id, s.currency,
    'Livraison de la commande ' || o.number || ' par ' || p.name, o.id, o.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('delivery_held', s.currency), 'amount', v_held),
      jsonb_build_object('account', private.fin_account('courier_pending', s.currency, null, p.user_id), 'amount', -s.cost),
      jsonb_build_object('account', private.fin_account('logistics_revenue', s.currency), 'amount', s.cost - v_held)),
    'shipments', s.id);
end $$;

-- Étape de livraison, par le livreur affecté (ou l'équipe logistique). La remise exige une photo de preuve.
create or replace function public.delivery_update(p_shipment uuid, p_status public.shipment_status, p_note text default null,
  p_location text default null, p_proof_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.shipments; p public.delivery_partners; o public.orders; v_staff boolean; v_ok boolean; v_from text;
begin
  select * into s from public.shipments where id = p_shipment for update;
  if not found or s.partner_id is null then raise exception 'Course introuvable' using errcode = '22023'; end if;
  select * into p from public.delivery_partners where id = s.partner_id;
  v_staff := private.has_permission('orders.manage');
  if not (v_staff or (p.user_id = auth.uid() and p.status = 'active')) then
    raise exception 'Seul le livreur affecté peut mettre à jour cette course' using errcode = '42501';
  end if;
  select * into o from public.orders where id = s.order_id for update;
  v_from := s.status::text;
  v_ok := case p_status
    when 'picked_up' then v_from in ('pending', 'ready')
    when 'in_transit' then v_from in ('picked_up', 'delayed')
    when 'out_for_delivery' then v_from in ('picked_up', 'in_transit', 'delayed')
    when 'delivered' then v_from in ('picked_up', 'in_transit', 'out_for_delivery', 'delayed')
    when 'delayed' then v_from in ('picked_up', 'in_transit', 'out_for_delivery')
    when 'returned' then v_from in ('picked_up', 'in_transit', 'out_for_delivery', 'delayed')
    when 'lost' then v_staff and v_from not in ('delivered', 'lost', 'returned')
    else false end;
  if not v_ok then raise exception 'Étape impossible : la course est « % »', v_from using errcode = '22023'; end if;
  if p_status = 'picked_up' and o.status not in ('paid', 'preparing') then
    raise exception 'La commande n''est plus à livrer (statut : %)', o.status using errcode = '22023';
  end if;
  if p_proof_path is not null and not (p_proof_path like o.id::text || '/%'
       and exists (select 1 from storage.objects where bucket_id = 'delivery-proofs' and name = p_proof_path)) then
    raise exception 'Photo de preuve introuvable : envoyez-la d''abord' using errcode = '22023';
  end if;
  if p_status = 'delivered' and p_proof_path is null then
    raise exception 'Une photo de la remise du colis est obligatoire' using errcode = '22023';
  end if;
  perform set_config('elengi.finance', 'on', true);
  update public.shipments set
    proof_pickup_path = case when p_status = 'picked_up' then coalesce(p_proof_path, proof_pickup_path) else proof_pickup_path end,
    proof_delivery_path = case when p_status = 'delivered' then p_proof_path else proof_delivery_path end,
    delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
    updated_at = now()
  where id = s.id;
  insert into public.shipment_events (shipment_id, status, note, location, created_by)
  values (s.id, p_status, left(nullif(btrim(coalesce(p_note, '')), ''), 300), left(nullif(btrim(coalesce(p_location, '')), ''), 120), auth.uid());
  if p_status = 'picked_up' then
    update public.orders set status = 'shipped', shipped_at = now() where id = o.id;
    perform private.notify_store(o.store_id, 'delivery_picked_up', 'Commande ' || o.number || ' prise en charge',
      p.name || ' a récupéré le colis.', jsonb_build_object('order_id', o.id));
  elsif p_status = 'delivered' then
    if o.status = 'shipped' then update public.orders set status = 'delivered', delivered_at = now() where id = o.id; end if;
    perform private.delivery_post_done(s.id);
    perform private.notify_store(o.store_id, 'delivery_done', 'Commande ' || o.number || ' livrée', null, jsonb_build_object('order_id', o.id));
  elsif p_status in ('returned', 'lost') then
    perform private.notify_permission('orders.manage', 'delivery_problem', 'Livraison ' || o.number || ' : ' || p_status::text,
      left(coalesce(p_note, ''), 200), jsonb_build_object('order_id', o.id, 'shipment_id', s.id));
  end if;
  perform set_config('elengi.finance', 'off', true);
end $$;

-- Après le délai de sécurité sans litige, la part du livreur devient disponible
create or replace function private.delivery_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; v_days int; n int := 0;
begin
  perform set_config('elengi.finance', 'on', true);
  v_days := coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'delivery_release_days'), 2);
  for s in select sh.*, p.user_id as partner_user, p.name as partner_name, o.number
           from public.shipments sh join public.delivery_partners p on p.id = sh.partner_id join public.orders o on o.id = sh.order_id
           where sh.partner_id is not null and sh.released_at is null and sh.delivered_at < now() - make_interval(days => v_days)
             and o.status <> 'disputed'
             and exists (select 1 from public.fin_transactions t where t.idem_key = 'delivery_done:' || sh.id)
           for update of sh skip locked loop
    if s.cost > 0 then
      perform private.fin_post('delivery_release', 'delivery_release:' || s.id, s.currency,
        'Course ' || s.number || ' : montant disponible', s.order_id, null,
        jsonb_build_array(
          jsonb_build_object('account', private.fin_account('courier_pending', s.currency, null, s.partner_user), 'amount', s.cost),
          jsonb_build_object('account', private.fin_account('courier_available', s.currency, null, s.partner_user), 'amount', -s.cost)),
        'shipments', s.id);
    end if;
    update public.shipments set released_at = now() where id = s.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('released', n);
end $$;

-- ============ 7. Retraits des livreurs ============
create table public.delivery_payout_accounts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.delivery_partners(id) on delete cascade,
  kind text not null check (kind in ('bank', 'mobile_money')),
  holder text not null check (char_length(holder) between 2 and 120),
  bank_name text check (char_length(bank_name) <= 120),
  account_number text check (char_length(account_number) <= 40),
  operator text check (operator in ('mpesa', 'airtel_money', 'orange_money', 'afrimoney')),
  phone text check (phone ~ '^\+[0-9]{9,15}$'),
  currency text references public.currencies(code),
  status text not null default 'active' check (status in ('active', 'revoked')),
  active_from timestamptz not null default now() + interval '72 hours',
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((kind = 'bank' and bank_name is not null and account_number is not null and operator is null and phone is null)
      or (kind = 'mobile_money' and operator is not null and phone is not null and bank_name is null and account_number is null)));
create index delivery_payout_accounts_partner_idx on public.delivery_payout_accounts (partner_id, status);
alter table public.delivery_payout_accounts enable row level security;
create policy delivery_payout_accounts_read on public.delivery_payout_accounts for select to authenticated
  using (partner_id = (select (private.my_partner()).id) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.delivery_payout_accounts from anon, authenticated;
create trigger delivery_payout_accounts_audit after insert or update on public.delivery_payout_accounts for each row execute function private.audit();

create table public.delivery_withdrawals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.delivery_partners(id),
  account_id uuid not null references public.delivery_payout_accounts(id),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null references public.currencies(code),
  status text not null default 'requested' check (status in ('requested', 'paid', 'cancelled')),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  paid_reference text check (char_length(paid_reference) between 4 and 120),
  paid_by uuid references auth.users(id),
  paid_at timestamptz,
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now());
create index delivery_withdrawals_partner_idx on public.delivery_withdrawals (partner_id, requested_at desc);
create unique index delivery_withdrawals_one_open on public.delivery_withdrawals (partner_id, currency) where status = 'requested';
create unique index delivery_withdrawals_reference on public.delivery_withdrawals (lower(paid_reference)) where paid_reference is not null;
alter table public.delivery_withdrawals enable row level security;
create policy delivery_withdrawals_read on public.delivery_withdrawals for select to authenticated
  using (partner_id = (select (private.my_partner()).id) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.delivery_withdrawals from anon, authenticated;
create trigger delivery_withdrawals_audit after insert or update on public.delivery_withdrawals for each row execute function private.audit();

create or replace function private.courier_balance(p_user uuid, p_kind text, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(-sum(e.amount), 0) from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where a.kind = p_kind and a.courier_id = p_user and a.currency = p_currency
$$;

-- Le livreur déclare un compte : utilisable 72 heures plus tard (protection contre le vol de compte)
create or replace function public.delivery_payout_account_add(p_kind text, p_holder text, p_bank_name text default null,
  p_account_number text default null, p_operator text default null, p_phone text default null, p_currency text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.delivery_partners; v_id uuid; v_acc text := nullif(regexp_replace(coalesce(p_account_number, ''), '[\s-]', '', 'g'), '');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g'), '');
begin
  p := private.my_partner();
  if p.id is null then raise exception 'Réservé aux partenaires de livraison' using errcode = '42501'; end if;
  if (select count(*) from public.delivery_payout_accounts where partner_id = p.id and status = 'active') >= 3 then
    raise exception 'Trois comptes au maximum : retirez d''abord un ancien compte' using errcode = '22023';
  end if;
  if p_kind = 'bank' then
    if v_acc is null or v_acc !~ '^[A-Za-z0-9]{6,34}$' then raise exception 'Numéro de compte ou IBAN invalide' using errcode = '22023'; end if;
  elsif p_kind = 'mobile_money' then
    if v_phone is not null and v_phone !~ '^\+' then v_phone := '+243' || ltrim(v_phone, '0'); end if;
    if v_phone is null or v_phone !~ '^\+[0-9]{9,15}$' then raise exception 'Numéro de téléphone invalide (ex. +243 81 234 5678)' using errcode = '22023'; end if;
  else
    raise exception 'Type de compte inconnu' using errcode = '22023';
  end if;
  if coalesce(btrim(p_holder), '') = '' then raise exception 'Titulaire du compte requis' using errcode = '22023'; end if;
  insert into public.delivery_payout_accounts (partner_id, kind, holder, bank_name, account_number, operator, phone, currency)
  values (p.id, p_kind, btrim(p_holder), nullif(btrim(coalesce(p_bank_name, '')), ''), case when p_kind = 'bank' then upper(v_acc) end,
          case when p_kind = 'mobile_money' then p_operator end, case when p_kind = 'mobile_money' then v_phone end, nullif(p_currency, ''))
  returning id into v_id;
  perform private.notify(p.user_id, 'payout_account_added', 'Nouveau compte de retrait',
    'Un compte de retrait a été ajouté. Il sera utilisable dans 72 heures. Si ce n''est pas vous, contactez immédiatement Elengi Mall.',
    jsonb_build_object('account_id', v_id));
  return v_id;
end $$;

create or replace function public.delivery_payout_account_remove(p_account uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.delivery_payout_accounts;
begin
  select * into a from public.delivery_payout_accounts where id = p_account for update;
  if not found or a.partner_id is distinct from (private.my_partner()).id then raise exception 'Compte introuvable' using errcode = '42501'; end if;
  if exists (select 1 from public.delivery_withdrawals w where w.account_id = a.id and w.status = 'requested') then
    raise exception 'Une demande de retrait en cours utilise ce compte : annulez-la d''abord' using errcode = '22023';
  end if;
  update public.delivery_payout_accounts set status = 'revoked', revoked_at = now() where id = a.id;
end $$;

-- Le livreur demande le retrait de tout son disponible dans une devise
create or replace function public.delivery_withdrawal_request(p_account uuid, p_currency text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.delivery_partners; a public.delivery_payout_accounts; v_avail numeric; v_id uuid;
begin
  p := private.my_partner();
  if p.id is null then raise exception 'Réservé aux partenaires de livraison' using errcode = '42501'; end if;
  select * into a from public.delivery_payout_accounts where id = p_account and partner_id = p.id;
  if not found or a.status <> 'active' then raise exception 'Compte de retrait introuvable' using errcode = '22023'; end if;
  if a.active_from > now() then
    raise exception 'Ce compte sera utilisable le % (délai de sécurité de 72 heures)', to_char(a.active_from at time zone 'Africa/Kinshasa', 'DD/MM/YYYY à HH24:MI') using errcode = '22023';
  end if;
  if a.currency is not null and a.currency <> p_currency then raise exception 'Ce compte reçoit seulement des %', a.currency using errcode = '22023'; end if;
  v_avail := private.courier_balance(p.user_id, 'courier_available', p_currency);
  if v_avail <= 0 then raise exception 'Aucun montant disponible au retrait dans cette devise' using errcode = '22023'; end if;
  insert into public.delivery_withdrawals (partner_id, account_id, amount, currency, requested_by)
  values (p.id, a.id, v_avail, p_currency, auth.uid()) returning id into v_id;
  perform private.notify_finance('delivery_withdrawal_requested', 'Retrait livreur demandé', p.name || ' demande ' || v_avail || ' ' || p_currency,
    jsonb_build_object('withdrawal_id', v_id));
  return jsonb_build_object('id', v_id, 'amount', v_avail, 'currency', p_currency);
exception when unique_violation then
  raise exception 'Une demande de retrait dans cette devise est déjà en cours' using errcode = '22023';
end $$;

create or replace function public.delivery_withdrawal_cancel(p_withdrawal uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.delivery_withdrawals;
begin
  select * into w from public.delivery_withdrawals where id = p_withdrawal for update;
  if not found then raise exception 'Demande introuvable' using errcode = '22023'; end if;
  if not (w.partner_id = (private.my_partner()).id or private.has_permission('payments.manage')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  if w.status <> 'requested' then raise exception 'Cette demande est déjà traitée' using errcode = '22023'; end if;
  update public.delivery_withdrawals set status = 'cancelled', note = left(nullif(btrim(coalesce(p_note, '')), ''), 500), updated_at = now()
  where id = w.id;
end $$;

-- La finance paie le retrait hors de l'application puis l'enregistre avec la référence de l'opération
create or replace function public.delivery_withdrawal_pay(p_withdrawal uuid, p_reference text) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.delivery_withdrawals; p public.delivery_partners; v_avail numeric;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into w from public.delivery_withdrawals where id = p_withdrawal for update;
  if not found or w.status <> 'requested' then raise exception 'Cette demande n''attend pas de paiement' using errcode = '22023'; end if;
  select * into p from public.delivery_partners where id = w.partner_id;
  if p.user_id = auth.uid() then raise exception 'Vous ne pouvez pas payer votre propre retrait' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reference, ''))) < 4 then raise exception 'Référence de l''opération requise' using errcode = '22023'; end if;
  v_avail := private.courier_balance(p.user_id, 'courier_available', w.currency);
  if v_avail < w.amount then
    raise exception 'Le disponible du livreur (%) est inférieur à la demande (%) : annulez-la et faites-en refaire une', v_avail, w.amount using errcode = '22023';
  end if;
  perform set_config('elengi.finance', 'on', true);
  update public.delivery_withdrawals set status = 'paid', paid_reference = btrim(p_reference), paid_by = auth.uid(), paid_at = now(), updated_at = now()
  where id = w.id;
  perform private.fin_post('courier_payout', 'courier_payout:' || w.id, w.currency, 'Retrait de ' || p.name || ', réf. ' || btrim(p_reference),
    null, null,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('courier_available', w.currency, null, p.user_id), 'amount', w.amount),
      jsonb_build_object('account', private.fin_account('platform_cash', w.currency), 'amount', -w.amount)),
    'delivery_withdrawals', w.id);
  perform private.notify(p.user_id, 'delivery_withdrawal_paid', 'Retrait payé', w.amount || ' ' || w.currency || ' — réf. ' || btrim(p_reference),
    jsonb_build_object('withdrawal_id', w.id));
exception when unique_violation then
  raise exception 'Cette référence a déjà été utilisée pour un autre retrait' using errcode = '22023';
end $$;

-- ============ 8. Réglages, zones, tarifs et partenaires (console) ============
create or replace function public.delivery_settings_save(p_enabled boolean, p_release_days int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_release_days is null or p_release_days not between 0 and 30 then raise exception 'Délai entre 0 et 30 jours' using errcode = '22023'; end if;
  if p_enabled and not exists (select 1 from public.delivery_rates r join public.delivery_zones z on z.id = r.zone_id where r.is_active and z.is_active) then
    raise exception 'Ouvrez d''abord au moins une zone avec un tarif actif' using errcode = '22023';
  end if;
  if p_enabled and not exists (select 1 from public.delivery_partners where status = 'active') then
    raise exception 'Ajoutez d''abord au moins un partenaire de livraison actif' using errcode = '22023';
  end if;
  update public.platform_settings set value = to_jsonb(p_enabled), updated_at = now() where key = 'delivery_enabled';
  update public.platform_settings set value = to_jsonb(p_release_days), updated_at = now() where key = 'delivery_release_days';
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'update', 'platform_settings', 'delivery', jsonb_build_object('enabled', p_enabled, 'release_days', p_release_days));
end $$;

create or replace function public.delivery_zone_save(p_id uuid, p_country text, p_city text, p_commune text, p_name text,
  p_distance_km numeric, p_is_active boolean, p_sort int default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if not exists (select 1 from public.countries where code = upper(btrim(coalesce(p_country, '')))) then
    raise exception 'Pays inconnu' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_commune, '')), '') is not null and nullif(btrim(coalesce(p_city, '')), '') is null then
    raise exception 'Indiquez la ville de la commune' using errcode = '22023';
  end if;
  if coalesce(p_distance_km, 0) < 0 then raise exception 'Distance invalide' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.delivery_zones (country_code, city, commune, name, distance_km, is_active, sort, updated_by)
    values (upper(btrim(p_country)), nullif(btrim(coalesce(p_city, '')), ''), nullif(btrim(coalesce(p_commune, '')), ''),
            btrim(p_name), coalesce(p_distance_km, 0), coalesce(p_is_active, false), coalesce(p_sort, 0), auth.uid())
    returning id into v_id;
  else
    update public.delivery_zones set country_code = upper(btrim(p_country)), city = nullif(btrim(coalesce(p_city, '')), ''),
      commune = nullif(btrim(coalesce(p_commune, '')), ''), name = btrim(p_name), distance_km = coalesce(p_distance_km, 0),
      is_active = coalesce(p_is_active, is_active), sort = coalesce(p_sort, sort), updated_at = now(), updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Zone introuvable' using errcode = '22023'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Cette zone existe déjà' using errcode = '22023';
end $$;

create or replace function public.delivery_rate_save(p_id uuid, p_zone uuid, p_service text, p_currency text, p_base numeric,
  p_per_kg numeric, p_per_km numeric, p_min numeric, p_max_weight numeric, p_cost_mode text, p_cost_value numeric,
  p_lead_min int, p_lead_max int, p_is_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_cost numeric;
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if not exists (select 1 from public.delivery_zones where id = p_zone) then raise exception 'Zone inconnue' using errcode = '22023'; end if;
  if not exists (select 1 from public.currencies where code = p_currency) then raise exception 'Devise inconnue' using errcode = '22023'; end if;
  if coalesce(p_base, -1) < 0 or coalesce(p_per_kg, 0) < 0 or coalesce(p_per_km, 0) < 0 or coalesce(p_min, 0) < 0 then
    raise exception 'Les prix ne peuvent pas être négatifs' using errcode = '22023';
  end if;
  -- Coût saisi en pourcentage dans la console (80 = 80 %), gardé en fraction
  v_cost := case when p_cost_mode = 'percent' then p_cost_value / 100 else p_cost_value end;
  if p_cost_mode not in ('percent', 'fixed') or v_cost is null or v_cost < 0 or (p_cost_mode = 'percent' and v_cost > 1) then
    raise exception 'Coût du transporteur invalide (pourcentage entre 0 et 100, ou montant)' using errcode = '22023';
  end if;
  if coalesce(p_lead_min, 0) < 0 or coalesce(p_lead_max, 0) < coalesce(p_lead_min, 0) then
    raise exception 'Délais invalides' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.delivery_rates (zone_id, service, currency, base_price, per_kg, per_km, min_price, max_weight_kg, cost_mode, cost_value,
                                       lead_min_days, lead_max_days, is_active, updated_by)
    values (p_zone, p_service, p_currency, p_base, coalesce(p_per_kg, 0), coalesce(p_per_km, 0), coalesce(p_min, 0), p_max_weight,
            p_cost_mode, v_cost, coalesce(p_lead_min, 0), coalesce(p_lead_max, 1), coalesce(p_is_active, false), auth.uid())
    returning id into v_id;
  else
    update public.delivery_rates set zone_id = p_zone, service = p_service, currency = p_currency, base_price = p_base,
      per_kg = coalesce(p_per_kg, 0), per_km = coalesce(p_per_km, 0), min_price = coalesce(p_min, 0), max_weight_kg = p_max_weight,
      cost_mode = p_cost_mode, cost_value = v_cost, lead_min_days = coalesce(p_lead_min, 0), lead_max_days = coalesce(p_lead_max, 1),
      is_active = coalesce(p_is_active, is_active), updated_at = now(), updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Tarif introuvable' using errcode = '22023'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Cette zone a déjà un tarif pour ce service et cette devise' using errcode = '22023';
end $$;

-- Partenaire : désigné par l'e-mail de son compte Elengi Mall. Le coût propre au partenaire relève de la monétisation.
create or replace function public.delivery_partner_save(p_id uuid, p_kind text, p_name text, p_email text, p_phone text,
  p_cities text[], p_services text[], p_status text, p_cost_mode text default null, p_cost_value numeric default null,
  p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_user uuid; old public.delivery_partners; v_cost numeric; v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g'), '');
begin
  if not private.has_permission('orders.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_kind not in ('courier', 'company') then raise exception 'Type de partenaire inconnu' using errcode = '22023'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Statut inconnu' using errcode = '22023'; end if;
  if coalesce(cardinality(p_services), 0) = 0 or not (p_services <@ array['standard', 'express', 'international']) then
    raise exception 'Choisissez au moins un service' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+' then v_phone := '+243' || ltrim(v_phone, '0'); end if;
  if v_phone is not null and v_phone !~ '^\+[0-9]{9,15}$' then raise exception 'Numéro de téléphone invalide' using errcode = '22023'; end if;
  v_cost := case when p_cost_mode = 'percent' then p_cost_value / 100 else p_cost_value end;
  if p_id is not null then select * into old from public.delivery_partners where id = p_id for update; end if;
  if (p_cost_mode, v_cost) is distinct from (old.cost_mode, old.cost_value) and not private.has_permission('monetization.manage') then
    raise exception 'Le coût propre à un partenaire se règle avec la permission Monétisation' using errcode = '42501';
  end if;
  if (p_cost_mode is null) <> (v_cost is null) or v_cost < 0 or (p_cost_mode = 'percent' and v_cost > 1) then
    raise exception 'Coût du partenaire invalide' using errcode = '22023';
  end if;
  if p_id is null then
    select id into v_user from auth.users where lower(email) = lower(btrim(coalesce(p_email, '')));
    if v_user is null then raise exception 'Aucun compte Elengi Mall avec cet e-mail : le partenaire doit d''abord s''inscrire' using errcode = '22023'; end if;
    insert into public.delivery_partners (kind, name, user_id, phone, cities, services, cost_mode, cost_value, status, note, created_by)
    values (p_kind, btrim(p_name), v_user, v_phone, coalesce(p_cities, '{}'), p_services, p_cost_mode, v_cost, p_status,
            nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
    returning id into v_id;
    insert into public.user_roles (user_id, role_key) values (v_user, 'courier') on conflict do nothing;
    perform private.notify(v_user, 'delivery_partner', 'Bienvenue chez les partenaires de livraison Elengi',
      'Vos courses et votre portefeuille sont dans l''espace livreur.', jsonb_build_object('partner_id', v_id));
  else
    if old.id is null then raise exception 'Partenaire introuvable' using errcode = '22023'; end if;
    update public.delivery_partners set kind = p_kind, name = btrim(p_name), phone = v_phone, cities = coalesce(p_cities, '{}'),
      services = p_services, cost_mode = p_cost_mode, cost_value = v_cost, status = p_status,
      note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now()
    where id = p_id returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Ce compte est déjà un partenaire de livraison' using errcode = '22023';
end $$;

-- ============ 9. Lectures ============
create or replace function private.courier_wallet(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.currency), '[]'::jsonb) from (
    select a.currency,
      coalesce(-sum(e.amount) filter (where a.kind = 'courier_pending'), 0) as pending,
      coalesce(-sum(e.amount) filter (where a.kind = 'courier_available'), 0) as available,
      coalesce(-sum(e.amount) filter (where a.kind = 'courier_pending' and t.kind = 'logistics'), 0) as earned,
      coalesce(sum(e.amount) filter (where t.kind = 'courier_payout'), 0) as withdrawn
    from public.fin_accounts a join public.fin_entries e on e.account_id = a.id join public.fin_transactions t on t.id = e.transaction_id
    where a.courier_id = p_user group by a.currency) x
$$;

-- Espace livreur : mes courses, mon portefeuille, mes comptes et retraits
create or replace function public.delivery_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.delivery_partners;
begin
  p := private.my_partner();
  if p.id is null then return jsonb_build_object('partner', null); end if;
  return jsonb_build_object(
    'partner', jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'status', p.status, 'services', p.services, 'cities', p.cities),
    'wallet', private.courier_wallet(p.user_id),
    'release_days', coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'delivery_release_days'), 2),
    'shipments', coalesce((select jsonb_agg(x order by x.active desc, x.updated_at desc) from (
        select s.id, s.status, s.eta, s.price, s.cost, s.currency, s.pickup_address, s.delivery_address, s.assigned_at, s.delivered_at,
               s.released_at, s.updated_at, s.proof_pickup_path, s.proof_delivery_path, o.id as order_id, o.number, o.delivery_service,
               s.status not in ('delivered', 'returned', 'lost') as active,
               (select count(*) from public.order_items i where i.order_id = o.id) as items,
               (select jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'location', e.location, 'at', e.created_at) order by e.created_at desc)
                  from (select * from public.shipment_events where shipment_id = s.id order by created_at desc limit 5) e) as events
        from public.shipments s join public.orders o on o.id = s.order_id
        where s.partner_id = p.id and (s.status not in ('delivered', 'returned', 'lost') or s.updated_at > now() - interval '60 days')
        order by s.updated_at desc limit 200) x), '[]'::jsonb),
    'accounts', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from public.delivery_payout_accounts a
                          where a.partner_id = p.id and a.status = 'active'), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(to_jsonb(w) order by w.requested_at desc) from (
        select * from public.delivery_withdrawals where partner_id = p.id order by requested_at desc limit 30) w), '[]'::jsonb));
end $$;

create or replace function public.admin_delivery() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('orders.read') or private.has_permission('monetization.manage')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'enabled', private.delivery_open(),
    'release_days', coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'delivery_release_days'), 2),
    'can_price', private.has_permission('monetization.manage'),
    'can_manage', private.has_permission('orders.manage'),
    'zones', coalesce((select jsonb_agg(to_jsonb(z) order by z.country_code, z.city nulls first, z.commune nulls first, z.sort) from public.delivery_zones z), '[]'::jsonb),
    'rates', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('zone', z.name) order by z.name, r.service, r.currency)
                       from public.delivery_rates r join public.delivery_zones z on z.id = r.zone_id), '[]'::jsonb),
    'partners', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
          'email', (select email from auth.users u where u.id = p.user_id),
          'active_shipments', (select count(*) from public.shipments s where s.partner_id = p.id and s.status not in ('delivered', 'returned', 'lost')),
          'delivered', (select count(*) from public.shipments s where s.partner_id = p.id and s.status = 'delivered'),
          'wallet', private.courier_wallet(p.user_id)) order by p.status, p.name)
        from public.delivery_partners p), '[]'::jsonb),
    'counts', jsonb_build_object(
      'to_assign', (select count(*) from public.orders o where o.delivery_mode = 'elengi' and o.status in ('paid', 'preparing')
                      and not exists (select 1 from public.shipments s where s.order_id = o.id and s.partner_id is not null)),
      'in_progress', (select count(*) from public.shipments s where s.partner_id is not null and s.status not in ('delivered', 'returned', 'lost')),
      'withdrawals', (select count(*) from public.delivery_withdrawals where status = 'requested')));
end $$;

-- Commandes en livraison Elengi : à affecter, en cours, terminées
create or replace function public.admin_delivery_orders(p_filter text default 'to_assign', p_search text default null,
  p_limit int default 100, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('orders.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select o.id, o.number, o.status, o.delivery_service, o.shipping_fee, o.delivery_cost, o.currency, o.paid_at, o.shipping_address,
           o.delivery_quote ->> 'zone' as zone, st.name as store_name, st.city as store_city,
           s.id as shipment_id, s.status as shipment_status, s.partner_id, p.name as partner_name, s.cost, s.assigned_at, s.delivered_at,
           s.released_at, s.proof_delivery_path, s.eta
    from public.orders o join public.stores st on st.id = o.store_id
    left join public.shipments s on s.order_id = o.id
    left join public.delivery_partners p on p.id = s.partner_id
    where o.delivery_mode = 'elengi' and o.status <> 'pending_payment'
      and case coalesce(p_filter, 'all')
            when 'to_assign' then o.status in ('paid', 'preparing') and s.partner_id is null
            when 'in_progress' then s.partner_id is not null and s.status not in ('delivered', 'returned', 'lost')
            when 'done' then s.status in ('delivered', 'returned', 'lost')
            else true end
      and (p_search is null or o.number ilike '%' || p_search || '%' or st.name ilike '%' || p_search || '%' or p.name ilike '%' || p_search || '%')
    order by coalesce(o.paid_at, o.created_at) desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

create or replace function public.admin_delivery_withdrawals(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.open desc, x.requested_at desc) from (
    select w.*, w.status = 'requested' as open, p.name as partner_name, p.kind as partner_kind, p.phone as partner_phone,
           to_jsonb(a) - 'partner_id' as account,
           private.courier_balance(p.user_id, 'courier_available', w.currency) as available_now
    from public.delivery_withdrawals w join public.delivery_partners p on p.id = w.partner_id
    join public.delivery_payout_accounts a on a.id = w.account_id
    where p_status is null or w.status = p_status
    order by (w.status = 'requested') desc, w.requested_at desc limit 300) x), '[]'::jsonb);
end $$;

-- Portefeuille plateforme : ajoute la livraison encaissée, à effectuer
create or replace function public.admin_platform_wallet() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.currency) from (
    select a.currency,
      coalesce(sum(e.amount) filter (where a.kind = 'platform_cash'), 0) as cash,
      coalesce(-sum(e.amount) filter (where a.kind = 'commission_revenue'), 0) as commission_revenue,
      coalesce(-sum(e.amount) filter (where a.kind = 'subscription_revenue'), 0) as subscription_revenue,
      coalesce(-sum(e.amount) filter (where a.kind = 'ads_revenue'), 0) as ads_revenue,
      coalesce(-sum(e.amount) filter (where a.kind = 'logistics_revenue'), 0) as logistics_revenue,
      coalesce(-sum(e.amount) filter (where a.kind in ('commission_revenue', 'subscription_revenue', 'ads_revenue', 'logistics_revenue')), 0) as platform_revenue,
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_pending'), 0) as sellers_pending,
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_available'), 0) as sellers_available,
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_blocked'), 0) as sellers_blocked,
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_ads_credit'), 0) as sellers_ads_credit,
      coalesce(-sum(e.amount) filter (where a.kind like 'courier\_%'), 0) as couriers_owed,
      coalesce(-sum(e.amount) filter (where a.kind = 'delivery_held'), 0) as delivery_held,
      coalesce(-sum(e.amount) filter (where a.kind = 'refunds_payable'), 0) as refunds_owed,
      coalesce(sum(e.amount) filter (where a.kind = 'suspense'), 0) as suspense,
      coalesce(sum(e.amount), 0) as check_zero
    from public.fin_accounts a join public.fin_entries e on e.account_id = a.id
    group by a.currency) x), '[]'::jsonb);
end $$;

-- ============ 10. Tâche horaire et droits ============
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-livraison';
    perform cron.schedule('elengi-livraison', '41 * * * *', 'select private.delivery_tick()');
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'public.delivery_options(uuid[], jsonb)', 'public.delivery_assign(uuid, uuid)',
    'public.delivery_update(uuid, public.shipment_status, text, text, text)',
    'public.delivery_payout_account_add(text, text, text, text, text, text, text)', 'public.delivery_payout_account_remove(uuid)',
    'public.delivery_withdrawal_request(uuid, text)', 'public.delivery_withdrawal_cancel(uuid, text)', 'public.delivery_withdrawal_pay(uuid, text)',
    'public.delivery_settings_save(boolean, int)', 'public.delivery_zone_save(uuid, text, text, text, text, numeric, boolean, int)',
    'public.delivery_rate_save(uuid, uuid, text, text, numeric, numeric, numeric, numeric, numeric, text, numeric, int, int, boolean)',
    'public.delivery_partner_save(uuid, text, text, text, text, text[], text[], text, text, numeric, text)',
    'public.delivery_me()', 'public.admin_delivery()', 'public.admin_delivery_orders(text, text, int, int)',
    'public.admin_delivery_withdrawals(text)', 'public.admin_platform_wallet()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
