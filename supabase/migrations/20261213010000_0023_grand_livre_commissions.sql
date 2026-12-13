-- Elengi Mall · 0023 · Grand livre en partie double et moteur de commissions
--
-- 1. Formules vendeurs (Free, Premium, Business) : le niveau de la boutique sert au calcul de la commission.
--    Prix, limites et avantages sont modifiables par la monétisation ; l'abonnement payant arrive au module suivant.
-- 2. Règles de commission par formule, catégorie (et ses sous-catégories), boutique (contrat), produit, commandes B2B,
--    avec promotions, priorité, date d'effet et date de fin. Une règle n'est jamais modifiée après son entrée en vigueur :
--    on la termine et on en crée une nouvelle, ce qui garde l'historique complet des taux.
-- 3. La commission est calculée et figée au moment où le serveur confirme le paiement (prestataire ou virement constaté),
--    ligne par ligne, sur le prix des produits moins les remises (hors livraison et taxes). Une commande payée garde son taux.
-- 4. Grand livre en partie double : chaque opération d'argent est une écriture équilibrée (débits = crédits, par devise),
--    jamais modifiée ni supprimée. Les soldes des portefeuilles (plateforme, vendeurs, livreurs) sont calculés à partir
--    des écritures, jamais saisis. L'argent des vendeurs est séparé des revenus de la plateforme.
-- 5. Garde sur les commandes : seul le serveur de paiement peut passer une commande à « payée », et les montants d'une
--    commande payée ne changent plus.

-- ============ 0. Permission ============
insert into public.permissions (key, description)
values ('monetization.manage', 'Modifier les commissions, les formules vendeurs et les tarifs de la plateforme')
on conflict (key) do nothing;
insert into public.role_permissions (role_key, permission_key) values ('admin', 'monetization.manage') on conflict do nothing;

