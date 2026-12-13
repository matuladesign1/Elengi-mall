-- ELENGI · Module 5 : connecteurs de paiement.
-- 1. Une tentative de paiement en ligne peut régler des commandes, une facture d'abonnement ou une recharge publicitaire.
-- 2. Journal des notifications des prestataires (Stripe, CinetPay), avec dédoublonnage par identifiant d'événement.
-- 3. État de chaque prestataire, tenu par le serveur de paiement : clés présentes, mode test ou réel, dernière notification
--    signée reçue, dernier contrôle réussi. « Vérifié » n'est posé qu'après un vrai paiement relu chez le prestataire.
-- 4. Rapprochement : écarts entre tentatives, paiements, commandes et grand livre, et relances des paiements restés en attente.
-- Rien ici ne marque un paiement comme reçu sur la seule parole du navigateur : la confirmation reste réservée au serveur,
-- après lecture chez le prestataire.

-- ============ 1. Tentatives : commandes, abonnement ou publicité ============
alter table public.payment_attempts
  add column if not exists purpose text not null default 'orders',
  add column if not exists invoice_id uuid references public.subscription_invoices(id),
  add column if not exists topup_id uuid references public.ad_topups(id),
  add column if not exists checked_at timestamptz;
alter table public.payment_attempts drop constraint if exists payment_attempts_order_ids_check;
alter table public.payment_attempts drop constraint if exists payment_attempts_purpose_check;
alter table public.payment_attempts add constraint payment_attempts_purpose_check check (
  (purpose = 'orders' and cardinality(order_ids) between 1 and 20 and invoice_id is null and topup_id is null)
  or (purpose = 'subscription' and cardinality(order_ids) = 0 and invoice_id is not null and topup_id is null)
  or (purpose = 'ads_topup' and cardinality(order_ids) = 0 and topup_id is not null and invoice_id is null));
create index if not exists payment_attempts_invoice_idx on public.payment_attempts (invoice_id) where invoice_id is not null;
create index if not exists payment_attempts_topup_idx on public.payment_attempts (topup_id) where topup_id is not null;

