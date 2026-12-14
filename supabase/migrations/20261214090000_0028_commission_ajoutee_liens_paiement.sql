-- Module 6 : commission ajoutée au prix du vendeur, bureaux de retrait et liens de paiement préparés par le vendeur.
--
-- 1. Commission ajoutée : le vendeur saisit SON prix (ce qu'il veut recevoir). La base enregistre ce prix à part
--    (seller_unit_price / seller_price) et affiche à l'acheteur ce prix augmenté du taux de commission applicable
--    (Free 5 %, Premium et Business 3 %, ou règle plus précise). 100 $ saisis → 105 $ affichés pour une boutique Free.
--    À la vente, la commission est la différence : le vendeur reçoit exactement son prix.
--    Les prix sont recalculés seuls quand la formule de la boutique ou une règle de commission change.
--    Les devis (prix négociés) restent au mode « commission déduite ».
-- 2. Bureaux de la boutique : adresses où l'acheteur peut venir chercher sa commande.
-- 3. Liens de paiement : le vendeur prépare une commande (articles, son prix, sa livraison calculée selon le trajet),
--    l'envoie à son client ; le client choisit le retrait à un bureau ou la livraison, puis paie en ligne.
--    Les frais de livraison fixés par le vendeur lui reviennent entièrement (pas de commission dessus).
-- Rien n'est marqué payé sans confirmation du serveur de paiement (inchangé).

-- ============ 1. Mode de commission ============
insert into public.platform_settings (key, value) values ('commission_mode', '"added"') on conflict (key) do nothing;

create or replace function private.commission_added() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value #>> '{}' from public.platform_settings where key = 'commission_mode'), 'deducted') = 'added';
$$;

-- Taux ajouté au prix d'un produit (même règle que la commission prélevée)
create or replace function private.markup_rate(p_store uuid, p_product uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.rate from private.commission_rule_for(p_store, p_product,
       (select p.category_id from public.products p where p.id = p_product), false) r),
    (select (value #>> '{}')::numeric from public.platform_settings where key = 'commission_rate'), 0);
$$;

create or replace function private.buyer_price(p_seller numeric, p_store uuid, p_product uuid, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_seller is null then null
              when private.commission_added() then private.money_round(p_seller * (1 + private.markup_rate(p_store, p_product)), p_currency)
              else p_seller end;
$$;

-- ============ 2. Prix vendeur / prix affiché ============
alter table public.price_tiers add column seller_unit_price numeric(14,2) check (seller_unit_price >= 0);
alter table public.product_variants add column seller_price numeric(14,2) check (seller_price >= 0);
comment on column public.price_tiers.unit_price is 'Prix payé par l''acheteur (prix du vendeur + commission quand la commission est ajoutée)';
comment on column public.price_tiers.seller_unit_price is 'Prix saisi par le vendeur : ce qu''il reçoit par unité';

-- Le prix écrit par le vendeur (application ou console) est toujours SON prix ; la base calcule le prix affiché.
-- Les recalculs internes (elengi.finance = on) écrivent directement le prix affiché.
create or replace function private.price_tier_markup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_store uuid; v_cur text;
begin
  if private.in_finance() then return new; end if;
  if tg_op = 'UPDATE' and new.unit_price is not distinct from old.unit_price then
    new.seller_unit_price := old.seller_unit_price; return new;
  end if;
  select store_id, currency into v_store, v_cur from public.products where id = new.product_id;
  new.seller_unit_price := new.unit_price;
  new.unit_price := private.buyer_price(new.unit_price, v_store, new.product_id, v_cur);
  return new;
end $$;
create trigger price_tiers_markup before insert or update on public.price_tiers
  for each row execute function private.price_tier_markup();

create or replace function private.variant_markup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_store uuid; v_cur text;
begin
  if private.in_finance() then return new; end if;
  if tg_op = 'UPDATE' and new.price is not distinct from old.price then
    new.seller_price := old.seller_price; return new;
  end if;
  select store_id, currency into v_store, v_cur from public.products where id = new.product_id;
  new.seller_price := new.price;
  new.price := private.buyer_price(new.price, v_store, new.product_id, v_cur);
  return new;
end $$;
create trigger product_variants_markup before insert or update on public.product_variants
  for each row execute function private.variant_markup();

-- Recalcule les prix affichés d'une boutique (ou de toutes) à partir des prix des vendeurs
create or replace function private.reprice_products(p_store uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; m int := 0;
begin
  perform set_config('elengi.finance', 'on', true);
  update public.price_tiers t set unit_price = private.buyer_price(t.seller_unit_price, p.store_id, p.id, p.currency)
    from public.products p
   where p.id = t.product_id and t.seller_unit_price is not null and (p_store is null or p.store_id = p_store)
     and t.unit_price is distinct from private.buyer_price(t.seller_unit_price, p.store_id, p.id, p.currency);
  get diagnostics n = row_count;
  update public.product_variants v set price = private.buyer_price(v.seller_price, p.store_id, p.id, p.currency)
    from public.products p
   where p.id = v.product_id and v.seller_price is not null and (p_store is null or p.store_id = p_store)
     and v.price is distinct from private.buyer_price(v.seller_price, p.store_id, p.id, p.currency);
  get diagnostics m = row_count;
  perform set_config('elengi.finance', 'off', true);
  return n + m;
end $$;

create or replace function private.reprice_on_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.reprice_products(new.id);
  return null;
end $$;
create trigger stores_reprice after update of plan_key on public.stores
  for each row when (new.plan_key is distinct from old.plan_key) execute function private.reprice_on_plan();

create or replace function private.reprice_on_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.reprice_products(null);
  return null;
end $$;
create trigger commission_rules_reprice after insert or update or delete on public.commission_rules
  for each statement execute function private.reprice_on_rules();

create or replace function private.reprice_on_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.key, old.key) in ('commission_mode', 'commission_rate') then perform private.reprice_products(null); end if;
  return null;
end $$;
create trigger platform_settings_reprice after insert or update on public.platform_settings
  for each row execute function private.reprice_on_settings();

-- Prix déjà en ligne : ils deviennent les prix des vendeurs, et le prix affiché inclut la commission
-- (écriture interne : sans ce drapeau, le déclencheur ci-dessus garderait l'ancien prix vendeur vide)
select set_config('elengi.finance', 'on', true);
update public.price_tiers set seller_unit_price = unit_price where seller_unit_price is null;
update public.product_variants set seller_price = price where seller_price is null and price is not null;
select private.reprice_products(null);

-- ============ 3. Commandes : mode de commission figé à la création ============
alter table public.orders add column commission_mode text not null default 'deducted'
  check (commission_mode in ('deducted', 'added'));

create or replace function private.order_commission_mode() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.commission_mode := case when new.quote_id is null and private.commission_added() then 'added' else 'deducted' end;
  return new;
end $$;
create trigger orders_commission_mode before insert on public.orders
  for each row execute function private.order_commission_mode();

create or replace function private.guard_commission_mode() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.commission_mode is distinct from old.commission_mode then
    raise exception 'Le mode de commission d''une commande ne se modifie pas' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger orders_commission_mode_guard before update on public.orders
  for each row execute function private.guard_commission_mode();

-- Commission ligne par ligne : en mode « ajoutée », c'est la part du prix au-dessus du prix du vendeur
create or replace function private.compute_order_commission(p_order uuid, p_at timestamptz default now())
returns table (order_item_id uuid, product_id uuid, base numeric, rate numeric, amount numeric, rule_id uuid, rule_scope text, rule_label text)
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.orders; v_base_total numeric; v_items numeric; v_left numeric; v_n int; v_i int := 0; v_base numeric;
  it record; r record; v_fallback numeric;
begin
  select * into o from public.orders where id = p_order;
  if not found then return; end if;
  v_base_total := greatest(o.subtotal - o.discount_amount, 0);
  v_fallback := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'commission_rate'), 0);
  select coalesce(sum(line_total), 0), count(*) into v_items, v_n from public.order_items where order_id = o.id;
  if v_n = 0 or v_items <= 0 then
    select * into r from private.commission_rule_for(o.store_id, null, null, o.quote_id is not null, p_at);
    order_item_id := null; product_id := null; base := v_base_total;
    rate := coalesce(r.rate, v_fallback); rule_id := r.rule_id; rule_scope := coalesce(r.scope, 'default'); rule_label := r.label;
    amount := case when o.commission_mode = 'added' then base - private.money_round(base / (1 + rate), o.currency)
                   else private.money_round(base * rate, o.currency) end;
    return next; return;
  end if;
  v_left := v_base_total;
  for it in select i.id, i.product_id, i.line_total, p.category_id,
                   case when i.seller_unit_price is null then null else round(i.quantity * i.seller_unit_price, 2) end as seller_line
            from public.order_items i left join public.products p on p.id = i.product_id
            where i.order_id = o.id order by i.line_total, i.id loop
    v_i := v_i + 1;
    if v_i = v_n then v_base := v_left;
    else v_base := private.money_round(v_base_total * it.line_total / v_items, o.currency); end if;
    v_base := greatest(v_base, 0); v_left := v_left - v_base;
    select * into r from private.commission_rule_for(o.store_id, it.product_id, it.category_id, o.quote_id is not null, p_at);
    order_item_id := it.id; product_id := it.product_id; base := v_base;
    rate := coalesce(r.rate, v_fallback); rule_id := r.rule_id; rule_scope := coalesce(r.scope, 'default'); rule_label := r.label;
    -- Mode ajouté : le vendeur garde exactement son prix (au prorata d'une éventuelle remise)
    amount := case
      when o.commission_mode = 'added' and it.seller_line is not null and it.line_total > 0
        then greatest(v_base - private.money_round(v_base * it.seller_line / it.line_total, o.currency), 0)
      when o.commission_mode = 'added' then v_base - private.money_round(v_base / (1 + rate), o.currency)
      else private.money_round(v_base * rate, o.currency) end;
    return next;
  end loop;
end $$;

-- Prix du vendeur gardé sur chaque ligne de commande (mode ajouté)
alter table public.order_items add column seller_unit_price numeric(14,2) check (seller_unit_price >= 0);
create or replace function private.order_item_seller_price() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_mode text; v_store uuid; v_cur text;
begin
  if new.seller_unit_price is not null or new.product_id is null then return new; end if;
  select commission_mode, store_id, currency into v_mode, v_store, v_cur from public.orders where id = new.order_id;
  if v_mode is distinct from 'added' then return new; end if;
  select t.seller_unit_price into new.seller_unit_price from public.price_tiers t
   where t.product_id = new.product_id and t.unit_price = new.unit_price and t.seller_unit_price is not null
   order by t.min_qty limit 1;
  if new.seller_unit_price is null then
    new.seller_unit_price := private.money_round(new.unit_price / (1 + private.markup_rate(v_store, new.product_id)), v_cur);
  end if;
  return new;
end $$;
create trigger order_items_seller_price before insert on public.order_items
  for each row execute function private.order_item_seller_price();

-- Arrondi du total payable : le mobile money n'accepte que des montants entiers (USD) ou multiples de 5 (CDF).
-- En mode ajouté, le total d'une commande impayée est arrondi au plus proche (jamais au-dessous du prix du vendeur) ;
-- l'écart (au plus 50 centimes en USD) est porté par la commission. Le vendeur reçoit toujours son prix.
alter table public.orders add column rounding_amount numeric(14,2) not null default 0;

create or replace function private.payable_step(p_currency text) returns numeric
language sql immutable set search_path = '' as $$
  select case upper(p_currency) when 'USD' then 1 when 'CDF' then 5 end::numeric;
$$;

create or replace function private.order_rounding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_step numeric; v_raw numeric; v_b numeric; v_s numeric; v_avail numeric; v_target numeric;
begin
  if new.commission_mode <> 'added' or new.paid_at is not null or new.status <> 'pending_payment' then return new; end if;
  v_step := private.payable_step(new.currency);
  v_raw := new.subtotal - new.discount_amount + new.shipping_fee + new.tax_amount;
  if v_step is null or v_raw <= 0 then new.rounding_amount := 0; new.total := greatest(v_raw, 0); return new; end if;
  select coalesce(sum(line_total), 0), coalesce(sum(round(quantity * coalesce(seller_unit_price, unit_price), 2)), 0)
    into v_b, v_s from public.order_items where order_id = new.id;
  v_avail := case when v_b > 0 then (new.subtotal - new.discount_amount) * (1 - v_s / v_b) else 0 end;  -- commission estimée
  v_target := round(v_raw / v_step) * v_step;
  if v_target - v_raw < -v_avail or v_target <= 0 then v_target := ceil(v_raw / v_step) * v_step; end if;
  new.rounding_amount := v_target - v_raw;
  new.total := v_target;
  return new;
end $$;
create trigger orders_rounding before update on public.orders
  for each row execute function private.order_rounding();

-- Règlement : la commission comprend l'arrondi (identique à 0026 sinon)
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
  v_comm := greatest(least(v_comm + o.rounding_amount, o.total - v_ship), 0);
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

-- ============ 4. Bureaux de retrait de la boutique ============
create table public.store_offices (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  commune text check (char_length(commune) <= 80),
  street text not null check (char_length(btrim(street)) between 3 and 200),
  details text check (char_length(details) <= 300),
  phone text check (char_length(phone) <= 40),
  hours text check (char_length(hours) <= 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index store_offices_store_idx on public.store_offices (store_id);
alter table public.store_offices enable row level security;
create policy store_offices_read on public.store_offices for select to authenticated using (
  private.is_store_member(store_id) or (select private.has_permission('orders.read')));
create policy store_offices_write on public.store_offices for insert to authenticated with check (private.is_store_member(store_id));
create policy store_offices_update on public.store_offices for update to authenticated
  using (private.is_store_member(store_id)) with check (private.is_store_member(store_id));
create policy store_offices_delete on public.store_offices for delete to authenticated using (private.is_store_member(store_id));
grant select, insert, update, delete on public.store_offices to authenticated;
revoke all on public.store_offices from anon;

-- ============ 5. Liens de paiement ============
create table public.payment_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  store_id uuid not null references public.stores(id),
  created_by uuid not null references auth.users(id),
  currency text not null references public.currencies(code),
  note text check (char_length(note) <= 500),
  delivery_fee numeric(14,2) check (delivery_fee >= 0),       -- null : pas de livraison proposée
  pickup boolean not null default true,                          -- retrait à un bureau proposé
  office_ids uuid[] not null default '{}',                       -- bureaux proposés (vide : tous les bureaux actifs)
  subtotal numeric(14,2) not null check (subtotal > 0),          -- prix payé par l'acheteur, hors livraison
  seller_subtotal numeric(14,2) not null check (seller_subtotal > 0),
  status text not null default 'active' check (status in ('active', 'paid', 'cancelled')),
  expires_at timestamptz not null,
  order_id uuid references public.orders(id),                    -- commande payée
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (pickup or delivery_fee is not null));
create index payment_links_store_idx on public.payment_links (store_id, created_at desc);
create table public.payment_link_items (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.payment_links(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  description text not null check (char_length(btrim(description)) between 1 and 300),
  quantity int not null check (quantity between 1 and 1000000),
  seller_unit_price numeric(14,2) not null check (seller_unit_price >= 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  sort int not null default 0);
create index payment_link_items_link_idx on public.payment_link_items (link_id);
alter table public.payment_links enable row level security;
alter table public.payment_link_items enable row level security;
create policy payment_links_read on public.payment_links for select to authenticated using (
  private.is_store_member(store_id) or (select private.has_permission('orders.read')));
create policy payment_link_items_read on public.payment_link_items for select to authenticated using (
  exists (select 1 from public.payment_links l where l.id = link_id
          and (private.is_store_member(l.store_id) or (select private.has_permission('orders.read')))));
grant select on public.payment_links, public.payment_link_items to authenticated;
revoke insert, update, delete on public.payment_links, public.payment_link_items from anon, authenticated;
revoke all on public.payment_links, public.payment_link_items from anon;

alter table public.orders
  add column payment_link_id uuid references public.payment_links(id),
  add column pickup_office_id uuid references public.store_offices(id),
  add column pickup_office jsonb;
create index orders_payment_link_idx on public.orders (payment_link_id) where payment_link_id is not null;

-- Création par le vendeur : p_items = [{product_id?, description?, quantity, price?}] où price est SON prix unitaire
-- (par défaut : son prix du palier correspondant à la quantité).
create or replace function public.payment_link_create(p_store uuid, p_items jsonb, p_delivery_fee numeric default null,
  p_pickup boolean default true, p_offices uuid[] default '{}', p_note text default null, p_days int default 7,
  p_currency text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); s public.stores; v_link uuid; v_token text; v_cur text; x jsonb; p public.products;
  v_qty int; v_seller numeric; v_buyer numeric; v_desc text; v_sub numeric := 0; v_ssub numeric := 0; v_i int := 0;
  v_offices uuid[];
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not private.is_store_member(p_store) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store;
  if s.status <> 'verified' then raise exception 'Votre boutique doit être vérifiée pour créer un lien de paiement' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Ajoutez au moins un article' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception '50 articles au plus par lien' using errcode = '22023'; end if;
  if p_delivery_fee is not null and p_delivery_fee < 0 then raise exception 'Frais de livraison invalides' using errcode = '22023'; end if;
  if not coalesce(p_pickup, false) and p_delivery_fee is null then
    raise exception 'Proposez le retrait à un bureau, la livraison, ou les deux' using errcode = '22023';
  end if;
  if coalesce(p_days, 0) not between 1 and 60 then raise exception 'Durée de validité : de 1 à 60 jours' using errcode = '22023'; end if;
  -- Bureaux : ceux de la boutique uniquement
  v_offices := coalesce(p_offices, '{}');
  if exists (select 1 from unnest(v_offices) o where not exists
             (select 1 from public.store_offices f where f.id = o and f.store_id = p_store and f.is_active)) then
    raise exception 'Bureau inconnu ou fermé' using errcode = '22023';
  end if;
  if coalesce(p_pickup, false) and not exists (select 1 from public.store_offices f where f.store_id = p_store and f.is_active
       and (cardinality(v_offices) = 0 or f.id = any (v_offices))) then
    raise exception 'Ajoutez d''abord l''adresse d''un bureau pour proposer le retrait' using errcode = '22023';
  end if;
  v_cur := upper(nullif(btrim(p_currency), ''));
  -- Devise : celle des produits, sinon celle demandée
  for x in select * from jsonb_array_elements(p_items) loop
    if private.try_uuid(x ->> 'product_id') is not null then
      select currency into v_cur from public.products where id = private.try_uuid(x ->> 'product_id') and store_id = p_store
        and (v_cur is null or currency = v_cur);
      if not found then raise exception 'Produit inconnu, d''une autre boutique ou dans une autre devise' using errcode = '22023'; end if;
    end if;
  end loop;
  v_cur := coalesce(v_cur, 'USD');
  if not exists (select 1 from public.currencies where code = v_cur) then raise exception 'Devise inconnue' using errcode = '22023'; end if;

  insert into public.payment_links (store_id, created_by, currency, note, delivery_fee, pickup, office_ids, subtotal, seller_subtotal, expires_at)
  values (p_store, v_uid, v_cur, nullif(left(btrim(p_note), 500), ''),
          case when p_delivery_fee is null then null else private.money_round(p_delivery_fee, v_cur) end,
          coalesce(p_pickup, false), v_offices, 1, 1, now() + make_interval(days => p_days))
  returning id, token into v_link, v_token;

  for x in select * from jsonb_array_elements(p_items) loop
    v_i := v_i + 1; p := null;
    v_qty := case when (x ->> 'quantity') ~ '^[0-9]{1,7}$' then (x ->> 'quantity')::int else 0 end;
    if v_qty < 1 then raise exception 'Quantité invalide (article %)', v_i using errcode = '22023'; end if;
    if private.try_uuid(x ->> 'product_id') is not null then
      select * into p from public.products where id = private.try_uuid(x ->> 'product_id');
      if p.status <> 'published' then raise exception '« % » n''est pas en ligne', p.title using errcode = '22023'; end if;
    end if;
    v_seller := case when (x ->> 'price') ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then (x ->> 'price')::numeric end;
    if v_seller is null and p.id is not null then
      select coalesce(t.seller_unit_price, t.unit_price) into v_seller from public.price_tiers t
       where t.product_id = p.id and t.min_qty <= v_qty order by t.min_qty desc limit 1;
      if v_seller is null then
        select coalesce(t.seller_unit_price, t.unit_price) into v_seller from public.price_tiers t
         where t.product_id = p.id order by t.min_qty limit 1;
      end if;
    end if;
    if v_seller is null or v_seller <= 0 then raise exception 'Prix manquant (article %)', v_i using errcode = '22023'; end if;
    v_seller := private.money_round(v_seller, v_cur);
    v_desc := left(coalesce(nullif(btrim(x ->> 'description'), ''), p.title, ''), 300);
    if v_desc = '' then raise exception 'Décrivez l''article %', v_i using errcode = '22023'; end if;
    v_buyer := private.buyer_price(v_seller, p_store, p.id, v_cur);
    insert into public.payment_link_items (link_id, product_id, description, quantity, seller_unit_price, unit_price, sort)
    values (v_link, p.id, v_desc, v_qty, v_seller, v_buyer, v_i);
    v_sub := v_sub + round(v_qty * v_buyer, 2); v_ssub := v_ssub + round(v_qty * v_seller, 2);
  end loop;
  update public.payment_links set subtotal = v_sub, seller_subtotal = v_ssub where id = v_link;
  return jsonb_build_object('id', v_link, 'token', v_token, 'subtotal', v_sub, 'seller_subtotal', v_ssub, 'currency', v_cur);
end $$;

create or replace function public.payment_link_cancel(p_link uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links;
begin
  select * into l from public.payment_links where id = p_link for update;
  if not found or not private.is_store_member(l.store_id) then raise exception 'Lien introuvable' using errcode = '42501'; end if;
  if l.status <> 'active' then raise exception 'Ce lien n''est plus actif' using errcode = '22023'; end if;
  update public.payment_links set status = 'cancelled', updated_at = now() where id = l.id;
  -- Les commandes ouvertes depuis ce lien et pas encore payées sont annulées
  update public.orders set status = 'cancelled', updated_at = now()
   where payment_link_id = l.id and status = 'pending_payment';
end $$;

-- Vue publique d'un lien (sans prix vendeur ni commission)
create or replace function public.payment_link_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.payment_links; s public.stores; v_mine uuid; v_state text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into l from public.payment_links where token = p_token;
  if not found then return null; end if;
  select * into s from public.stores where id = l.store_id;
  v_state := case when l.status = 'active' and l.expires_at <= now() then 'expired' else l.status end;
  if auth.uid() is not null then
    select id into v_mine from public.orders where payment_link_id = l.id and buyer_id = auth.uid()
     order by (status = 'pending_payment') desc, created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'token', l.token, 'status', v_state, 'expires_at', l.expires_at, 'currency', l.currency, 'note', l.note,
    'store', jsonb_build_object('id', s.id, 'name', s.name, 'logo_path', s.logo_path, 'city', s.city),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('description', i.description, 'quantity', i.quantity,
                'unit_price', i.unit_price, 'line_total', round(i.quantity * i.unit_price, 2), 'product_id', i.product_id) order by i.sort), '[]')
              from public.payment_link_items i where i.link_id = l.id),
    'subtotal', l.subtotal,
    'delivery', case when l.delivery_fee is null then null else jsonb_build_object('fee', l.delivery_fee) end,
    'pickup', l.pickup,
    'offices', case when not l.pickup then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'city', f.city, 'commune', f.commune,
               'street', f.street, 'details', f.details, 'phone', f.phone, 'hours', f.hours) order by f.name), '[]')
        from public.store_offices f where f.store_id = l.store_id and f.is_active
         and (cardinality(l.office_ids) = 0 or f.id = any (l.office_ids))) end,
    'my_order', case when v_mine is null then null else (
      select jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total, 'currency', o.currency,
                                'shipping_fee', o.shipping_fee, 'pickup_office', o.pickup_office)
        from public.orders o where o.id = v_mine) end,
    'bank_transfer', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

