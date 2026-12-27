-- ELENGI · 0033 : Elengi Live (diffusions en direct), Elengi Coins (pièces E), cadeaux virtuels, gains des vendeurs et retraits.
-- Principes :
-- - La vidéo passe par LiveKit (déjà utilisé pour les appels). Le vendeur diffuse depuis l'application, un navigateur
--   (téléphone, tablette, ordinateur, webcam, carte d'acquisition d'un appareil photo) ou un logiciel/encodeur (RTMP ou WHIP).
-- - Les pièces ne sont créditées qu'après un paiement confirmé par le serveur de paiement ou par la finance (référence et montant exacts).
-- - Tout mouvement de pièces est inscrit dans un journal non modifiable ; tout mouvement d'argent passe au grand livre (USD).
-- - Taux, commission, délai de mise à disposition et minimum de retrait sont des réglages (platform_settings.live).
-- - Aucune donnée existante n'est modifiée.

-- ============ 0. Réglages ============
insert into public.platform_settings (key, value) values ('live', jsonb_build_object(
  'enabled', true,
  'coins_per_usd', 3,              -- 3 pièces E = 1 USD
  'cdf_per_usd', 2400,             -- 1 USD = 2 400 FC (affichage)
  'gift_commission_pct', 30,       -- part d'Elengi Mall sur la valeur des cadeaux
  'promo_coins_earn', true,        -- les cadeaux payés en pièces offertes rapportent aussi au vendeur (payé par Elengi Mall)
  'hold_days', 7,                  -- gains en attente avant d'être disponibles au retrait
  'min_withdrawal_usd', 10,
  'require_verified_store', true,
  'comment_max_len', 200,
  'comment_interval_s', 2,
  'banned_words', '[]'::jsonb,
  'max_hours', 8,
  'custom_min_coins', 3, 'custom_max_coins', 30000))
on conflict (key) do nothing;

create or replace function private.live_cfg() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled', true, 'coins_per_usd', 3, 'cdf_per_usd', 2400, 'gift_commission_pct', 30, 'promo_coins_earn', true,
    'hold_days', 7, 'min_withdrawal_usd', 10, 'require_verified_store', true, 'comment_max_len', 200, 'comment_interval_s', 2,
    'banned_words', '[]'::jsonb, 'max_hours', 8, 'custom_min_coins', 3, 'custom_max_coins', 30000)
    || coalesce((select value from public.platform_settings where key = 'live' and jsonb_typeof(value) = 'object'), '{}'::jsonb);
$$;

-- Valeur en USD d'un nombre de pièces, au taux en vigueur
create or replace function private.coins_usd(p_coins bigint, p_cfg jsonb default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(p_coins / greatest(coalesce((coalesce(p_cfg, private.live_cfg())->>'coins_per_usd')::numeric, 3), 0.0001), 2);
$$;

-- ============ 1. Grand livre : nouveaux comptes et écritures ============
alter table public.fin_accounts drop constraint fin_accounts_kind_check;
alter table public.fin_accounts add constraint fin_accounts_kind_check check (kind in (
  'platform_cash', 'commission_revenue', 'subscription_revenue', 'ads_revenue', 'logistics_revenue', 'refunds_payable',
  'seller_pending', 'seller_available', 'seller_blocked', 'seller_ads_credit', 'courier_pending', 'courier_available',
  'delivery_held', 'suspense',
  'coins_liability',        -- dette : pièces achetées et pas encore dépensées (valeur au taux de référence)
  'live_revenue',           -- produit : commission sur les cadeaux et marge des packs de pièces
  'promo_expense',          -- charge : pièces offertes dépensées en cadeaux, remises sur packs
  'seller_live_pending',    -- dette envers le vendeur : gains Live en attente
  'seller_live_available')); -- dette envers le vendeur : gains Live disponibles
alter table public.fin_transactions drop constraint fin_transactions_kind_check;
alter table public.fin_transactions add constraint fin_transactions_kind_check check (kind in (
  'order_payment', 'payout_releasable', 'payout_paid', 'payout_cancelled', 'dispute_block', 'dispute_unblock',
  'refund', 'subscription', 'ads', 'ads_topup', 'logistics', 'delivery_release', 'courier_payout', 'adjustment', 'opening',
  'coin_purchase', 'coin_refund', 'live_gift', 'live_release', 'live_withdrawal', 'live_reversal'));

-- ============ 2. Diffusions ============
create table public.live_streams (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  host_id uuid not null references auth.users(id),
  title text not null check (char_length(title) between 3 and 120),
  description text check (char_length(description) <= 2000),
  cover_path text,
  category_id uuid references public.categories(id),
  visibility text not null default 'public' check (visibility in ('public', 'followers')),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'live', 'paused', 'ended', 'cancelled', 'banned')),
  source text not null default 'app' check (source in ('app', 'browser', 'encoder')),
  scheduled_at timestamptz, started_at timestamptz, ended_at timestamptz, end_reason text,
  host_seen_at timestamptz,
  moderation jsonb not null default '{}'::jsonb,        -- slow_s, followers_only, banned_words[]
  sponsored boolean not null default false,             -- boost demandé à la préparation
  notified_at timestamptz,
  viewers_now int not null default 0, peak_viewers int not null default 0, unique_viewers int not null default 0, views int not null default 0,
  likes bigint not null default 0, comments int not null default 0, new_followers int not null default 0,
  gifts_count int not null default 0, gifts_coins bigint not null default 0, gifts_net_usd numeric(14,2) not null default 0,
  orders int not null default 0, orders_amount jsonb not null default '{}'::jsonb,
  recording_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index live_streams_status_idx on public.live_streams (status, started_at desc);
