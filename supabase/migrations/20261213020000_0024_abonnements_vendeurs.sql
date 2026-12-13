-- Elengi Mall · 0024 · Abonnements des vendeurs (Free, Premium, Business)
--
-- · Le vendeur choisit une formule payante et une durée (mois ou année) : la base crée une facture au prix de la formule.
--   Rien n'est prélevé automatiquement : la formule n'est activée qu'après un paiement confirmé (virement ou mobile money
--   constaté par la finance avec sa référence et le montant exact, ou prestataire en ligne confirmé par le serveur).
-- · Renouvellement : 7 jours avant l'échéance, une facture de renouvellement est préparée et le vendeur est prévenu
--   (puis la veille). Payée, elle prolonge la période depuis l'échéance. Non payée, la boutique repasse en Free à l'échéance.
-- · Annulation : la formule reste active jusqu'à la fin de la période payée, sans renouvellement ; pas de remboursement au prorata.
-- · Changement de formule : la nouvelle formule commence au paiement, pour une période entière.
-- · Chaque paiement passe une écriture au grand livre : débit Trésorerie / crédit Revenus des abonnements.
-- · Limites des formules appliquées par la base : nombre de produits et de membres d'équipe.

insert into public.platform_settings (key, value) values ('subscription_reminder_days', '[7, 1]') on conflict (key) do nothing;
insert into public.platform_settings (key, value) values ('subscription_invoice_days', '7') on conflict (key) do nothing;

create sequence if not exists private.seq_invoice;

-- ============ 1. Abonnements et factures ============
create table public.seller_subscriptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  plan_key text not null references public.seller_plans(key),
  period text not null check (period in ('month', 'year')),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled', 'replaced')),
  started_at timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create unique index seller_subscriptions_one_active on public.seller_subscriptions (store_id) where status = 'active';
create index seller_subscriptions_end_idx on public.seller_subscriptions (current_period_end) where status = 'active';
alter table public.seller_subscriptions enable row level security;
create policy seller_subscriptions_read on public.seller_subscriptions for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('payments.read')) or (select private.has_permission('sellers.read')));
revoke insert, update, delete on public.seller_subscriptions from anon, authenticated;