-- L'acheteur (connecté) choisit le retrait ou la livraison : une commande « en attente de paiement » est créée.
-- Rappeler la fonction remplace la commande encore impayée de ce même acheteur (changement d'avis).
create or replace function public.payment_link_accept(p_token text, p_choice text, p_office uuid default null,
  p_address jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); l public.payment_links; f public.store_offices; v_order uuid; v_fee numeric := 0;
  v_addr jsonb; v_office jsonb; v_owner uuid;
begin
  if v_uid is null then raise exception 'Connectez-vous pour continuer' using errcode = '42501'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then raise exception 'Lien invalide' using errcode = '22023'; end if;
  select * into l from public.payment_links where token = p_token for update;
  if not found then raise exception 'Lien invalide' using errcode = '22023'; end if;
  if l.status <> 'active' then raise exception 'Ce lien n''est plus actif' using errcode = '22023'; end if;
  if l.expires_at <= now() then raise exception 'Ce lien a expiré : demandez-en un nouveau au vendeur' using errcode = '22023'; end if;
  if private.is_store_member(l.store_id) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
  if (select status from public.stores where id = l.store_id) <> 'verified' then
    raise exception 'Cette boutique n''accepte pas de commande pour le moment' using errcode = '22023';
  end if;
  v_addr := jsonb_strip_nulls(jsonb_build_object(
    'full_name', left(btrim(p_address ->> 'full_name'), 120), 'phone', left(btrim(p_address ->> 'phone'), 40),
    'country_code', upper(coalesce(nullif(btrim(p_address ->> 'country_code'), ''), 'CD')),
    'city', left(btrim(p_address ->> 'city'), 120), 'commune', left(btrim(p_address ->> 'commune'), 120),
    'street', left(btrim(p_address ->> 'street'), 200), 'details', left(btrim(p_address ->> 'details'), 300)));
  if coalesce(v_addr ->> 'full_name', '') = '' or coalesce(v_addr ->> 'phone', '') = '' then
    raise exception 'Indiquez votre nom et votre téléphone' using errcode = '22023';
  end if;
  if p_choice = 'pickup' then
    if not l.pickup then raise exception 'Le retrait n''est pas proposé sur ce lien' using errcode = '22023'; end if;
    select * into f from public.store_offices where id = p_office and store_id = l.store_id and is_active
       and (cardinality(l.office_ids) = 0 or id = any (l.office_ids));
    if not found then raise exception 'Choisissez un bureau de retrait' using errcode = '22023'; end if;
    v_office := jsonb_strip_nulls(jsonb_build_object('name', f.name, 'city', f.city, 'commune', f.commune, 'street', f.street,
      'details', f.details, 'phone', f.phone, 'hours', f.hours));
  elsif p_choice = 'delivery' then
    if l.delivery_fee is null then raise exception 'La livraison n''est pas proposée sur ce lien' using errcode = '22023'; end if;
    if coalesce(v_addr ->> 'city', '') = '' or coalesce(v_addr ->> 'street', '') = '' then
      raise exception 'Adresse de livraison incomplète : ville et adresse sont requises' using errcode = '22023';
    end if;
    v_fee := l.delivery_fee;
  else
    raise exception 'Choisissez le retrait ou la livraison' using errcode = '22023';
  end if;
  -- Changement d'avis : l'ancienne commande impayée de cet acheteur est annulée, sauf si un paiement est en cours
  if exists (select 1 from public.orders o join public.payment_attempts a on o.id = any (a.order_ids)
              where o.payment_link_id = l.id and o.buyer_id = v_uid and o.status = 'pending_payment'
                and a.status in ('pending', 'requires_action') and a.created_at > now() - interval '2 hours') then
    raise exception 'Un paiement est déjà en cours pour cette commande : attendez sa confirmation' using errcode = '22023';
  end if;
  update public.orders set status = 'cancelled', updated_at = now()
   where payment_link_id = l.id and buyer_id = v_uid and status = 'pending_payment';
  insert into public.orders (buyer_id, store_id, currency, subtotal, total, shipping_fee, shipping_address,
                             payment_link_id, pickup_office_id, pickup_office)
  values (v_uid, l.store_id, l.currency, l.subtotal, l.subtotal + v_fee, v_fee, v_addr, l.id,
          case when p_choice = 'pickup' then f.id end, v_office)
  returning id into v_order;
  insert into public.order_items (order_id, product_id, description, quantity, unit_price, seller_unit_price)
  select v_order, i.product_id, i.description, i.quantity, i.unit_price, i.seller_unit_price
    from public.payment_link_items i where i.link_id = l.id order by i.sort;
  update public.orders set total = subtotal + shipping_fee where id = v_order;  -- calcule l'arrondi payable
  select owner_id into v_owner from public.stores where id = l.store_id;
  perform private.notify(v_owner, 'order_created', 'Commande ouverte depuis votre lien de paiement', null,
                         jsonb_build_object('order_id', v_order, 'payment_link_id', l.id));
  return v_order;
end $$;

-- Une commande payée depuis un lien : le lien est soldé, les autres commandes impayées de ce lien sont annulées
create or replace function private.payment_link_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.payment_links set status = 'paid', order_id = new.id, updated_at = now()
   where id = new.payment_link_id and status = 'active';
  update public.orders set status = 'cancelled', updated_at = now()
   where payment_link_id = new.payment_link_id and id <> new.id and status = 'pending_payment';
  return null;
end $$;
create trigger orders_payment_link_paid after update of status on public.orders
  for each row when (new.status = 'paid' and old.status is distinct from 'paid' and new.payment_link_id is not null)
  execute function private.payment_link_paid();

revoke execute on function public.payment_link_create(uuid, jsonb, numeric, boolean, uuid[], text, int, text) from public, anon;
revoke execute on function public.payment_link_cancel(uuid) from public, anon;
revoke execute on function public.payment_link_accept(text, text, uuid, jsonb) from public, anon;
revoke execute on function public.payment_link_view(text) from public;
grant execute on function public.payment_link_create(uuid, jsonb, numeric, boolean, uuid[], text, int, text) to authenticated;
grant execute on function public.payment_link_cancel(uuid) to authenticated;
grant execute on function public.payment_link_accept(text, text, uuid, jsonb) to authenticated;
grant execute on function public.payment_link_view(text) to anon, authenticated;
revoke execute on function private.reprice_products(uuid), private.markup_rate(uuid, uuid),
  private.buyer_price(numeric, uuid, uuid, text), private.commission_added() from public, anon, authenticated;