create index live_streams_store_idx on public.live_streams (store_id, created_at desc);
create unique index live_streams_one_live_idx on public.live_streams (store_id) where status in ('live', 'paused');
alter table public.live_streams enable row level security;
create policy live_streams_read on public.live_streams for select using (
  (status in ('scheduled', 'live', 'paused', 'ended') and visibility = 'public')
  or (status in ('scheduled', 'live', 'paused', 'ended') and visibility = 'followers'
      and exists (select 1 from public.store_follows f where f.store_id = live_streams.store_id and f.user_id = (select auth.uid())))
  or (select private.is_store_member(store_id)) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_streams from anon, authenticated;

-- Annonce Elengi Ads qui pointe vers un live (Boost d'un live)
alter table public.ad_campaigns add column if not exists live_stream_id uuid references public.live_streams(id) on delete set null;

-- Accès encodeur (RTMP/WHIP) : jamais lisible par les spectateurs
create table private.live_ingress (
  stream_id uuid primary key references public.live_streams(id) on delete cascade,
  ingress_id text not null, input text not null check (input in ('rtmp', 'whip')),
  url text not null, stream_key text, created_at timestamptz not null default now());

create table public.live_products (
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  position int not null default 0,
  pinned boolean not null default false,
  featured boolean not null default false,
  clicks int not null default 0, carts int not null default 0,
  added_at timestamptz not null default now(),
  primary key (stream_id, product_id));
create index live_products_product_idx on public.live_products (product_id);
alter table public.live_products enable row level security;
create policy live_products_read on public.live_products for select using (
  exists (select 1 from public.live_streams s where s.id = stream_id));
revoke insert, update, delete on public.live_products from anon, authenticated;

create table public.live_messages (
  id bigint generated always as identity primary key,
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid references auth.users(id),
  author text,                              -- nom affiché, figé à l'envoi
  avatar_path text,
  kind text not null check (kind in ('comment', 'gift', 'follow', 'like', 'join', 'system', 'product')),
  body text check (char_length(body) <= 500),
  data jsonb not null default '{}'::jsonb,
  hidden boolean not null default false,
  created_at timestamptz not null default now());
create index live_messages_stream_idx on public.live_messages (stream_id, id desc);
alter table public.live_messages enable row level security;
create policy live_messages_read on public.live_messages for select using (
  not hidden and exists (select 1 from public.live_streams s where s.id = stream_id));
revoke insert, update, delete on public.live_messages from anon, authenticated;

create table private.live_viewers (
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  viewer text not null, user_id uuid,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (stream_id, viewer));
create index live_viewers_seen_idx on private.live_viewers (stream_id, last_seen);

-- Personnes bloquées par une boutique : ni commentaires, ni cadeaux dans ses lives
create table public.live_blocks (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text check (char_length(reason) <= 300),
  created_by uuid references auth.users(id), created_at timestamptz not null default now(),
  primary key (store_id, user_id));
alter table public.live_blocks enable row level security;
create policy live_blocks_read on public.live_blocks for select to authenticated using ((select private.is_store_member(store_id)) or user_id = (select auth.uid()) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_blocks from anon, authenticated;

-- Personnes qu'un spectateur ne veut plus voir dans les commentaires
create table public.live_mutes (
  user_id uuid not null references auth.users(id) on delete cascade,
  muted_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (user_id, muted_id));
alter table public.live_mutes enable row level security;
create policy live_mutes_own on public.live_mutes for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.live_mutes from anon, authenticated;

create table public.live_reports (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  reporter_id uuid not null references auth.users(id),
  message_id bigint references public.live_messages(id) on delete set null,
  reason text not null check (reason in ('inappropriate', 'fraud', 'counterfeit', 'violence', 'harassment', 'spam', 'other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  action text, note text, handled_by uuid references auth.users(id), handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (stream_id, reporter_id, message_id));
alter table public.live_reports enable row level security;
create policy live_reports_read on public.live_reports for select to authenticated using (reporter_id = (select auth.uid()) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_reports from anon, authenticated;

-- Boutiques privées de live par l'équipe
create table public.live_store_bans (
  store_id uuid primary key references public.stores(id) on delete cascade,
  until timestamptz, reason text not null, created_by uuid references auth.users(id), created_at timestamptz not null default now());
alter table public.live_store_bans enable row level security;
create policy live_store_bans_read on public.live_store_bans for select to authenticated using ((select private.is_store_member(store_id)) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_store_bans from anon, authenticated;

-- Ajouts au panier depuis un live (pour attribuer les commandes au live)
create table private.live_attribution (
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid not null, product_id uuid not null, at timestamptz not null default now(),
  primary key (stream_id, user_id, product_id));
create index live_attribution_user_idx on private.live_attribution (user_id, at desc);

create table public.live_orders (
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  amount numeric(14,2) not null, currency text not null, created_at timestamptz not null default now(),
  primary key (order_id));
create index live_orders_stream_idx on public.live_orders (stream_id);
alter table public.live_orders enable row level security;
create policy live_orders_read on public.live_orders for select to authenticated using ((select private.is_store_member(store_id)) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_orders from anon, authenticated;

-- ============ 3. Elengi Coins ============
create table public.coin_packs (
  id uuid primary key default gen_random_uuid(),
  coins int not null check (coins between 1 and 1000000),
  price numeric(12,2) not null check (price > 0),
  currency text not null default 'USD' references public.currencies(code),
  label text check (char_length(label) <= 60),
  active boolean not null default true, sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.coin_packs enable row level security;
create policy coin_packs_read on public.coin_packs for select using (active or (select private.has_permission('live.manage')));
create policy coin_packs_admin on public.coin_packs for all to authenticated using ((select private.has_permission('live.manage'))) with check ((select private.has_permission('live.manage')));
revoke insert, update, delete on public.coin_packs from anon;
-- Packs demandés au cahier des charges, au taux de référence 3 E = 1 USD (modifiables depuis la console)
insert into public.coin_packs (coins, price, sort) values (3, 1, 1), (30, 10, 2), (60, 20, 3), (150, 50, 4), (300, 100, 5), (600, 200, 6);

create table public.coin_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  purchased bigint not null default 0 check (purchased >= 0),
  promo bigint not null default 0 check (promo >= 0),
  updated_at timestamptz not null default now());
alter table public.coin_wallets enable row level security;
create policy coin_wallets_own on public.coin_wallets for select to authenticated using (user_id = (select auth.uid()) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.coin_wallets from anon, authenticated;

create table public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('purchase', 'promo_grant', 'gift_sent', 'refund', 'adjustment')),
  d_purchased bigint not null default 0, d_promo bigint not null default 0,
  ref_id uuid, memo text check (char_length(memo) <= 300),
  created_by uuid references auth.users(id), created_at timestamptz not null default now());
create index coin_ledger_user_idx on public.coin_ledger (user_id, id desc);
alter table public.coin_ledger enable row level security;
create policy coin_ledger_own on public.coin_ledger for select to authenticated using (user_id = (select auth.uid()) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.coin_ledger from anon, authenticated;

create sequence private.seq_coin_order;
create table public.coin_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  user_id uuid not null references auth.users(id),
  pack_id uuid references public.coin_packs(id) on delete set null,
  coins int not null check (coins > 0),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'USD' references public.currencies(code),
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled', 'refunded')),
  method text, provider text, provider_ref text unique,
  paid_at timestamptz, confirmed_by uuid references auth.users(id), refunded_at timestamptz,
  created_at timestamptz not null default now());
create index coin_orders_user_idx on public.coin_orders (user_id, created_at desc);
create index coin_orders_status_idx on public.coin_orders (status, created_at desc);
alter table public.coin_orders enable row level security;
create policy coin_orders_read on public.coin_orders for select to authenticated using (user_id = (select auth.uid()) or (select private.has_permission('payments.read')) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.coin_orders from anon, authenticated;

-- Mouvement de pièces : seul chemin d'écriture des portefeuilles
create or replace function private.coin_move(p_user uuid, p_kind text, p_d_purchased bigint, p_d_promo bigint, p_ref uuid, p_memo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.coin_wallets (user_id) values (p_user) on conflict do nothing;
  update public.coin_wallets set purchased = purchased + p_d_purchased, promo = promo + p_d_promo, updated_at = now() where user_id = p_user;
  insert into public.coin_ledger (user_id, kind, d_purchased, d_promo, ref_id, memo, created_by)
  values (p_user, p_kind, p_d_purchased, p_d_promo, p_ref, left(p_memo, 300), auth.uid());
exception when check_violation then
  raise exception 'Solde de pièces insuffisant' using errcode = '22023';
end $$;

-- ============ 4. Cadeaux ============
create table public.live_gift_catalog (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]{2,30}$'),
  name jsonb not null, description jsonb not null default '{}'::jsonb,
  category text not null default 'classic' check (category in ('classic', 'premium')),
  coins int not null check (coins between 1 and 100000),
  icon text not null,                       -- emoji affiché
  animation text not null default 'float' check (animation in ('float', 'burst', 'rain', 'rocket', 'crown', 'fullscreen')),
  active boolean not null default true, sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.live_gift_catalog enable row level security;
create policy live_gift_catalog_read on public.live_gift_catalog for select using (active or (select private.has_permission('live.manage')));
create policy live_gift_catalog_admin on public.live_gift_catalog for all to authenticated using ((select private.has_permission('live.manage'))) with check ((select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_gift_catalog from anon;
insert into public.live_gift_catalog (key, name, description, category, coins, icon, animation, sort) values
  ('coeur', '{"fr":"Cœur","en":"Heart","ln":"Motema","sw":"Moyo"}', '{"fr":"Un petit merci","en":"A small thank you","ln":"Matondi moke","sw":"Shukrani ndogo"}', 'classic', 1, '❤️', 'float', 1),
  ('rose', '{"fr":"Rose","en":"Rose","ln":"Fololo","sw":"Waridi"}', '{"fr":"Pour un produit qui vous plaît","en":"For a product you like","ln":"Mpo na eloko esepelisi yo","sw":"Kwa bidhaa unayoipenda"}', 'classic', 3, '🌹', 'float', 2),
  ('etoile', '{"fr":"Étoile","en":"Star","ln":"Monzoto","sw":"Nyota"}', '{"fr":"Ce live brille","en":"This live shines","ln":"Live oyo ezali kongenga","sw":"Live hii inang’aa"}', 'classic', 10, '⭐', 'burst', 3),
  ('diamant', '{"fr":"Diamant","en":"Diamond","ln":"Diama","sw":"Almasi"}', '{"fr":"Un soutien précieux","en":"Precious support","ln":"Lisalisi ya motuya","sw":"Msaada wa thamani"}', 'classic', 30, '💎', 'burst', 4),
  ('couronne', '{"fr":"Couronne","en":"Crown","ln":"Motole","sw":"Taji"}', '{"fr":"Le roi des vendeurs","en":"King of sellers","ln":"Mokonzi ya bateki","sw":"Mfalme wa wauzaji"}', 'premium', 60, '👑', 'crown', 5),
  ('fusee', '{"fr":"Fusée","en":"Rocket","ln":"Fize","sw":"Roketi"}', '{"fr":"Propulse le live","en":"Launches the live","ln":"Etombola live","sw":"Inapaisha live"}', 'premium', 150, '🚀', 'rocket', 6),
  ('trophee', '{"fr":"Trophée","en":"Trophy","ln":"Trophée","sw":"Kombe"}', '{"fr":"Le meilleur live du jour","en":"Best live of the day","ln":"Live ya malamu ya mokolo","sw":"Live bora ya siku"}', 'premium', 300, '🏆', 'fullscreen', 7),
  ('pluie_or', '{"fr":"Pluie d’or","en":"Golden rain","ln":"Mbula ya wolo","sw":"Mvua ya dhahabu"}', '{"fr":"Cadeau premium animé","en":"Animated premium gift","ln":"Likabo ya premium","sw":"Zawadi ya premium"}', 'premium', 600, '🪙', 'rain', 8);

create table public.live_gifts (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id),
  store_id uuid not null references public.stores(id),
  sender_id uuid not null references auth.users(id),
  gift_id uuid not null references public.live_gift_catalog(id),
  qty int not null check (qty between 1 and 99),
  coins bigint not null check (coins > 0),
  coins_purchased bigint not null, coins_promo bigint not null,
  value_usd numeric(14,2) not null,          -- valeur brute (pièces payantes + pièces offertes si elles rapportent)
  commission_pct numeric(5,2) not null, commission_usd numeric(14,2) not null, net_usd numeric(14,2) not null,
  status text not null default 'pending' check (status in ('pending', 'available', 'reversed')),
  available_at timestamptz not null, released_at timestamptz,
  idem_key text not null unique check (char_length(idem_key) between 8 and 80),
  created_at timestamptz not null default now());
create index live_gifts_stream_idx on public.live_gifts (stream_id, created_at desc);
create index live_gifts_store_idx on public.live_gifts (store_id, created_at desc);
create index live_gifts_pending_idx on public.live_gifts (available_at) where status = 'pending';
alter table public.live_gifts enable row level security;
create policy live_gifts_read on public.live_gifts for select to authenticated using (
  sender_id = (select auth.uid()) or (select private.is_store_member(store_id)) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_gifts from anon, authenticated;

-- ============ 5. Retraits des gains Live ============
create table public.live_withdrawals (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'USD',
  payout_account_id uuid not null references public.payout_accounts(id),
  status text not null default 'requested' check (status in ('requested', 'approved', 'paid', 'rejected', 'cancelled')),
  reason text check (char_length(reason) <= 500),
  reference text unique,
  requested_by uuid references auth.users(id), reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  paid_by uuid references auth.users(id), paid_at timestamptz,
  created_at timestamptz not null default now());
create index live_withdrawals_store_idx on public.live_withdrawals (store_id, created_at desc);
create unique index live_withdrawals_open_idx on public.live_withdrawals (store_id) where status in ('requested', 'approved');
alter table public.live_withdrawals enable row level security;
create policy live_withdrawals_read on public.live_withdrawals for select to authenticated using (
  (select private.is_store_member(store_id)) or (select private.has_permission('payments.read')) or (select private.has_permission('live.manage')));
revoke insert, update, delete on public.live_withdrawals from anon, authenticated;

-- ============ 6. Permission de l'équipe ============
insert into public.permissions (key, description) values ('live.manage', 'Elengi Live : lives, modération, cadeaux, pièces et retraits')
on conflict do nothing;
insert into public.role_permissions (role_key, permission_key) values ('admin', 'live.manage') on conflict do nothing;

-- ============ 7. Fichiers : couvertures des lives ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('live-media', 'live-media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy elengi_live_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'live-media' and private.is_store_member(private.folder_uuid(name)));
create policy elengi_live_media_update on storage.objects for update to authenticated
  using (bucket_id = 'live-media' and private.is_store_member(private.folder_uuid(name)))
  with check (bucket_id = 'live-media' and private.is_store_member(private.folder_uuid(name)));
create policy elengi_live_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'live-media' and private.is_store_member(private.folder_uuid(name)));
create policy elengi_live_media_read on storage.objects for select to authenticated using (
  bucket_id = 'live-media' and private.is_store_member(private.folder_uuid(name)));

-- ============ 8. Fonctions du vendeur ============
create or replace function private.live_store_can(p_store uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); b public.live_store_bans;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not private.is_store_member(p_store) then raise exception 'Seule l''équipe de la boutique peut lancer un live' using errcode = '42501'; end if;
  if not coalesce((cfg->>'enabled')::boolean, true) then raise exception 'Elengi Live est momentanément fermé' using errcode = '22023'; end if;
  if coalesce((cfg->>'require_verified_store')::boolean, true) and not exists (select 1 from public.stores where id = p_store and status = 'verified') then
    raise exception 'Votre boutique doit être vérifiée pour faire un live' using errcode = '22023';
  end if;
  select * into b from public.live_store_bans where store_id = p_store and (until is null or until > now());
  if found then raise exception 'Elengi Live est suspendu pour votre boutique : %', b.reason using errcode = '42501'; end if;
end $$;

create or replace function private.live_set_products(p_stream uuid, p_store uuid, p_products uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_bad int;
begin
  select count(*) into v_bad from unnest(coalesce(p_products, '{}'::uuid[])) x
   where not exists (select 1 from public.products p where p.id = x and p.store_id = p_store and p.status = 'published' and p.deleted_at is null);
  if v_bad > 0 then raise exception 'Seuls les produits en ligne de votre boutique peuvent être présentés' using errcode = '22023'; end if;
  if cardinality(coalesce(p_products, '{}'::uuid[])) > 50 then raise exception '50 produits au plus par live' using errcode = '22023'; end if;
  delete from public.live_products where stream_id = p_stream and not (product_id = any(coalesce(p_products, '{}'::uuid[])));
  insert into public.live_products (stream_id, product_id, position)
  select p_stream, x, o from unnest(coalesce(p_products, '{}'::uuid[])) with ordinality as t(x, o)
  on conflict (stream_id, product_id) do update set position = excluded.position;
end $$;

-- Prépare (ou modifie) un live. p_scheduled_at null = live immédiat (brouillon jusqu'au lancement)
create or replace function public.live_save(p_store uuid, p_title text, p_description text, p_cover text, p_category uuid, p_visibility text,
  p_scheduled_at timestamptz, p_products uuid[], p_moderation jsonb, p_source text, p_sponsored boolean default false, p_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v_id uuid := p_id; v_mod jsonb;
begin
  perform private.live_store_can(p_store);
  if p_scheduled_at is not null and (p_scheduled_at < now() - interval '5 minutes' or p_scheduled_at > now() + interval '60 days') then
    raise exception 'Choisissez une date dans les 60 prochains jours' using errcode = '22023';
  end if;
  v_mod := jsonb_build_object(
    'slow_s', least(greatest(coalesce((p_moderation->>'slow_s')::int, 0), 0), 120),
    'followers_only', coalesce((p_moderation->>'followers_only')::boolean, false),
    'banned_words', coalesce((select jsonb_agg(left(lower(trim(w)), 40)) from jsonb_array_elements_text(coalesce(p_moderation->'banned_words', '[]'::jsonb)) w where trim(w) <> ''), '[]'::jsonb));
  if v_id is not null then
    select * into s from public.live_streams where id = v_id and store_id = p_store for update;
    if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
    if s.status in ('ended', 'cancelled', 'banned') then raise exception 'Ce live est terminé' using errcode = '22023'; end if;
    update public.live_streams set title = trim(p_title), description = nullif(trim(coalesce(p_description, '')), ''), cover_path = p_cover,
      category_id = p_category, visibility = coalesce(p_visibility, 'public'), moderation = v_mod,
      source = coalesce(p_source, source), sponsored = coalesce(p_sponsored, false),
      scheduled_at = case when s.status in ('draft', 'scheduled') then p_scheduled_at else scheduled_at end,
      status = case when s.status in ('draft', 'scheduled') then (case when p_scheduled_at is null then 'draft' else 'scheduled' end) else s.status end,
      updated_at = now() where id = v_id;
  else
    insert into public.live_streams (store_id, host_id, title, description, cover_path, category_id, visibility, status, source, scheduled_at, moderation, sponsored)
    values (p_store, auth.uid(), trim(p_title), nullif(trim(coalesce(p_description, '')), ''), p_cover, p_category, coalesce(p_visibility, 'public'),
            case when p_scheduled_at is null then 'draft' else 'scheduled' end, coalesce(p_source, 'app'), p_scheduled_at, v_mod, coalesce(p_sponsored, false))
    returning id into v_id;
  end if;
  perform private.live_set_products(v_id, p_store, p_products);
  -- Annonce d'un live programmé aux abonnés de la boutique
  if p_scheduled_at is not null then
    perform private.notify(f.user_id, 'live_scheduled',
      private.txt(f.user_id, st.name || ' programme un live', st.name || ' scheduled a live', st.name || ' akosala live', st.name || ' amepanga live'),
      trim(p_title), jsonb_build_object('stream_id', v_id, 'store_id', p_store))
    from public.store_follows f join public.stores st on st.id = f.store_id
    where f.store_id = p_store and not exists (select 1 from public.notifications n where n.user_id = f.user_id and n.kind = 'live_scheduled' and n.data->>'stream_id' = v_id::text);
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Passe en direct (après que la vidéo est connectée). Prévient les abonnés une seule fois.
create or replace function public.live_go(p_stream uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; st public.stores;
begin
  select * into s from public.live_streams where id = p_stream for update;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  perform private.live_store_can(s.store_id);
  if s.status in ('ended', 'cancelled', 'banned') then raise exception 'Ce live est terminé : préparez-en un nouveau' using errcode = '22023'; end if;
  if s.status = 'paused' then
    update public.live_streams set status = 'live', host_seen_at = now(), updated_at = now() where id = s.id;
    insert into public.live_messages (stream_id, kind, body) values (s.id, 'system', 'resumed');
    return jsonb_build_object('status', 'live');
  end if;
  if s.status = 'live' then update public.live_streams set host_seen_at = now() where id = s.id; return jsonb_build_object('status', 'live'); end if;
  if exists (select 1 from public.live_streams where store_id = s.store_id and status in ('live', 'paused') and id <> s.id) then
    raise exception 'Un autre live de votre boutique est déjà en cours' using errcode = '22023';
  end if;
  select * into st from public.stores where id = s.store_id;
  update public.live_streams set status = 'live', started_at = now(), host_seen_at = now(), host_id = auth.uid(), updated_at = now(), notified_at = coalesce(notified_at, now())
   where id = s.id;
  insert into public.live_messages (stream_id, kind, body) values (s.id, 'system', 'started');
  if s.notified_at is null then
    perform private.notify(f.user_id, 'live_started',
      private.txt(f.user_id, st.name || ' est en direct', st.name || ' is live now', st.name || ' azali na live', st.name || ' yuko live sasa'),
      s.title, jsonb_build_object('stream_id', s.id, 'store_id', s.store_id))
    from public.store_follows f where f.store_id = s.store_id;
  end if;
  return jsonb_build_object('status', 'live');
end $$;

create or replace function public.live_pause(p_stream uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream for update;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if s.status <> 'live' then return; end if;
  update public.live_streams set status = 'paused', updated_at = now() where id = s.id;
  insert into public.live_messages (stream_id, kind, body) values (s.id, 'system', 'paused');
end $$;

-- Le studio signale toutes les 20 secondes qu'il est toujours là (sinon le live est clos après 3 minutes)
create or replace function public.live_host_ping(p_stream uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if s.status in ('live', 'paused') then update public.live_streams set host_seen_at = now() where id = s.id; end if;
  return jsonb_build_object('status', s.status, 'viewers_now', s.viewers_now, 'likes', s.likes, 'comments', s.comments,
    'gifts_coins', s.gifts_coins, 'gifts_net_usd', s.gifts_net_usd, 'new_followers', s.new_followers, 'orders', s.orders);
end $$;

create or replace function private.live_close(p_stream uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.live_streams set status = p_status, ended_at = coalesce(ended_at, now()), end_reason = p_reason, viewers_now = 0, updated_at = now()
   where id = p_stream and status in ('draft', 'scheduled', 'live', 'paused');
  if found then
    insert into public.live_messages (stream_id, kind, body) values (p_stream, 'system', 'ended');
  end if;
end $$;

create or replace function public.live_end(p_stream uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  perform private.live_close(s.id, case when s.status in ('draft', 'scheduled') then 'cancelled' else 'ended' end, 'host');
  return public.live_report(p_stream);
end $$;

-- Produits pendant le live
create or replace function public.live_products_set(p_stream uuid, p_products uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if s.status in ('ended', 'cancelled', 'banned') then raise exception 'Ce live est terminé' using errcode = '22023'; end if;
  perform private.live_set_products(s.id, s.store_id, p_products);
end $$;

-- p_action : pin, unpin, feature (produit principal), unfeature
create or replace function public.live_product_action(p_stream uuid, p_product uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v_title text;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if not exists (select 1 from public.live_products where stream_id = p_stream and product_id = p_product) then
    raise exception 'Ajoutez d''abord ce produit au live' using errcode = '22023';
  end if;
  if p_action = 'pin' then
    update public.live_products set pinned = (product_id = p_product) where stream_id = p_stream;
  elsif p_action = 'unpin' then
    update public.live_products set pinned = false where stream_id = p_stream and product_id = p_product;
  elsif p_action = 'feature' then
    update public.live_products set featured = (product_id = p_product) where stream_id = p_stream;
  elsif p_action = 'unfeature' then
    update public.live_products set featured = false where stream_id = p_stream and product_id = p_product;
  else raise exception 'Action inconnue' using errcode = '22023'; end if;
  if p_action in ('pin', 'feature') and s.status = 'live' then
    select title into v_title from public.products where id = p_product;
    insert into public.live_messages (stream_id, kind, body, data) values (p_stream, 'product', v_title, jsonb_build_object('product_id', p_product, 'action', p_action));
  end if;
end $$;

-- Modération par la boutique
create or replace function public.live_moderate(p_stream uuid, p_action text, p_user uuid default null, p_message bigint default null, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not (private.is_store_member(s.store_id) or private.has_permission('live.manage')) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if p_action = 'hide' then
    update public.live_messages set hidden = true where id = p_message and stream_id = p_stream;
  elsif p_action = 'block' then
    if p_user is null or exists (select 1 from public.store_members m where m.store_id = s.store_id and m.user_id = p_user)
       or exists (select 1 from public.stores st where st.id = s.store_id and st.owner_id = p_user) then
      raise exception 'Personne inconnue' using errcode = '22023';
    end if;
    insert into public.live_blocks (store_id, user_id, reason, created_by) values (s.store_id, p_user, left(p_reason, 300), auth.uid())
    on conflict (store_id, user_id) do nothing;
    update public.live_messages set hidden = true where stream_id = p_stream and user_id = p_user and kind = 'comment';
  elsif p_action = 'unblock' then
    delete from public.live_blocks where store_id = s.store_id and user_id = p_user;
  elsif p_action = 'slow' then
    update public.live_streams set moderation = moderation || jsonb_build_object('slow_s', least(greatest(coalesce(p_reason, '0')::int, 0), 120)) where id = p_stream;
  elsif p_action = 'followers_only' then
    update public.live_streams set moderation = moderation || jsonb_build_object('followers_only', coalesce(p_reason, 'false')::boolean) where id = p_stream;
  else raise exception 'Action inconnue' using errcode = '22023'; end if;
end $$;

-- ============ 9. Fonctions des spectateurs ============
create or replace function private.live_visible(s public.live_streams) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.status in ('scheduled', 'live', 'paused', 'ended')
     and (s.visibility = 'public' or private.is_store_member(s.store_id) or private.has_permission('live.manage')
          or exists (select 1 from public.store_follows f where f.store_id = s.store_id and f.user_id = auth.uid()));
$$;

create or replace function private.live_card(s public.live_streams) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'cover_path', s.cover_path, 'source', s.source,
    'started_at', s.started_at, 'scheduled_at', s.scheduled_at, 'ended_at', s.ended_at, 'viewers_now', s.viewers_now, 'views', s.views,
    'likes', s.likes, 'category_id', s.category_id, 'visibility', s.visibility, 'recording_path', s.recording_path,
    'sponsored', exists (select 1 from public.ad_campaigns c where c.live_stream_id = s.id and c.status = 'active'),
    'store', (select jsonb_build_object('id', st.id, 'name', st.name, 'logo_path', st.logo_path, 'verified', st.status = 'verified',
                'followers_count', st.followers_count, 'country_code', st.country_code) from public.stores st where st.id = s.store_id),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'price_min', p.price_min, 'price_max', p.price_max, 'currency', p.currency,
                'image', (select m.path from public.product_media m where m.product_id = p.id and coalesce(m.kind, 'image') <> 'video' order by m.sort limit 1),
                'promo', exists (select 1 from public.product_promotions pp where pp.product_id = p.id and pp.status = 'active')) order by lp.position)
              from (select * from public.live_products x where x.stream_id = s.id order by x.featured desc, x.pinned desc, x.position limit 4) lp
              join public.products p on p.id = lp.product_id), '[]'::jsonb),
    'product_count', (select count(*) from public.live_products x where x.stream_id = s.id));
$$;

-- Sections : live, popular, following, recommended, sponsored, category, promotions, scheduled, replays
create or replace function public.live_explore(p_section text default 'live', p_query text default null, p_category uuid default null,
  p_limit int default 20, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(trim(coalesce(p_query, '')), ''); v_out jsonb;
begin
  select coalesce(jsonb_agg(private.live_card(ls) order by y.ord), '[]'::jsonb) into v_out
  from (select x.id, x.ord from (
    select s.id, row_number() over (order by
      case when p_section = 'scheduled' then extract(epoch from s.scheduled_at) end asc nulls last,
      case when p_section = 'replays' then s.ended_at end desc nulls last,
      case when p_section = 'popular' then s.viewers_now * 3 + s.likes / 50 + s.gifts_coins / 10 end desc nulls last,
      case when p_section = 'recommended' then
        (select count(*) from public.product_views v join public.products p on p.id = v.product_id
          where auth.uid() is not null and v.viewer = auth.uid()::text and p.category_id = s.category_id and v.seen_at > now() - interval '30 days') end desc nulls last,
      s.viewers_now desc, s.started_at desc nulls last, s.id) as ord
    from public.live_streams s join public.stores st on st.id = s.store_id
    where private.live_visible(s)
      and (case p_section
             when 'scheduled' then s.status = 'scheduled' and s.scheduled_at > now() - interval '30 minutes'
             when 'replays' then s.status = 'ended' and s.recording_path is not null
             else s.status in ('live', 'paused') end)
      and (p_section <> 'following' or exists (select 1 from public.store_follows f where f.store_id = s.store_id and f.user_id = auth.uid()))
      and (p_section <> 'sponsored' or exists (select 1 from public.ad_campaigns c where c.live_stream_id = s.id and c.status = 'active'))
      and (p_section <> 'promotions' or exists (select 1 from public.live_products lp join public.product_promotions pp on pp.product_id = lp.product_id and pp.status = 'active' where lp.stream_id = s.id))
      and (p_category is null or s.category_id = p_category or s.category_id in (select c.id from public.categories c where c.parent_id = p_category))
      and (v_q is null or s.title ilike '%' || v_q || '%' or st.name ilike '%' || v_q || '%'
           or exists (select 1 from public.live_products lp join public.products p on p.id = lp.product_id where lp.stream_id = s.id and p.title ilike '%' || v_q || '%'))) x
    order by x.ord limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)) y
  join public.live_streams ls on ls.id = y.id;
  return v_out;
end $$;

-- Boutiques en direct en ce moment (pour le badge LIVE des cartes et annonces)
create or replace function public.live_now_stores() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.store_id, s.id), '{}'::jsonb) from public.live_streams s where s.status in ('live', 'paused') and s.visibility = 'public';
$$;

create or replace function public.live_top_donors(p_stream uuid, p_limit int default 10) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.coins desc), '[]'::jsonb) from (
    select g.sender_id as user_id, sum(g.coins) as coins, pr.full_name as name, pr.avatar_path
    from public.live_gifts g left join public.profiles pr on pr.id = g.sender_id
    where g.stream_id = p_stream and g.status <> 'reversed'
    group by g.sender_id, pr.full_name, pr.avatar_path order by sum(g.coins) desc limit least(greatest(coalesce(p_limit, 10), 1), 100)) x;
$$;

create or replace function public.live_open(p_stream uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.live_streams; v_uid uuid := auth.uid();
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then return null; end if;
  return private.live_card(s) || jsonb_build_object(
    'description', s.description, 'moderation', s.moderation, 'comments', s.comments, 'gifts_coins', s.gifts_coins,
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'price_min', p.price_min, 'price_max', p.price_max,
        'currency', p.currency, 'unit', p.unit, 'moq', p.moq, 'stock', p.stock, 'pinned', lp.pinned, 'featured', lp.featured, 'position', lp.position,
        'image', (select m.path from public.product_media m where m.product_id = p.id and coalesce(m.kind, 'image') <> 'video' order by m.sort limit 1),
        'old_price_min', (select min(private.buyer_price((t->>'seller')::numeric, p.store_id, p.id, p.currency)) from public.product_promotions pp,
              jsonb_array_elements(coalesce(pp.original->'tiers', '[]'::jsonb)) t where pp.product_id = p.id and pp.status = 'active'),
        'promo_pct', (select pp.pct from public.product_promotions pp where pp.product_id = p.id and pp.status = 'active')) order by lp.featured desc, lp.pinned desc, lp.position)
      from public.live_products lp join public.products p on p.id = lp.product_id where lp.stream_id = s.id and p.status = 'published' and p.deleted_at is null), '[]'::jsonb),
    'top_donors', public.live_top_donors(s.id, 3),
    'following', v_uid is not null and exists (select 1 from public.store_follows f where f.store_id = s.store_id and f.user_id = v_uid),
    'blocked', v_uid is not null and exists (select 1 from public.live_blocks b where b.store_id = s.store_id and b.user_id = v_uid),
    'is_host', private.is_store_member(s.store_id),
    'muted', coalesce((select jsonb_agg(m.muted_id) from public.live_mutes m where m.user_id = v_uid), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(row_to_json(m)::jsonb order by m.id) from (
        select id, user_id, author, avatar_path, kind, body, data, created_at from public.live_messages
         where stream_id = s.id and not hidden and kind in ('comment', 'gift', 'follow', 'product', 'system') order by id desc limit 40) m), '[]'::jsonb));
end $$;

-- Présence d'un spectateur (toutes les 20 secondes) : spectateurs en ce moment, uniques, vues et pic
create or replace function public.live_heartbeat(p_stream uuid, p_device text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v_viewer text := coalesce(auth.uid()::text, 'd:' || left(coalesce(p_device, ''), 64)); v_new boolean; v_now int;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then return null; end if;
  if s.status not in ('live', 'paused') or v_viewer = 'd:' or private.is_store_member(s.store_id) then
    return jsonb_build_object('status', s.status, 'viewers_now', s.viewers_now, 'likes', s.likes);
  end if;
  insert into private.live_viewers (stream_id, viewer, user_id) values (s.id, v_viewer, auth.uid())
  on conflict (stream_id, viewer) do update set last_seen = now()
  returning (xmax = 0) into v_new;
  select count(*) into v_now from private.live_viewers where stream_id = s.id and last_seen > now() - interval '45 seconds';
  update public.live_streams set viewers_now = v_now, peak_viewers = greatest(peak_viewers, v_now),
    unique_viewers = unique_viewers + case when v_new then 1 else 0 end, views = views + case when v_new then 1 else 0 end
   where id = s.id;
  if v_new and auth.uid() is not null then
    insert into public.live_messages (stream_id, user_id, author, avatar_path, kind)
    select s.id, auth.uid(), pr.full_name, pr.avatar_path, 'join' from public.profiles pr where pr.id = auth.uid();
  end if;
  return jsonb_build_object('status', s.status, 'viewers_now', v_now, 'likes', s.likes);
end $$;

create or replace function public.live_comment(p_stream uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; cfg jsonb := private.live_cfg(); v_body text := trim(coalesce(p_body, '')); v_last timestamptz; v_lastbody text;
  v_wait int; w text; v_name text; v_avatar text; v_id bigint; v_masked text;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour commenter' using errcode = '42501'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if s.status not in ('live', 'paused') then raise exception 'Le live est terminé' using errcode = '22023'; end if;
  if v_body = '' then raise exception 'Écrivez un commentaire' using errcode = '22023'; end if;
  if char_length(v_body) > (cfg->>'comment_max_len')::int then raise exception 'Commentaire trop long (% caractères au plus)', cfg->>'comment_max_len' using errcode = '22023'; end if;
  if exists (select 1 from public.live_blocks b where b.store_id = s.store_id and b.user_id = auth.uid()) then
    raise exception 'La boutique ne vous permet plus de commenter ses lives' using errcode = '42501';
  end if;
  if coalesce((s.moderation->>'followers_only')::boolean, false) and not private.is_store_member(s.store_id)
     and not exists (select 1 from public.store_follows f where f.store_id = s.store_id and f.user_id = auth.uid()) then
    raise exception 'Seuls les abonnés de la boutique peuvent commenter : suivez-la pour participer' using errcode = '22023';
  end if;
  -- anti-spam : intervalle minimal (réglage et mode lent du live) et pas deux fois le même texte de suite
  v_wait := greatest((cfg->>'comment_interval_s')::int, coalesce((s.moderation->>'slow_s')::int, 0));
  select created_at, body into v_last, v_lastbody from public.live_messages where stream_id = s.id and user_id = auth.uid() and kind = 'comment' order by id desc limit 1;
  if not private.is_store_member(s.store_id) then
    if v_last is not null and v_last > now() - make_interval(secs => v_wait) then
      raise exception 'Patientez % secondes entre deux commentaires', v_wait using errcode = '22023';
    end if;
    if v_lastbody is not null and lower(v_lastbody) = lower(v_body) and v_last > now() - interval '2 minutes' then
      raise exception 'Vous venez d''envoyer ce commentaire' using errcode = '22023';
    end if;
    if (select count(*) from public.live_messages where user_id = auth.uid() and kind = 'comment' and created_at > now() - interval '1 minute') >= 12 then
      raise exception 'Trop de commentaires : patientez une minute' using errcode = '22023';
    end if;
  end if;
  -- mots interdits (réglage général et mots du live) : le commentaire n'est pas publié
  for w in select lower(x) from jsonb_array_elements_text(coalesce(cfg->'banned_words', '[]'::jsonb) || coalesce(s.moderation->'banned_words', '[]'::jsonb)) x loop
    if w <> '' and position(w in lower(v_body)) > 0 then
      raise exception 'Ce commentaire contient un mot refusé dans ce live' using errcode = '22023';
    end if;
  end loop;
  -- numéros et e-mails masqués, comme dans la messagerie (les échanges restent dans Elengi Mall)
  v_masked := regexp_replace(v_body, '(\+|00)\s?\d([-\s.]?\d){7,13}', '[numéro masqué]', 'g');
  v_masked := regexp_replace(v_masked, '0[-\s.]?[89]\d([-\s.]?\d){7}', '[numéro masqué]', 'g');
  v_masked := regexp_replace(v_masked, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[e-mail masqué]', 'g');
  v_masked := regexp_replace(v_masked, 'https?://\S+', '[lien retiré]', 'gi');
  if v_masked <> v_body then
    insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'live.comment_masked', 'live_streams', s.id::text, jsonb_build_object('original', v_body));
  end if;
  select full_name, avatar_path into v_name, v_avatar from public.profiles where id = auth.uid();
  insert into public.live_messages (stream_id, user_id, author, avatar_path, kind, body, data)
  values (s.id, auth.uid(), coalesce(v_name, 'Client'), v_avatar, 'comment', v_masked,
          jsonb_build_object('host', private.is_store_member(s.store_id))) returning id into v_id;
  update public.live_streams set comments = comments + 1 where id = s.id;
  return jsonb_build_object('id', v_id, 'body', v_masked);
end $$;

create or replace function public.live_like(p_stream uuid, p_count int default 1) returns bigint
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v_n int := least(greatest(coalesce(p_count, 1), 1), 30); v_likes bigint;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) or s.status not in ('live', 'paused') then return null; end if;
  update public.live_streams set likes = likes + v_n where id = s.id returning likes into v_likes;
  -- une bulle « like » au plus toutes les 3 secondes par personne (les autres sont comptés sans message)
  if auth.uid() is not null and not exists (select 1 from public.live_messages m where m.stream_id = s.id and m.user_id = auth.uid() and m.kind = 'like' and m.created_at > now() - interval '3 seconds') then
    insert into public.live_messages (stream_id, user_id, kind, data) values (s.id, auth.uid(), 'like', jsonb_build_object('n', v_n));
  end if;
  return v_likes;
end $$;

create or replace function public.live_follow(p_stream uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v_name text; v_avatar text;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour suivre la boutique' using errcode = '42501'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if exists (select 1 from public.store_follows where store_id = s.store_id and user_id = auth.uid()) then return true; end if;
  insert into public.store_follows (user_id, store_id) values (auth.uid(), s.store_id) on conflict do nothing;
  if s.status in ('live', 'paused') then
    update public.live_streams set new_followers = new_followers + 1 where id = s.id;
    select full_name, avatar_path into v_name, v_avatar from public.profiles where id = auth.uid();
    insert into public.live_messages (stream_id, user_id, author, avatar_path, kind) values (s.id, auth.uid(), coalesce(v_name, 'Client'), v_avatar, 'follow');
  end if;
  return true;
end $$;

create or replace function public.live_mute(p_user uuid, p_mute boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if p_mute then insert into public.live_mutes (user_id, muted_id) values (auth.uid(), p_user) on conflict do nothing;
  else delete from public.live_mutes where user_id = auth.uid() and muted_id = p_user; end if;
end $$;

create or replace function public.live_report_stream(p_stream uuid, p_reason text, p_details text default null, p_message bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour signaler' using errcode = '42501'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if (select count(*) from public.live_reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de signalements : réessayez plus tard' using errcode = '22023';
  end if;
  insert into public.live_reports (stream_id, reporter_id, message_id, reason, details) values (s.id, auth.uid(), p_message, p_reason, left(p_details, 1000))
  on conflict (stream_id, reporter_id, message_id) do nothing;
  perform private.notify_permission('live.manage', 'live_report', 'Live signalé', s.title, jsonb_build_object('stream_id', s.id));
end $$;

-- Clic ou ajout au panier depuis un live (statistiques et attribution des commandes)
create or replace function public.live_track(p_stream uuid, p_product uuid, p_event text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_event = 'click' then
    update public.live_products set clicks = clicks + 1 where stream_id = p_stream and product_id = p_product;
  elsif p_event = 'cart' then
    update public.live_products set carts = carts + 1 where stream_id = p_stream and product_id = p_product;
    if auth.uid() is not null and found then
      insert into private.live_attribution (stream_id, user_id, product_id) values (p_stream, auth.uid(), p_product)
      on conflict (stream_id, user_id, product_id) do update set at = now();
    end if;
  end if;
end $$;

-- Une commande payée qui contient un produit ajouté au panier depuis un live (dans les 24 h) est comptée pour ce live
create or replace function private.live_attribute_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_stream uuid;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    select a.stream_id into v_stream from private.live_attribution a join public.order_items i on i.product_id = a.product_id and i.order_id = new.id
     join public.live_streams s on s.id = a.stream_id and s.store_id = new.store_id
     where a.user_id = new.buyer_id and a.at > coalesce(new.created_at, now()) - interval '24 hours' order by a.at desc limit 1;
    if v_stream is not null then
      insert into public.live_orders (stream_id, order_id, store_id, amount, currency) values (v_stream, new.id, new.store_id, new.total, new.currency)
      on conflict (order_id) do nothing;
      if found then
        update public.live_streams set orders = orders + 1,
          orders_amount = orders_amount || jsonb_build_object(new.currency, coalesce((orders_amount->>new.currency)::numeric, 0) + new.total)
         where id = v_stream;
      end if;
    end if;
  end if;
  return null;
end $$;
create trigger orders_live_attribution after update of status on public.orders for each row execute function private.live_attribute_order();

-- ============ 10. Pièces : achat, solde, historique ============
create or replace function public.coin_shop() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); w public.coin_wallets;
begin
  select * into w from public.coin_wallets where user_id = auth.uid();
  return jsonb_build_object(
    'coins_per_usd', (cfg->>'coins_per_usd')::numeric, 'cdf_per_usd', (cfg->>'cdf_per_usd')::numeric,
    'custom_min_coins', (cfg->>'custom_min_coins')::int, 'custom_max_coins', (cfg->>'custom_max_coins')::int,
    'wallet', jsonb_build_object('purchased', coalesce(w.purchased, 0), 'promo', coalesce(w.promo, 0), 'total', coalesce(w.purchased, 0) + coalesce(w.promo, 0)),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'coins', coins, 'price', price, 'currency', currency, 'label', label) order by sort, coins)
                       from public.coin_packs where active), '[]'::jsonb),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'key', key, 'name', name, 'description', description, 'category', category,
                         'coins', coins, 'icon', icon, 'animation', animation, 'usd', private.coins_usd(coins, cfg)) order by sort, coins)
                       from public.live_gift_catalog where active), '[]'::jsonb),
    'open_orders', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'coins', coins, 'amount', amount, 'currency', currency, 'created_at', created_at) order by created_at desc)
                       from public.coin_orders where user_id = auth.uid() and status = 'open' and created_at > now() - interval '7 days'), '[]'::jsonb),
    'bank', (select value from public.platform_settings where key = 'bank_transfer_details'),
    'methods', coalesce((select value from public.platform_settings where key = 'accepted_payment_methods'), '[]'::jsonb));
end $$;

-- Commande de pièces (pack ou montant personnalisé). Payée ensuite en ligne (serveur de paiement) ou par virement constaté.
create or replace function public.coin_order_create(p_pack uuid default null, p_custom_coins int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); k public.coin_packs; v_coins int; v_amount numeric; v_id uuid; v_number text;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour acheter des pièces' using errcode = '42501'; end if;
  if p_pack is not null then
    select * into k from public.coin_packs where id = p_pack and active;
    if not found then raise exception 'Pack introuvable' using errcode = '22023'; end if;
    v_coins := k.coins; v_amount := k.price;
  else
    v_coins := coalesce(p_custom_coins, 0);
    if v_coins < (cfg->>'custom_min_coins')::int or v_coins > (cfg->>'custom_max_coins')::int then
      raise exception 'Choisissez entre % et % pièces', cfg->>'custom_min_coins', cfg->>'custom_max_coins' using errcode = '22023';
    end if;
    v_amount := ceil(v_coins / (cfg->>'coins_per_usd')::numeric * 100) / 100;
  end if;
  if (select count(*) from public.coin_orders where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de commandes de pièces : réessayez dans une heure' using errcode = '22023';
  end if;
  -- une seule commande ouverte du même montant à la fois
  update public.coin_orders set status = 'cancelled' where user_id = auth.uid() and status = 'open' and coins = v_coins and amount = v_amount;
  v_number := 'COIN-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('private.seq_coin_order')::text, 5, '0');
  insert into public.coin_orders (number, user_id, pack_id, coins, amount, currency) values (v_number, auth.uid(), p_pack, v_coins, v_amount, 'USD') returning id into v_id;
  return jsonb_build_object('id', v_id, 'number', v_number, 'coins', v_coins, 'amount', v_amount, 'currency', 'USD',
    'bank', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

create or replace function public.coin_order_cancel(p_order uuid) returns void
language sql security definer set search_path = '' as $$
  update public.coin_orders set status = 'cancelled' where id = p_order and user_id = auth.uid() and status = 'open';
$$;

-- Crédit des pièces d'une commande payée (appelé seulement par les deux fonctions de confirmation)
create or replace function private.coin_order_paid(p_order uuid, p_method text, p_provider text, p_ref text, p_amount numeric, p_currency text, p_by uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare o public.coin_orders; cfg jsonb := private.live_cfg(); v_liab numeric; v_diff numeric;
begin
  select * into o from public.coin_orders where id = p_order for update;
  if not found then raise exception 'Commande de pièces inconnue' using errcode = '22023'; end if;
  if o.status = 'paid' then return 0; end if;
  if o.status <> 'open' then return -1; end if;
  if p_amount is distinct from o.amount or upper(coalesce(p_currency, '')) <> o.currency then
    raise exception 'Montant reçu (% %) différent du montant attendu (% %)', p_amount, p_currency, o.amount, o.currency using errcode = '22023';
  end if;
  if p_ref is null or trim(p_ref) = '' then raise exception 'Référence du paiement obligatoire' using errcode = '22023'; end if;
  if exists (select 1 from public.coin_orders where provider_ref = trim(p_ref)) or exists (select 1 from public.payments where provider_ref = trim(p_ref)) then
    raise exception 'Cette référence de paiement a déjà été utilisée' using errcode = '23505';
  end if;
  update public.coin_orders set status = 'paid', method = p_method, provider = p_provider, provider_ref = trim(p_ref), paid_at = now(), confirmed_by = p_by where id = o.id;
  perform private.coin_move(o.user_id, 'purchase', o.coins, 0, o.id, o.number);
  -- grand livre : encaissement, dette de pièces au taux de référence, écart en marge (pack plus cher) ou en remise (pack moins cher)
  v_liab := private.coins_usd(o.coins, cfg); v_diff := o.amount - v_liab;
  perform private.fin_post('coin_purchase', 'coins:' || o.id, 'USD', 'Pièces ' || o.number, null, null, jsonb_build_array(
    jsonb_build_object('account', private.fin_account('platform_cash', 'USD'), 'amount', o.amount),
    jsonb_build_object('account', private.fin_account('coins_liability', 'USD'), 'amount', -v_liab),
    jsonb_build_object('account', private.fin_account(case when v_diff >= 0 then 'live_revenue' else 'promo_expense' end, 'USD'), 'amount', -v_diff)),
    'coin_orders', o.id);
  perform private.notify(o.user_id, 'payment_confirmed',
    private.txt(o.user_id, o.coins || ' pièces E ajoutées', o.coins || ' E coins added', 'Bimbongo E ' || o.coins || ' ebakisami', 'Sarafu E ' || o.coins || ' zimeongezwa'),
    o.number, jsonb_build_object('coin_order_id', o.id));
  return 1;
end $$;

-- Virement ou mobile money constaté par la finance (référence et montant exact)
create or replace function public.confirm_coin_order(p_order uuid, p_method text, p_reference text, p_amount numeric) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.manage') then raise exception 'Réservé à la finance' using errcode = '42501'; end if;
  if p_method not in ('bank_transfer', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'mtn_momo', 'mobile_money', 'card') then
    raise exception 'Moyen de paiement inconnu' using errcode = '22023';
  end if;
  perform set_config('elengi.finance', 'on', true);
  return private.coin_order_paid(p_order, p_method, 'manual', p_reference, p_amount, 'USD', auth.uid());
end $$;

-- Paiement en ligne relu chez le prestataire (serveur de paiement uniquement)
create or replace function public.coins_confirm_online(p_order uuid, p_provider text, p_ref text, p_amount numeric, p_currency text, p_method text) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  return private.coin_order_paid(p_order, p_method, p_provider, p_provider || ':' || p_ref, p_amount, p_currency, null);
end $$;

-- Remboursement d'une commande de pièces, seulement si les pièces n'ont pas été dépensées
create or replace function public.coin_order_refund(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.coin_orders; w public.coin_wallets;
begin
  if not private.has_permission('payments.manage') then raise exception 'Réservé à la finance' using errcode = '42501'; end if;
  select * into o from public.coin_orders where id = p_order for update;
  if not found or o.status <> 'paid' then raise exception 'Seule une commande payée peut être remboursée' using errcode = '22023'; end if;
  select * into w from public.coin_wallets where user_id = o.user_id for update;
  if coalesce(w.purchased, 0) < o.coins then raise exception 'Les pièces de cette commande ont déjà été dépensées en cadeaux' using errcode = '22023'; end if;
  perform private.coin_move(o.user_id, 'refund', -o.coins, 0, o.id, coalesce(p_reason, 'Remboursement ' || o.number));
  update public.coin_orders set status = 'refunded', refunded_at = now() where id = o.id;
  perform private.fin_post('coin_refund', 'coins-refund:' || o.id, 'USD', 'Remboursement ' || o.number, null, null, jsonb_build_array(
    jsonb_build_object('account', private.fin_account('coins_liability', 'USD'), 'amount', private.coins_usd(o.coins)),
    jsonb_build_object('account', private.fin_account(case when o.amount - private.coins_usd(o.coins) >= 0 then 'live_revenue' else 'promo_expense' end, 'USD'), 'amount', o.amount - private.coins_usd(o.coins)),
    jsonb_build_object('account', private.fin_account('refunds_payable', 'USD'), 'amount', -o.amount)), 'coin_orders', o.id);
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'coins.refund', 'coin_orders', o.id::text, jsonb_build_object('reason', p_reason));
end $$;

-- Pièces offertes par Elengi Mall (promotion)
create or replace function public.admin_coin_grant(p_user uuid, p_coins int, p_memo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  if coalesce(p_coins, 0) = 0 or abs(p_coins) > 100000 then raise exception 'Nombre de pièces invalide' using errcode = '22023'; end if;
  if coalesce(trim(p_memo), '') = '' then raise exception 'Indiquez le motif' using errcode = '22023'; end if;
  perform private.coin_move(p_user, 'promo_grant', 0, p_coins, null, p_memo);
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'coins.promo_grant', 'coin_wallets', p_user::text, jsonb_build_object('coins', p_coins, 'memo', p_memo));
  if p_coins > 0 then
    perform private.notify(p_user, 'coins_gift', private.txt(p_user, 'Elengi Mall vous offre ' || p_coins || ' pièces E', 'Elengi Mall gives you ' || p_coins || ' E coins',
      'Elengi Mall epesi yo bimbongo E ' || p_coins, 'Elengi Mall inakupa sarafu E ' || p_coins), p_memo, '{}'::jsonb);
  end if;
end $$;

create or replace function public.coin_history(p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ledger', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'd_purchased', l.d_purchased, 'd_promo', l.d_promo, 'memo', l.memo, 'created_at', l.created_at,
        'gift', (select jsonb_build_object('icon', c.icon, 'name', c.name, 'qty', g.qty, 'store', st.name) from public.live_gifts g
                   join public.live_gift_catalog c on c.id = g.gift_id join public.stores st on st.id = g.store_id where g.id = l.ref_id)) order by l.id desc)
      from (select * from public.coin_ledger where user_id = auth.uid() order by id desc limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) l), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'coins', o.coins, 'amount', o.amount, 'currency', o.currency,
        'status', o.status, 'method', o.method, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc)
      from (select * from public.coin_orders where user_id = auth.uid() order by created_at desc limit 50) o), '[]'::jsonb));