-- Arrondi d'un montant selon les décimales de sa devise (USD 2, XAF 0…)
create or replace function private.money_round(p_amount numeric, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(p_amount, coalesce((select c.decimals from public.currencies c where c.code = p_currency), 2));
$$;

-- Indicateur interne : opération financière en cours dans une fonction serveur (jamais réglable par un client,
-- car les clients n'exécutent pas de SQL ; seules les fonctions de la base le posent, pour la transaction en cours)
create or replace function private.in_finance() returns boolean
language sql stable set search_path = '' as $$ select coalesce(current_setting('elengi.finance', true), '') = 'on' $$;

-- ============ 1. Formules vendeurs ============
create table public.seller_plans (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name jsonb not null,
  tier int not null default 0,
  price_month numeric(14,2) not null default 0 check (price_month >= 0),
  price_year numeric(14,2) check (price_year >= 0),
  currency text not null default 'USD' references public.currencies(code),
  limits jsonb not null default '{}'::jsonb,
  features jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  is_active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id));
alter table public.seller_plans enable row level security;
create policy seller_plans_read on public.seller_plans for select to anon, authenticated using (is_active or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.seller_plans from anon, authenticated;

insert into public.seller_plans (key, name, tier, price_month, price_year, limits, features, sort) values
  ('free', '{"fr":"Free","en":"Free","ln":"Free","sw":"Free"}', 0, 0, 0,
   '{"max_products": 50, "max_team": 1}',
   '["shop","products_limited","orders","buyer_messages","basic_stats","standard_commission"]', 1),
  ('premium', '{"fr":"Premium","en":"Premium","ln":"Premium","sw":"Premium"}', 1, 10, 100,
   '{"max_products": 500, "max_team": 3}',
   '["shop","more_products","orders","buyer_messages","advanced_stats","promo_tools","shop_customization","ads","preferred_commission"]', 2),
  ('business', '{"fr":"Business","en":"Business","ln":"Business","sw":"Business"}', 2, 25, 250,
   '{"max_products": null, "max_team": 20}',
   '["shop","unlimited_products","orders","buyer_messages","advanced_stats","promo_tools","shop_customization","ads","stock_management","business_reports","team","b2b_tools","priority_visibility","negotiable_commission"]', 3)
on conflict (key) do nothing;

alter table public.stores add column if not exists plan_key text not null default 'free' references public.seller_plans(key);

-- La formule d'une boutique ne change que par la monétisation (ou par l'abonnement, côté serveur)
create or replace function private.guard_store_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plan_key is distinct from old.plan_key
     and not (auth.uid() is null or private.is_system() or private.in_finance() or private.has_permission('monetization.manage')) then
    raise exception 'Seule l''équipe Elengi Mall peut changer la formule d''une boutique' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists stores_guard_plan on public.stores;
create trigger stores_guard_plan before update of plan_key on public.stores for each row execute function private.guard_store_plan();

-- ============ 2. Règles de commission ============
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('plan', 'category', 'store', 'product', 'b2b')),
  plan_key text references public.seller_plans(key),
  category_id uuid references public.categories(id) on delete cascade,
  store_id uuid references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  b2b_only boolean not null default false,
  is_promo boolean not null default false,
  rate numeric(6,5) not null check (rate >= 0 and rate <= 0.5),
  priority int not null default 0 check (priority between -1000 and 1000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  label text check (char_length(label) <= 120),
  contract_ref text check (char_length(contract_ref) <= 120),
  replaces uuid references public.commission_rules(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  ended_by uuid references auth.users(id),
  check (ends_at is null or ends_at > starts_at),
  check ((scope = 'plan' and plan_key is not null and category_id is null and store_id is null and product_id is null)
      or (scope = 'category' and category_id is not null and plan_key is null and store_id is null and product_id is null)
      or (scope = 'store' and store_id is not null and plan_key is null and category_id is null and product_id is null)
      or (scope = 'product' and product_id is not null and plan_key is null and category_id is null and store_id is null)
      or (scope = 'b2b' and b2b_only and plan_key is null and category_id is null and store_id is null and product_id is null)));
create index commission_rules_active_idx on public.commission_rules (scope, starts_at, ends_at);
create index commission_rules_store_idx on public.commission_rules (store_id) where store_id is not null;
create index commission_rules_product_idx on public.commission_rules (product_id) where product_id is not null;
create index commission_rules_category_idx on public.commission_rules (category_id) where category_id is not null;
alter table public.commission_rules enable row level security;
create policy commission_rules_read on public.commission_rules for select to authenticated
  using ((select private.has_permission('payments.read')) or (select private.has_permission('monetization.manage'))
         or (store_id is not null and (select private.is_store_member(store_id))));
revoke insert, update, delete on public.commission_rules from anon, authenticated;

-- Historique : une règle entrée en vigueur ne change plus (seule sa date de fin peut être posée, et pas dans le passé)
create or replace function private.guard_commission_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une règle de commission ne se supprime pas : terminez-la' using errcode = '42501';
  end if;
  if old.starts_at <= now() and (new.rate, new.scope, new.plan_key, new.category_id, new.store_id, new.product_id, new.b2b_only, new.starts_at, new.priority)
       is distinct from (old.rate, old.scope, old.plan_key, old.category_id, old.store_id, old.product_id, old.b2b_only, old.starts_at, old.priority) then
    raise exception 'Une règle déjà en vigueur ne se modifie pas : terminez-la et créez-en une nouvelle' using errcode = '42501';
  end if;
  if new.ends_at is distinct from old.ends_at and new.ends_at is not null and new.ends_at < now() - interval '1 minute' then
    raise exception 'La date de fin ne peut pas être dans le passé' using errcode = '22023';
  end if;
  if old.ends_at is not null and old.ends_at <= now() and new.ends_at is distinct from old.ends_at then
    raise exception 'Cette règle est déjà terminée' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger commission_rules_guard before update or delete on public.commission_rules for each row execute function private.guard_commission_rule();
create trigger commission_rules_audit after insert or update on public.commission_rules for each row execute function private.audit();

-- Taux de départ demandés : Free 5 %, Premium 3 %, Business 3 % (négociable par une règle boutique)
insert into public.commission_rules (scope, plan_key, rate, label)
select 'plan', v.k, v.r, v.l from (values ('free', 0.05, 'Formule Free'), ('premium', 0.03, 'Formule Premium'), ('business', 0.03, 'Formule Business (négociable)')) v(k, r, l)
where not exists (select 1 from public.commission_rules c where c.scope = 'plan' and c.plan_key = v.k);

-- Catégorie et ses parents, du plus proche (0) au plus lointain
create or replace function private.category_chain(p_cat uuid) returns table (id uuid, depth int)
language sql stable security definer set search_path = '' as $$
  with recursive c(id, parent_id, depth) as (
    select k.id, k.parent_id, 0 from public.categories k where k.id = p_cat
    union all
    select k.id, k.parent_id, c.depth + 1 from public.categories k join c on k.id = c.parent_id where c.depth < 10)
  select c.id, c.depth from c;
$$;

-- Règle applicable : la priorité la plus haute, puis la plus précise (produit > boutique > catégorie la plus proche > B2B > formule)
create or replace function private.commission_rule_for(p_store uuid, p_product uuid, p_category uuid, p_b2b boolean, p_at timestamptz default now())
returns table (rule_id uuid, rate numeric, scope text, label text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.rate, r.scope, r.label
  from public.commission_rules r
  left join private.category_chain(p_category) cc on r.scope = 'category' and cc.id = r.category_id
  where r.starts_at <= p_at and (r.ends_at is null or r.ends_at > p_at)
    and (not r.b2b_only or coalesce(p_b2b, false))
    and ((r.scope = 'product' and r.product_id = p_product)
      or (r.scope = 'store' and r.store_id = p_store)
      or (r.scope = 'category' and cc.id is not null)
      or (r.scope = 'b2b' and coalesce(p_b2b, false))
      or (r.scope = 'plan' and r.plan_key = (select s.plan_key from public.stores s where s.id = p_store)))
  order by r.priority desc,
           case r.scope when 'product' then 5 when 'store' then 4 when 'category' then 3 when 'b2b' then 2 else 1 end desc,
           cc.depth nulls last, r.b2b_only desc, r.starts_at desc
  limit 1;
$$;

-- ============ 3. Commission figée par ligne de commande ============
create table public.order_commission_lines (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  base numeric(14,2) not null check (base >= 0),
  rate numeric(6,5) not null check (rate >= 0),
  amount numeric(14,2) not null check (amount >= 0),
  rule_id uuid references public.commission_rules(id),
  rule_scope text,
  rule_label text,
  computed_at timestamptz not null default now());
create index order_commission_lines_order_idx on public.order_commission_lines (order_id);
alter table public.order_commission_lines enable row level security;
create policy order_commission_lines_read on public.order_commission_lines for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and private.is_store_member(o.store_id))
  or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.order_commission_lines from anon, authenticated;
create or replace function private.immutable_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Écriture financière définitive : elle ne se modifie ni ne se supprime (passez une écriture de correction)' using errcode = '42501';
end $$;
create trigger order_commission_lines_immutable before update or delete on public.order_commission_lines for each row execute function private.immutable_row();

-- Calcule la commission d'une commande ligne par ligne (remise répartie au prorata), sans rien écrire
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
    -- Commande sans lignes (devis) : une seule base
    select * into r from private.commission_rule_for(o.store_id, null, null, o.quote_id is not null, p_at);
    order_item_id := null; product_id := null; base := v_base_total;
    rate := coalesce(r.rate, v_fallback); rule_id := r.rule_id; rule_scope := coalesce(r.scope, 'default'); rule_label := r.label;
    amount := private.money_round(base * rate, o.currency);
    return next; return;
  end if;
  v_left := v_base_total;
  for it in select i.id, i.product_id, i.line_total, p.category_id
            from public.order_items i left join public.products p on p.id = i.product_id
            where i.order_id = o.id order by i.line_total, i.id loop
    v_i := v_i + 1;
    if v_i = v_n then v_base := v_left;  -- la dernière ligne prend le reste de l'arrondi
    else v_base := private.money_round(v_base_total * it.line_total / v_items, o.currency); end if;
    v_base := greatest(v_base, 0); v_left := v_left - v_base;
    select * into r from private.commission_rule_for(o.store_id, it.product_id, it.category_id, o.quote_id is not null, p_at);
    order_item_id := it.id; product_id := it.product_id; base := v_base;
    rate := coalesce(r.rate, v_fallback); rule_id := r.rule_id; rule_scope := coalesce(r.scope, 'default'); rule_label := r.label;
    amount := private.money_round(v_base * rate, o.currency);
    return next;
  end loop;
end $$;

-- ============ 4. Grand livre ============
create table public.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'platform_cash',         -- actif : argent encaissé, chez les prestataires et en banque
    'commission_revenue',    -- produit : commissions
    'subscription_revenue',  -- produit : abonnements vendeurs
    'ads_revenue',           -- produit : Elengi Ads
    'logistics_revenue',     -- produit : marge de livraison
    'refunds_payable',       -- dette : remboursements dus aux acheteurs
    'seller_pending',        -- dette envers le vendeur : en attente (séquestre avant livraison)
    'seller_available',      -- dette envers le vendeur : disponible au retrait
    'seller_blocked',        -- dette envers le vendeur : bloqué (litige)
    'courier_pending',       -- dette envers le livreur : en attente
    'courier_available',     -- dette envers le livreur : disponible
    'suspense')),            -- compte d'attente pour les écarts à vérifier
  store_id uuid references public.stores(id),
  courier_id uuid references auth.users(id),
  currency text not null references public.currencies(code),
  created_at timestamptz not null default now(),
  check ((kind like 'seller\_%') = (store_id is not null)),
  check ((kind like 'courier\_%') = (courier_id is not null)),
  unique nulls not distinct (kind, store_id, courier_id, currency));
