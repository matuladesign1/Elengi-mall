-- Elengi Mall · 0001 · Schéma principal (marketplace B2B + B2C, RD Congo puis Afrique)
create extension if not exists pg_trgm with schema extensions;

-- ---------- Types ----------
create type public.verification_status as enum ('draft','pending','in_review','verified','rejected','suspended');
create type public.product_status as enum ('draft','pending_review','published','rejected','archived');
create type public.rfq_status as enum ('open','quoted','closed','cancelled');
create type public.quote_status as enum ('draft','sent','accepted','declined','change_requested','expired','cancelled');
create type public.order_status as enum ('pending_payment','paid','preparing','shipped','delivered','completed','cancelled','refunded','disputed');
create type public.payment_status as enum ('pending','confirmed','failed','cancelled','refunded','disputed');
create type public.payment_method as enum ('mpesa','airtel_money','orange_money','afrimoney','mtn_momo','moov_money','wave','multicaixa','card','bank_transfer');
create type public.payout_status as enum ('held','releasable','released','cancelled');
create type public.shipment_status as enum ('pending','ready','picked_up','in_transit','out_for_delivery','delivered','delayed','lost','returned');
create type public.dispute_status as enum ('open','under_review','resolved_buyer','resolved_seller','closed');
create type public.message_kind as enum ('text','voice','image','document','product','quote','rfq','call','system');
create type public.call_status as enum ('ringing','active','ended','missed','declined','failed');

-- Schéma privé : fonctions et séquences internes, jamais exposées par l'API
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- ---------- Numérotation : DEV-2026-00001 (devis), ELS-2026-00001 (commandes), RFQ-2026-00001 ----------
create sequence private.seq_quote;
create sequence private.seq_order;
create sequence private.seq_rfq;
create or replace function private.next_doc_number(prefix text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare n bigint;
begin
  n := case prefix when 'DEV' then nextval('private.seq_quote') when 'ELS' then nextval('private.seq_order') when 'RFQ' then nextval('private.seq_rfq') end;
  if n is null then raise exception 'unknown document prefix %', prefix; end if;
  return prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 5, '0');
end $$;

-- ---------- Référentiels ----------
create table public.languages (code text primary key check (code ~ '^[a-z]{2}$'), name text not null, enabled boolean not null default true, sort int not null default 0);
create table public.currencies (code text primary key check (code ~ '^[A-Z]{3}$'), name jsonb not null, decimals int not null default 2 check (decimals between 0 and 3), enabled boolean not null default true);
create table public.exchange_rates (
  id bigint generated always as identity primary key,
  base text not null references public.currencies(code), quote text not null references public.currencies(code),
  rate numeric(18,6) not null check (rate > 0), source text not null,
  fetched_at timestamptz not null default now(), created_by uuid default auth.uid() references auth.users(id), check (base <> quote));
create index exchange_rates_pair_idx on public.exchange_rates (base, quote, fetched_at desc);
create table public.countries (code text primary key check (code ~ '^[A-Z]{2}$'), name jsonb not null, currency text references public.currencies(code), phone_prefix text, region text, enabled boolean not null default false);
create table public.platform_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid references auth.users(id));

-- ---------- Rôles et permissions (RBAC granulaire) ----------
create table public.roles (key text primary key, name jsonb not null, is_staff boolean not null default false, sort int not null default 0);
create table public.permissions (key text primary key, description text not null);
create table public.role_permissions (role_key text references public.roles(key) on delete cascade, permission_key text references public.permissions(key) on delete cascade, primary key (role_key, permission_key));
create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role_key text not null references public.roles(key) on delete cascade, granted_by uuid references auth.users(id), granted_at timestamptz not null default now(), primary key (user_id, role_key));
create index user_roles_role_idx on public.user_roles (role_key);