$$;

-- ============ 11. Envoyer un cadeau ============
create or replace function public.live_send_gift(p_stream uuid, p_gift uuid, p_qty int, p_idem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; c public.live_gift_catalog; w public.coin_wallets; cfg jsonb := private.live_cfg();
  v_qty int := coalesce(p_qty, 1); v_coins bigint; v_promo bigint; v_paid bigint; v_value_paid numeric; v_value_promo numeric; v_value numeric;
  v_pct numeric; v_comm numeric; v_net numeric; v_id uuid; v_name text; v_avatar text; v_exist public.live_gifts;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour envoyer un cadeau' using errcode = '42501'; end if;
  if coalesce(char_length(p_idem), 0) < 8 then raise exception 'Identifiant d''envoi manquant' using errcode = '22023'; end if;
  select * into v_exist from public.live_gifts where idem_key = p_idem;
  if found then return jsonb_build_object('id', v_exist.id, 'duplicate', true); end if;
  if v_qty < 1 or v_qty > 99 then raise exception 'Quantité invalide' using errcode = '22023'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if s.status not in ('live', 'paused') then raise exception 'Le live est terminé' using errcode = '22023'; end if;
  if private.is_store_member(s.store_id) then raise exception 'Vous ne pouvez pas vous envoyer de cadeau' using errcode = '22023'; end if;
  if exists (select 1 from public.live_blocks b where b.store_id = s.store_id and b.user_id = auth.uid()) then
    raise exception 'La boutique ne vous permet plus d''interagir avec ses lives' using errcode = '42501';
  end if;
  select * into c from public.live_gift_catalog where id = p_gift and active;
  if not found then raise exception 'Cadeau indisponible' using errcode = '22023'; end if;
  v_coins := c.coins::bigint * v_qty;
  -- détection d'opérations suspectes : plus de 30 envois par minute ou plus de 20 000 pièces par heure
  if (select count(*) from public.live_gifts where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30
     or (select coalesce(sum(coins), 0) from public.live_gifts where sender_id = auth.uid() and created_at > now() - interval '1 hour') + v_coins > 20000 then
    perform private.notify_permission('live.manage', 'live_suspicious', 'Envois de cadeaux inhabituels', 'Compte ' || auth.uid()::text, jsonb_build_object('user_id', auth.uid(), 'stream_id', s.id));
    raise exception 'Trop d''envois en peu de temps : réessayez dans quelques minutes' using errcode = '22023';
  end if;
  select * into w from public.coin_wallets where user_id = auth.uid() for update;
  if coalesce(w.purchased, 0) + coalesce(w.promo, 0) < v_coins then
    raise exception 'Solde insuffisant : il vous faut % pièces E', v_coins using errcode = '22023', hint = 'coins';
  end if;
  -- les pièces offertes partent en premier
  v_promo := least(coalesce(w.promo, 0), v_coins); v_paid := v_coins - v_promo;
  v_value_paid := private.coins_usd(v_paid, cfg);
  v_value_promo := case when coalesce((cfg->>'promo_coins_earn')::boolean, true) then private.coins_usd(v_promo, cfg) else 0 end;
  v_value := v_value_paid + v_value_promo;
  v_pct := least(greatest(coalesce((cfg->>'gift_commission_pct')::numeric, 30), 0), 100);
  v_comm := round(v_value * v_pct / 100, 2); v_net := v_value - v_comm;
  insert into public.live_gifts (stream_id, store_id, sender_id, gift_id, qty, coins, coins_purchased, coins_promo, value_usd, commission_pct, commission_usd, net_usd,
    available_at, idem_key)
  values (s.id, s.store_id, auth.uid(), c.id, v_qty, v_coins, v_paid, v_promo, v_value, v_pct, v_comm, v_net,
    now() + make_interval(days => coalesce((cfg->>'hold_days')::int, 7)), p_idem)
  returning id into v_id;
  perform private.coin_move(auth.uid(), 'gift_sent', -v_paid, -v_promo, v_id, c.key || ' × ' || v_qty);
  if v_value > 0 then
    perform private.fin_post('live_gift', 'gift:' || v_id, 'USD', 'Cadeau Live ' || c.key || ' × ' || v_qty, null, s.store_id, jsonb_build_array(
      jsonb_build_object('account', private.fin_account('coins_liability', 'USD'), 'amount', v_value_paid),
      jsonb_build_object('account', private.fin_account('promo_expense', 'USD'), 'amount', v_value_promo),
      jsonb_build_object('account', private.fin_account('live_revenue', 'USD'), 'amount', -v_comm),
      jsonb_build_object('account', private.fin_account('seller_live_pending', 'USD', s.store_id), 'amount', -v_net)), 'live_gifts', v_id);
  end if;
  update public.live_streams set gifts_count = gifts_count + v_qty, gifts_coins = gifts_coins + v_coins, gifts_net_usd = gifts_net_usd + v_net where id = s.id;
  select full_name, avatar_path into v_name, v_avatar from public.profiles where id = auth.uid();
  insert into public.live_messages (stream_id, user_id, author, avatar_path, kind, body, data)
  values (s.id, auth.uid(), coalesce(v_name, 'Client'), v_avatar, 'gift', c.icon,
          jsonb_build_object('gift_key', c.key, 'name', c.name, 'icon', c.icon, 'animation', c.animation, 'qty', v_qty, 'coins', v_coins));
  select * into w from public.coin_wallets where user_id = auth.uid();
  return jsonb_build_object('id', v_id, 'coins', v_coins, 'wallet', jsonb_build_object('purchased', w.purchased, 'promo', w.promo, 'total', w.purchased + w.promo));
end $$;

-- ============ 12. Gains du vendeur et retraits ============
create or replace function public.live_earnings(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); v_pending numeric; v_available numeric; v_open numeric;
begin
  if not private.is_store_member(p_store) then raise exception 'Réservé à la boutique' using errcode = '42501'; end if;
  select coalesce(sum(net_usd) filter (where status = 'pending'), 0), coalesce(sum(net_usd) filter (where status = 'available'), 0)
    into v_pending, v_available from public.live_gifts where store_id = p_store;
  select coalesce(sum(amount), 0) into v_open from public.live_withdrawals where store_id = p_store and status in ('requested', 'approved', 'paid');
  return jsonb_build_object(
    'today', (select coalesce(sum(net_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed' and created_at >= date_trunc('day', now())),
    'week', (select coalesce(sum(net_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed' and created_at >= date_trunc('week', now())),
    'month', (select coalesce(sum(net_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed' and created_at >= date_trunc('month', now())),
    'total', (select coalesce(sum(net_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed'),
    'coins', (select coalesce(sum(coins), 0) from public.live_gifts where store_id = p_store and status <> 'reversed'),
    'gross_usd', (select coalesce(sum(value_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed'),
    'commission_usd', (select coalesce(sum(commission_usd), 0) from public.live_gifts where store_id = p_store and status <> 'reversed'),
    'commission_pct', (cfg->>'gift_commission_pct')::numeric, 'hold_days', (cfg->>'hold_days')::int,
    'pending', v_pending,
    'available', greatest(v_available - v_open, 0),
    'min_withdrawal', (cfg->>'min_withdrawal_usd')::numeric,
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status, 'reason', w.reason, 'reference', w.reference,
          'created_at', w.created_at, 'paid_at', w.paid_at, 'account', (select jsonb_build_object('kind', a.kind, 'holder', a.holder, 'operator', a.operator,
            'last4', right(coalesce(a.account_number, a.phone), 4)) from public.payout_accounts a where a.id = w.payout_account_id)) order by w.created_at desc)
        from public.live_withdrawals w where w.store_id = p_store), '[]'::jsonb),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'holder', a.holder, 'operator', a.operator, 'bank_name', a.bank_name,
          'last4', right(coalesce(a.account_number, a.phone), 4), 'ready', a.active_from <= now(), 'active_from', a.active_from))
        from public.payout_accounts a where a.store_id = p_store and a.status = 'active'), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'coins', g.coins, 'qty', g.qty, 'icon', c.icon, 'name', c.name, 'net_usd', g.net_usd,
          'status', g.status, 'available_at', g.available_at, 'created_at', g.created_at, 'sender', pr.full_name) order by g.created_at desc)
        from (select * from public.live_gifts where store_id = p_store order by created_at desc limit 30) g
        join public.live_gift_catalog c on c.id = g.gift_id left join public.profiles pr on pr.id = g.sender_id), '[]'::jsonb));
end $$;

create or replace function public.live_withdraw_request(p_store uuid, p_amount numeric, p_account uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); a public.payout_accounts; v_avail numeric; v_id uuid; v_amt numeric := round(coalesce(p_amount, 0), 2);
begin
  if not private.is_store_owner(p_store) then raise exception 'Seul le propriétaire de la boutique peut demander un retrait' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('live-withdraw:' || p_store::text));
  if exists (select 1 from public.live_withdrawals where store_id = p_store and status in ('requested', 'approved')) then
    raise exception 'Un retrait est déjà en cours de traitement' using errcode = '22023';
  end if;
  select * into a from public.payout_accounts where id = p_account and store_id = p_store and status = 'active';
  if not found then raise exception 'Compte de versement introuvable' using errcode = '22023'; end if;
  if a.active_from > now() then raise exception 'Ce compte de versement sera utilisable à partir du %', to_char(a.active_from, 'DD/MM/YYYY HH24:MI') using errcode = '22023'; end if;
  if v_amt < (cfg->>'min_withdrawal_usd')::numeric then raise exception 'Le retrait minimum est de % USD', cfg->>'min_withdrawal_usd' using errcode = '22023'; end if;
  select coalesce(sum(net_usd), 0) - coalesce((select sum(amount) from public.live_withdrawals where store_id = p_store and status = 'paid'), 0)
    into v_avail from public.live_gifts where store_id = p_store and status = 'available';
  if v_amt > v_avail then raise exception 'Montant supérieur à vos gains disponibles (% USD)', v_avail using errcode = '22023'; end if;
  insert into public.live_withdrawals (store_id, amount, payout_account_id, requested_by) values (p_store, v_amt, a.id, auth.uid()) returning id into v_id;
  perform private.notify_finance('live_withdrawal', 'Retrait Elengi Live à valider', v_amt || ' USD', jsonb_build_object('withdrawal_id', v_id));
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.live_withdraw_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.live_withdrawals set status = 'cancelled' where id = p_id and status = 'requested' and private.is_store_owner(store_id);
end $$;

-- Validation par la finance : approuver ou refuser (avec motif), puis payer avec une référence unique
create or replace function public.admin_live_withdrawal(p_id uuid, p_action text, p_reason text default null, p_reference text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.live_withdrawals; v_avail numeric;
begin
  if not private.has_permission('payments.manage') then raise exception 'Réservé à la finance' using errcode = '42501'; end if;
  select * into w from public.live_withdrawals where id = p_id for update;
  if not found then raise exception 'Retrait introuvable' using errcode = '22023'; end if;
  if p_action = 'approve' and w.status = 'requested' then
    if w.requested_by = auth.uid() then raise exception 'Vous ne pouvez pas valider votre propre demande' using errcode = '42501'; end if;
    update public.live_withdrawals set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = w.id;
  elsif p_action = 'reject' and w.status in ('requested', 'approved') then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif du refus' using errcode = '22023'; end if;
    update public.live_withdrawals set status = 'rejected', reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now() where id = w.id;
    perform private.notify_store(w.store_id, 'live_withdrawal_rejected', 'Retrait Elengi Live refusé', trim(p_reason), jsonb_build_object('withdrawal_id', w.id));
  elsif p_action = 'paid' and w.status = 'approved' then
    if coalesce(trim(p_reference), '') = '' then raise exception 'Référence du versement obligatoire' using errcode = '22023'; end if;
    select coalesce(sum(net_usd), 0) - coalesce((select sum(amount) from public.live_withdrawals where store_id = w.store_id and status = 'paid'), 0)
      into v_avail from public.live_gifts where store_id = w.store_id and status = 'available';
    if w.amount > v_avail then raise exception 'Gains disponibles insuffisants (% USD)', v_avail using errcode = '22023'; end if;
    update public.live_withdrawals set status = 'paid', reference = trim(p_reference), paid_by = auth.uid(), paid_at = now() where id = w.id;
    perform private.fin_post('live_withdrawal', 'live-withdrawal:' || w.id, 'USD', 'Retrait Elengi Live', null, w.store_id, jsonb_build_array(
      jsonb_build_object('account', private.fin_account('seller_live_available', 'USD', w.store_id), 'amount', w.amount),
      jsonb_build_object('account', private.fin_account('platform_cash', 'USD'), 'amount', -w.amount)), 'live_withdrawals', w.id);
    perform private.notify_store(w.store_id, 'live_withdrawal_paid', 'Retrait Elengi Live versé', w.amount || ' USD · ' || trim(p_reference), jsonb_build_object('withdrawal_id', w.id));
  else
    raise exception 'Action impossible pour ce retrait' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'live.withdrawal_' || p_action, 'live_withdrawals', w.id::text,
    jsonb_build_object('reason', p_reason, 'reference', p_reference));
end $$;

-- ============ 13. Studio : tableau de bord et rapports ============
create or replace function public.live_report(p_stream uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not (private.is_store_member(s.store_id) or private.has_permission('live.manage')) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  return jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'started_at', s.started_at, 'ended_at', s.ended_at,
    'duration_s', case when s.started_at is not null then extract(epoch from coalesce(s.ended_at, now()) - s.started_at)::int end,
    'unique_viewers', s.unique_viewers, 'views', s.views, 'peak_viewers', s.peak_viewers, 'likes', s.likes, 'comments', s.comments,
    'new_followers', s.new_followers, 'gifts_count', s.gifts_count, 'gifts_coins', s.gifts_coins, 'gifts_net_usd', s.gifts_net_usd,
    'orders', s.orders, 'orders_amount', s.orders_amount,
    'top_clicked', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'clicks', lp.clicks, 'carts', lp.carts) order by lp.clicks desc)
        from (select * from public.live_products where stream_id = s.id and clicks > 0 order by clicks desc limit 5) lp join public.products p on p.id = lp.product_id), '[]'::jsonb),
    'top_sold', coalesce((select jsonb_agg(x order by x.qty desc) from (
        select i.product_id as id, p.title, sum(i.quantity) as qty from public.live_orders lo join public.order_items i on i.order_id = lo.order_id
          join public.products p on p.id = i.product_id where lo.stream_id = s.id group by i.product_id, p.title order by sum(i.quantity) desc limit 5) x), '[]'::jsonb),
    'top_donors', public.live_top_donors(s.id, 5));
end $$;

create or replace function public.live_studio(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_conv numeric;
begin
  if not private.is_store_member(p_store) then raise exception 'Réservé à la boutique' using errcode = '42501'; end if;
  select case when sum(unique_viewers) > 0 then round(sum(orders)::numeric / sum(unique_viewers) * 100, 1) end into v_conv
    from public.live_streams where store_id = p_store and started_at is not null;
  return jsonb_build_object(
    'totals', (select jsonb_build_object('lives', count(*) filter (where started_at is not null), 'viewers', coalesce(sum(unique_viewers), 0),
        'followers', coalesce(sum(new_followers), 0), 'likes', coalesce(sum(likes), 0), 'comments', coalesce(sum(comments), 0),
        'gifts', coalesce(sum(gifts_count), 0), 'gifts_coins', coalesce(sum(gifts_coins), 0), 'revenue_usd', coalesce(sum(gifts_net_usd), 0),
        'orders', coalesce(sum(orders), 0), 'conversion_pct', v_conv) from public.live_streams where store_id = p_store),
    'current', (select private.live_card(s) || jsonb_build_object('host_seen_at', s.host_seen_at) from public.live_streams s
                 where s.store_id = p_store and s.status in ('draft', 'scheduled', 'live', 'paused') order by (s.status in ('live', 'paused')) desc, s.created_at desc limit 1),
    'upcoming', coalesce((select jsonb_agg(private.live_card(s) order by s.scheduled_at) from public.live_streams s where s.store_id = p_store and s.status = 'scheduled'), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'started_at', s.started_at, 'ended_at', s.ended_at,
        'unique_viewers', s.unique_viewers, 'likes', s.likes, 'gifts_net_usd', s.gifts_net_usd, 'orders', s.orders, 'cover_path', s.cover_path) order by s.created_at desc)
        from (select * from public.live_streams where store_id = p_store and status in ('ended', 'cancelled', 'banned') order by created_at desc limit 50) s), '[]'::jsonb),
    'ban', (select jsonb_build_object('reason', b.reason, 'until', b.until) from public.live_store_bans b where b.store_id = p_store and (b.until is null or b.until > now())),
    'enabled', coalesce((private.live_cfg()->>'enabled')::boolean, true));