create table public.subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('FAC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('private.seq_invoice')::text, 5, '0')),
  store_id uuid not null references public.stores(id) on delete restrict,
  subscription_id uuid references public.seller_subscriptions(id),
  plan_key text not null references public.seller_plans(key),
  period text not null check (period in ('month', 'year')),
  kind text not null check (kind in ('new', 'renewal', 'change')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null references public.currencies(code),
  status text not null default 'open' check (status in ('open', 'paid', 'void', 'expired')),
  due_at timestamptz not null,
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  payment_method text check (payment_method in ('bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'card', 'other')),
  payment_ref text check (char_length(payment_ref) between 4 and 120),
  payment_provider text check (char_length(payment_provider) <= 40),
  confirmed_by uuid references auth.users(id),
  void_reason text check (char_length(void_reason) <= 300),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create unique index subscription_invoices_one_open on public.subscription_invoices (store_id) where status = 'open';
create unique index subscription_invoices_ref on public.subscription_invoices (payment_ref) where payment_ref is not null;
create index subscription_invoices_store_idx on public.subscription_invoices (store_id, created_at desc);
create index subscription_invoices_status_idx on public.subscription_invoices (status, due_at);
alter table public.subscription_invoices enable row level security;
create policy subscription_invoices_read on public.subscription_invoices for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.subscription_invoices from anon, authenticated;

-- Une facture payée ne change plus
create or replace function private.guard_subscription_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Une facture ne se supprime pas : annulez-la' using errcode = '42501'; end if;
  if old.status = 'paid' and new is distinct from old then
    raise exception 'Une facture payée ne se modifie plus' using errcode = '42501';
  end if;
  if old.status in ('void', 'expired') and new.status is distinct from old.status then
    raise exception 'Cette facture est close' using errcode = '22023';
  end if;
  if new.amount is distinct from old.amount or new.currency is distinct from old.currency or new.plan_key is distinct from old.plan_key then
    raise exception 'Le montant d''une facture ne se modifie pas' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger subscription_invoices_guard before update or delete on public.subscription_invoices for each row execute function private.guard_subscription_invoice();
create trigger subscription_invoices_audit after insert or update on public.subscription_invoices for each row execute function private.audit();
create trigger seller_subscriptions_audit after insert or update on public.seller_subscriptions for each row execute function private.audit();

-- ============ 2. Création d'une facture ============
create or replace function private.create_subscription_invoice(p_store uuid, p_plan text, p_period text, p_kind text, p_due timestamptz, p_sub uuid)
returns public.subscription_invoices language plpgsql security definer set search_path = '' as $$
declare p public.seller_plans; v_amount numeric; inv public.subscription_invoices;
begin
  select * into p from public.seller_plans where key = p_plan;
  if not found or not p.is_active then raise exception 'Formule inconnue ou désactivée' using errcode = '22023'; end if;
  v_amount := case p_period when 'month' then p.price_month when 'year' then p.price_year end;
  if v_amount is null or v_amount <= 0 then raise exception 'Cette formule n''a pas de prix pour cette durée' using errcode = '22023'; end if;
  insert into public.subscription_invoices (store_id, subscription_id, plan_key, period, kind, amount, currency, due_at, created_by)
  values (p_store, p_sub, p.key, p_period, p_kind, v_amount, p.currency, p_due, auth.uid())
  returning * into inv;
  return inv;
end $$;

-- Le propriétaire choisit une formule payante : une facture est créée (l'ancienne facture ouverte est remplacée)
create or replace function public.subscribe_plan(p_store uuid, p_plan text, p_period text default 'month') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_subscriptions; inv public.subscription_invoices; v_kind text; v_days int;
  v_plan public.seller_plans;
begin
  if private.store_owner(p_store) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut changer de formule' using errcode = '42501';
  end if;
  if p_period not in ('month', 'year') then raise exception 'Durée inconnue' using errcode = '22023'; end if;
  select * into v_plan from public.seller_plans where key = p_plan and is_active and is_public;
  if not found then raise exception 'Formule non proposée' using errcode = '22023'; end if;
  if v_plan.price_month = 0 and coalesce(v_plan.price_year, 0) = 0 then
    raise exception 'La formule Free est gratuite : annulez votre abonnement pour y revenir à la fin de la période payée' using errcode = '22023';
  end if;
  select * into s from public.seller_subscriptions where store_id = p_store and status = 'active';
  v_kind := case when s.id is null then 'new' when s.plan_key = p_plan then 'renewal' else 'change' end;
  update public.subscription_invoices set status = 'void', void_reason = 'Remplacée par une nouvelle demande'
   where store_id = p_store and status = 'open';
  v_days := coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'subscription_invoice_days'), 7);
  inv := private.create_subscription_invoice(p_store, p_plan, p_period, v_kind,
    case when v_kind = 'renewal' then greatest(s.current_period_end, now() + make_interval(days => v_days)) else now() + make_interval(days => v_days) end, s.id);
  perform private.notify_finance('subscription_invoice', 'Facture d''abonnement à encaisser',
    (select name from public.stores where id = p_store) || ' : ' || inv.number || ', ' || inv.amount || ' ' || inv.currency, jsonb_build_object('invoice_id', inv.id));
  return jsonb_build_object('id', inv.id, 'number', inv.number, 'amount', inv.amount, 'currency', inv.currency, 'due_at', inv.due_at, 'kind', v_kind);
end $$;

-- ============ 3. Activation après paiement confirmé ============
create or replace function private.activate_subscription(p_invoice uuid, p_method text, p_ref text, p_provider text, p_by uuid)
returns public.seller_subscriptions language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices; s public.seller_subscriptions; v_start timestamptz; v_end timestamptz; v_step interval;
begin
  perform set_config('elengi.finance', 'on', true);
  select * into inv from public.subscription_invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable' using errcode = '22023'; end if;
  if inv.status <> 'open' then raise exception 'Cette facture n''attend pas de paiement (%)', inv.status using errcode = '22023'; end if;
  v_step := case inv.period when 'year' then interval '1 year' else interval '1 month' end;
  select * into s from public.seller_subscriptions where store_id = inv.store_id and status = 'active' for update;
  if s.id is not null and s.plan_key = inv.plan_key then
    -- Renouvellement : la période repart de l'échéance (aucun jour payé n'est perdu)
    v_start := greatest(s.current_period_end, now());
    v_end := v_start + v_step;
    update public.seller_subscriptions set current_period_end = v_end, period = inv.period, cancel_at_period_end = false, updated_at = now()
    where id = s.id returning * into s;
  else
    if s.id is not null then
      update public.seller_subscriptions set status = 'replaced', ended_at = now(), updated_at = now() where id = s.id;
    end if;
    v_start := now(); v_end := now() + v_step;
    insert into public.seller_subscriptions (store_id, plan_key, period, status, started_at, current_period_end)
    values (inv.store_id, inv.plan_key, inv.period, 'active', v_start, v_end) returning * into s;
  end if;
  update public.stores set plan_key = inv.plan_key where id = inv.store_id;
  update public.subscription_invoices set status = 'paid', paid_at = now(), period_start = v_start, period_end = v_end, subscription_id = s.id,
    payment_method = p_method, payment_ref = p_ref, payment_provider = p_provider, confirmed_by = p_by
  where id = inv.id;
  perform private.fin_post('subscription', 'subscription:' || inv.id, inv.currency,
    'Abonnement ' || inv.plan_key || ' (' || inv.number || ')', null, inv.store_id,
    jsonb_build_array(
      jsonb_build_object('account', private.fin_account('platform_cash', inv.currency), 'amount', inv.amount),
      jsonb_build_object('account', private.fin_account('subscription_revenue', inv.currency), 'amount', -inv.amount)),
    'subscription_invoices', inv.id);
  perform private.notify_store(inv.store_id, 'subscription_active', 'Formule activée',
    format('Votre formule %s est active jusqu''au %s. Facture %s payée.', (select p.name ->> 'fr' from public.seller_plans p where p.key = inv.plan_key),
      to_char(v_end at time zone 'Africa/Kinshasa', 'DD/MM/YYYY'), inv.number),
    jsonb_build_object('invoice_id', inv.id, 'subscription_id', s.id));
  return s;
end $$;

-- Virement ou mobile money reçu, constaté par la finance : référence obligatoire, montant exact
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
  if exists (select 1 from public.subscription_invoices where payment_ref = ref) then
    raise exception 'Cette référence de paiement a déjà été utilisée' using errcode = '22023';
  end if;
  s := private.activate_subscription(inv.id, coalesce(p_method, 'bank_transfer'), ref, 'manual', auth.uid());
  return jsonb_build_object('subscription_id', s.id, 'until', s.current_period_end);
end $$;

-- Paiement en ligne confirmé par le serveur du prestataire (après lecture du paiement chez lui) : réservé au serveur
create or replace function public.confirm_subscription_online(p_invoice uuid, p_provider text, p_provider_ref text, p_amount numeric, p_currency text,
  p_method text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  select * into inv from public.subscription_invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable' using errcode = '22023'; end if;
  if inv.status = 'paid' and inv.payment_ref = p_provider || ':' || p_provider_ref then return 0; end if;  -- notification répétée
  if inv.status <> 'open' or upper(coalesce(p_currency, '')) <> inv.currency or p_amount is distinct from inv.amount then
    perform private.notify_finance('payment_attention', 'Paiement d''abonnement à vérifier',
      format('Facture %s : reçu %s %s chez %s (réf. %s) alors que la facture est %s pour %s %s', inv.number, p_amount, upper(p_currency), p_provider, p_provider_ref, inv.status, inv.amount, inv.currency),
      jsonb_build_object('invoice_id', inv.id));
    return -1;
  end if;
  perform private.activate_subscription(inv.id, coalesce(p_method, 'other'), p_provider || ':' || p_provider_ref, p_provider, null);
  return 1;
end $$;

-- ============ 4. Annulation, reprise, annulation de facture ============
create or replace function public.cancel_subscription(p_store uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_subscriptions;
begin
  if private.store_owner(p_store) is distinct from auth.uid() then raise exception 'Seul le propriétaire peut annuler l''abonnement' using errcode = '42501'; end if;
  update public.seller_subscriptions set cancel_at_period_end = true, updated_at = now()
  where store_id = p_store and status = 'active' returning * into s;
  if not found then raise exception 'Aucun abonnement actif' using errcode = '22023'; end if;
  update public.subscription_invoices set status = 'void', void_reason = 'Abonnement annulé par le vendeur'
  where store_id = p_store and status = 'open' and kind = 'renewal';
  perform private.notify_store(p_store, 'subscription_cancelled', 'Abonnement annulé',
    format('Votre formule reste active jusqu''au %s, puis votre boutique repasse en Free.', to_char(s.current_period_end at time zone 'Africa/Kinshasa', 'DD/MM/YYYY')),
    jsonb_build_object('subscription_id', s.id));
  return jsonb_build_object('until', s.current_period_end);
end $$;

create or replace function public.resume_subscription(p_store uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.store_owner(p_store) is distinct from auth.uid() then raise exception 'Permission refusée' using errcode = '42501'; end if;
  update public.seller_subscriptions set cancel_at_period_end = false, updated_at = now()
  where store_id = p_store and status = 'active' and cancel_at_period_end and current_period_end > now();
  if not found then raise exception 'Aucun abonnement annulé à reprendre' using errcode = '22023'; end if;
end $$;

create or replace function public.void_subscription_invoice(p_invoice uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices;
begin
  select * into inv from public.subscription_invoices where id = p_invoice;
  if not found then raise exception 'Facture introuvable' using errcode = '22023'; end if;
  if not (private.has_permission('payments.manage') or private.store_owner(inv.store_id) = auth.uid()) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  update public.subscription_invoices set status = 'void', void_reason = left(coalesce(nullif(trim(p_reason), ''), 'Annulée'), 300)
  where id = inv.id and status = 'open';
  if not found then raise exception 'Seule une facture ouverte peut être annulée' using errcode = '22023'; end if;
end $$;

-- ============ 5. Échéances : rappels, factures de renouvellement, expiration (toutes les heures) ============
create or replace function private.subscriptions_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_subscriptions; inv public.subscription_invoices; d int; v_days int[]; n_inv int := 0; n_rem int := 0; n_exp int := 0;
begin
  perform set_config('elengi.finance', 'on', true);
  select coalesce(array_agg(x::int order by x::int desc), array[7, 1]) into v_days
  from jsonb_array_elements_text(coalesce((select value from public.platform_settings where key = 'subscription_reminder_days'), '[7,1]'::jsonb)) x;
  -- Rappels et facture de renouvellement
  for s in select * from public.seller_subscriptions where status = 'active' and not cancel_at_period_end and current_period_end > now() loop
    foreach d in array v_days loop
      if s.current_period_end <= now() + make_interval(days => d)
         and not exists (select 1 from public.notifications n where n.kind = 'subscription_reminder'
                         and n.data ->> 'subscription_id' = s.id::text and n.data ->> 'period_end' = s.current_period_end::text and (n.data ->> 'days')::int <= d) then
        if not exists (select 1 from public.subscription_invoices i where i.store_id = s.store_id and i.status = 'open') then
          begin
            inv := private.create_subscription_invoice(s.store_id, s.plan_key, s.period, 'renewal', s.current_period_end, s.id);
            n_inv := n_inv + 1;
          exception when invalid_parameter_value then null;  -- formule sans prix pour cette durée : rappel seulement
          end;
        end if;
        perform private.notify_store(s.store_id, 'subscription_reminder', 'Votre formule arrive à échéance',
          format('Votre formule expire le %s. Payez la facture de renouvellement pour garder ses avantages ; sans paiement, la boutique repasse en Free.',
                 to_char(s.current_period_end at time zone 'Africa/Kinshasa', 'DD/MM/YYYY')),
          jsonb_build_object('subscription_id', s.id, 'period_end', s.current_period_end::text, 'days', d));
        n_rem := n_rem + 1;
        exit;
      end if;
    end loop;
  end loop;
  -- Fin de période sans paiement : retour en Free
  for s in select * from public.seller_subscriptions where status = 'active' and current_period_end <= now() for update loop
    update public.seller_subscriptions set status = case when cancel_at_period_end then 'cancelled' else 'expired' end, ended_at = now(), updated_at = now()
    where id = s.id;
    update public.stores set plan_key = 'free' where id = s.store_id and plan_key = s.plan_key;
    update public.subscription_invoices set status = 'expired' where store_id = s.store_id and status = 'open' and kind = 'renewal';
    perform private.notify_store(s.store_id, 'subscription_expired', 'Formule terminée',
      'Votre boutique est repassée en formule Free. Vous pouvez reprendre une formule payante à tout moment depuis « Mon abonnement ».',
      jsonb_build_object('subscription_id', s.id));
    n_exp := n_exp + 1;
  end loop;
  -- Factures de souscription non payées à temps
  update public.subscription_invoices set status = 'expired' where status = 'open' and kind <> 'renewal' and due_at <= now();
  return jsonb_build_object('invoices', n_inv, 'reminders', n_rem, 'expired', n_exp);
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'elengi-abonnements';
    perform cron.schedule('elengi-abonnements', '23 * * * *', 'select private.subscriptions_tick()');
  end if;
end $$;

-- ============ 6. Limites des formules ============
create or replace function private.plan_limit(p_store uuid, p_key text) returns int
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p.limits -> p_key) = 'number' then (p.limits ->> p_key)::int end
  from public.stores s join public.seller_plans p on p.key = s.plan_key where s.id = p_store;
$$;

create or replace function private.guard_plan_products() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; n int;
begin
  if auth.uid() is null or private.is_system() or private.has_permission('catalog.manage') then return new; end if;
  lim := private.plan_limit(new.store_id, 'max_products');
  if lim is null then return new; end if;
  select count(*) into n from public.products where store_id = new.store_id and status <> 'archived';
  if n >= lim then
    raise exception 'Votre formule permet % produits au maximum. Passez à une formule supérieure dans « Mon abonnement » ou archivez des produits.', lim
      using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists products_plan_limit on public.products;
create trigger products_plan_limit before insert on public.products for each row execute function private.guard_plan_products();

create or replace function private.guard_plan_team() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; n int;
begin
  if auth.uid() is null or private.is_system() or new.role = 'owner' then return new; end if;
  lim := private.plan_limit(new.store_id, 'max_team');
  if lim is null then return new; end if;
  select count(*) into n from public.store_members where store_id = new.store_id;
  if n >= lim then
    raise exception 'Votre formule permet % membres d''équipe au maximum. Passez à une formule supérieure pour en ajouter.', lim using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists store_members_plan_limit on public.store_members;
create trigger store_members_plan_limit before insert on public.store_members for each row execute function private.guard_plan_team();

-- ============ 7. Lectures ============
create or replace function public.seller_subscription(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_store_member(p_store) or private.has_permission('payments.read') or private.has_permission('sellers.read')) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'plan_key', (select plan_key from public.stores where id = p_store),
    'is_owner', private.store_owner(p_store) = auth.uid(),
    'subscription', (select to_jsonb(s) from public.seller_subscriptions s where s.store_id = p_store and s.status = 'active'),
    'open_invoice', (select to_jsonb(i) from public.subscription_invoices i where i.store_id = p_store and i.status = 'open'),
    'invoices', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from (select * from public.subscription_invoices
                  where store_id = p_store order by created_at desc limit 24) i), '[]'::jsonb),
    'usage', jsonb_build_object(
      'products', (select count(*) from public.products where store_id = p_store and status <> 'archived'),
      'team', (select count(*) from public.store_members where store_id = p_store)),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('key', p.key, 'name', p.name, 'tier', p.tier, 'price_month', p.price_month,
        'price_year', p.price_year, 'currency', p.currency, 'limits', p.limits, 'features', p.features,
        'commission', (select r.rate from public.commission_rules r where r.scope = 'plan' and r.plan_key = p.key
                         and r.starts_at <= now() and (r.ends_at is null or r.ends_at > now()) order by r.priority desc, r.starts_at desc limit 1))
        order by p.sort) from public.seller_plans p where p.is_active and p.is_public), '[]'::jsonb),
    'pay_to', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