-- ---------- Utilisateurs ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, avatar_path text,
  country_code text not null default 'CD' references public.countries(code), city text,
  lang text not null default 'fr' references public.languages(code),
  currency text not null default 'USD' references public.currencies(code),
  account_type text not null default 'individual' check (account_type in ('individual','business')),
  company_name text,
  status text not null default 'active' check (status in ('active','suspended','deleted')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- Coordonnées privées (jamais visibles des autres utilisateurs)
create table public.user_private (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text, phone text, updated_at timestamptz not null default now());
create table public.addresses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  label text, full_name text not null, phone text not null, country_code text not null default 'CD' references public.countries(code),
  city text not null, commune text, street text, details text, is_default boolean not null default false,
  created_at timestamptz not null default now());
create index addresses_user_idx on public.addresses (user_id);

-- ---------- Boutiques, vendeurs, KYC/KYB ----------
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  seller_type text not null default 'retailer' check (seller_type in ('manufacturer','wholesaler','distributor','importer','retailer','artisan','company')),
  description text, logo_path text, banner_path text,
  country_code text not null default 'CD' references public.countries(code), city text not null,
  status public.verification_status not null default 'draft', status_note text,
  verified_at timestamptz, verified_by uuid references auth.users(id),
  rating numeric(3,2) not null default 0, rating_count int not null default 0,
  response_rate numeric(5,2), followers_count int not null default 0,
  calls_enabled boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index stores_owner_idx on public.stores (owner_id);
create index stores_status_idx on public.stores (status);
-- Données privées du vendeur (jamais publiques)
create table public.store_private (
  store_id uuid primary key references public.stores(id) on delete cascade,
  legal_name text, tax_id text, rccm text, id_nat text,
  phone text, email text, address text, return_address text,
  payout_method jsonb, updated_at timestamptz not null default now());
create table public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'staff' check (role in ('owner','manager','staff')), created_at timestamptz not null default now(),
  primary key (store_id, user_id));
create index store_members_user_idx on public.store_members (user_id);
create table public.kyc_documents (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
  doc_type text not null check (doc_type in ('id_card','passport','rccm','id_nat','tax_certificate','proof_of_address','other')),
  file_path text not null, status text not null default 'pending' check (status in ('pending','approved','rejected')),
  note text, reviewed_by uuid references auth.users(id), reviewed_at timestamptz, created_at timestamptz not null default now());
create index kyc_documents_store_idx on public.kyc_documents (store_id);

-- ---------- Catalogue ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(), parent_id uuid references public.categories(id) on delete set null,
  slug text not null unique, name jsonb not null, icon text, sort int not null default 0, is_active boolean not null default true,
  created_at timestamptz not null default now());
create index categories_parent_idx on public.categories (parent_id);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  title text not null check (char_length(title) between 3 and 200), description text,
  lang text not null default 'fr' references public.languages(code), translations jsonb not null default '{}'::jsonb,
  currency text not null default 'USD' references public.currencies(code),
  unit text not null default 'piece' check (unit in ('piece','bag','can','box','carton','kg','ton','litre','metre','set','pair','pallet')),
  moq int not null default 1 check (moq >= 1),
  price_min numeric(14,2), price_max numeric(14,2),
  stock int not null default 0 check (stock >= 0),
  lead_min_days int check (lead_min_days >= 0), lead_max_days int check (lead_max_days >= 0),
  weight_kg numeric(10,3), dimensions_cm text, sku text, barcode text,
  shipping_terms text, return_policy text, attributes jsonb not null default '[]'::jsonb,
  status public.product_status not null default 'draft', status_note text,
  reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  is_sponsored boolean not null default false,
  sold_count int not null default 0, rating numeric(3,2) not null default 0, rating_count int not null default 0,
  search tsvector generated always as (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(sku,''))) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index products_store_idx on public.products (store_id);
create index products_category_idx on public.products (category_id);
create index products_status_idx on public.products (status);
create index products_search_idx on public.products using gin (search);
create index products_title_trgm_idx on public.products using gin (title extensions.gin_trgm_ops);
create table public.product_media (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  path text not null, kind text not null default 'image' check (kind in ('image','video')), sort int not null default 0,
  created_at timestamptz not null default now());