end $$;

-- Détails du live pour le studio (avec l'accès encodeur s'il existe)
create or replace function public.live_host_view(p_stream uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.live_streams; i private.live_ingress;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  select * into i from private.live_ingress where stream_id = s.id;
  return public.live_open(s.id) || jsonb_build_object('host_seen_at', s.host_seen_at, 'store_id', s.store_id, 'scheduled_at', s.scheduled_at, 'sponsored_request', s.sponsored,
    'ingress', case when i.stream_id is not null then jsonb_build_object('input', i.input, 'url', i.url, 'stream_key', i.stream_key) end,
    'blocked_users', coalesce((select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', pr.full_name)) from public.live_blocks b
       left join public.profiles pr on pr.id = b.user_id where b.store_id = s.store_id), '[]'::jsonb));
end $$;

-- Utilisé par la fonction live-token (jeton LiveKit) : le droit de publier ou de regarder
create or replace function public.live_token_check(p_stream uuid, p_role text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p_role = 'host' then
    perform private.live_store_can(s.store_id);
    if s.status not in ('draft', 'scheduled', 'live', 'paused') then return jsonb_build_object('ok', false, 'error', 'ended'); end if;
    return jsonb_build_object('ok', true, 'room', s.id, 'store_id', s.store_id,
      'name', (select coalesce(st.name, 'Elengi') from public.stores st where st.id = s.store_id));
  end if;
  if not private.live_visible(s) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.status not in ('live', 'paused') then return jsonb_build_object('ok', false, 'error', case when s.status = 'scheduled' then 'not_started' else 'ended' end); end if;
  return jsonb_build_object('ok', true, 'room', s.id);
end $$;

-- Enregistrement de l'accès encodeur (appelé par la fonction live-token avec la clé serveur)
create or replace function public.live_ingress_save(p_stream uuid, p_ingress text, p_input text, p_url text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur' using errcode = '42501'; end if;
  if p_ingress is null then delete from private.live_ingress where stream_id = p_stream; return; end if;
  insert into private.live_ingress (stream_id, ingress_id, input, url, stream_key) values (p_stream, p_ingress, p_input, p_url, p_key)
  on conflict (stream_id) do update set ingress_id = excluded.ingress_id, input = excluded.input, url = excluded.url, stream_key = excluded.stream_key, created_at = now();
  update public.live_streams set source = 'encoder' where id = p_stream;
end $$;

create or replace function public.live_ingress_get(p_stream uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when coalesce(auth.role(), '') = 'service_role' then
    (select jsonb_build_object('ingress_id', ingress_id, 'input', input) from private.live_ingress where stream_id = p_stream) end;
$$;

create or replace function public.live_recording_save(p_stream uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur' using errcode = '42501'; end if;
  update public.live_streams set recording_path = p_path where id = p_stream;
end $$;

-- ============ 14. Console : Elengi Live Administration ============
create or replace function public.admin_live_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  return jsonb_build_object(
    'live_now', (select count(*) from public.live_streams where status in ('live', 'paused')),
    'viewers_now', (select coalesce(sum(viewers_now), 0) from public.live_streams where status in ('live', 'paused')),
    'sellers_live', (select count(distinct store_id) from public.live_streams where status in ('live', 'paused')),
    'scheduled', (select count(*) from public.live_streams where status = 'scheduled'),
    'gifts_today', (select coalesce(sum(qty), 0) from public.live_gifts where created_at >= date_trunc('day', now()) and status <> 'reversed'),
    'gifts_value_today', (select coalesce(sum(value_usd), 0) from public.live_gifts where created_at >= date_trunc('day', now()) and status <> 'reversed'),
    'gifts_value_30d', (select coalesce(sum(value_usd), 0) from public.live_gifts where created_at > now() - interval '30 days' and status <> 'reversed'),
    'commission_30d', (select coalesce(sum(commission_usd), 0) from public.live_gifts where created_at > now() - interval '30 days' and status <> 'reversed'),
    'coins_sold_30d', (select coalesce(sum(coins), 0) from public.coin_orders where status = 'paid' and paid_at > now() - interval '30 days'),
    'coins_revenue_30d', (select coalesce(sum(amount), 0) from public.coin_orders where status = 'paid' and paid_at > now() - interval '30 days'),
    'coins_outstanding', (select coalesce(sum(purchased), 0) from public.coin_wallets), 'promo_outstanding', (select coalesce(sum(promo), 0) from public.coin_wallets),
    'orders_30d', (select count(*) from public.live_orders where created_at > now() - interval '30 days'),
    'reports_open', (select count(*) from public.live_reports where status = 'open'),
    'withdrawals_open', (select count(*) from public.live_withdrawals where status in ('requested', 'approved')),
    'coin_orders_open', (select count(*) from public.coin_orders where status = 'open' and created_at > now() - interval '7 days'),
    'lives_30d', (select count(*) from public.live_streams where started_at > now() - interval '30 days'),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d::date, 'lives', (select count(*) from public.live_streams s where s.started_at::date = d::date),
        'gifts_usd', (select coalesce(sum(value_usd), 0) from public.live_gifts g where g.created_at::date = d::date and g.status <> 'reversed')) order by d)
      from generate_series(current_date - 13, current_date, interval '1 day') d), '[]'::jsonb));
end $$;

-- p_status : live (en cours), scheduled, ended (historique), all
create or replace function public.admin_live_list(p_status text default 'live', p_search text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(private.live_card(s) || jsonb_build_object('unique_viewers', s.unique_viewers, 'peak_viewers', s.peak_viewers,
      'gifts_coins', s.gifts_coins, 'gifts_net_usd', s.gifts_net_usd, 'orders', s.orders, 'comments', s.comments, 'end_reason', s.end_reason,
      'reports', (select count(*) from public.live_reports r where r.stream_id = s.id and r.status = 'open')) order by coalesce(s.started_at, s.scheduled_at, s.created_at) desc)
    from (select s.* from public.live_streams s join public.stores st on st.id = s.store_id
      where (case coalesce(p_status, 'all') when 'live' then s.status in ('live', 'paused') when 'scheduled' then s.status = 'scheduled'
              when 'ended' then s.status in ('ended', 'cancelled', 'banned') else s.status <> 'draft' end)
        and (coalesce(trim(p_search), '') = '' or s.title ilike '%' || p_search || '%' or st.name ilike '%' || p_search || '%')
      order by coalesce(s.started_at, s.scheduled_at, s.created_at) desc limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) s), '[]'::jsonb);
