-- Elengi Mall · 0025 · Elengi Ads (publicité des vendeurs)
--
-- · Crédit publicitaire prépayé : le vendeur demande une recharge, une facture PUB est émise, et le crédit n'existe qu'après
--   un paiement constaté (référence unique, montant exact). Rien n'est prélevé automatiquement, ni sur le portefeuille du vendeur.
--   Au grand livre : débit Trésorerie / crédit « Vendeur : crédit publicitaire » (dette envers le vendeur tant qu'elle n'est pas dépensée).
-- · Une campagne réserve son budget sur ce crédit à l'envoi, passe par la validation de l'équipe, puis diffuse entre ses dates.
--   Ce qui n'est pas dépensé reste au crédit du vendeur pour une autre campagne.
-- · Emplacements et tarifs réglés par la monétisation (ad_placements) : coût par clic (CPC), coût pour 1 000 affichages (CPM),
--   ou forfait par jour, semaine ou mois. Les tarifs livrés ici sont des propositions : les emplacements sont désactivés
--   tant que l'équipe ne les a pas relus et activés.
-- · Diffusion et comptage côté serveur : ads_serve renvoie les annonces avec la mention « Sponsorisé » et un jeton par affichage ;
--   ads_click ne compte qu'un clic venant d'un affichage réel. Pas de comptage pour l'équipe de la boutique ;
--   un affichage facturable par visiteur et par campagne toutes les 30 minutes, un clic facturable par visiteur et par campagne par jour.
-- · Plafonds : budget total et budget quotidien, jamais dépassés. La dépense est passée au grand livre toutes les heures
--   (débit crédit publicitaire / crédit Revenus Elengi Ads).

insert into public.platform_settings (key, value) values ('ads_min_topup', '5') on conflict (key) do nothing;
insert into public.platform_settings (key, value) values ('ads_topup_days', '7') on conflict (key) do nothing;

-- ============ 0. Comptes et types d'écritures ============
alter table public.fin_accounts drop constraint fin_accounts_kind_check;
alter table public.fin_accounts add constraint fin_accounts_kind_check check (kind in (
  'platform_cash', 'commission_revenue', 'subscription_revenue', 'ads_revenue', 'logistics_revenue', 'refunds_payable',
  'seller_pending', 'seller_available', 'seller_blocked', 'seller_ads_credit', 'courier_pending', 'courier_available', 'suspense'));
alter table public.fin_transactions drop constraint fin_transactions_kind_check;
alter table public.fin_transactions add constraint fin_transactions_kind_check check (kind in (
  'order_payment', 'payout_releasable', 'payout_paid', 'payout_cancelled', 'dispute_block', 'dispute_unblock',
  'refund', 'subscription', 'ads', 'ads_topup', 'logistics', 'adjustment', 'opening'));

create or replace function private.notify_permission(p_perm text, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select distinct ur.user_id, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from public.user_roles ur
  where ur.role_key in ('owner', 'super_admin')
     or ur.role_key in (select rp.role_key from public.role_permissions rp where rp.permission_key = p_perm);
$$;

-- Jour de facturation : calendrier de Kinshasa
create or replace function private.ads_day() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Kinshasa')::date $$;

-- ============ 1. Emplacements et tarifs ============
create table public.ad_placements (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name jsonb not null,
  description text,
  format text not null check (format in ('product', 'store', 'banner')),
  billing text[] not null check (billing <@ array['cpc', 'cpm', 'daily', 'weekly', 'monthly']::text[] and cardinality(billing) > 0),
  needs_category boolean not null default false,
  needs_query boolean not null default false,
  currency text not null default 'USD' references public.currencies(code),
  min_cpc numeric(14,4) check (min_cpc > 0),
  min_cpm numeric(14,4) check (min_cpm > 0),
  rate_daily numeric(14,2) check (rate_daily > 0),
  rate_weekly numeric(14,2) check (rate_weekly > 0),
  rate_monthly numeric(14,2) check (rate_monthly > 0),
  max_slots int check (max_slots > 0),         -- forfaits en cours au même moment (par catégorie si l'emplacement en a une)
  per_request int not null default 2 check (per_request between 1 and 10),
  is_active boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id));
alter table public.ad_placements enable row level security;
create policy ad_placements_read on public.ad_placements for select to anon, authenticated using (true);
revoke insert, update, delete on public.ad_placements from anon, authenticated;
create trigger ad_placements_audit after insert or update on public.ad_placements for each row execute function private.audit();

insert into public.ad_placements (key, name, description, format, billing, needs_category, needs_query, min_cpc, min_cpm, rate_daily, rate_weekly, rate_monthly, max_slots, per_request, sort) values
  ('search', '{"fr":"Résultats de recherche","en":"Search results"}', 'Produit sponsorisé en tête des résultats de recherche', 'product', array['cpc','cpm'], false, true, 0.05, 0.50, null, null, null, null, 2, 10),
  ('category', '{"fr":"Pages catégorie","en":"Category pages"}', 'Produit sponsorisé en tête d''une catégorie', 'product', array['cpc','cpm'], false, false, 0.05, 0.50, null, null, null, null, 2, 20),
  ('home_products', '{"fr":"Accueil : produits sponsorisés","en":"Home: sponsored products"}', 'Bandeau de produits sponsorisés sur l''accueil', 'product', array['cpc','cpm','daily'], false, false, 0.08, 0.80, 2, null, null, 12, 4, 30),
  ('home_store', '{"fr":"Accueil : boutiques à la une","en":"Home: featured stores"}', 'Boutique mise en avant sur l''accueil', 'store', array['daily','weekly','monthly'], false, false, null, null, 3, 15, 50, 6, 3, 40),
  ('home_banner', '{"fr":"Accueil : grande bannière","en":"Home: main banner"}', 'Bannière image en haut de l''accueil', 'banner', array['daily','weekly','monthly'], false, false, null, null, 5, 25, 80, 3, 1, 50),
  ('category_banner', '{"fr":"Bannière de catégorie","en":"Category banner"}', 'Bannière image en haut d''une catégorie', 'banner', array['daily','weekly'], true, false, null, null, 2, 10, null, 2, 1, 60),
  ('promotions', '{"fr":"Promotions spéciales","en":"Special offers"}', 'Produit dans la page des promotions spéciales', 'product', array['daily','weekly','monthly'], false, false, null, null, 1, 5, 15, 20, 6, 70);

-- ============ 2. Campagnes ============
drop policy if exists ad_campaigns_all on public.ad_campaigns;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_kind_check;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_status_check;
alter table public.ad_campaigns
  add column name text check (char_length(name) <= 120),
  add column placement_key text references public.ad_placements(key),
  add column billing text check (billing in ('cpc', 'cpm', 'daily', 'weekly', 'monthly')),
  add column bid numeric(14,4) check (bid > 0),
  add column daily_budget numeric(14,2) check (daily_budget > 0),
  add column spent numeric(18,6) not null default 0 check (spent >= 0),
  add column posted_spend numeric(14,2) not null default 0,
  add column accrued_until date,
  add column category_id uuid references public.categories(id) on delete set null,
  add column keywords text[] not null default '{}',
  add column title text check (char_length(title) <= 80),
  add column image_path text check (char_length(image_path) <= 300),
  add column reject_reason text check (char_length(reject_reason) <= 300),
  add column submitted_at timestamptz,
  add column reviewed_by uuid references auth.users(id),
  add column reviewed_at timestamptz,
  add column ended_at timestamptz,
  add column end_reason text check (end_reason in ('date', 'budget', 'stopped', 'removed')),
  add column end_notified boolean not null default false,
  add column created_by uuid references auth.users(id),
  add column updated_at timestamptz not null default now();
alter table public.ad_campaigns add constraint ad_campaigns_kind_check check (kind in ('sponsored_product', 'featured_store', 'banner'));
alter table public.ad_campaigns add constraint ad_campaigns_status_check check (status in ('draft', 'pending', 'active', 'paused', 'ended', 'rejected'));
alter table public.ad_campaigns add constraint ad_campaigns_spent_cap check (spent <= budget);
create index ad_campaigns_serving_idx on public.ad_campaigns (placement_key, status) where status = 'active';
create policy ad_campaigns_read on public.ad_campaigns for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('marketing.manage')) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.ad_campaigns from anon, authenticated;
create trigger ad_campaigns_audit after insert or update on public.ad_campaigns for each row execute function private.audit();