create index product_media_product_idx on public.product_media (product_id, sort);
create table public.price_tiers (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  min_qty int not null check (min_qty >= 1), unit_price numeric(14,2) not null check (unit_price >= 0), unique (product_id, min_qty));
create table public.product_variants (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  name text not null, options jsonb not null default '{}'::jsonb, sku text, stock int not null default 0 check (stock >= 0),
  price numeric(14,2), created_at timestamptz not null default now());
create index product_variants_product_idx on public.product_variants (product_id);
create table public.favorites (user_id uuid not null references auth.users(id) on delete cascade, product_id uuid not null references public.products(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, product_id));
create index favorites_product_idx on public.favorites (product_id);
create table public.store_follows (user_id uuid not null references auth.users(id) on delete cascade, store_id uuid not null references public.stores(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, store_id));
create index store_follows_store_idx on public.store_follows (store_id);
create table public.cart_items (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade, variant_id uuid references public.product_variants(id) on delete cascade,
  qty int not null check (qty > 0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, product_id, variant_id));
create index cart_items_variant_idx on public.cart_items (variant_id);
create index cart_items_product_idx on public.cart_items (product_id);
create table public.search_history (id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, query text not null, kind text not null default 'text' check (kind in ('text','voice','image')), created_at timestamptz not null default now());
create index search_history_user_idx on public.search_history (user_id, created_at desc);

-- ---------- Messagerie et appels ----------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id) on delete cascade, store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  last_message_at timestamptz not null default now(), last_message_preview text, last_message_kind public.message_kind,
  buyer_unread int not null default 0, store_unread int not null default 0,
  buyer_archived boolean not null default false, store_archived boolean not null default false,
  created_at timestamptz not null default now(), unique (buyer_id, store_id));
create index conversations_store_idx on public.conversations (store_id, last_message_at desc);
create index conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);
create index conversations_product_idx on public.conversations (product_id);
create table public.calls (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id uuid not null references auth.users(id), kind text not null check (kind in ('voice','video')),
  status public.call_status not null default 'ringing', room_name text unique, provider text not null default 'livekit',
  started_at timestamptz not null default now(), answered_at timestamptz, ended_at timestamptz, duration_seconds int);
create index calls_conversation_idx on public.calls (conversation_id, started_at desc);
create index calls_caller_idx on public.calls (caller_id);

-- ---------- Demandes de devis, devis ----------
create table public.rfqs (
  id uuid primary key default gen_random_uuid(), number text not null unique default private.next_doc_number('RFQ'),
  buyer_id uuid not null references auth.users(id), store_id uuid not null references public.stores(id),
  product_id uuid references public.products(id) on delete set null, conversation_id uuid references public.conversations(id) on delete set null,
  quantity int not null check (quantity > 0), destination text not null, note text,
  status public.rfq_status not null default 'open', created_at timestamptz not null default now());