end $$;

-- p_action : end (arrêter le live), ban (suspendre la boutique), unban
create or replace function public.admin_live_action(p_stream uuid, p_action text, p_reason text, p_days int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if coalesce(trim(p_reason), '') = '' and p_action <> 'unban' then raise exception 'Indiquez le motif' using errcode = '22023'; end if;
  if p_action in ('end', 'ban') then
    perform private.live_close(s.id, 'banned', 'moderation: ' || trim(p_reason));
    perform private.notify_store(s.store_id, 'live_stopped', 'Votre live a été arrêté par Elengi Mall', trim(p_reason), jsonb_build_object('stream_id', s.id));
  end if;
  if p_action = 'ban' then
    insert into public.live_store_bans (store_id, until, reason, created_by) values (s.store_id, case when p_days > 0 then now() + make_interval(days => p_days) end, trim(p_reason), auth.uid())
    on conflict (store_id) do update set until = excluded.until, reason = excluded.reason, created_by = excluded.created_by, created_at = now();
  elsif p_action = 'unban' then
    delete from public.live_store_bans where store_id = s.store_id;
  elsif p_action <> 'end' then raise exception 'Action inconnue' using errcode = '22023'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'live.' || p_action, 'live_streams', s.id::text, jsonb_build_object('reason', p_reason, 'days', p_days));