alter table public.fin_accounts enable row level security;
create policy fin_accounts_read on public.fin_accounts for select to authenticated using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.fin_accounts from anon, authenticated;

create table public.fin_transactions (
  id uuid primary key default gen_random_uuid(),
  idem_key text not null unique check (char_length(idem_key) <= 200),
  kind text not null check (kind in ('order_payment', 'payout_releasable', 'payout_paid', 'payout_cancelled', 'dispute_block', 'dispute_unblock',
                                     'refund', 'subscription', 'ads', 'logistics', 'adjustment', 'opening')),
  currency text not null references public.currencies(code),
  memo text check (char_length(memo) <= 300),
  order_id uuid references public.orders(id),
  store_id uuid references public.stores(id),
  ref_table text, ref_id uuid,
  reverses uuid references public.fin_transactions(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now());
create index fin_transactions_order_idx on public.fin_transactions (order_id);
create index fin_transactions_store_idx on public.fin_transactions (store_id, created_at desc);
create index fin_transactions_kind_idx on public.fin_transactions (kind, created_at desc);
alter table public.fin_transactions enable row level security;
create policy fin_transactions_read on public.fin_transactions for select to authenticated using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.fin_transactions from anon, authenticated;

create table public.fin_entries (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references public.fin_transactions(id) on delete restrict,
  account_id uuid not null references public.fin_accounts(id) on delete restrict,
  amount numeric(16,2) not null check (amount <> 0),  -- débit > 0, crédit < 0
  order_id uuid references public.orders(id),
  created_at timestamptz not null default now());
create index fin_entries_account_idx on public.fin_entries (account_id, created_at desc);
create index fin_entries_tx_idx on public.fin_entries (transaction_id);
create index fin_entries_order_idx on public.fin_entries (order_id) where order_id is not null;
alter table public.fin_entries enable row level security;
create policy fin_entries_read on public.fin_entries for select to authenticated using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.fin_entries from anon, authenticated;

create trigger fin_transactions_immutable before update or delete on public.fin_transactions for each row execute function private.immutable_row();
create trigger fin_entries_immutable before update or delete on public.fin_entries for each row execute function private.immutable_row();

-- Contrôle de l'équilibre à la fin de la transaction SQL : débits = crédits, une seule devise par écriture
create or replace function private.check_fin_balance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_sum numeric; v_bad int;
begin
  select coalesce(sum(e.amount), 0) into v_sum from public.fin_entries e where e.transaction_id = new.transaction_id;
  if v_sum <> 0 then raise exception 'Écriture déséquilibrée (écart %)', v_sum using errcode = '23514'; end if;
  select count(*) into v_bad from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  join public.fin_transactions t on t.id = e.transaction_id where e.transaction_id = new.transaction_id and a.currency <> t.currency;
  if v_bad > 0 then raise exception 'Écriture mélangeant plusieurs devises' using errcode = '23514'; end if;
  return null;
end $$;
create constraint trigger fin_entries_balanced after insert on public.fin_entries
  deferrable initially deferred for each row execute function private.check_fin_balance();

-- Compte du grand livre (créé à la première utilisation)
create or replace function private.fin_account(p_kind text, p_currency text, p_store uuid default null, p_courier uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.fin_accounts where kind = p_kind and currency = p_currency
    and store_id is not distinct from p_store and courier_id is not distinct from p_courier;
  if v_id is null then
    insert into public.fin_accounts (kind, currency, store_id, courier_id) values (p_kind, p_currency, p_store, p_courier)
    on conflict (kind, store_id, courier_id, currency) do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.fin_accounts where kind = p_kind and currency = p_currency
        and store_id is not distinct from p_store and courier_id is not distinct from p_courier;
    end if;
  end if;
  return v_id;
end $$;

-- Passe une écriture. p_lines : [{"account": uuid, "amount": nombre (débit > 0, crédit < 0)}].
-- Idempotente : la même clé renvoie l'écriture déjà passée (protection contre les doublons de webhooks ou de clics).
create or replace function private.fin_post(p_kind text, p_idem text, p_currency text, p_memo text, p_order uuid, p_store uuid,
  p_lines jsonb, p_ref_table text default null, p_ref_id uuid default null, p_reverses uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; l jsonb; v_amt numeric;
begin
  select id into v_id from public.fin_transactions where idem_key = p_idem;
  if v_id is not null then return v_id; end if;
  insert into public.fin_transactions (idem_key, kind, currency, memo, order_id, store_id, ref_table, ref_id, reverses, created_by)
  values (p_idem, p_kind, p_currency, left(p_memo, 300), p_order, p_store, p_ref_table, p_ref_id, p_reverses, auth.uid())
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    v_amt := (l->>'amount')::numeric;
    if v_amt is not null and v_amt <> 0 then
      insert into public.fin_entries (transaction_id, account_id, amount, order_id) values (v_id, (l->>'account')::uuid, v_amt, p_order);
    end if;
  end loop;
  return v_id;
end $$;

-- Solde côté vendeur (crédit = positif) pour une commande, par compte vendeur
create or replace function private.fin_order_seller_balance(p_order uuid, p_kind text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(-sum(e.amount), 0) from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where e.order_id = p_order and a.kind = p_kind;
$$;

-- Déplace tout ce que la commande a sur les comptes vendeur donnés vers un compte cible
create or replace function private.fin_move_order_seller(p_order uuid, p_from text[], p_to_kind text, p_kind text, p_idem text, p_memo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.orders; k text; v_bal numeric; v_lines jsonb := '[]'::jsonb; v_total numeric := 0; v_to uuid;
begin
  select * into o from public.orders where id = p_order;
  foreach k in array p_from loop
    v_bal := private.fin_order_seller_balance(p_order, k);
    if v_bal <> 0 then
      v_lines := v_lines || jsonb_build_object('account', private.fin_account(k, o.currency, o.store_id), 'amount', v_bal);
      v_total := v_total + v_bal;
    end if;
  end loop;
  if v_total = 0 then return null; end if;
  v_to := case when p_to_kind like 'seller\_%' then private.fin_account(p_to_kind, o.currency, o.store_id)
               else private.fin_account(p_to_kind, o.currency) end;
  v_lines := v_lines || jsonb_build_object('account', v_to, 'amount', -v_total);
  return private.fin_post(p_kind, p_idem, o.currency, p_memo, o.id, o.store_id, v_lines);
end $$;

-- ============ 5. Règlement d'une commande payée ============
-- Appelé par les fonctions de confirmation (serveur de paiement ou virement constaté par la finance), une fois par commande.
-- Fige la commission, crée le versement du vendeur (en séquestre) et passe l'écriture :
--   débit Trésorerie (total payé) / crédit Vendeur en attente (net vendeur) / crédit Commissions.
create or replace function private.settle_paid_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_comm numeric; v_base numeric; v_net numeric;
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
  select coalesce(sum(amount), 0), coalesce(sum(base), 0) into v_comm, v_base from public.order_commission_lines where order_id = o.id;
  v_comm := least(v_comm, o.total);
  update public.orders set commission_amount = v_comm,
    commission_rate = case when v_base > 0 then least(round(v_comm / v_base, 4), 0.9999) else 0 end
  where id = o.id;
  v_net := o.total - v_comm;
  insert into public.payouts (store_id, order_id, amount, currency, status)
  values (o.store_id, o.id, v_net, o.currency, 'held') on conflict (order_id) do nothing;
  perform private.fin_post('order_payment', 'order_payment:' || o.id, o.currency, 'Paiement de la commande ' || o.number, o.id, o.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', o.total),
      jsonb_build_object('account', private.fin_account('seller_pending', o.currency, o.store_id), 'amount', -v_net),
      jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', -v_comm)),
    'orders', o.id);
end $$;

-- Garde sur les commandes : « payée » seulement par le règlement serveur ; montants d'une commande payée figés
create or replace function private.guard_order_money() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.in_finance() or auth.uid() is null or coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if new.status = 'paid' and old.status is distinct from 'paid' and old.status = 'pending_payment' then
    raise exception 'Une commande passe « payée » seulement après confirmation du paiement par le serveur' using errcode = '42501';
  end if;
  if old.paid_at is not null and (new.subtotal, new.discount_amount, new.shipping_fee, new.tax_amount, new.total, new.currency,
        new.commission_rate, new.commission_amount, new.paid_at)
     is distinct from (old.subtotal, old.discount_amount, old.shipping_fee, old.tax_amount, old.total, old.currency,
        old.commission_rate, old.commission_amount, old.paid_at) then
    raise exception 'Les montants d''une commande payée ne se modifient plus' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists orders_guard_money on public.orders;
create trigger orders_guard_money before update on public.orders for each row execute function private.guard_order_money();

-- Confirmation en ligne : identique à 0020, le règlement passe par settle_paid_order (commission figée + écriture)
create or replace function public.confirm_online_payment(p_attempt uuid, p_provider_ref text, p_amount numeric, p_currency text,
  p_method public.payment_method default null, p_payload jsonb default null) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.payment_attempts; o public.orders; n int := 0; v_left text[] := '{}';
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  perform set_config('elengi.finance', 'on', true);
  select * into a from public.payment_attempts where id = p_attempt for update;
  if not found then raise exception 'Tentative de paiement inconnue' using errcode = '22023'; end if;
  if a.status = 'succeeded' then return 0; end if;
  if upper(coalesce(p_currency, '')) <> a.currency or p_amount is distinct from a.amount then
    update public.payment_attempts set attention = 'Montant reçu différent du montant attendu : vérifier chez le prestataire',
      provider_payload = p_payload, updated_at = now() where id = a.id;
    perform private.notify_finance('payment_attention', 'Paiement en ligne à vérifier',
      format('Reçu %s %s pour %s %s attendus', p_amount, upper(p_currency), a.amount, a.currency), jsonb_build_object('attempt_id', a.id));
    return -1;
  end if;
  for o in select * from public.orders where id = any(a.order_ids) order by number for update loop
    if o.status = 'pending_payment' and o.buyer_id = a.payer_id then
      insert into public.payments (order_id, payer_id, method, provider, amount, currency, status, provider_ref, provider_payload, confirmed_at)
      values (o.id, o.buyer_id, coalesce(p_method, a.method, (case when a.provider = 'stripe' then 'card' else 'mobile_money' end)::public.payment_method), a.provider, o.total, o.currency, 'confirmed',
              a.provider || ':' || p_provider_ref || ':' || o.number, p_payload, now());
      update public.orders set status = 'paid', paid_at = now() where id = o.id;
      perform private.settle_paid_order(o.id);
      perform private.notify(o.buyer_id, 'payment_confirmed',
        private.txt(o.buyer_id, 'Paiement reçu pour ' || o.number, 'Payment received for ' || o.number,
                    'Mbongo ekoti mpo na ' || o.number, 'Malipo yamepokelewa kwa ' || o.number), null, jsonb_build_object('order_id', o.id));
      perform private.notify((select owner_id from public.stores where id = o.store_id), 'order_paid',
        private.txt((select owner_id from public.stores where id = o.store_id), 'Commande ' || o.number || ' payée', 'Order ' || o.number || ' paid',
                    'Komanda ' || o.number || ' efutami', 'Agizo ' || o.number || ' limelipwa'), null, jsonb_build_object('order_id', o.id));
      n := n + 1;
    else
      v_left := v_left || o.number;
    end if;
  end loop;
  update public.payment_attempts set status = 'succeeded', provider_ref = coalesce(provider_ref, p_provider_ref),
    method = coalesce(p_method, method), provider_payload = p_payload, updated_at = now(),
    attention = case when cardinality(v_left) > 0 then 'Payé alors que ' || array_to_string(v_left, ', ') || ' n''attendait plus de paiement : à rembourser' end
  where id = a.id;
  if cardinality(v_left) > 0 then
    perform private.notify_finance('payment_attention', 'Remboursement à faire',
      'Paiement en ligne reçu pour une commande qui n''attendait plus de paiement : ' || array_to_string(v_left, ', '), jsonb_build_object('attempt_id', a.id));
  end if;
  return n;
end $$;

create or replace function public.confirm_bank_transfer(p_order uuid, p_reference text, p_amount numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v_pay uuid;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  perform set_config('elengi.finance', 'on', true);
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'pending_payment' then raise exception 'Cette commande n''attend pas de paiement' using errcode = '22023'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Référence du virement requise' using errcode = '22023'; end if;
  if p_amount is distinct from o.total then
    raise exception 'Le montant reçu (%) doit être égal au total de la commande (%)', p_amount, o.total using errcode = '22023';
  end if;
  insert into public.payments (order_id, payer_id, method, provider, amount, currency, status, provider_ref, confirmed_at)
  values (o.id, o.buyer_id, 'bank_transfer', 'manual', o.total, o.currency, 'confirmed', 'virement:' || trim(p_reference), now())
  returning id into v_pay;
  update public.orders set status = 'paid', paid_at = now() where id = o.id;
  perform private.settle_paid_order(o.id);
  perform private.notify(o.buyer_id, 'payment_confirmed', 'Paiement reçu pour ' || o.number, null, jsonb_build_object('order_id', o.id));
  perform private.notify((select owner_id from public.stores where id = o.store_id), 'order_paid',
                         'Commande ' || o.number || ' payée', null, jsonb_build_object('order_id', o.id));
  return v_pay;
end $$;

-- ============ 6. Écritures automatiques sur les versements, litiges et remboursements ============
-- Versement : séquestre → disponible → versé (ou annulé : la part du vendeur devient un remboursement dû à l'acheteur)
create or replace function private.fin_on_payout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if new.status is not distinct from old.status then return null; end if;
  select * into o from public.orders where id = new.order_id;
  if not exists (select 1 from public.fin_transactions where idem_key = 'order_payment:' || new.order_id) then return null; end if;
  if new.status = 'releasable' then
    perform private.fin_move_order_seller(new.order_id, array['seller_pending', 'seller_blocked'], 'seller_available', 'payout_releasable',
      'payout_releasable:' || new.id, 'Commande ' || o.number || ' livrée : montant disponible');
  elsif new.status = 'released' then
    perform private.fin_move_order_seller(new.order_id, array['seller_pending', 'seller_blocked'], 'seller_available', 'payout_releasable',
      'payout_releasable:' || new.id, 'Commande ' || o.number || ' livrée : montant disponible');
    perform private.fin_post('payout_paid', 'payout_paid:' || new.id, new.currency,
      'Versement au vendeur, réf. ' || coalesce(new.provider_ref, '—') || ' (commande ' || o.number || ')', o.id, new.store_id,
      jsonb_build_array(
        jsonb_build_object('account', private.fin_account('seller_available', new.currency, new.store_id), 'amount', private.fin_order_seller_balance(o.id, 'seller_available')),
        jsonb_build_object('account', private.fin_account('platform_cash', new.currency), 'amount', -private.fin_order_seller_balance(o.id, 'seller_available'))),
      'payouts', new.id);
  elsif new.status = 'cancelled' then
    perform private.fin_move_order_seller(new.order_id, array['seller_pending', 'seller_available', 'seller_blocked'], 'refunds_payable', 'payout_cancelled',
      'payout_cancelled:' || new.id, 'Versement annulé (commande ' || o.number || ') : montant à rembourser');
  end if;
  return null;
end $$;
drop trigger if exists payouts_ledger on public.payouts;
create trigger payouts_ledger after update of status on public.payouts for each row execute function private.fin_on_payout();

-- Litige : la part du vendeur est bloquée ; elle revient en attente ou disponible à la fin du litige
create or replace function private.fin_on_order_dispute() returns trigger
language plpgsql security definer set search_path = '' as $$
declare po public.payouts; v_n int;
begin
  if new.status is not distinct from old.status then return null; end if;
  if not exists (select 1 from public.fin_transactions where idem_key = 'order_payment:' || new.id) then return null; end if;
  select count(*) into v_n from public.fin_transactions where order_id = new.id and kind in ('dispute_block', 'dispute_unblock');
  if new.status = 'disputed' then
    perform private.fin_move_order_seller(new.id, array['seller_pending', 'seller_available'], 'seller_blocked', 'dispute_block',
      'dispute_block:' || new.id || ':' || v_n, 'Commande ' || new.number || ' en litige : montant bloqué');
  elsif old.status = 'disputed' and new.status not in ('refunded', 'cancelled') then
    select * into po from public.payouts where order_id = new.id;
    perform private.fin_move_order_seller(new.id, array['seller_blocked'],
      case when po.status = 'releasable' then 'seller_available' else 'seller_pending' end, 'dispute_unblock',
      'dispute_unblock:' || new.id || ':' || v_n, 'Litige de la commande ' || new.number || ' terminé : montant débloqué');
  end if;
  return null;
end $$;
drop trigger if exists orders_ledger_dispute on public.orders;
create trigger orders_ledger_dispute after update of status on public.orders for each row execute function private.fin_on_order_dispute();

-- Remboursement traité : il est d'abord pris sur ce qui est déjà dû à l'acheteur (versement annulé),
-- le reste au prorata entre la part du vendeur et la commission (rendue par la plateforme).
create or replace function private.guard_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_done numeric; v_total numeric;
begin
  if tg_op = 'UPDATE' and old.status = 'processed' and new is distinct from old then
    raise exception 'Un remboursement traité ne se modifie plus' using errcode = '42501';
  end if;
  if new.status = 'processed' then
    select total into v_total from public.orders where id = new.order_id;
    select coalesce(sum(amount), 0) into v_done from public.refunds where order_id = new.order_id and status = 'processed' and id <> new.id;
    if v_done + new.amount > v_total then
      raise exception 'Le total remboursé (%) dépasserait le montant payé (%)', v_done + new.amount, v_total using errcode = '22023';
    end if;
    if new.currency <> (select currency from public.orders where id = new.order_id) then
      raise exception 'Le remboursement doit être dans la devise de la commande' using errcode = '22023';
    end if;
    new.processed_at := coalesce(new.processed_at, now());
    new.processed_by := coalesce(new.processed_by, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists refunds_guard on public.refunds;
create trigger refunds_guard before insert or update on public.refunds for each row execute function private.guard_refund();

create or replace function private.fin_on_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_owed numeric; v_from_owed numeric; v_rest numeric; v_seller numeric; v_comm numeric;
  v_lines jsonb := '[]'::jsonb; k text; v_bal numeric; v_take numeric; v_left numeric;
begin
  if new.status <> 'processed' or (tg_op = 'UPDATE' and old.status = 'processed') then return null; end if;
  select * into o from public.orders where id = new.order_id;
  if not exists (select 1 from public.fin_transactions where idem_key = 'order_payment:' || o.id) then return null; end if;
  -- Déjà dû à l'acheteur pour cette commande
  select coalesce(-sum(e.amount), 0) into v_owed from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where e.order_id = o.id and a.kind = 'refunds_payable';
  v_from_owed := least(greatest(v_owed, 0), new.amount);
  v_rest := new.amount - v_from_owed;
  if v_from_owed > 0 then
    v_lines := v_lines || jsonb_build_object('account', private.fin_account('refunds_payable', o.currency), 'amount', v_from_owed);
  end if;
  if v_rest > 0 then
    -- Versement annulé : toute la part du vendeur est déjà passée en « dû à l'acheteur », le reste vient de la commission
    if exists (select 1 from public.payouts where order_id = o.id and status = 'cancelled') then v_seller := 0;
    else v_seller := private.money_round(v_rest * (o.total - o.commission_amount) / nullif(o.total, 0), o.currency); end if;
    v_comm := v_rest - v_seller;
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
    if v_comm <> 0 then
      v_lines := v_lines || jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', v_comm);
    end if;
  end if;
  v_lines := v_lines || jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', -new.amount);
  perform private.fin_post('refund', 'refund:' || new.id, o.currency, 'Remboursement de la commande ' || o.number, o.id, o.store_id,
    v_lines, 'refunds', new.id);
  return null;
end $$;
drop trigger if exists refunds_ledger on public.refunds;
create trigger refunds_ledger after insert or update of status on public.refunds for each row execute function private.fin_on_refund();

-- ============ 7. Reprise de l'existant ============
-- Les commandes déjà payées gardent leur commission d'origine (taux figé à leur création).
do $$
declare o public.orders; po public.payouts;
begin
  perform set_config('elengi.finance', 'on', true);
  for o in select ord.* from public.orders ord
           where exists (select 1 from public.payments p where p.order_id = ord.id and p.status = 'confirmed')
             and not exists (select 1 from public.fin_transactions t where t.idem_key = 'order_payment:' || ord.id)
           order by ord.paid_at nulls last loop
    insert into public.order_commission_lines (order_id, base, rate, amount, rule_scope, rule_label)
    select o.id, greatest(o.subtotal - o.discount_amount, 0), o.commission_rate, o.commission_amount, 'legacy', 'Taux d''origine de la commande'
    where not exists (select 1 from public.order_commission_lines l where l.order_id = o.id);
    perform private.fin_post('order_payment', 'order_payment:' || o.id, o.currency, 'Reprise : paiement de la commande ' || o.number, o.id, o.store_id,
      jsonb_build_array(
        jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', o.total),
        jsonb_build_object('account', private.fin_account('seller_pending', o.currency, o.store_id), 'amount', -(o.total - o.commission_amount)),
        jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', -o.commission_amount)),
      'orders', o.id);
    select * into po from public.payouts where order_id = o.id;
    if found and po.status in ('releasable', 'released') then
      perform private.fin_move_order_seller(o.id, array['seller_pending'], 'seller_available', 'payout_releasable',
        'payout_releasable:' || po.id, 'Reprise : commande ' || o.number || ' livrée');
    end if;
    if found and po.status = 'released' then
      perform private.fin_post('payout_paid', 'payout_paid:' || po.id, po.currency,
        'Reprise : versement au vendeur, réf. ' || coalesce(po.provider_ref, '—'), o.id, po.store_id,
        jsonb_build_array(
          jsonb_build_object('account', private.fin_account('seller_available', po.currency, po.store_id), 'amount', po.amount),
          jsonb_build_object('account', private.fin_account('platform_cash', po.currency), 'amount', -po.amount)),
        'payouts', po.id);
    elsif found and po.status = 'cancelled' then
      perform private.fin_move_order_seller(o.id, array['seller_pending'], 'refunds_payable', 'payout_cancelled',
        'payout_cancelled:' || po.id, 'Reprise : versement annulé');
    end if;
    if o.status = 'disputed' then
      perform private.fin_move_order_seller(o.id, array['seller_pending', 'seller_available'], 'seller_blocked', 'dispute_block',
        'dispute_block:' || o.id || ':0', 'Reprise : commande en litige');
    end if;
  end loop;
end $$;
-- Remboursements déjà traités : passés comme s'ils venaient d'être traités (le déclencheur ne s'active que sur un changement)
do $$
declare r public.refunds; o public.orders; v_seller numeric; v_comm numeric;
begin
  for r in select f.* from public.refunds f where f.status = 'processed'
           and not exists (select 1 from public.fin_transactions t where t.idem_key = 'refund:' || f.id)
           and exists (select 1 from public.fin_transactions t where t.idem_key = 'order_payment:' || f.order_id) loop
    select * into o from public.orders where id = r.order_id;
    v_seller := private.money_round(r.amount * (o.total - o.commission_amount) / nullif(o.total, 0), o.currency);
    v_comm := r.amount - v_seller;
    perform private.fin_post('refund', 'refund:' || r.id, o.currency, 'Reprise : remboursement de la commande ' || o.number, o.id, o.store_id,
      jsonb_build_array(
        jsonb_build_object('account', private.fin_account('seller_available', o.currency, o.store_id), 'amount', v_seller),
        jsonb_build_object('account', private.fin_account('commission_revenue', o.currency), 'amount', v_comm),
        jsonb_build_object('account', private.fin_account('platform_cash', o.currency), 'amount', -r.amount)),
      'refunds', r.id);
  end loop;
end $$;

-- ============ 8. Lectures : portefeuilles, grand livre, balance ============
-- Portefeuille d'une boutique, par devise (membres de la boutique et finance)
create or replace function public.seller_wallet(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_store_member(p_store) or private.has_permission('payments.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'plan', (select jsonb_build_object('key', p.key, 'name', p.name, 'tier', p.tier) from public.stores s join public.seller_plans p on p.key = s.plan_key where s.id = p_store),
    'currencies', coalesce((
      select jsonb_agg(x order by x.currency) from (
        select a.currency,
          coalesce(-sum(e.amount) filter (where a.kind = 'seller_available'), 0) as available,
          coalesce(-sum(e.amount) filter (where a.kind = 'seller_pending'), 0) as pending,
          coalesce(-sum(e.amount) filter (where a.kind = 'seller_blocked'), 0) as blocked,
          coalesce(-sum(e.amount) filter (where t.kind = 'order_payment'), 0) as earned,
          coalesce(sum(e.amount) filter (where t.kind = 'payout_paid'), 0) as withdrawn,
          coalesce(sum(e.amount) filter (where t.kind = 'refund'), 0) as refunded,
          coalesce(sum(e.amount) filter (where t.kind in ('subscription', 'ads')), 0) as spent,
          (select coalesce(sum(o.commission_amount), 0) from public.orders o
            where o.store_id = p_store and o.currency = a.currency
              and exists (select 1 from public.fin_transactions t2 where t2.idem_key = 'order_payment:' || o.id)) as commission
        from public.fin_accounts a
        join public.fin_entries e on e.account_id = a.id
        join public.fin_transactions t on t.id = e.transaction_id
        where a.store_id = p_store
        group by a.currency) x), '[]'::jsonb));
end $$;

-- Historique du portefeuille d'une boutique (montants vus du vendeur : + reçu, − sorti)
create or replace function public.seller_wallet_history(p_store uuid, p_currency text default null, p_limit int default 50, p_offset int default 0)
returns table (at timestamptz, kind text, account text, amount numeric, currency text, memo text, order_id uuid, order_number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_store_member(p_store) or private.has_permission('payments.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return query
    select t.created_at, t.kind, a.kind, -e.amount, a.currency, t.memo, t.order_id, o.number
    from public.fin_entries e
    join public.fin_accounts a on a.id = e.account_id
    join public.fin_transactions t on t.id = e.transaction_id
    left join public.orders o on o.id = t.order_id
    where a.store_id = p_store and (p_currency is null or a.currency = p_currency)
    order by t.created_at desc, e.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Portefeuille de la plateforme et contrôle : trésorerie = dû aux vendeurs + dû aux livreurs + dû aux acheteurs + revenus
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
      coalesce(-sum(e.amount) filter (where a.kind like 'courier\_%'), 0) as couriers_owed,
      coalesce(-sum(e.amount) filter (where a.kind = 'refunds_payable'), 0) as refunds_owed,
      coalesce(sum(e.amount) filter (where a.kind = 'suspense'), 0) as suspense,
      coalesce(sum(e.amount), 0) as check_zero
    from public.fin_accounts a join public.fin_entries e on e.account_id = a.id
    group by a.currency) x), '[]'::jsonb);
end $$;

-- Portefeuilles des boutiques (finance) : soldes par boutique et par devise, calculés sur le grand livre
create or replace function public.admin_store_wallets(p_currency text default null, p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (store_id uuid, store_name text, plan_key text, currency text, available numeric, pending numeric, blocked numeric,
               earned numeric, withdrawn numeric, refunded numeric, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return query
    select s.id, s.name, s.plan_key, a.currency,
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_available'), 0),
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_pending'), 0),
      coalesce(-sum(e.amount) filter (where a.kind = 'seller_blocked'), 0),
      coalesce(-sum(e.amount) filter (where t.kind = 'order_payment'), 0),
      coalesce(sum(e.amount) filter (where t.kind = 'payout_paid'), 0),
      coalesce(sum(e.amount) filter (where t.kind = 'refund'), 0),
      max(t.created_at)
    from public.fin_accounts a
    join public.stores s on s.id = a.store_id
    join public.fin_entries e on e.account_id = a.id
    join public.fin_transactions t on t.id = e.transaction_id
    where (p_currency is null or a.currency = p_currency)
      and (p_search is null or s.name ilike '%' || p_search || '%')
    group by s.id, s.name, s.plan_key, a.currency
    order by max(t.created_at) desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Grand livre consultable par la finance
create or replace function public.admin_ledger(p_currency text default null, p_kind text default null, p_store uuid default null,
  p_order uuid default null, p_limit int default 100, p_offset int default 0)
returns table (tx_id uuid, at timestamptz, tx_kind text, memo text, account text, store_id uuid, store_name text, debit numeric, credit numeric,
               currency text, order_id uuid, order_number text, created_by uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return query
    select t.id, t.created_at, t.kind, t.memo, a.kind, a.store_id, s.name,
      case when e.amount > 0 then e.amount end, case when e.amount < 0 then -e.amount end,
      a.currency, t.order_id, o.number, t.created_by
    from public.fin_entries e
    join public.fin_transactions t on t.id = e.transaction_id
    join public.fin_accounts a on a.id = e.account_id
    left join public.stores s on s.id = a.store_id
    left join public.orders o on o.id = t.order_id
    where (p_currency is null or a.currency = p_currency) and (p_kind is null or t.kind = p_kind)
      and (p_store is null or t.store_id = p_store or a.store_id = p_store) and (p_order is null or t.order_id = p_order)
    order by t.created_at desc, t.id, e.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Balance générale : chaque type de compte, par devise ; le total de chaque devise doit être zéro
create or replace function public.admin_trial_balance() returns table (currency text, account text, debit numeric, credit numeric, balance numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return query
    select a.currency, a.kind, coalesce(sum(e.amount) filter (where e.amount > 0), 0), coalesce(-sum(e.amount) filter (where e.amount < 0), 0), coalesce(sum(e.amount), 0)
    from public.fin_accounts a join public.fin_entries e on e.account_id = a.id
    group by a.currency, a.kind order by a.currency, a.kind;
end $$;

-- ============ 9. Commissions : consultation et réglage ============
create or replace function public.admin_commission_rules(p_include_ended boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('payments.read') or private.has_permission('monetization.manage')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'scope', r.scope, 'plan_key', r.plan_key, 'category_id', r.category_id, 'category', c.name,
      'store_id', r.store_id, 'store', s.name, 'product_id', r.product_id, 'product', p.title,
      'b2b_only', r.b2b_only, 'is_promo', r.is_promo, 'rate', r.rate, 'priority', r.priority,
      'starts_at', r.starts_at, 'ends_at', r.ends_at, 'label', r.label, 'contract_ref', r.contract_ref, 'replaces', r.replaces,
      'created_at', r.created_at, 'created_by', pr.full_name,
      'state', case when r.starts_at > now() then 'scheduled' when r.ends_at is not null and r.ends_at <= now() then 'ended' else 'active' end)
      order by r.scope, r.starts_at desc)
    from public.commission_rules r
    left join public.categories c on c.id = r.category_id left join public.stores s on s.id = r.store_id
    left join public.products p on p.id = r.product_id left join public.profiles pr on pr.id = r.created_by
    where p_include_ended or r.ends_at is null or r.ends_at > now()), '[]'::jsonb);
end $$;

-- Crée une règle ; avec p_replaces, termine l'ancienne au moment où la nouvelle entre en vigueur
create or replace function public.commission_rule_save(p_scope text, p_target text, p_rate numeric, p_starts_at timestamptz default null,
  p_ends_at timestamptz default null, p_priority int default null, p_b2b_only boolean default false, p_is_promo boolean default false,
  p_label text default null, p_contract_ref text default null, p_replaces uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_start timestamptz := greatest(coalesce(p_starts_at, now()), now()); old public.commission_rules;
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_rate is null or p_rate < 0 or p_rate > 0.5 then raise exception 'Le taux doit être entre 0 et 50 %%' using errcode = '22023'; end if;
  if p_replaces is not null then
    select * into old from public.commission_rules where id = p_replaces for update;
    if not found then raise exception 'Règle à remplacer introuvable' using errcode = '22023'; end if;
    if old.ends_at is not null and old.ends_at <= now() then raise exception 'Cette règle est déjà terminée' using errcode = '22023'; end if;
  end if;
  insert into public.commission_rules (scope, plan_key, category_id, store_id, product_id, b2b_only, is_promo, rate, priority,
    starts_at, ends_at, label, contract_ref, replaces, created_by)
  values (p_scope,
    case when p_scope = 'plan' then p_target end,
    case when p_scope = 'category' then p_target::uuid end,
    case when p_scope = 'store' then p_target::uuid end,
    case when p_scope = 'product' then p_target::uuid end,
    p_scope = 'b2b' or coalesce(p_b2b_only, false), coalesce(p_is_promo, false), p_rate,
    coalesce(p_priority, case when p_is_promo then 100 else 0 end),
    v_start, p_ends_at, nullif(trim(coalesce(p_label, '')), ''), nullif(trim(coalesce(p_contract_ref, '')), ''), p_replaces, auth.uid())
  returning id into v_id;
  if p_replaces is not null then
    update public.commission_rules set ends_at = v_start, ended_by = auth.uid()
    where id = p_replaces and (ends_at is null or ends_at > v_start);
  end if;
  return v_id;
end $$;

create or replace function public.commission_rule_end(p_rule uuid, p_at timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  update public.commission_rules set ends_at = greatest(coalesce(p_at, now()), now(), starts_at + interval '1 second'), ended_by = auth.uid()
  where id = p_rule and (ends_at is null or ends_at > now());
  if not found then raise exception 'Règle introuvable ou déjà terminée' using errcode = '22023'; end if;
end $$;

-- Ce qu'une boutique paiera : taux de sa formule et règles qui la concernent (pour l'espace vendeur)
create or replace function public.store_commission_rates(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_plan text;
begin
  if not (private.is_store_member(p_store) or private.has_permission('payments.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  select plan_key into v_plan from public.stores where id = p_store;
  return jsonb_build_object(
    'plan', v_plan,
    'standard', (select jsonb_build_object('rate', r.rate, 'label', r.label) from private.commission_rule_for(p_store, null, null, false) r),
    'b2b', (select jsonb_build_object('rate', r.rate, 'label', r.label) from private.commission_rule_for(p_store, null, null, true) r),
    'special', coalesce((select jsonb_agg(jsonb_build_object('scope', r.scope, 'rate', r.rate, 'label', r.label, 'product', p.title,
        'category', c.name, 'b2b_only', r.b2b_only, 'is_promo', r.is_promo, 'starts_at', r.starts_at, 'ends_at', r.ends_at) order by r.starts_at)
      from public.commission_rules r left join public.products p on p.id = r.product_id left join public.categories c on c.id = r.category_id
      where (r.ends_at is null or r.ends_at > now())
        and (r.store_id = p_store or p.store_id = p_store
             or (r.scope = 'category' and exists (select 1 from public.products pp where pp.store_id = p_store and pp.category_id in (select id from public.categories where id = r.category_id or parent_id = r.category_id))))
    ), '[]'::jsonb));
end $$;

-- Aperçu : commission sur un montant pour un produit ou une boutique, avec la règle appliquée
create or replace function public.commission_preview(p_store uuid, p_amount numeric, p_product uuid default null, p_b2b boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record; v_cat uuid; v_fallback numeric;
begin
  if not (private.is_store_member(p_store) or private.has_permission('payments.read') or private.has_permission('monetization.manage')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  select category_id into v_cat from public.products where id = p_product and store_id = p_store;
  select * into r from private.commission_rule_for(p_store, p_product, v_cat, p_b2b);
  v_fallback := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'commission_rate'), 0);
  return jsonb_build_object('rate', coalesce(r.rate, v_fallback), 'commission', round(coalesce(p_amount, 0) * coalesce(r.rate, v_fallback), 2),
    'net', round(coalesce(p_amount, 0) * (1 - coalesce(r.rate, v_fallback)), 2), 'rule', r.label, 'scope', coalesce(r.scope, 'default'));
end $$;

-- Formules : modification des prix, limites et avantages (monétisation)
create or replace function public.seller_plan_save(p_key text, p_name jsonb, p_price_month numeric, p_price_year numeric, p_currency text,
  p_limits jsonb, p_features jsonb, p_is_public boolean default true, p_is_active boolean default true, p_tier int default null, p_sort int default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_price_month is null or p_price_month < 0 or (p_price_year is not null and p_price_year < 0) then
    raise exception 'Prix invalide' using errcode = '22023';
  end if;
  if p_key = 'free' and (p_price_month <> 0 or coalesce(p_price_year, 0) <> 0 or not coalesce(p_is_active, true)) then
    raise exception 'La formule Free reste gratuite et active' using errcode = '22023';
  end if;
  insert into public.seller_plans (key, name, tier, price_month, price_year, currency, limits, features, is_public, is_active, sort, updated_at, updated_by)
  values (p_key, p_name, coalesce(p_tier, 0), p_price_month, p_price_year, coalesce(p_currency, 'USD'), coalesce(p_limits, '{}'), coalesce(p_features, '[]'),
          coalesce(p_is_public, true), coalesce(p_is_active, true), coalesce(p_sort, 0), now(), auth.uid())
  on conflict (key) do update set name = excluded.name, tier = coalesce(p_tier, seller_plans.tier), price_month = excluded.price_month,
    price_year = excluded.price_year, currency = excluded.currency, limits = excluded.limits, features = excluded.features,
    is_public = excluded.is_public, is_active = excluded.is_active, sort = coalesce(p_sort, seller_plans.sort), updated_at = now(), updated_by = auth.uid();
end $$;
create trigger seller_plans_audit after insert or update on public.seller_plans for each row execute function private.audit();

-- Formule d'une boutique fixée à la main (contrat négocié, geste commercial) : journalisée
create or replace function public.store_set_plan(p_store uuid, p_plan text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if not exists (select 1 from public.seller_plans where key = p_plan and is_active) then raise exception 'Formule inconnue' using errcode = '22023'; end if;
  update public.stores set plan_key = p_plan where id = p_store;
  if not found then raise exception 'Boutique introuvable' using errcode = '22023'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'set_plan', 'stores', p_store::text, jsonb_build_object('plan', p_plan, 'note', left(p_note, 300)));
end $$;

-- ============ 10. Droits d'exécution ============
do $$ declare f text; begin
  foreach f in array array[
    'public.seller_wallet(uuid)', 'public.seller_wallet_history(uuid, text, int, int)', 'public.admin_platform_wallet()',
    'public.admin_ledger(text, text, uuid, uuid, int, int)', 'public.admin_store_wallets(text, text, int, int)', 'public.admin_trial_balance()', 'public.admin_commission_rules(boolean)',
    'public.commission_rule_save(text, text, numeric, timestamptz, timestamptz, int, boolean, boolean, text, text, uuid)',
    'public.commission_rule_end(uuid, timestamptz)', 'public.store_commission_rates(uuid)', 'public.commission_preview(uuid, numeric, uuid, boolean)',
    'public.seller_plan_save(text, jsonb, numeric, numeric, text, jsonb, jsonb, boolean, boolean, int, int)', 'public.store_set_plan(uuid, text, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.confirm_online_payment(uuid, text, numeric, text, public.payment_method, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_online_payment(uuid, text, numeric, text, public.payment_method, jsonb) to service_role;
revoke execute on function public.confirm_bank_transfer(uuid, text, numeric) from public, anon;
grant execute on function public.confirm_bank_transfer(uuid, text, numeric) to authenticated;