create table public.ad_campaign_daily (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  day date not null,
  impressions int not null default 0,
  clicks int not null default 0,
  spend numeric(18,6) not null default 0,
  primary key (campaign_id, day));
alter table public.ad_campaign_daily enable row level security;
create policy ad_campaign_daily_read on public.ad_campaign_daily for select to authenticated
  using (exists (select 1 from public.ad_campaigns c where c.id = campaign_id
                 and ((select private.is_store_member(c.store_id)) or (select private.has_permission('marketing.manage')) or (select private.has_permission('payments.read')))));
revoke insert, update, delete on public.ad_campaign_daily from anon, authenticated;

-- Affichages servis (jetons) : jamais lisibles par les clients
create table private.ad_impressions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  viewer text,
  served_at timestamptz not null default now(),
  billable boolean not null default false,
  clicked_at timestamptz,
  click_billable boolean not null default false);
create index ad_impressions_viewer_idx on private.ad_impressions (viewer, campaign_id, served_at desc) where viewer is not null;
create index ad_impressions_served_idx on private.ad_impressions (served_at);

-- ============ 3. Recharges du crédit publicitaire ============
create sequence if not exists private.seq_ad_topup;
create table public.ad_topups (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('PUB-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('private.seq_ad_topup')::text, 5, '0')),
  store_id uuid not null references public.stores(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null references public.currencies(code),
  status text not null default 'open' check (status in ('open', 'paid', 'void', 'expired')),
  due_at timestamptz not null,
  paid_at timestamptz,
  payment_method text check (payment_method in ('bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'card', 'other')),
  payment_ref text check (char_length(payment_ref) between 4 and 120),
  payment_provider text check (char_length(payment_provider) <= 40),
  confirmed_by uuid references auth.users(id),
  void_reason text check (char_length(void_reason) <= 300),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create unique index ad_topups_one_open on public.ad_topups (store_id) where status = 'open';
create unique index ad_topups_ref on public.ad_topups (payment_ref) where payment_ref is not null;
create index ad_topups_store_idx on public.ad_topups (store_id, created_at desc);
alter table public.ad_topups enable row level security;
create policy ad_topups_read on public.ad_topups for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.ad_topups from anon, authenticated;

create or replace function private.guard_ad_topup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Une recharge ne se supprime pas : annulez-la' using errcode = '42501'; end if;
  if old.status = 'paid' and new is distinct from old then raise exception 'Une recharge payée ne se modifie plus' using errcode = '42501'; end if;
  if old.status in ('void', 'expired') and new.status is distinct from old.status then raise exception 'Cette recharge est close' using errcode = '22023'; end if;
  if new.amount is distinct from old.amount or new.currency is distinct from old.currency then
    raise exception 'Le montant d''une recharge ne se modifie pas' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger ad_topups_guard before update or delete on public.ad_topups for each row execute function private.guard_ad_topup();
create trigger ad_topups_audit after insert or update on public.ad_topups for each row execute function private.audit();

-- Une référence bancaire ne sert qu'une fois, abonnements et publicité confondus
create or replace function private.payment_ref_used(p_ref text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.subscription_invoices where payment_ref = p_ref)
      or exists (select 1 from public.ad_topups where payment_ref = p_ref);
$$;

create or replace function public.confirm_subscription_payment(p_invoice uuid, p_reference text, p_amount numeric, p_method text default 'bank_transfer')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices; ref text := nullif(trim(coalesce(p_reference, '')), ''); s public.seller_subscriptions;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du paiement reçu' using errcode = '22023'; end if;
  select * into inv from public.subscription_invoices where id = p_invoice;
  if not found or inv.status <> 'open' then raise exception 'Cette facture n''attend pas de paiement' using errcode = '22023'; end if;
  if p_amount is distinct from inv.amount then
    raise exception 'Le montant reçu (%) doit être égal au montant de la facture (%)', p_amount, inv.amount using errcode = '22023';
  end if;
  if private.payment_ref_used(ref) then
    raise exception 'Cette référence de paiement a déjà été utilisée' using errcode = '22023';
  end if;
  s := private.activate_subscription(inv.id, coalesce(p_method, 'bank_transfer'), ref, 'manual', auth.uid());
  return jsonb_build_object('subscription_id', s.id, 'until', s.current_period_end);
end $$;

-- Solde du crédit publicitaire d'une boutique (grand livre) et part réservée par les campagnes en cours
create or replace function private.ads_credit(p_store uuid, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(-sum(e.amount), 0) from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where a.kind = 'seller_ads_credit' and a.store_id = p_store and a.currency = p_currency;
$$;
create or replace function private.ads_reserved(p_store uuid, p_currency text, p_except uuid default null) returns numeric
language sql stable security definer set search_path = '' as $$
  -- dépense déjà engagée mais pas encore passée au grand livre + reste du budget des campagnes en attente ou en cours
  select coalesce(sum(case when c.status in ('pending', 'active', 'paused') then c.budget - c.posted_spend
                           else c.spent - c.posted_spend end), 0)
  from public.ad_campaigns c
  where c.store_id = p_store and c.currency = p_currency and (p_except is null or c.id <> p_except)
    and (c.status in ('pending', 'active', 'paused') or c.spent > c.posted_spend);
$$;

create or replace function public.ads_topup_request(p_store uuid, p_amount numeric, p_currency text default 'USD') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups; v_min numeric; v_days int; v_amt numeric := round(coalesce(p_amount, 0), 2);
begin
  if private.store_owner(p_store) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut recharger le crédit publicitaire' using errcode = '42501';
  end if;
  if not exists (select 1 from public.currencies where code = upper(p_currency) and enabled) then raise exception 'Devise non acceptée' using errcode = '22023'; end if;
  v_min := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'ads_min_topup'), 5);
  if v_amt < v_min or v_amt > 100000 then
    raise exception 'La recharge doit être comprise entre % et 100 000', v_min using errcode = '22023';
  end if;
  update public.ad_topups set status = 'void', void_reason = 'Remplacée par une nouvelle demande' where store_id = p_store and status = 'open';
  v_days := coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'ads_topup_days'), 7);
  insert into public.ad_topups (store_id, amount, currency, due_at, created_by)
  values (p_store, v_amt, upper(p_currency), now() + make_interval(days => v_days), auth.uid()) returning * into t;
  perform private.notify_finance('ad_topup', 'Recharge publicitaire à encaisser',
    (select name from public.stores where id = p_store) || ' : ' || t.number || ', ' || t.amount || ' ' || t.currency, jsonb_build_object('topup_id', t.id));
  return jsonb_build_object('id', t.id, 'number', t.number, 'amount', t.amount, 'currency', t.currency, 'due_at', t.due_at);
end $$;

create or replace function private.ads_credit_topup(p_topup uuid, p_method text, p_ref text, p_provider text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups;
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
end $$;

create or replace function public.ads_topup_confirm(p_topup uuid, p_reference text, p_amount numeric, p_method text default 'bank_transfer')
returns void language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups; ref text := nullif(trim(coalesce(p_reference, '')), '');
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du paiement reçu' using errcode = '22023'; end if;
  select * into t from public.ad_topups where id = p_topup;
  if not found or t.status <> 'open' then raise exception 'Cette recharge n''attend pas de paiement' using errcode = '22023'; end if;
  if p_amount is distinct from t.amount then
    raise exception 'Le montant reçu (%) doit être égal au montant de la recharge (%)', p_amount, t.amount using errcode = '22023';
  end if;
  if private.payment_ref_used(ref) then raise exception 'Cette référence de paiement a déjà été utilisée' using errcode = '22023'; end if;
  perform private.ads_credit_topup(t.id, coalesce(p_method, 'bank_transfer'), ref, 'manual', auth.uid());
end $$;

-- Paiement en ligne d'une recharge, confirmé par le serveur du prestataire (module des paiements) : réservé au serveur
create or replace function public.ads_topup_confirm_online(p_topup uuid, p_provider text, p_provider_ref text, p_amount numeric, p_currency text,
  p_method text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  select * into t from public.ad_topups where id = p_topup for update;
  if not found then raise exception 'Recharge introuvable' using errcode = '22023'; end if;
  if t.status = 'paid' and t.payment_ref = p_provider || ':' || p_provider_ref then return 0; end if;
  if t.status <> 'open' or upper(coalesce(p_currency, '')) <> t.currency or p_amount is distinct from t.amount then
    perform private.notify_finance('payment_attention', 'Paiement de recharge publicitaire à vérifier',
      format('Recharge %s : reçu %s %s chez %s (réf. %s) alors que la recharge est %s pour %s %s', t.number, p_amount, upper(p_currency), p_provider, p_provider_ref, t.status, t.amount, t.currency),
      jsonb_build_object('topup_id', t.id));
    return -1;
  end if;
  perform private.ads_credit_topup(t.id, coalesce(p_method, 'other'), p_provider || ':' || p_provider_ref, p_provider, null);
  return 1;
end $$;

create or replace function public.ads_topup_void(p_topup uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ad_topups;
begin
  select * into t from public.ad_topups where id = p_topup;
  if not found then raise exception 'Recharge introuvable' using errcode = '22023'; end if;
  if not (private.has_permission('payments.manage') or private.store_owner(t.store_id) = auth.uid()) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  update public.ad_topups set status = 'void', void_reason = left(coalesce(nullif(trim(p_reason), ''), 'Annulée'), 300) where id = t.id and status = 'open';
  if not found then raise exception 'Seule une recharge ouverte peut être annulée' using errcode = '22023'; end if;
end $$;

-- ============ 4. Création, envoi, validation et pilotage des campagnes ============
create or replace function private.ads_can_manage(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.store_owner(p_store) = auth.uid()
      or exists (select 1 from public.store_members m where m.store_id = p_store and m.user_id = auth.uid() and m.role in ('owner', 'manager'));
$$;

create or replace function private.ads_period_days(p_billing text) returns int
language sql immutable set search_path = '' as $$ select case p_billing when 'daily' then 1 when 'weekly' then 7 when 'monthly' then 30 end $$;

create or replace function public.ads_campaign_save(p_store uuid, p_placement text, p_billing text, p_starts timestamptz, p_ends timestamptz,
  p_budget numeric default null, p_bid numeric default null, p_daily_budget numeric default null, p_product uuid default null,
  p_category uuid default null, p_keywords text[] default null, p_title text default null, p_image_path text default null,
  p_name text default null, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pl public.ad_placements; c public.ad_campaigns; v_id uuid; v_kind text; v_bid numeric; v_budget numeric; v_daily numeric;
  v_days int; v_periods int; v_kw text[]; v_cat uuid := p_category;
begin
  if not private.ads_can_manage(p_store) then raise exception 'Seuls le propriétaire et les gérants de la boutique gèrent la publicité' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores where id = p_store and status = 'verified') then
    raise exception 'La boutique doit être vérifiée pour faire de la publicité' using errcode = '22023';
  end if;
  if p_id is not null then
    select * into c from public.ad_campaigns where id = p_id and store_id = p_store for update;
    if not found then raise exception 'Campagne introuvable' using errcode = '22023'; end if;
    if c.status not in ('draft', 'rejected') then raise exception 'Seule une campagne en brouillon ou refusée se modifie ; mettez-la en pause ou arrêtez-la' using errcode = '22023'; end if;
  end if;
  select * into pl from public.ad_placements where key = p_placement and is_active;
  if not found then raise exception 'Emplacement publicitaire indisponible' using errcode = '22023'; end if;
  if not (p_billing = any (pl.billing)) then raise exception 'Mode de facturation non proposé pour cet emplacement' using errcode = '22023'; end if;
  if p_starts is null or p_ends is null or p_ends <= p_starts then raise exception 'La date de fin doit suivre la date de début' using errcode = '22023'; end if;
  if p_ends <= now() then raise exception 'La campagne doit se terminer dans le futur' using errcode = '22023'; end if;
  if p_ends - greatest(p_starts, now()) > interval '366 days' then raise exception 'Une campagne dure un an au plus' using errcode = '22023'; end if;
  v_kind := case pl.format when 'product' then 'sponsored_product' when 'store' then 'featured_store' else 'banner' end;
  -- Ce qui est promu
  if pl.format = 'product' then
    if p_product is null then raise exception 'Choisissez le produit à promouvoir' using errcode = '22023'; end if;
  end if;
  if p_product is not null and not exists (select 1 from public.products where id = p_product and store_id = p_store and status = 'published') then
    raise exception 'Le produit doit être publié et appartenir à votre boutique' using errcode = '22023';
  end if;
  if pl.format = 'store' and p_product is not null then raise exception 'Une boutique à la une ne cible pas un produit' using errcode = '22023'; end if;
  if pl.format = 'banner' then
    if nullif(trim(coalesce(p_title, '')), '') is null then raise exception 'Donnez un titre à la bannière' using errcode = '22023'; end if;
    if p_image_path is null or split_part(p_image_path, '/', 1) <> p_store::text then raise exception 'Ajoutez l''image de la bannière' using errcode = '22023'; end if;
  end if;
  if pl.needs_category and v_cat is null then raise exception 'Choisissez la catégorie' using errcode = '22023'; end if;
  if v_cat is not null and not exists (select 1 from public.categories where id = v_cat and is_active) then raise exception 'Catégorie inconnue' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct k), '{}') into v_kw
  from (select lower(left(trim(x), 40)) k from unnest(coalesce(p_keywords, '{}')) x where trim(x) <> '') y;
  if cardinality(v_kw) > 20 then raise exception '20 mots-clés au plus' using errcode = '22023'; end if;
  -- Prix et plafonds
  if p_billing in ('cpc', 'cpm') then
    v_bid := round(coalesce(p_bid, 0), 4);
    if p_billing = 'cpc' and v_bid < pl.min_cpc then raise exception 'Le coût par clic minimum est %', pl.min_cpc using errcode = '22023'; end if;
    if p_billing = 'cpm' and v_bid < pl.min_cpm then raise exception 'Le coût pour 1 000 affichages minimum est %', pl.min_cpm using errcode = '22023'; end if;
    v_budget := round(coalesce(p_budget, 0), 2);
    if v_budget < greatest(1, case when p_billing = 'cpc' then v_bid else v_bid / 1000 end) then raise exception 'Le budget total doit être d''au moins 1 et couvrir un clic' using errcode = '22023'; end if;
    v_daily := case when p_daily_budget is null then null else round(p_daily_budget, 2) end;
    if v_daily is not null and (v_daily > v_budget or v_daily < case when p_billing = 'cpc' then v_bid else 0.01 end) then
      raise exception 'Le budget quotidien doit être compris entre le coût d''un clic et le budget total' using errcode = '22023';
    end if;
  else
    v_bid := case p_billing when 'daily' then pl.rate_daily when 'weekly' then pl.rate_weekly else pl.rate_monthly end;
    if v_bid is null then raise exception 'Tarif non défini pour cet emplacement' using errcode = '22023'; end if;
    v_days := ceil(extract(epoch from (p_ends - p_starts)) / 86400.0)::int;
    v_periods := ceil(v_days::numeric / private.ads_period_days(p_billing))::int;
    v_budget := v_bid * v_periods;
    v_daily := null;
  end if;
  if p_id is null then
    insert into public.ad_campaigns (store_id, product_id, kind, budget, currency, starts_at, ends_at, status, name, placement_key, billing, bid,
      daily_budget, category_id, keywords, title, image_path, created_by)
    values (p_store, p_product, v_kind, v_budget, pl.currency, p_starts, p_ends, 'draft', left(nullif(trim(coalesce(p_name, '')), ''), 120), pl.key, p_billing, v_bid,
      v_daily, v_cat, v_kw, left(nullif(trim(coalesce(p_title, '')), ''), 80), p_image_path, auth.uid())
    returning id into v_id;
  else
    update public.ad_campaigns set product_id = p_product, kind = v_kind, budget = v_budget, currency = pl.currency, starts_at = p_starts, ends_at = p_ends,
      status = 'draft', name = left(nullif(trim(coalesce(p_name, '')), ''), 120), placement_key = pl.key, billing = p_billing, bid = v_bid,
      daily_budget = v_daily, category_id = v_cat, keywords = v_kw, title = left(nullif(trim(coalesce(p_title, '')), ''), 80), image_path = p_image_path,
      reject_reason = null, updated_at = now()
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

-- Envoi à la validation : le budget doit être couvert par le crédit disponible, qui est alors réservé
create or replace function public.ads_campaign_submit(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_free numeric;
begin
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found or not private.ads_can_manage(c.store_id) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if c.status <> 'draft' then raise exception 'Seule une campagne en brouillon s''envoie à la validation' using errcode = '22023'; end if;
  if c.ends_at <= now() then raise exception 'Les dates de la campagne sont passées : modifiez-les' using errcode = '22023'; end if;
  perform 1 from public.stores where id = c.store_id for update;  -- une seule réservation à la fois par boutique
  v_free := private.ads_credit(c.store_id, c.currency) - private.ads_reserved(c.store_id, c.currency, c.id);
  if v_free < c.budget then
    raise exception 'Crédit publicitaire insuffisant : % % disponibles pour un budget de % %. Rechargez votre crédit.', greatest(v_free, 0), c.currency, c.budget, c.currency
      using errcode = '22023';
  end if;
  update public.ad_campaigns set status = 'pending', submitted_at = now(), updated_at = now() where id = c.id;
  perform private.notify_permission('marketing.manage', 'ad_review', 'Campagne publicitaire à valider',
    (select name from public.stores where id = c.store_id) || ' : ' || coalesce(c.name, c.title, 'campagne') || ', ' || c.budget || ' ' || c.currency,
    jsonb_build_object('campaign_id', c.id));
end $$;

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
    perform private.notify_store(c.store_id, 'ad_rejected', 'Campagne refusée',
      format('Votre campagne « %s » n''a pas été acceptée : %s. Son budget n''est plus réservé ; vous pouvez la corriger et la renvoyer.', coalesce(c.name, c.title, 'sans nom'), trim(p_reason)),
      jsonb_build_object('campaign_id', c.id));
    return;
  end if;
  if c.ends_at <= now() then raise exception 'Les dates de la campagne sont passées' using errcode = '22023'; end if;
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
  update public.ad_campaigns set status = 'active', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = null, updated_at = now() where id = c.id;
  perform private.notify_store(c.store_id, 'ad_approved', 'Campagne acceptée',
    format('Votre campagne « %s » est acceptée et sera diffusée du %s au %s.', coalesce(c.name, c.title, 'sans nom'),
      to_char(c.starts_at at time zone 'Africa/Kinshasa', 'DD/MM/YYYY'), to_char(c.ends_at at time zone 'Africa/Kinshasa', 'DD/MM/YYYY')),
    jsonb_build_object('campaign_id', c.id));
end $$;

-- Pause, reprise, arrêt (le vendeur pour sa campagne ; l'équipe marketing pour toute campagne)
create or replace function public.ads_campaign_set(p_id uuid, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_staff boolean := private.has_permission('marketing.manage');
begin
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found or not (v_staff or private.ads_can_manage(c.store_id)) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_action = 'pause' then
    if c.status <> 'active' then raise exception 'Seule une campagne en cours se met en pause' using errcode = '22023'; end if;
    if c.billing in ('daily', 'weekly', 'monthly') and not v_staff then
      raise exception 'Une campagne au forfait ne se met pas en pause : arrêtez-la, le reste revient à votre crédit' using errcode = '22023';
    end if;
    update public.ad_campaigns set status = 'paused', updated_at = now() where id = c.id;
  elsif p_action = 'resume' then
    if c.status <> 'paused' then raise exception 'Seule une campagne en pause reprend' using errcode = '22023'; end if;
    if c.ends_at <= now() or c.spent >= c.budget then raise exception 'Cette campagne est terminée' using errcode = '22023'; end if;
    update public.ad_campaigns set status = 'active', updated_at = now() where id = c.id;
  elsif p_action = 'end' then
    if c.status in ('ended') then return; end if;
    if c.status in ('draft', 'rejected') then
      update public.ad_campaigns set status = 'ended', ended_at = now(), end_reason = 'stopped', end_notified = true, updated_at = now() where id = c.id;
      return;
    end if;
    update public.ad_campaigns set status = 'ended', ended_at = now(), end_reason = case when v_staff and not private.ads_can_manage(c.store_id) then 'removed' else 'stopped' end,
      reject_reason = case when v_staff and nullif(trim(coalesce(p_reason, '')), '') is not null then left(trim(p_reason), 300) else reject_reason end,
      updated_at = now() where id = c.id;
  else
    raise exception 'Action inconnue' using errcode = '22023';
  end if;
end $$;

-- ============ 5. Diffusion et comptage ============
create or replace function private.ads_viewer(p_device text) returns text
language sql stable set search_path = '' as $$
  select coalesce(auth.uid()::text, 'd:' || nullif(left(regexp_replace(coalesce(p_device, ''), '[^A-Za-z0-9_-]', '', 'g'), 64), ''));
$$;

-- Débite la campagne de p_amount sans jamais dépasser le budget total ni le budget du jour ; renvoie le montant débité
create or replace function private.ads_charge(p_campaign uuid, p_amount numeric, p_ignore_daily boolean default false) returns numeric
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_today numeric; v_charge numeric; v_day date := private.ads_day();
begin
  if p_amount <= 0 then return 0; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  select coalesce(spend, 0) into v_today from public.ad_campaign_daily where campaign_id = c.id and day = v_day;
  v_charge := least(p_amount, c.budget - c.spent);
  if not p_ignore_daily and c.daily_budget is not null then v_charge := least(v_charge, c.daily_budget - coalesce(v_today, 0)); end if;
  if v_charge <= 0 then return 0; end if;
  update public.ad_campaigns set spent = spent + v_charge,
    status = case when spent + v_charge >= budget then 'ended' else status end,
    ended_at = case when spent + v_charge >= budget then now() else ended_at end,
    end_reason = case when spent + v_charge >= budget then 'budget' else end_reason end
  where id = c.id;
  insert into public.ad_campaign_daily (campaign_id, day, spend) values (c.id, v_day, v_charge)
  on conflict (campaign_id, day) do update set spend = public.ad_campaign_daily.spend + excluded.spend;
  return v_charge;
end $$;

-- Annonces pour un emplacement ; chaque annonce porte la mention « Sponsorisé » et un jeton d'affichage
create or replace function public.ads_serve(p_placement text, p_category uuid default null, p_query text default null,
  p_device text default null, p_limit int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pl public.ad_placements; v_viewer text := private.ads_viewer(p_device); v_day date := private.ads_day();
  v_q text := nullif(trim(coalesce(p_query, '')), ''); r record; v_out jsonb := '[]'::jsonb; v_imp uuid; v_bill boolean; v_recent int;
  v_lim int;
begin
  select * into pl from public.ad_placements where key = p_placement and is_active;
  if not found then return '[]'::jsonb; end if;
  if pl.needs_query and v_q is null then return '[]'::jsonb; end if;
  if pl.needs_category and p_category is null then return '[]'::jsonb; end if;
  v_lim := least(greatest(coalesce(p_limit, pl.per_request), 1), pl.per_request);
  if v_viewer is not null then
    select count(*) into v_recent from private.ad_impressions where viewer = v_viewer and billable and served_at > now() - interval '1 hour';
  end if;
  for r in
    select c.id, c.store_id, c.product_id, c.billing, c.bid, c.title, c.image_path, c.category_id,
           s.name as store_name, s.logo_path, s.city, p.title as product_title, p.price_min, p.price_max, p.currency as product_currency, p.unit, p.moq,
           (select m.path from public.product_media m where m.product_id = p.id and m.kind = 'image' order by m.sort limit 1) as product_image
    from public.ad_campaigns c
    join public.stores s on s.id = c.store_id and s.status = 'verified'
    left join public.products p on p.id = c.product_id
    left join public.ad_campaign_daily d on d.campaign_id = c.id and d.day = v_day
    where c.placement_key = pl.key and c.status = 'active' and now() >= c.starts_at and now() < c.ends_at
      and c.spent < c.budget
      and (c.daily_budget is null or coalesce(d.spend, 0) < c.daily_budget)
      and (c.product_id is null or p.status = 'published')
      and (pl.format <> 'product' or p.id is not null)
      and (auth.uid() is null or not private.is_store_member(c.store_id))
      and (not pl.needs_category or c.category_id = p_category)
      and (pl.key <> 'category' or p_category is null or coalesce(c.category_id, p.category_id) = p_category
           or coalesce(c.category_id, p.category_id) in (select x.id from public.categories x where x.parent_id = p_category))
      and (pl.key <> 'category' or p_category is not null)
      and (not pl.needs_query or (
            (cardinality(c.keywords) > 0 and exists (select 1 from unnest(c.keywords) k where lower(v_q) like '%' || k || '%'))
            or (cardinality(c.keywords) = 0 and p.id is not null and (p.search @@ websearch_to_tsquery('simple', v_q) or p.title ilike '%' || v_q || '%'))))
    -- tirage pondéré par l'enchère : plus l'enchère est haute, plus l'annonce sort souvent
    order by -ln(greatest(random(), 1e-9)) / (case c.billing when 'cpc' then c.bid when 'cpm' then c.bid / 20 else c.bid / private.ads_period_days(c.billing) end)
    limit v_lim
  loop
    v_bill := v_viewer is not null and coalesce(v_recent, 0) < 100
      and not exists (select 1 from private.ad_impressions i where i.viewer = v_viewer and i.campaign_id = r.id and i.billable
                      and i.served_at > now() - interval '30 minutes');
    insert into private.ad_impressions (campaign_id, viewer, billable) values (r.id, v_viewer, v_bill) returning id into v_imp;
    if v_bill then
      v_recent := coalesce(v_recent, 0) + 1;
      update public.ad_campaigns set impressions = impressions + 1 where id = r.id;
      insert into public.ad_campaign_daily (campaign_id, day, impressions) values (r.id, v_day, 1)
      on conflict (campaign_id, day) do update set impressions = public.ad_campaign_daily.impressions + 1;
      if r.billing = 'cpm' then perform private.ads_charge(r.id, r.bid / 1000); end if;
    end if;
    v_out := v_out || jsonb_build_object(
      'token', v_imp, 'campaign_id', r.id, 'placement', pl.key, 'format', pl.format, 'label', 'Sponsorisé',
      'store', jsonb_build_object('id', r.store_id, 'name', r.store_name, 'logo_path', r.logo_path, 'city', r.city),
      'product', case when r.product_id is null then null else jsonb_build_object('id', r.product_id, 'title', r.product_title, 'price_min', r.price_min,
                   'price_max', r.price_max, 'currency', r.product_currency, 'unit', r.unit, 'moq', r.moq, 'image', r.product_image) end,
      'banner', case when pl.format = 'banner' then jsonb_build_object('title', r.title, 'image_path', r.image_path) end);
  end loop;
  return v_out;
end $$;

-- Clic sur une annonce : compté seulement s'il suit un affichage réel servi à ce visiteur ; renvoie où aller
create or replace function public.ads_click(p_token uuid, p_device text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i private.ad_impressions; c public.ad_campaigns; v_viewer text := private.ads_viewer(p_device); v_bill boolean := false; v_day date := private.ads_day();
begin
  select * into i from private.ad_impressions where id = p_token for update;
  if not found then return null; end if;
  select * into c from public.ad_campaigns where id = i.campaign_id;
  if i.clicked_at is null and i.served_at > now() - interval '2 hours' and i.viewer is not distinct from v_viewer then
    v_bill := v_viewer is not null and c.status = 'active' and now() < c.ends_at
      and (auth.uid() is null or not private.is_store_member(c.store_id))
      and not exists (select 1 from private.ad_impressions x where x.viewer = v_viewer and x.campaign_id = c.id and x.click_billable
                      and x.clicked_at > now() - interval '24 hours');
    update private.ad_impressions set clicked_at = now(), click_billable = v_bill where id = i.id;
    if v_bill then
      update public.ad_campaigns set clicks = clicks + 1 where id = c.id;
      insert into public.ad_campaign_daily (campaign_id, day, clicks) values (c.id, v_day, 1)
      on conflict (campaign_id, day) do update set clicks = public.ad_campaign_daily.clicks + 1;
      if c.billing = 'cpc' then perform private.ads_charge(c.id, c.bid); end if;
    end if;
  end if;
  return jsonb_build_object('product_id', c.product_id, 'store_id', c.store_id, 'category_id', c.category_id, 'counted', v_bill);
end $$;

-- ============ 6. Passage au grand livre, forfaits, fins de campagne (toutes les heures) ============
create or replace function private.ads_post_spend(p_campaign uuid, p_final boolean) returns numeric
language plpgsql security definer set search_path = '' as $$
declare c public.ad_campaigns; v_target numeric; v_delta numeric;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  v_target := case when p_final then round(c.spent, 2) else floor(c.spent * 100) / 100 end;
  v_delta := v_target - c.posted_spend;
  if v_delta <= 0 then return 0; end if;
  perform private.fin_post('ads', 'ads_spend:' || c.id || ':' || v_target, c.currency,
    'Elengi Ads : ' || coalesce(c.name, c.title, c.placement_key), null, c.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('seller_ads_credit', c.currency, c.store_id), 'amount', v_delta),
      jsonb_build_object('account', private.fin_account('ads_revenue', c.currency), 'amount', -v_delta)),
    'ad_campaigns', c.id);
  update public.ad_campaigns set posted_spend = v_target where id = c.id;
  return v_delta;
end $$;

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
  -- Prévenir le vendeur de chaque fin de campagne
  for c in select * from public.ad_campaigns where status = 'ended' and not end_notified loop
    perform private.notify_store(c.store_id, 'ad_ended', 'Campagne terminée',
      format('Votre campagne « %s » est terminée (%s) : %s affichages, %s clics, %s %s dépensés. Le reste du budget est revenu à votre crédit publicitaire.',
        coalesce(c.name, c.title, 'sans nom'),
        case c.end_reason when 'budget' then 'budget atteint' when 'date' then 'date de fin' when 'removed' then 'retirée par l''équipe Elengi Mall' else 'arrêtée' end,
        c.impressions, c.clicks, round(c.spent, 2), c.currency),
      jsonb_build_object('campaign_id', c.id));
    update public.ad_campaigns set end_notified = true where id = c.id;
    n_end := n_end + 1;
  end loop;
  update public.ad_topups set status = 'expired' where status = 'open' and due_at <= now();
  delete from private.ad_impressions where served_at < now() - interval '90 days';
  return jsonb_build_object('posted', v_posted, 'ended', n_end);
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-publicite';
    perform cron.schedule('elengi-publicite', '37 * * * *', 'select private.ads_tick()');
  end if;
end $$;

-- ============ 7. Lectures ============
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
          c.impressions, c.clicks, round(c.spent, 2) as spent, c.product_id, c.category_id, c.keywords, c.title, c.image_path,
          c.reject_reason, c.end_reason, c.created_at, p.title as product_title,
          coalesce((select d.spend from public.ad_campaign_daily d where d.campaign_id = c.id and d.day = private.ads_day()), 0) as spent_today
        from public.ad_campaigns c left join public.products p on p.id = c.product_id
        where c.store_id = p_store and c.placement_key is not null order by c.created_at desc limit 100) x), '[]'::jsonb),
    'placements', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.ad_placements p where p.is_active), '[]'::jsonb),
    'pay_to', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

create or replace function public.ad_topup_invoice(p_topup uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.ad_topups;
begin
  select * into t from public.ad_topups where id = p_topup;
  if not found then raise exception 'Recharge introuvable' using errcode = '22023'; end if;
  if not (private.is_store_member(t.store_id) or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return to_jsonb(t) || jsonb_build_object(
    'store', (select jsonb_build_object('name', s.name, 'city', s.city, 'country', s.country_code, 'legal_name', sp.legal_name,
                'address', sp.address, 'tax_id', sp.tax_id, 'rccm', sp.rccm, 'id_nat', sp.id_nat)
              from public.stores s left join public.store_private sp on sp.store_id = s.id where s.id = t.store_id),
    'pay_to', (select value from public.platform_settings where key = 'bank_transfer_details'),
    'support_email', (select value #>> '{}' from public.platform_settings where key = 'support_email'));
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
    'store_name', (select name from public.stores where id = c.store_id),
    'product_title', (select title from public.products where id = c.product_id),
    'placement', (select to_jsonb(p) from public.ad_placements p where p.key = c.placement_key),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'impressions', d.impressions, 'clicks', d.clicks, 'spend', round(d.spend, 2)) order by d.day)
                      from public.ad_campaign_daily d where d.campaign_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.admin_ads(p_status text default null, p_search text default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('marketing.manage') or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'counts', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.ad_campaigns where placement_key is not null group by status) x),
    'campaigns', coalesce((select jsonb_agg(x order by x.sort_key, x.created_at desc) from (
        select c.id, c.store_id, st.name as store_name, c.name, c.placement_key, c.billing, c.bid, c.budget, c.daily_budget, c.currency, c.status,
          c.starts_at, c.ends_at, c.impressions, c.clicks, round(c.spent, 2) as spent, c.title, c.image_path, c.keywords, c.category_id,
          c.reject_reason, c.end_reason, c.submitted_at, c.created_at, p.title as product_title,
          case c.status when 'pending' then 0 when 'active' then 1 when 'paused' then 2 else 3 end as sort_key
        from public.ad_campaigns c join public.stores st on st.id = c.store_id left join public.products p on p.id = c.product_id
        where c.placement_key is not null and (p_status is null or c.status = p_status)
          and (p_search is null or st.name ilike '%' || p_search || '%' or c.name ilike '%' || p_search || '%')
        order by case c.status when 'pending' then 0 when 'active' then 1 when 'paused' then 2 else 3 end, c.created_at desc
        limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb),
    'topups', coalesce((select jsonb_agg(x order by x.open desc, x.created_at desc) from (
        select t.*, st.name as store_name, t.status = 'open' as open from public.ad_topups t join public.stores st on st.id = t.store_id
        where (p_search is null or st.name ilike '%' || p_search || '%') order by (t.status = 'open') desc, t.created_at desc limit 200) x), '[]'::jsonb),
    'totals', coalesce((select jsonb_agg(x) from (
        select a.currency,
          coalesce(-sum(e.amount) filter (where a.kind = 'ads_revenue'), 0) as revenue,
          coalesce(-sum(e.amount) filter (where a.kind = 'ads_revenue' and e.created_at >= date_trunc('month', now())), 0) as revenue_month,
          coalesce(-sum(e.amount) filter (where a.kind = 'seller_ads_credit'), 0) as credit_owed
        from public.fin_accounts a join public.fin_entries e on e.account_id = a.id
        where a.kind in ('ads_revenue', 'seller_ads_credit') group by a.currency) x), '[]'::jsonb));
end $$;

create or replace function public.ad_placement_save(p_key text, p_name_fr text, p_billing text[], p_min_cpc numeric, p_min_cpm numeric,
  p_rate_daily numeric, p_rate_weekly numeric, p_rate_monthly numeric, p_max_slots int, p_per_request int, p_is_active boolean, p_description text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pl public.ad_placements;
begin
  if not private.has_permission('monetization.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into pl from public.ad_placements where key = p_key for update;
  if not found then raise exception 'Emplacement inconnu' using errcode = '22023'; end if;
  if p_billing is null or cardinality(p_billing) = 0 then raise exception 'Choisissez au moins un mode de facturation' using errcode = '22023'; end if;
  if pl.format <> 'product' and ('cpc' = any (p_billing) or 'cpm' = any (p_billing)) then
    raise exception 'Le paiement au clic ou à l''affichage est réservé aux produits sponsorisés' using errcode = '22023';
  end if;
  if ('cpc' = any (p_billing) and coalesce(p_min_cpc, 0) <= 0) or ('cpm' = any (p_billing) and coalesce(p_min_cpm, 0) <= 0)
     or ('daily' = any (p_billing) and coalesce(p_rate_daily, 0) <= 0) or ('weekly' = any (p_billing) and coalesce(p_rate_weekly, 0) <= 0)
     or ('monthly' = any (p_billing) and coalesce(p_rate_monthly, 0) <= 0) then
    raise exception 'Indiquez un tarif pour chaque mode de facturation proposé' using errcode = '22023';
  end if;
  update public.ad_placements set name = jsonb_set(name, '{fr}', to_jsonb(coalesce(nullif(trim(p_name_fr), ''), name ->> 'fr'))),
    description = coalesce(nullif(trim(coalesce(p_description, '')), ''), description), billing = p_billing,
    min_cpc = p_min_cpc, min_cpm = p_min_cpm, rate_daily = p_rate_daily, rate_weekly = p_rate_weekly, rate_monthly = p_rate_monthly,
    max_slots = p_max_slots, per_request = coalesce(p_per_request, per_request), is_active = coalesce(p_is_active, is_active),
    updated_at = now(), updated_by = auth.uid()
  where key = p_key;
end $$;

-- Portefeuilles : le crédit publicitaire non dépensé est une dette envers les vendeurs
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
      coalesce(-sum(e.amount) filter (where a.kind = 'refunds_payable'), 0) as refunds_owed,
      coalesce(sum(e.amount) filter (where a.kind = 'suspense'), 0) as suspense,
      coalesce(sum(e.amount), 0) as check_zero
    from public.fin_accounts a join public.fin_entries e on e.account_id = a.id
    group by a.currency) x), '[]'::jsonb);
end $$;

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
          coalesce(-sum(e.amount) filter (where a.kind = 'seller_ads_credit'), 0) as ads_credit,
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

do $$ declare f text; begin
  foreach f in array array[
    'public.ads_topup_request(uuid, numeric, text)', 'public.ads_topup_confirm(uuid, text, numeric, text)', 'public.ads_topup_void(uuid, text)',
    'public.ads_campaign_save(uuid, text, text, timestamptz, timestamptz, numeric, numeric, numeric, uuid, uuid, text[], text, text, text, uuid)',
    'public.ads_campaign_submit(uuid)', 'public.ads_campaign_review(uuid, boolean, text)', 'public.ads_campaign_set(uuid, text, text)',
    'public.seller_ads(uuid)', 'public.ad_campaign_stats(uuid)', 'public.ad_topup_invoice(uuid)', 'public.admin_ads(text, text, int, int)',
    'public.ad_placement_save(text, text, text[], numeric, numeric, numeric, numeric, numeric, int, int, boolean, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- Diffusion et clics : aussi pour les visiteurs non connectés (comptés par appareil)
revoke execute on function public.ads_serve(text, uuid, text, text, int) from public;
grant execute on function public.ads_serve(text, uuid, text, text, int) to anon, authenticated;
revoke execute on function public.ads_click(uuid, text) from public;
grant execute on function public.ads_click(uuid, text) to anon, authenticated;
revoke execute on function public.ads_topup_confirm_online(uuid, text, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.ads_topup_confirm_online(uuid, text, text, numeric, text, text) to service_role;