end $$;

create or replace function public.admin_live_reports(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'action', r.action, 'note', r.note,
      'created_at', r.created_at, 'handled_at', r.handled_at, 'reporter', pr.full_name,
      'message', (select jsonb_build_object('id', m.id, 'body', m.body, 'author', m.author, 'user_id', m.user_id, 'hidden', m.hidden) from public.live_messages m where m.id = r.message_id),
      'stream', jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'store_id', s.store_id, 'store', st.name)) order by r.created_at desc)
    from public.live_reports r join public.live_streams s on s.id = r.stream_id join public.stores st on st.id = s.store_id left join public.profiles pr on pr.id = r.reporter_id
    where coalesce(p_status, 'all') = 'all' or r.status = p_status), '[]'::jsonb);
end $$;

-- p_action : dismiss, hide_message, end_live, ban_store
create or replace function public.admin_live_report_handle(p_report uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.live_reports;
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  select * into r from public.live_reports where id = p_report for update;
  if not found then raise exception 'Signalement introuvable' using errcode = '22023'; end if;
  if p_action = 'hide_message' and r.message_id is not null then
    update public.live_messages set hidden = true where id = r.message_id;
  elsif p_action = 'end_live' then
    perform public.admin_live_action(r.stream_id, 'end', coalesce(p_note, 'Signalement : ' || r.reason));
  elsif p_action = 'ban_store' then
    perform public.admin_live_action(r.stream_id, 'ban', coalesce(p_note, 'Signalement : ' || r.reason));
  elsif p_action <> 'dismiss' then raise exception 'Action inconnue' using errcode = '22023'; end if;
  update public.live_reports set status = case when p_action = 'dismiss' then 'dismissed' else 'actioned' end, action = p_action, note = p_note,
    handled_by = auth.uid(), handled_at = now() where id = r.id;
  -- les autres signalements du même live ou du même message, encore ouverts, sont clos de la même façon
  if p_action in ('end_live', 'ban_store') then
    update public.live_reports set status = 'actioned', action = p_action, handled_by = auth.uid(), handled_at = now() where stream_id = r.stream_id and status = 'open';
  end if;
end $$;

-- p_kind : coins (achats de pièces), gifts (cadeaux), withdrawals (retraits)
create or replace function public.admin_live_transactions(p_kind text default 'gifts', p_status text default null, p_search text default null, p_limit int default 100, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_lim int := least(greatest(coalesce(p_limit, 100), 1), 300); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  if not (private.has_permission('live.manage') or private.has_permission('payments.read')) then raise exception 'Accès réservé' using errcode = '42501'; end if;
  if p_kind = 'coins' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'coins', o.coins, 'amount', o.amount, 'currency', o.currency, 'status', o.status,
        'method', o.method, 'provider', o.provider, 'provider_ref', o.provider_ref, 'created_at', o.created_at, 'paid_at', o.paid_at,
        'user', jsonb_build_object('id', o.user_id, 'name', pr.full_name)) order by o.created_at desc)
      from (select * from public.coin_orders o where (p_status is null or o.status = p_status) and (coalesce(p_search, '') = '' or o.number ilike '%' || p_search || '%')
            order by o.created_at desc limit v_lim offset v_off) o left join public.profiles pr on pr.id = o.user_id), '[]'::jsonb);
  elsif p_kind = 'withdrawals' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status, 'reason', w.reason, 'reference', w.reference,
        'created_at', w.created_at, 'reviewed_at', w.reviewed_at, 'paid_at', w.paid_at, 'store', jsonb_build_object('id', st.id, 'name', st.name),
        'available', (select coalesce(sum(g.net_usd), 0) from public.live_gifts g where g.store_id = w.store_id and g.status = 'available')
                     - (select coalesce(sum(x.amount), 0) from public.live_withdrawals x where x.store_id = w.store_id and x.status = 'paid'),
        'account', (select jsonb_build_object('kind', a.kind, 'holder', a.holder, 'bank_name', a.bank_name, 'account_number', a.account_number, 'swift', a.swift,
           'operator', a.operator, 'phone', a.phone, 'active_from', a.active_from) from public.payout_accounts a where a.id = w.payout_account_id)) order by w.created_at desc)
      from (select * from public.live_withdrawals w where (p_status is null or w.status = p_status) order by w.created_at desc limit v_lim offset v_off) w
      join public.stores st on st.id = w.store_id), '[]'::jsonb);
  else
    return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'coins', g.coins, 'qty', g.qty, 'coins_purchased', g.coins_purchased, 'coins_promo', g.coins_promo,
        'value_usd', g.value_usd, 'commission_usd', g.commission_usd, 'net_usd', g.net_usd, 'status', g.status, 'available_at', g.available_at, 'created_at', g.created_at,
        'gift', jsonb_build_object('icon', c.icon, 'name', c.name), 'sender', pr.full_name, 'store', st.name, 'stream', jsonb_build_object('id', s.id, 'title', s.title)) order by g.created_at desc)
      from (select * from public.live_gifts g where (p_status is null or g.status = p_status) order by g.created_at desc limit v_lim offset v_off) g
      join public.live_gift_catalog c on c.id = g.gift_id join public.stores st on st.id = g.store_id join public.live_streams s on s.id = g.stream_id
      left join public.profiles pr on pr.id = g.sender_id), '[]'::jsonb);
  end if;