create index rfqs_store_idx on public.rfqs (store_id, created_at desc);
create index rfqs_buyer_idx on public.rfqs (buyer_id, created_at desc);
create index rfqs_product_idx on public.rfqs (product_id);
create index rfqs_conversation_idx on public.rfqs (conversation_id);
create table public.quotes (
  id uuid primary key default gen_random_uuid(), number text not null unique default private.next_doc_number('DEV'),
  rfq_id uuid references public.rfqs(id) on delete set null, store_id uuid not null references public.stores(id),
  buyer_id uuid not null references auth.users(id), conversation_id uuid references public.conversations(id) on delete set null,
  currency text not null default 'USD' references public.currencies(code),
  discount_rate numeric(5,4) not null default 0 check (discount_rate between 0 and 0.9),
  shipping_fee numeric(14,2) not null default 0 check (shipping_fee >= 0),
  tax_rate numeric(5,4) not null default 0.16 check (tax_rate between 0 and 0.5),
  subtotal numeric(14,2) not null default 0, discount_amount numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0, total numeric(14,2) not null default 0,
  valid_until timestamptz not null default (now() + interval '7 days'),
  delivery_min_days int, delivery_max_days int, incoterm text, terms text, refund_terms text,
  status public.quote_status not null default 'draft', sent_at timestamptz, responded_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index quotes_store_idx on public.quotes (store_id, created_at desc);
create index quotes_buyer_idx on public.quotes (buyer_id, created_at desc);
create index quotes_rfq_idx on public.quotes (rfq_id);
create index quotes_conversation_idx on public.quotes (conversation_id);
create table public.quote_items (
  id uuid primary key default gen_random_uuid(), quote_id uuid not null references public.quotes(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null, ref text, description text not null,
  quantity int not null check (quantity > 0), unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored);
create index quote_items_quote_idx on public.quote_items (quote_id);
create index quote_items_product_idx on public.quote_items (product_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  kind public.message_kind not null default 'text', body text,
  lang text references public.languages(code), translations jsonb not null default '{}'::jsonb,
  media_path text, media_mime text, media_duration numeric(8,2),
  product_id uuid references public.products(id) on delete set null, quote_id uuid references public.quotes(id) on delete set null,
  rfq_id uuid references public.rfqs(id) on delete set null, call_id uuid references public.calls(id) on delete set null,
  risk_flag boolean not null default false, risk_reasons text[] not null default '{}',
  moderation_status text not null default 'ok' check (moderation_status in ('ok','reviewed','hidden')),
  created_at timestamptz not null default now());
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_risk_idx on public.messages (created_at desc) where risk_flag;
create index messages_sender_idx on public.messages (sender_id);
create index messages_product_idx on public.messages (product_id);
create index messages_quote_idx on public.messages (quote_id);
create index messages_rfq_idx on public.messages (rfq_id);
create index messages_call_idx on public.messages (call_id);
create table public.message_reports (
  id uuid primary key default gen_random_uuid(), message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade, reason text not null,
  status text not null default 'open' check (status in ('open','reviewed','actioned')), handled_by uuid references auth.users(id),
  created_at timestamptz not null default now());
create index message_reports_message_idx on public.message_reports (message_id);
create table public.user_blocks (blocker_id uuid not null references auth.users(id) on delete cascade, blocked_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (blocker_id, blocked_id));

-- ---------- Commandes, paiements, séquestre, livraisons ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(), number text not null unique default private.next_doc_number('ELS'),
  buyer_id uuid not null references auth.users(id), store_id uuid not null references public.stores(id),
  quote_id uuid unique references public.quotes(id),
  currency text not null default 'USD' references public.currencies(code),
  subtotal numeric(14,2) not null, discount_amount numeric(14,2) not null default 0, shipping_fee numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0, total numeric(14,2) not null check (total >= 0),
  commission_rate numeric(5,4) not null default 0, commission_amount numeric(14,2) not null default 0,
  status public.order_status not null default 'pending_payment', shipping_address jsonb not null default '{}'::jsonb,
  paid_at timestamptz, shipped_at timestamptz, delivered_at timestamptz, completed_at timestamptz, protection_until timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index orders_store_idx on public.orders (store_id, created_at desc);
create index orders_status_idx on public.orders (status);
create table public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null, description text not null,
  quantity int not null check (quantity > 0), unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create table public.payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id),
  payer_id uuid not null references auth.users(id), method public.payment_method not null, provider text not null,
  amount numeric(14,2) not null check (amount > 0), currency text not null references public.currencies(code),
  charged_amount numeric(16,2), charged_currency text references public.currencies(code), fx_rate numeric(18,6), fx_fee numeric(14,2),
  status public.payment_status not null default 'pending', provider_ref text unique, provider_payload jsonb, failure_reason text,
  confirmed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index payments_order_idx on public.payments (order_id);
create index payments_payer_idx on public.payments (payer_id);
create index payments_status_idx on public.payments (status);
create table public.payouts (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id), order_id uuid not null unique references public.orders(id),
  amount numeric(14,2) not null, currency text not null references public.currencies(code),
  status public.payout_status not null default 'held', release_after timestamptz, released_at timestamptz, provider_ref text,
  created_at timestamptz not null default now());