-- Paiement en ligne d'une facture d'abonnement ou d'une recharge publicitaire, par le propriétaire de la boutique
create or replace function public.start_purpose_payment(p_purpose text, p_id uuid, p_provider text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_store uuid; v_amount numeric; v_cur text; v_status text; v_number text; v_id uuid;
  v_accepted jsonb := coalesce((select value from public.platform_settings where key = 'accepted_payment_methods'), '[]'::jsonb);
begin
  if uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if p_provider not in ('stripe', 'cinetpay') then raise exception 'Prestataire inconnu' using errcode = '22023'; end if;
  if p_purpose = 'subscription' then
    select store_id, amount, currency, status, number into v_store, v_amount, v_cur, v_status, v_number
    from public.subscription_invoices where id = p_id;
  elsif p_purpose = 'ads_topup' then
    select store_id, amount, currency, status, number into v_store, v_amount, v_cur, v_status, v_number
    from public.ad_topups where id = p_id;
  else
    raise exception 'Objet de paiement inconnu' using errcode = '22023';
  end if;
  if v_store is null then raise exception 'Facture introuvable' using errcode = '22023'; end if;
  if private.store_owner(v_store) is distinct from uid then raise exception 'Seul le propriétaire de la boutique peut payer' using errcode = '42501'; end if;
  if v_status <> 'open' then raise exception 'Cette facture n''attend plus de paiement' using errcode = '22023'; end if;
  if p_provider = 'stripe' and not v_accepted ? 'card' then
    raise exception 'Le paiement par carte n''est pas encore activé par Elengi Mall' using errcode = '22023';
  end if;
  if p_provider = 'cinetpay' and not (v_accepted ?| array['mpesa','airtel_money','orange_money','afrimoney','mobile_money']) then
    raise exception 'Le paiement par mobile money n''est pas encore activé par Elengi Mall' using errcode = '22023';
  end if;
  if p_provider = 'cinetpay' and (
       (v_cur = 'USD' and (v_amount < 1 or v_amount > 3000)) or (v_cur = 'CDF' and (v_amount < 100 or v_amount > 2000000)) or v_cur not in ('USD', 'CDF')) then
    raise exception 'Le mobile money accepte de 1 à 3 000 USD ou de 100 à 2 000 000 CDF par paiement' using errcode = '22023';
  end if;
  if p_provider = 'cinetpay' and (v_amount <> trunc(v_amount) or (v_cur = 'CDF' and mod(v_amount, 5) <> 0)) then
    raise exception 'Le mobile money n''accepte que des montants entiers (multiples de 5 en CDF) : payez par carte ou par virement' using errcode = '22023';
  end if;
  if (select count(*) from public.payment_attempts where payer_id = uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Trop de tentatives de paiement : réessayez dans une heure' using errcode = '22023';
  end if;
  -- Une seule tentative ouverte à la fois pour une même facture
  update public.payment_attempts set status = 'cancelled', failure_reason = 'Remplacée par une nouvelle tentative', updated_at = now()
   where payer_id = uid and status in ('pending', 'requires_action')
     and ((p_purpose = 'subscription' and invoice_id = p_id) or (p_purpose = 'ads_topup' and topup_id = p_id));
  insert into public.payment_attempts (payer_id, provider, method, purpose, order_ids, invoice_id, topup_id, amount, currency)
  values (uid, p_provider, case when p_provider = 'stripe' then 'card'::public.payment_method end, p_purpose, '{}',
          case when p_purpose = 'subscription' then p_id end, case when p_purpose = 'ads_topup' then p_id end, v_amount, v_cur)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', v_amount, 'currency', v_cur, 'numbers', jsonb_build_array(v_number), 'purpose', p_purpose);
end $$;

-- Confirmation : inchangée pour les commandes ; une facture ou une recharge passe par sa propre fonction serveur
create or replace function public.confirm_online_payment(p_attempt uuid, p_provider_ref text, p_amount numeric, p_currency text,
  p_method public.payment_method default null, p_payload jsonb default null) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.payment_attempts; o public.orders; n int := 0; v_left text[] := '{}'; v_m text; v_r int;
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
  if a.purpose <> 'orders' then
    v_m := coalesce(p_method, a.method)::text;
    if v_m is null or v_m not in ('mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'card') then
      v_m := case when a.provider = 'stripe' then 'card' else 'mobile_money' end;
    end if;
    if a.purpose = 'subscription' then
      v_r := public.confirm_subscription_online(a.invoice_id, a.provider, p_provider_ref, p_amount, upper(p_currency), v_m);
    else
      v_r := public.ads_topup_confirm_online(a.topup_id, a.provider, p_provider_ref, p_amount, upper(p_currency), v_m);
    end if;
    update public.payment_attempts set status = 'succeeded', provider_ref = coalesce(provider_ref, p_provider_ref),
      method = coalesce(p_method, method), provider_payload = p_payload, updated_at = now(),
      attention = case when v_r < 0 then 'Payé alors que la facture n''attendait plus ce paiement : à vérifier ou rembourser' end
    where id = a.id;
    return case when v_r < 0 then -1 else 1 end;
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

-- ============ 2. Journal des notifications des prestataires ============
create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('stripe', 'cinetpay')),
  event_id text not null check (char_length(event_id) between 1 and 200),
  event_type text check (char_length(event_type) <= 120),
  signature text not null check (signature in ('valid', 'invalid', 'not_configured')),
  livemode boolean,
  status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'failed')),
  attempt_id uuid references public.payment_attempts(id),
  error text check (char_length(error) <= 500),
  payload jsonb,
  deliveries int not null default 1,
  received_at timestamptz not null default now(),
  last_received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id));
create index if not exists payment_webhook_events_recent_idx on public.payment_webhook_events (received_at desc);
create index if not exists payment_webhook_events_status_idx on public.payment_webhook_events (status, received_at desc);
alter table public.payment_webhook_events enable row level security;
drop policy if exists payment_webhook_events_read on public.payment_webhook_events;
create policy payment_webhook_events_read on public.payment_webhook_events for select to authenticated
  using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.payment_webhook_events from anon, authenticated;