end $$;

create or replace function public.admin_live_commissions(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('live.manage') or private.has_permission('payments.read')) then raise exception 'Accès réservé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'gross_usd', (select coalesce(sum(value_usd), 0) from public.live_gifts where status <> 'reversed' and created_at > now() - make_interval(days => p_days)),
    'commission_usd', (select coalesce(sum(commission_usd), 0) from public.live_gifts where status <> 'reversed' and created_at > now() - make_interval(days => p_days)),
    'net_usd', (select coalesce(sum(net_usd), 0) from public.live_gifts where status <> 'reversed' and created_at > now() - make_interval(days => p_days)),
    'promo_coins_spent', (select coalesce(sum(coins_promo), 0) from public.live_gifts where created_at > now() - make_interval(days => p_days)),
    'by_store', coalesce((select jsonb_agg(x order by x.gross desc) from (
        select st.id, st.name, sum(g.value_usd) as gross, sum(g.commission_usd) as commission, sum(g.net_usd) as net, count(*) as gifts
        from public.live_gifts g join public.stores st on st.id = g.store_id where g.status <> 'reversed' and g.created_at > now() - make_interval(days => p_days)
        group by st.id, st.name order by sum(g.value_usd) desc limit 50) x), '[]'::jsonb),
    'ledger', coalesce((select jsonb_object_agg(a.kind, -coalesce((select sum(e.amount) from public.fin_entries e where e.account_id = a.id), 0))
        from public.fin_accounts a where a.kind in ('coins_liability', 'live_revenue', 'promo_expense') and a.currency = 'USD'), '{}'::jsonb));