create index payouts_store_idx on public.payouts (store_id);
create table public.refunds (
  id uuid primary key default gen_random_uuid(), payment_id uuid references public.payments(id), order_id uuid not null references public.orders(id),
  amount numeric(14,2) not null check (amount > 0), currency text not null references public.currencies(code), reason text not null,
  status text not null default 'requested' check (status in ('requested','approved','processed','rejected')),
  requested_by uuid references auth.users(id), processed_by uuid references auth.users(id),
  created_at timestamptz not null default now(), processed_at timestamptz);
create index refunds_order_idx on public.refunds (order_id);
create index refunds_payment_idx on public.refunds (payment_id);
create table public.shipments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null unique references public.orders(id) on delete cascade,
  carrier text, tracking_number text, courier_id uuid references auth.users(id),
  pickup_address jsonb, delivery_address jsonb, status public.shipment_status not null default 'pending',
  proof_pickup_path text, proof_delivery_path text, eta date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index shipments_courier_idx on public.shipments (courier_id);
create table public.shipment_events (
  id bigint generated always as identity primary key, shipment_id uuid not null references public.shipments(id) on delete cascade,
  status public.shipment_status not null, note text, location text, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create index shipment_events_shipment_idx on public.shipment_events (shipment_id, created_at);
create table public.disputes (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id),
  opened_by uuid not null references auth.users(id),
  reason text not null check (reason in ('not_received','not_as_described','damaged','late','other')), description text,
  status public.dispute_status not null default 'open', assigned_to uuid references auth.users(id), resolution text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), resolved_at timestamptz);
create index disputes_order_idx on public.disputes (order_id);
create index disputes_status_idx on public.disputes (status);

-- ---------- Avis, promotions, publicité ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id),
  product_id uuid references public.products(id) on delete set null, store_id uuid not null references public.stores(id),
  buyer_id uuid not null references auth.users(id), rating int not null check (rating between 1 and 5), comment text,
  photo_paths text[] not null default '{}', status text not null default 'published' check (status in ('published','hidden')),
  created_at timestamptz not null default now(), unique (order_id, product_id));
create index reviews_product_idx on public.reviews (product_id);
create index reviews_store_idx on public.reviews (store_id);
create table public.coupons (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code ~ '^[A-Z0-9-]{4,32}$'),
  store_id uuid references public.stores(id) on delete cascade,
  discount_type text not null check (discount_type in ('percent','amount')), value numeric(14,2) not null check (value > 0),
  min_order numeric(14,2) not null default 0, currency text references public.currencies(code),
  starts_at timestamptz not null default now(), ends_at timestamptz, usage_limit int, used_count int not null default 0,
  is_active boolean not null default true, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create index coupons_store_idx on public.coupons (store_id);
create table public.ad_campaigns (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  kind text not null check (kind in ('sponsored_product','featured_store','banner')),
  budget numeric(14,2) not null check (budget > 0), currency text not null default 'USD' references public.currencies(code),
  starts_at timestamptz not null, ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','pending','active','paused','ended','rejected')),
  impressions int not null default 0, clicks int not null default 0, created_at timestamptz not null default now());
create index ad_campaigns_store_idx on public.ad_campaigns (store_id);
create index ad_campaigns_product_idx on public.ad_campaigns (product_id);

-- ---------- Notifications, assistance, journal d'audit ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null, title text not null, body text, data jsonb not null default '{}'::jsonb, read_at timestamptz,
  created_at timestamptz not null default now());
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create table public.push_tokens (user_id uuid not null references auth.users(id) on delete cascade, token text not null, platform text not null check (platform in ('ios','android','web')), created_at timestamptz not null default now(), primary key (user_id, token));
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id), subject text not null, body text not null,
  status text not null default 'open' check (status in ('open','pending','closed')), assigned_to uuid references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index support_tickets_user_idx on public.support_tickets (user_id);
create table public.audit_log (
  id bigint generated always as identity primary key, actor_id uuid, action text not null, entity text not null,
  entity_id text, data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_created_idx on public.audit_log (created_at desc);