-- Enregistre une notification. « duplicate » : déjà traitée avec succès, ne rien refaire.
create or replace function public.webhook_begin(p_provider text, p_event_id text, p_type text, p_signature text,
  p_livemode boolean default null, p_payload jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_status text; v_new boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  insert into public.payment_webhook_events (provider, event_id, event_type, signature, livemode, payload)
  values (p_provider, left(p_event_id, 200), left(p_type, 120), p_signature, p_livemode, p_payload)
  on conflict (provider, event_id) do update set deliveries = public.payment_webhook_events.deliveries + 1, last_received_at = now(),
    signature = case when excluded.signature = 'valid' then 'valid' else public.payment_webhook_events.signature end
  returning id, status, (xmax = 0) into v_id, v_status, v_new;
  return jsonb_build_object('id', v_id, 'duplicate', not v_new and v_status in ('processed', 'ignored'));
end $$;

create or replace function public.webhook_finish(p_id uuid, p_status text, p_attempt uuid default null, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  if p_status not in ('processed', 'ignored', 'failed') then raise exception 'État inconnu' using errcode = '22023'; end if;
  update public.payment_webhook_events set status = p_status, attempt_id = coalesce(p_attempt, attempt_id),
    error = left(p_error, 500), processed_at = now()
  where id = p_id;
  if p_status = 'failed' then
    perform private.notify_finance('payment_attention', 'Notification de paiement en échec',
      coalesce(left(p_error, 200), 'Le traitement d''une notification du prestataire a échoué'), jsonb_build_object('webhook_event_id', p_id));
  end if;
end $$;

-- ============ 3. État des prestataires ============
create table if not exists public.payment_provider_status (
  provider text primary key check (provider in ('stripe', 'cinetpay')),
  key_present boolean not null default false,
  webhook_secret_present boolean not null default false,
  mode text check (mode in ('test', 'live')),
  last_config_at timestamptz,
  last_webhook_ok_at timestamptz,
  last_rejected_at timestamptz,
  rejected_count int not null default 0,
  last_check_ok_at timestamptz,
  last_check_error text check (char_length(last_check_error) <= 300),
  last_check_error_at timestamptz,
  verified_at timestamptz,
  verified_mode text check (verified_mode in ('test', 'live')),
  updated_at timestamptz not null default now());
insert into public.payment_provider_status (provider) values ('stripe'), ('cinetpay') on conflict do nothing;
alter table public.payment_provider_status enable row level security;
drop policy if exists payment_provider_status_read on public.payment_provider_status;
create policy payment_provider_status_read on public.payment_provider_status for select to authenticated
  using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.payment_provider_status from anon, authenticated;

-- Le serveur de paiement signale ce qu'il voit. « verified » : un vrai paiement relu chez le prestataire a été confirmé.
create or replace function public.provider_status_report(p_provider text, p_event text, p_info jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare v_mode text := case when p_info ->> 'mode' in ('test', 'live') then p_info ->> 'mode' end;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  if p_event = 'config' then
    update public.payment_provider_status set key_present = coalesce((p_info ->> 'key_present')::boolean, false),
      webhook_secret_present = coalesce((p_info ->> 'webhook_secret_present')::boolean, false),
      mode = v_mode, last_config_at = now(), updated_at = now() where provider = p_provider;
  elsif p_event = 'webhook_ok' then
    update public.payment_provider_status set last_webhook_ok_at = now(), mode = coalesce(v_mode, mode), updated_at = now() where provider = p_provider;
  elsif p_event = 'webhook_rejected' then
    update public.payment_provider_status set last_rejected_at = now(), rejected_count = rejected_count + 1, updated_at = now() where provider = p_provider;
  elsif p_event = 'check_ok' then
    update public.payment_provider_status set last_check_ok_at = now(), mode = coalesce(v_mode, mode), updated_at = now() where provider = p_provider;
  elsif p_event = 'check_error' then
    update public.payment_provider_status set last_check_error = left(p_info ->> 'error', 300), last_check_error_at = now(), updated_at = now()
    where provider = p_provider;
  elsif p_event = 'verified' then
    update public.payment_provider_status set verified_at = coalesce(case when verified_mode = v_mode then verified_at end, now()),
      verified_mode = coalesce(v_mode, verified_mode), updated_at = now() where provider = p_provider;
  else
    raise exception 'Événement inconnu' using errcode = '22023';
  end if;
end $$;

-- ============ 4. Rapprochement ============
create table if not exists public.payment_reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  run_by uuid references auth.users(id),
  checked int not null default 0,
  confirmed int not null default 0,
  closed int not null default 0,
  still_pending int not null default 0,
  errors int not null default 0,
  details jsonb,
  created_at timestamptz not null default now());
create index if not exists payment_reconciliation_runs_recent_idx on public.payment_reconciliation_runs (created_at desc);
alter table public.payment_reconciliation_runs enable row level security;
drop policy if exists payment_reconciliation_runs_read on public.payment_reconciliation_runs;
create policy payment_reconciliation_runs_read on public.payment_reconciliation_runs for select to authenticated
  using ((select private.has_permission('payments.read')));
revoke insert, update, delete on public.payment_reconciliation_runs from anon, authenticated;

create or replace function public.reconciliation_run_record(p_by uuid, p_result jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  insert into public.payment_reconciliation_runs (run_by, checked, confirmed, closed, still_pending, errors, details)
  values (p_by, coalesce((p_result ->> 'checked')::int, 0), coalesce((p_result ->> 'confirmed')::int, 0), coalesce((p_result ->> 'closed')::int, 0),
          coalesce((p_result ->> 'still_pending')::int, 0), coalesce((p_result ->> 'errors')::int, 0), p_result -> 'details')
  returning id into v_id;
  return v_id;
end $$;

-- Le serveur vérifie que la personne qui lance une relance en a le droit
create or replace function public.can_manage_payments(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.role(), '') = 'service_role' and exists (
    select 1 from public.user_roles ur where ur.user_id = p_user
      and (ur.role_key in ('owner', 'super_admin')
           or ur.role_key in (select rp.role_key from public.role_permissions rp where rp.permission_key = 'payments.manage')))
$$;

create or replace function public.admin_payment_reconciliation(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d int := least(greatest(coalesce(p_days, 30), 1), 365); v_from timestamptz;
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  v_from := now() - make_interval(days => d);
  return jsonb_build_object(
    'days', d,
    'providers', coalesce((select jsonb_agg(to_jsonb(s) order by s.provider) from public.payment_provider_status s), '[]'::jsonb),
    'totals', coalesce((select jsonb_agg(x order by x.provider, x.currency) from (
        select a.provider, a.currency,
          count(*) filter (where a.status = 'succeeded') as succeeded,
          coalesce(sum(a.amount) filter (where a.status = 'succeeded'), 0) as succeeded_amount,
          count(*) filter (where a.status in ('pending', 'requires_action')) as open,
          count(*) filter (where a.status = 'failed') as failed,
          count(*) filter (where a.status in ('cancelled', 'expired')) as abandoned
        from public.payment_attempts a where a.created_at > v_from group by a.provider, a.currency) x), '[]'::jsonb),
    -- Tentative réussie pour des commandes sans aucun paiement enregistré (hors cas déjà signalés)
    'attempt_without_payment', coalesce((select jsonb_agg(jsonb_build_object('attempt_id', a.id, 'provider', a.provider, 'ref', a.provider_ref,
          'amount', a.amount, 'currency', a.currency, 'at', a.updated_at) order by a.updated_at desc)
        from public.payment_attempts a
        where a.purpose = 'orders' and a.status = 'succeeded' and a.attention is null and a.updated_at > v_from
          and not exists (select 1 from public.payments p where p.provider_ref like a.provider || ':' || a.provider_ref || ':%')), '[]'::jsonb),
    -- Facture ou recharge payée en ligne mais toujours ouverte
    'purpose_not_applied', coalesce((select jsonb_agg(jsonb_build_object('attempt_id', a.id, 'purpose', a.purpose, 'provider', a.provider,
          'amount', a.amount, 'currency', a.currency, 'at', a.updated_at) order by a.updated_at desc)
        from public.payment_attempts a
        where a.purpose <> 'orders' and a.status = 'succeeded' and a.attention is null and a.updated_at > v_from
          and ((a.purpose = 'subscription' and not exists (select 1 from public.subscription_invoices i where i.id = a.invoice_id and i.status = 'paid'))
            or (a.purpose = 'ads_topup' and not exists (select 1 from public.ad_topups t where t.id = a.topup_id and t.status = 'paid')))), '[]'::jsonb),
    -- Paiement confirmé sans écriture au grand livre, ou montant différent
    'payment_ledger_gap', coalesce((select jsonb_agg(x order by x.at desc) from (
        select p.id as payment_id, o.id as order_id, o.number, p.amount, p.currency, p.confirmed_at as at,
          (select sum(e.amount) from public.fin_entries e join public.fin_transactions t on t.id = e.transaction_id
             join public.fin_accounts acc on acc.id = e.account_id
           where t.order_id = o.id and t.kind = 'order_payment' and acc.kind = 'platform_cash') as ledger_cash
        from public.payments p join public.orders o on o.id = p.order_id
        where p.status = 'confirmed' and p.confirmed_at > v_from) x
      where x.ledger_cash is distinct from x.amount), '[]'::jsonb),
    -- Commandes marquées payées sans paiement confirmé
    'paid_order_without_payment', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'number', o.number, 'total', o.total,
          'currency', o.currency, 'status', o.status, 'paid_at', o.paid_at) order by o.paid_at desc)
        from public.orders o
        where o.paid_at > v_from and not exists (select 1 from public.payments p where p.order_id = o.id and p.status = 'confirmed')), '[]'::jsonb),
    -- Tentatives restées ouvertes plus de deux heures
    'stuck', coalesce((select jsonb_agg(jsonb_build_object('attempt_id', a.id, 'purpose', a.purpose, 'provider', a.provider, 'status', a.status,
          'amount', a.amount, 'currency', a.currency, 'created_at', a.created_at, 'checked_at', a.checked_at) order by a.created_at)
        from public.payment_attempts a
        where a.status in ('pending', 'requires_action') and a.provider_ref is not null
          and a.created_at < now() - interval '2 hours' and a.created_at > v_from), '[]'::jsonb),
    'attention', coalesce((select jsonb_agg(jsonb_build_object('attempt_id', a.id, 'purpose', a.purpose, 'provider', a.provider, 'ref', a.provider_ref,
          'amount', a.amount, 'currency', a.currency, 'attention', a.attention, 'at', a.updated_at) order by a.updated_at desc)
        from public.payment_attempts a where a.attention is not null and a.attention_resolved_at is null), '[]'::jsonb),
    'webhook_failures', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'provider', w.provider, 'event_type', w.event_type,
          'error', w.error, 'at', w.last_received_at, 'deliveries', w.deliveries) order by w.last_received_at desc)
        from (select * from public.payment_webhook_events where status = 'failed' and last_received_at > v_from order by last_received_at desc limit 50) w), '[]'::jsonb),
    'webhooks', jsonb_build_object(
      'received', (select count(*) from public.payment_webhook_events where received_at > v_from),
      'processed', (select count(*) from public.payment_webhook_events where received_at > v_from and status = 'processed'),
      'duplicates', (select coalesce(sum(deliveries - 1), 0) from public.payment_webhook_events where received_at > v_from),
      'invalid_signature', (select count(*) from public.payment_webhook_events where received_at > v_from and signature = 'invalid')),
    'runs', coalesce((select jsonb_agg(to_jsonb(r) - 'details' order by r.created_at desc)
        from (select * from public.payment_reconciliation_runs order by created_at desc limit 10) r), '[]'::jsonb));
end $$;

create or replace function public.admin_webhook_events(p_provider text default null, p_status text default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.last_received_at desc) from (
    select w.id, w.provider, w.event_id, w.event_type, w.signature, w.livemode, w.status, w.attempt_id, w.error, w.deliveries,
           w.received_at, w.last_received_at, w.processed_at
    from public.payment_webhook_events w
    where (p_provider is null or w.provider = p_provider) and (p_status is null or w.status = p_status)
    order by w.last_received_at desc limit least(greatest(coalesce(p_limit, 100), 1), 500)) x), '[]'::jsonb);
end $$;

-- ============ 5. Droits ============
do $$ declare f text; begin
  foreach f in array array['public.start_purpose_payment(text, uuid, text)', 'public.admin_payment_reconciliation(int)',
                           'public.admin_webhook_events(text, text, int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.confirm_online_payment(uuid, text, numeric, text, public.payment_method, jsonb)',
                           'public.webhook_begin(text, text, text, text, boolean, jsonb)', 'public.webhook_finish(uuid, text, uuid, text)',
                           'public.provider_status_report(text, text, jsonb)', 'public.reconciliation_run_record(uuid, jsonb)',
                           'public.can_manage_payments(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