end $$;

create or replace function public.live_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur jsonb := private.live_cfg(); v jsonb;
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  v := cur || jsonb_strip_nulls(jsonb_build_object(
    'enabled', (p->>'enabled')::boolean,
    'coins_per_usd', (p->>'coins_per_usd')::numeric, 'cdf_per_usd', (p->>'cdf_per_usd')::numeric,
    'gift_commission_pct', (p->>'gift_commission_pct')::numeric, 'promo_coins_earn', (p->>'promo_coins_earn')::boolean,
    'hold_days', (p->>'hold_days')::int, 'min_withdrawal_usd', (p->>'min_withdrawal_usd')::numeric,
    'require_verified_store', (p->>'require_verified_store')::boolean, 'comment_max_len', (p->>'comment_max_len')::int,
    'comment_interval_s', (p->>'comment_interval_s')::int, 'max_hours', (p->>'max_hours')::int,
    'custom_min_coins', (p->>'custom_min_coins')::int, 'custom_max_coins', (p->>'custom_max_coins')::int,
    'banned_words', case when jsonb_typeof(p->'banned_words') = 'array' then p->'banned_words' end));
  if (v->>'coins_per_usd')::numeric <= 0 or (v->>'cdf_per_usd')::numeric <= 0 then raise exception 'Les taux doivent être positifs' using errcode = '22023'; end if;
  if (v->>'gift_commission_pct')::numeric not between 0 and 100 then raise exception 'La commission est comprise entre 0 et 100 %%' using errcode = '22023'; end if;
  if (v->>'hold_days')::int not between 0 and 90 or (v->>'min_withdrawal_usd')::numeric < 0 then raise exception 'Valeurs invalides' using errcode = '22023'; end if;
  insert into public.platform_settings (key, value, updated_by, updated_at) values ('live', v, auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), 'live.settings', 'platform_settings', 'live', jsonb_build_object('before', cur, 'after', v));
  return v;
end $$;

create or replace function public.live_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.has_permission('live.manage') then private.live_cfg()
    else (select jsonb_build_object('enabled', c->'enabled', 'coins_per_usd', c->'coins_per_usd', 'cdf_per_usd', c->'cdf_per_usd', 'comment_max_len', c->'comment_max_len')
          from (select private.live_cfg() c) x) end;
$$;

-- Recherche d'un compte par e-mail (pièces offertes depuis la console)
create or replace function public.admin_user_by_email(p_email text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('live.manage') then raise exception 'Réservé à l''équipe Elengi Live' using errcode = '42501'; end if;
  return (select id from auth.users where lower(email) = lower(trim(p_email)) limit 1);
end $$;

-- ============ 15. Boost d'un live ============

create or replace function public.boost_live(p_stream uuid, p_daily numeric, p_days int, p_audience jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; v jsonb; v_id uuid;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.is_store_member(s.store_id) then raise exception 'Live introuvable' using errcode = '42501'; end if;
  if s.status not in ('scheduled', 'live', 'paused', 'draft') then raise exception 'Ce live est terminé' using errcode = '22023'; end if;
  v := public.boost_launch(s.store_id, null, 'awareness', p_audience, p_daily, p_days, null);
  v_id := coalesce((v->>'id')::uuid, (v->>'campaign_id')::uuid);
  if v_id is not null then update public.ad_campaigns set live_stream_id = s.id, title = left(s.title, 80) where id = v_id; end if;
  return v;
end $$;

-- ============ 16. Tâche planifiée ============
create or replace function private.live_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := private.live_cfg(); g record; n_rel int := 0; n_lost int := 0; n_can int := 0; s record;
begin
  -- gains en attente devenus disponibles
  for g in select * from public.live_gifts where status = 'pending' and available_at <= now() order by available_at limit 2000 loop
    update public.live_gifts set status = 'available', released_at = now() where id = g.id;
    if g.net_usd > 0 then
      perform private.fin_post('live_release', 'gift-release:' || g.id, 'USD', 'Gains Live disponibles', null, g.store_id, jsonb_build_array(
        jsonb_build_object('account', private.fin_account('seller_live_pending', 'USD', g.store_id), 'amount', g.net_usd),
        jsonb_build_object('account', private.fin_account('seller_live_available', 'USD', g.store_id), 'amount', -g.net_usd)), 'live_gifts', g.id);
    end if;
    n_rel := n_rel + 1;
  end loop;
  -- studio disparu depuis plus de 3 minutes, ou durée maximale dépassée : le live est clos
  for s in select id from public.live_streams where status in ('live', 'paused')
     and (host_seen_at < now() - interval '3 minutes' or started_at < now() - make_interval(hours => (cfg->>'max_hours')::int)) loop
    perform private.live_close(s.id, 'ended', 'lost'); n_lost := n_lost + 1;
  end loop;
  -- live programmé jamais lancé (2 heures après l'heure prévue)
  for s in select id from public.live_streams where status = 'scheduled' and scheduled_at < now() - interval '2 hours' loop
    perform private.live_close(s.id, 'cancelled', 'not_started'); n_can := n_can + 1;
  end loop;
  -- brouillons abandonnés
  update public.live_streams set status = 'cancelled', end_reason = 'draft_expired' where status = 'draft' and created_at < now() - interval '3 days';
  -- spectateurs : compte à jour, et nettoyage
  update public.live_streams ls set viewers_now = (select count(*) from private.live_viewers v where v.stream_id = ls.id and v.last_seen > now() - interval '45 seconds')
   where ls.status in ('live', 'paused');
  delete from private.live_viewers v using public.live_streams ls where ls.id = v.stream_id and ls.status in ('ended', 'cancelled', 'banned') and ls.ended_at < now() - interval '1 day';
  delete from private.live_attribution where at < now() - interval '3 days';
  return jsonb_build_object('released', n_rel, 'lost', n_lost, 'cancelled', n_can);
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-live';
    perform cron.schedule('elengi-live', '* * * * *', 'select private.live_tick()');
  end if;
end $$;

-- ============ 17. Temps réel ============
alter publication supabase_realtime add table public.live_messages, public.live_products, public.live_streams;

-- ============ 18. Droits ============
do $$ declare f text; begin
  -- connexion obligatoire
  foreach f in array array[
    'public.live_save(uuid, text, text, text, uuid, text, timestamptz, uuid[], jsonb, text, boolean, uuid)', 'public.live_go(uuid)', 'public.live_pause(uuid)',
    'public.live_host_ping(uuid)', 'public.live_end(uuid)', 'public.live_products_set(uuid, uuid[])', 'public.live_product_action(uuid, uuid, text)',
    'public.live_moderate(uuid, text, uuid, bigint, text)', 'public.live_comment(uuid, text)', 'public.live_follow(uuid)', 'public.live_mute(uuid, boolean)',
    'public.live_report_stream(uuid, text, text, bigint)', 'public.coin_shop()', 'public.coin_order_create(uuid, int)', 'public.coin_order_cancel(uuid)',
    'public.confirm_coin_order(uuid, text, text, numeric)', 'public.coin_order_refund(uuid, text)', 'public.admin_coin_grant(uuid, int, text)', 'public.coin_history(int, int)',
    'public.live_send_gift(uuid, uuid, int, text)', 'public.live_earnings(uuid)', 'public.live_withdraw_request(uuid, numeric, uuid)', 'public.live_withdraw_cancel(uuid)',
    'public.admin_live_withdrawal(uuid, text, text, text)', 'public.live_report(uuid)', 'public.live_studio(uuid)', 'public.live_host_view(uuid)',
    'public.admin_live_overview()', 'public.admin_live_list(text, text, int, int)', 'public.admin_live_action(uuid, text, text, int)', 'public.admin_live_reports(text)',
    'public.admin_live_report_handle(uuid, text, text)', 'public.admin_live_transactions(text, text, text, int, int)', 'public.admin_live_commissions(int)',
    'public.live_settings_save(jsonb)', 'public.boost_live(uuid, numeric, int, jsonb)', 'public.admin_user_by_email(text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- ouvertes aux visiteurs (regarder un live sans compte)
  foreach f in array array['public.live_explore(text, text, uuid, int, int)', 'public.live_now_stores()', 'public.live_top_donors(uuid, int)', 'public.live_open(uuid)',
    'public.live_heartbeat(uuid, text)', 'public.live_like(uuid, int)', 'public.live_track(uuid, uuid, text)', 'public.live_token_check(uuid, text)', 'public.live_settings()'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  -- serveur uniquement
  foreach f in array array['public.coins_confirm_online(uuid, text, text, numeric, text, text)', 'public.live_ingress_save(uuid, text, text, text, text)',
    'public.live_ingress_get(uuid)', 'public.live_recording_save(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array['private.live_cfg()', 'private.coins_usd(bigint, jsonb)', 'private.coin_move(uuid, text, bigint, bigint, uuid, text)',
    'private.live_store_can(uuid)', 'private.live_set_products(uuid, uuid, uuid[])', 'private.live_close(uuid, text, text)', 'private.live_visible(public.live_streams)',
    'private.live_card(public.live_streams)', 'private.live_attribute_order()', 'private.coin_order_paid(uuid, text, text, text, numeric, text, uuid)', 'private.live_tick()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