create or replace function public.subscription_invoice(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare inv public.subscription_invoices;
begin
  select * into inv from public.subscription_invoices where id = p_invoice;
  if not found then raise exception 'Facture introuvable' using errcode = '22023'; end if;
  if not (private.is_store_member(inv.store_id) or private.has_permission('payments.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return to_jsonb(inv) || jsonb_build_object(
    'plan_name', (select name from public.seller_plans where key = inv.plan_key),
    'store', (select jsonb_build_object('name', s.name, 'city', s.city, 'country', s.country_code, 'legal_name', sp.legal_name,
                'address', sp.address, 'tax_id', sp.tax_id, 'rccm', sp.rccm, 'id_nat', sp.id_nat)
              from public.stores s left join public.store_private sp on sp.store_id = s.id where s.id = inv.store_id),
    'pay_to', (select value from public.platform_settings where key = 'bank_transfer_details'),
    'support_email', (select value #>> '{}' from public.platform_settings where key = 'support_email'));
end $$;

create or replace function public.admin_subscriptions(p_status text default null, p_search text default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission('payments.read') or private.has_permission('sellers.read')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'counts', (select jsonb_object_agg(plan_key, n) from (select plan_key, count(*) n from public.stores group by plan_key) x),
    'subscriptions', coalesce((select jsonb_agg(x order by x.current_period_end) from (
        select s.*, st.name as store_name from public.seller_subscriptions s join public.stores st on st.id = s.store_id
        where (p_status is null or s.status = p_status) and (p_search is null or st.name ilike '%' || p_search || '%')
        order by s.current_period_end limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select i.*, st.name as store_name from public.subscription_invoices i join public.stores st on st.id = i.store_id
        where (p_search is null or st.name ilike '%' || p_search || '%')
        order by (i.status = 'open') desc, i.created_at desc limit 200) x), '[]'::jsonb),
    'revenue', coalesce((select jsonb_agg(x) from (
        select currency, sum(amount) filter (where paid_at >= date_trunc('month', now())) as this_month, sum(amount) as total
        from public.subscription_invoices where status = 'paid' group by currency) x), '[]'::jsonb));
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'public.subscribe_plan(uuid, text, text)', 'public.confirm_subscription_payment(uuid, text, numeric, text)',
    'public.cancel_subscription(uuid)', 'public.resume_subscription(uuid)', 'public.void_subscription_invoice(uuid, text)',
    'public.seller_subscription(uuid)', 'public.subscription_invoice(uuid)', 'public.admin_subscriptions(text, text, int, int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.confirm_subscription_online(uuid, text, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.confirm_subscription_online(uuid, text, text, numeric, text, text) to service_role;
