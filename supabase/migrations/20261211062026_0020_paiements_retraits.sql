-- Elengi Mall · 0020 · Paiements en ligne, retraits des vendeurs, trésorerie et accès rapides
-- Cartes Stripe (seuls la marque, les 4 derniers chiffres et l'expiration sont conservés ; le numéro reste chez Stripe)
-- et mobile money CinetPay. Une commande ne passe « payée » que sur confirmation du serveur après vérification
-- auprès du prestataire : aucun client ne peut confirmer un paiement lui-même.
-- Les vendeurs enregistrent un compte de reversement (banque ou mobile money), utilisable 72 heures après son ajout,
-- et demandent le retrait de leur disponible ; l'équipe finance le paie avec la double validation.

-- Mobile money dont l'opérateur est choisi sur la page du prestataire
alter type public.payment_method add value if not exists 'mobile_money';

-- ============ 1. Clients et cartes enregistrées ============
create table public.payment_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer text unique,
  created_at timestamptz not null default now());
alter table public.payment_customers enable row level security;
revoke all on public.payment_customers from anon, authenticated;

create table public.payment_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'stripe' check (provider = 'stripe'),
  provider_method text not null unique,
  brand text not null check (char_length(brand) <= 30),
  last4 text not null check (last4 ~ '^[0-9]{4}$'),
  exp_month int not null check (exp_month between 1 and 12),
  exp_year int not null check (exp_year between 2000 and 2100),
  funding text check (char_length(funding) <= 20), country text check (char_length(country) <= 2),
  fingerprint text check (char_length(fingerprint) <= 64),
  is_default boolean not null default false,
  created_at timestamptz not null default now());
create index payment_cards_user_idx on public.payment_cards (user_id, created_at desc);
create unique index payment_cards_one_default on public.payment_cards (user_id) where is_default;
create unique index payment_cards_same_card on public.payment_cards (user_id, fingerprint) where fingerprint is not null;
alter table public.payment_cards enable row level security;
create policy payment_cards_read on public.payment_cards for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.payment_cards from anon, authenticated;

-- ============ 2. Tentatives de paiement en ligne ============
-- Une tentative couvre une ou plusieurs commandes du même acheteur, dans une même devise.
create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references auth.users(id),
  provider text not null check (provider in ('stripe','cinetpay')),
  method public.payment_method,
  order_ids uuid[] not null check (cardinality(order_ids) between 1 and 20),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null references public.currencies(code),
  provider_ref text unique,
  status text not null default 'pending' check (status in ('pending','requires_action','succeeded','failed','cancelled','expired')),
  attention text check (char_length(attention) <= 300),
  attention_note text check (char_length(attention_note) <= 500),
  attention_resolved_by uuid references auth.users(id),
  attention_resolved_at timestamptz,
  failure_reason text check (char_length(failure_reason) <= 500),
  provider_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (provider <> 'stripe' or method = 'card'));
create index payment_attempts_payer_idx on public.payment_attempts (payer_id, created_at desc);
create index payment_attempts_status_idx on public.payment_attempts (status, created_at desc);
create index payment_attempts_orders_idx on public.payment_attempts using gin (order_ids);
alter table public.payment_attempts enable row level security;
create policy payment_attempts_read on public.payment_attempts for select to authenticated
  using (payer_id = (select auth.uid()) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.payment_attempts from anon, authenticated;

-- Membres de l'équipe à prévenir pour une question d'argent
create or replace function private.notify_finance(p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select distinct ur.user_id, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from public.user_roles ur
  where ur.role_key in ('owner', 'super_admin')
     or ur.role_key in (select rp.role_key from public.role_permissions rp where rp.permission_key = 'payments.manage');
$$;

-- Ouvre une tentative pour des commandes de l'acheteur connecté ; le montant est toujours calculé ici, jamais reçu du client.
create or replace function public.start_online_payment(p_orders uuid[], p_provider text, p_method public.payment_method default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_n int; v_cur text; v_cur2 text; v_total numeric; v_id uuid; v_numbers text[];
  v_accepted jsonb := coalesce((select value from public.platform_settings where key = 'accepted_payment_methods'), '[]'::jsonb);
  v_method public.payment_method := case when p_provider = 'stripe' then 'card'::public.payment_method else p_method end;
begin
  if uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if p_provider not in ('stripe', 'cinetpay') then raise exception 'Prestataire inconnu' using errcode = '22023'; end if;
  if p_orders is null or cardinality(p_orders) not between 1 and 20 then raise exception 'Choisissez de 1 à 20 commandes' using errcode = '22023'; end if;
  if p_provider = 'stripe' and not v_accepted ? 'card' then
    raise exception 'Le paiement par carte n''est pas encore activé par Elengi Mall' using errcode = '22023';
  end if;
  if p_provider = 'cinetpay' and not (v_accepted ?| array['mpesa','airtel_money','orange_money','afrimoney','mobile_money']) then
    raise exception 'Le paiement par mobile money n''est pas encore activé par Elengi Mall' using errcode = '22023';
  end if;
  select count(*), min(currency), max(currency), sum(total), array_agg(number order by number)
    into v_n, v_cur, v_cur2, v_total, v_numbers
  from public.orders where id = any(p_orders) and buyer_id = uid and status = 'pending_payment';
  if v_n <> cardinality(array(select distinct unnest(p_orders))) then
    raise exception 'Une des commandes n''existe pas, ne vous appartient pas ou n''attend plus de paiement' using errcode = '22023';
  end if;
  if v_cur <> v_cur2 then raise exception 'Payez séparément les commandes de devises différentes' using errcode = '22023'; end if;
  if p_provider = 'cinetpay' and (
       (v_cur = 'USD' and (v_total < 1 or v_total > 3000)) or (v_cur = 'CDF' and (v_total < 100 or v_total > 2000000)) or v_cur not in ('USD', 'CDF')) then
    raise exception 'Le mobile money accepte de 1 à 3 000 USD ou de 100 à 2 000 000 CDF par paiement' using errcode = '22023';
  end if;
  if p_provider = 'cinetpay' and (v_total <> trunc(v_total) or (v_cur = 'CDF' and mod(v_total, 5) <> 0)) then
    raise exception 'Le mobile money n''accepte que des montants entiers (multiples de 5 en CDF) : payez cette commande par carte ou par virement' using errcode = '22023';
  end if;
  -- Une seule tentative ouverte à la fois pour une même commande
  update public.payment_attempts set status = 'cancelled', failure_reason = 'Remplacée par une nouvelle tentative', updated_at = now()
   where payer_id = uid and status in ('pending', 'requires_action') and order_ids && p_orders;
  insert into public.payment_attempts (payer_id, provider, method, order_ids, amount, currency)
  values (uid, p_provider, v_method, p_orders, v_total, v_cur) returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', v_total, 'currency', v_cur, 'numbers', to_jsonb(v_numbers));
end $$;

-- Confirmation : appelée seulement par les fonctions serveur, après lecture du paiement chez le prestataire.
create or replace function public.confirm_online_payment(p_attempt uuid, p_provider_ref text, p_amount numeric, p_currency text,
  p_method public.payment_method default null, p_payload jsonb default null) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.payment_attempts; o public.orders; n int := 0; v_left text[] := '{}';
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  select * into a from public.payment_attempts where id = p_attempt for update;
  if not found then raise exception 'Tentative de paiement inconnue' using errcode = '22023'; end if;
  if a.status = 'succeeded' then return 0; end if;
  if upper(coalesce(p_currency, '')) <> a.currency or p_amount is distinct from a.amount then
    update public.payment_attempts set attention = 'Montant reçu différent du montant attendu : vérifier chez le prestataire',
      provider_payload = p_payload, updated_at = now() where id = a.id;
    perform private.notify_finance('payment_attention', 'Paiement en ligne à vérifier',
      format('Reçu %s %s pour %s %s attendus', p_amount, upper(p_currency), a.amount, a.currency), jsonb_build_object('attempt_id', a.id));
    return -1; -- rien n'est confirmé : l'équipe vérifie chez le prestataire
  end if;
  for o in select * from public.orders where id = any(a.order_ids) order by number for update loop
    if o.status = 'pending_payment' and o.buyer_id = a.payer_id then
      insert into public.payments (order_id, payer_id, method, provider, amount, currency, status, provider_ref, provider_payload, confirmed_at)
      values (o.id, o.buyer_id, coalesce(p_method, a.method, (case when a.provider = 'stripe' then 'card' else 'mobile_money' end)::public.payment_method), a.provider, o.total, o.currency, 'confirmed',
              a.provider || ':' || p_provider_ref || ':' || o.number, p_payload, now());
      update public.orders set status = 'paid', paid_at = now() where id = o.id;
      insert into public.payouts (store_id, order_id, amount, currency, status)
      values (o.store_id, o.id, o.total - o.commission_amount, o.currency, 'held') on conflict (order_id) do nothing;
      -- Textes dans la langue de chaque personne (private.txt, migration 0019) ; la notification part aussi sur le téléphone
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

create or replace function public.close_online_payment(p_attempt uuid, p_status text, p_reason text default null, p_payload jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur de paiement' using errcode = '42501'; end if;
  if p_status not in ('requires_action', 'failed', 'cancelled', 'expired') then raise exception 'État inconnu' using errcode = '22023'; end if;
  update public.payment_attempts set status = p_status, failure_reason = left(p_reason, 500),
    provider_payload = coalesce(p_payload, provider_payload), updated_at = now()
  where id = p_attempt and status not in ('succeeded');
end $$;

revoke execute on function public.start_online_payment(uuid[], text, public.payment_method) from public, anon;
grant execute on function public.start_online_payment(uuid[], text, public.payment_method) to authenticated;
revoke execute on function public.confirm_online_payment(uuid, text, numeric, text, public.payment_method, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_online_payment(uuid, text, numeric, text, public.payment_method, jsonb) to service_role;
revoke execute on function public.close_online_payment(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.close_online_payment(uuid, text, text, jsonb) to service_role;

-- ============ 3. Comptes de reversement des vendeurs ============
create table public.payout_accounts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('bank', 'mobile_money')),
  holder text not null check (char_length(holder) between 2 and 120),
  bank_name text check (char_length(bank_name) <= 120),
  account_number text check (char_length(account_number) <= 40),
  swift text check (swift ~ '^[A-Z0-9]{8}([A-Z0-9]{3})?$'),
  operator text check (operator in ('mpesa', 'airtel_money', 'orange_money', 'afrimoney')),
  phone text check (phone ~ '^\+[0-9]{9,15}$'),
  currency text references public.currencies(code),
  status text not null default 'active' check (status in ('active', 'revoked')),
  active_from timestamptz not null default now() + interval '72 hours',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((kind = 'bank' and bank_name is not null and account_number is not null and operator is null and phone is null)
      or (kind = 'mobile_money' and operator is not null and phone is not null and bank_name is null and account_number is null)));
create index payout_accounts_store_idx on public.payout_accounts (store_id, status);
alter table public.payout_accounts enable row level security;
create policy payout_accounts_read on public.payout_accounts for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.payout_accounts from anon, authenticated;

create or replace function private.store_owner(p_store uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select owner_id from public.stores where id = p_store $$;

create or replace function private.notify_store(p_store uuid, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select distinct u, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from (select owner_id u from public.stores where id = p_store
        union select m.user_id from public.store_members m where m.store_id = p_store) x where u is not null;
$$;

-- Seul le propriétaire de la boutique ajoute un compte ; il devient utilisable 72 heures plus tard et toute l'équipe est prévenue.
create or replace function public.add_payout_account(p_store uuid, p_kind text, p_holder text, p_bank_name text default null,
  p_account_number text default null, p_swift text default null, p_operator text default null, p_phone text default null,
  p_currency text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_acc text := nullif(regexp_replace(coalesce(p_account_number, ''), '[\s-]', '', 'g'), '');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g'), '');
begin
  if auth.uid() is null or private.store_owner(p_store) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut ajouter un compte de reversement' using errcode = '42501';
  end if;
  if (select count(*) from public.payout_accounts where store_id = p_store and status = 'active') >= 5 then
    raise exception 'Cinq comptes au maximum : retirez d''abord un ancien compte' using errcode = '22023';
  end if;
  if p_kind = 'bank' then
    if v_acc is null or v_acc !~ '^[A-Za-z0-9]{6,34}$' then raise exception 'Numéro de compte ou IBAN invalide' using errcode = '22023'; end if;
  elsif p_kind = 'mobile_money' then
    if v_phone is not null and v_phone !~ '^\+' then v_phone := '+243' || ltrim(v_phone, '0'); end if;
    if v_phone is null or v_phone !~ '^\+[0-9]{9,15}$' then raise exception 'Numéro de téléphone invalide (ex. +243 81 234 5678)' using errcode = '22023'; end if;
  else
    raise exception 'Type de compte inconnu' using errcode = '22023';
  end if;
  insert into public.payout_accounts (store_id, kind, holder, bank_name, account_number, swift, operator, phone, currency, created_by)
  values (p_store, p_kind, trim(p_holder), nullif(trim(coalesce(p_bank_name, '')), ''), case when p_kind = 'bank' then upper(v_acc) end,
          nullif(upper(trim(coalesce(p_swift, ''))), ''), case when p_kind = 'mobile_money' then p_operator end,
          case when p_kind = 'mobile_money' then v_phone end, nullif(p_currency, ''), auth.uid())
  returning id into v_id;
  perform private.notify_store(p_store, 'payout_account_added', 'Nouveau compte de reversement',
    'Un compte de reversement a été ajouté à votre boutique. Il sera utilisable dans 72 heures. Si ce n''est pas vous, contactez immédiatement Elengi Mall.',
    jsonb_build_object('account_id', v_id));
  return v_id;
end $$;

create or replace function public.remove_payout_account(p_account uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.payout_accounts;
begin
  select * into a from public.payout_accounts where id = p_account for update;
  if not found or private.store_owner(a.store_id) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut retirer un compte' using errcode = '42501';
  end if;
  if exists (select 1 from public.withdrawal_requests w where w.account_id = a.id and w.status in ('requested', 'awaiting_approval')) then
    raise exception 'Une demande de retrait en cours utilise ce compte : annulez-la d''abord' using errcode = '22023';
  end if;
  update public.payout_accounts set status = 'revoked', revoked_at = now() where id = a.id;
  perform private.notify_store(a.store_id, 'payout_account_removed', 'Compte de reversement retiré', null, jsonb_build_object('account_id', a.id));
end $$;

-- ============ 4. Demandes de retrait ============
create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  account_id uuid not null references public.payout_accounts(id),
  payout_ids uuid[] not null check (cardinality(payout_ids) between 1 and 500),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null references public.currencies(code),
  status text not null default 'requested' check (status in ('requested', 'awaiting_approval', 'paid', 'cancelled')),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  paid_reference text check (char_length(paid_reference) between 4 and 120),
  paid_by uuid references auth.users(id),
  paid_at timestamptz,
  approved_by uuid references auth.users(id),
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now());
create index withdrawal_requests_store_idx on public.withdrawal_requests (store_id, requested_at desc);
create index withdrawal_requests_status_idx on public.withdrawal_requests (status, requested_at);
create unique index withdrawal_requests_one_open on public.withdrawal_requests (store_id, currency) where status in ('requested', 'awaiting_approval');
alter table public.withdrawal_requests enable row level security;
create policy withdrawal_requests_read on public.withdrawal_requests for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('payments.read')));
revoke insert, update, delete on public.withdrawal_requests from anon, authenticated;

-- Versements réservés par une demande ouverte
create or replace function private.payout_in_open_request(p_payout uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.withdrawal_requests w where p_payout = any(w.payout_ids) and w.status in ('requested', 'awaiting_approval'));
$$;

-- Le vendeur (propriétaire) demande le retrait de tout son disponible dans une devise, vers un compte actif depuis 72 heures.
create or replace function public.request_withdrawal(p_account uuid, p_currency text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.payout_accounts; v_ids uuid[]; v_sum numeric; v_id uuid;
begin
  select * into a from public.payout_accounts where id = p_account;
  if not found or private.store_owner(a.store_id) is distinct from auth.uid() then
    raise exception 'Seul le propriétaire de la boutique peut demander un retrait' using errcode = '42501';
  end if;
  if a.status <> 'active' then raise exception 'Ce compte a été retiré' using errcode = '22023'; end if;
  if a.active_from > now() then
    raise exception 'Ce compte sera utilisable le % (délai de sécurité de 72 heures)', to_char(a.active_from at time zone 'Africa/Kinshasa', 'DD/MM/YYYY à HH24:MI') using errcode = '22023';
  end if;
  if a.currency is not null and a.currency <> p_currency then raise exception 'Ce compte reçoit seulement des %', a.currency using errcode = '22023'; end if;
  -- Verrou : un versement ne peut pas être libéré individuellement pendant qu'on le réserve ici
  perform 1 from public.payouts where store_id = a.store_id and status = 'releasable' and currency = p_currency for update;
  select array_agg(p.id order by p.created_at), sum(p.amount) into v_ids, v_sum
  from public.payouts p
  where p.store_id = a.store_id and p.status = 'releasable' and p.currency = p_currency and not private.payout_in_open_request(p.id)
    and not exists (select 1 from public.payout_releases r where r.payout_id = p.id and r.status = 'pending');
  if v_ids is null then raise exception 'Aucun montant disponible au retrait dans cette devise' using errcode = '22023'; end if;
  insert into public.withdrawal_requests (store_id, account_id, payout_ids, amount, currency, requested_by)
  values (a.store_id, a.id, v_ids, v_sum, p_currency, auth.uid()) returning id into v_id;
  perform private.notify_finance('withdrawal_requested', 'Demande de retrait',
    (select name from public.stores where id = a.store_id) || ' demande ' || v_sum || ' ' || p_currency, jsonb_build_object('request_id', v_id));
  return jsonb_build_object('id', v_id, 'amount', v_sum, 'currency', p_currency, 'count', cardinality(v_ids));
exception when unique_violation then
  raise exception 'Une demande de retrait dans cette devise est déjà en cours' using errcode = '22023';
end $$;

create or replace function public.cancel_withdrawal(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.withdrawal_requests;
begin
  select * into w from public.withdrawal_requests where id = p_request for update;
  if not found or private.store_owner(w.store_id) is distinct from auth.uid() then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if w.status <> 'requested' then raise exception 'Cette demande est déjà en cours de paiement' using errcode = '22023'; end if;
  update public.withdrawal_requests set status = 'cancelled', updated_at = now() where id = w.id;
end $$;

-- Libère les versements d'une demande, avec la référence du virement (fonction interne)
create or replace function private.release_withdrawal(w public.withdrawal_requests, p_requester uuid, p_decider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_pid uuid;
begin
  foreach v_pid in array w.payout_ids loop
    if (select status from public.payouts where id = v_pid) <> 'releasable' then
      raise exception 'Un versement de la demande n''est plus libérable : demande à revoir' using errcode = '22023';
    end if;
    insert into public.payout_releases (payout_id, reference, requested_by, requested_at, decided_by, decided_at, status, note)
    values (v_pid, w.paid_reference, p_requester, coalesce(w.paid_at, now()), p_decider, now(), 'approved', 'Demande de retrait ' || w.id);
    update public.payouts set status = 'released', released_at = now(), provider_ref = w.paid_reference where id = v_pid;
  end loop;
  update public.withdrawal_requests set status = 'paid', approved_by = p_decider, updated_at = now() where id = w.id;
  perform private.notify_store(w.store_id, 'withdrawal_paid', 'Retrait payé',
    format('%s %s envoyés sur votre compte. Référence du virement : %s', w.amount, w.currency, w.paid_reference), jsonb_build_object('request_id', w.id));
end $$;

-- Montant libéré par une seule personne pour une boutique sur 24 heures (contre le découpage en petits versements)
create or replace function private.single_released_usd(p_store uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(private.to_usd(p.amount, p.currency)), 0)
  from public.payout_releases r join public.payouts p on p.id = r.payout_id
  where p.store_id = p_store and r.status = 'approved' and r.decided_by = r.requested_by and r.decided_at > now() - interval '24 hours';
$$;

-- L'équipe finance a fait le virement : sous le seuil, la demande est payée ; au-delà, une seconde personne doit valider.
create or replace function public.withdrawal_pay(p_request uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare w public.withdrawal_requests; ref text := nullif(trim(coalesce(p_reference, '')), ''); lim numeric := private.payout_dual_limit(); usd numeric;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du virement effectué' using errcode = '22023'; end if;
  select * into w from public.withdrawal_requests where id = p_request for update;
  if not found or w.status <> 'requested' then raise exception 'Cette demande n''attend pas de paiement' using errcode = '22023'; end if;
  if (select status from public.payout_accounts where id = w.account_id) <> 'active' then
    raise exception 'Le compte de reversement a été retiré par le vendeur' using errcode = '22023';
  end if;
  usd := private.to_usd(w.amount, w.currency);
  update public.withdrawal_requests set paid_reference = ref, paid_by = auth.uid(), paid_at = now(), updated_at = now() where id = w.id
  returning * into w;
  if usd is not null and usd + private.single_released_usd(w.store_id) < lim then
    perform private.release_withdrawal(w, auth.uid(), auth.uid());
    return jsonb_build_object('paid', true);
  end if;
  update public.withdrawal_requests set status = 'awaiting_approval', updated_at = now() where id = w.id;
  return jsonb_build_object('paid', false);
end $$;

create or replace function public.withdrawal_decide(p_request uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.withdrawal_requests;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into w from public.withdrawal_requests where id = p_request for update;
  if not found or w.status <> 'awaiting_approval' then raise exception 'Cette demande n''attend pas de validation' using errcode = '22023'; end if;
  if w.paid_by = auth.uid() then raise exception 'La seconde validation doit venir d''une autre personne' using errcode = '42501'; end if;
  if p_approve then
    perform private.release_withdrawal(w, w.paid_by, auth.uid());
  else
    if nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'Indiquez la raison du refus' using errcode = '22023'; end if;
    update public.withdrawal_requests set status = 'requested', paid_reference = null, paid_by = null, paid_at = null,
      note = left(trim(p_note), 500), updated_at = now() where id = w.id;
  end if;
end $$;

-- Le versement individuel tient compte du même plafond sur 24 heures et ignore les versements réservés par une demande
create or replace function public.payout_release_request(p_payout uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare po public.payouts; ref text := nullif(trim(coalesce(p_reference, '')), ''); v_id uuid; lim numeric := private.payout_dual_limit(); usd numeric;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du virement effectué' using errcode = '22023'; end if;
  select * into po from public.payouts where id = p_payout for update;
  if not found then raise exception 'Versement introuvable' using errcode = '22023'; end if;
  if po.status <> 'releasable' then raise exception 'Ce versement n''est pas libérable' using errcode = '22023'; end if;
  if private.payout_in_open_request(p_payout) then
    raise exception 'Ce versement fait partie d''une demande de retrait du vendeur : traitez la demande' using errcode = '22023';
  end if;
  if exists (select 1 from public.payout_releases where payout_id = p_payout and status = 'pending') then
    raise exception 'Une demande est déjà en attente de validation pour ce versement' using errcode = '22023';
  end if;
  usd := private.to_usd(po.amount, po.currency);
  if usd is not null and usd + private.single_released_usd(po.store_id) < lim then
    insert into public.payout_releases (payout_id, reference, requested_by, decided_by, decided_at, status)
    values (p_payout, ref, auth.uid(), auth.uid(), now(), 'approved') returning id into v_id;
    update public.payouts set status = 'released', released_at = now(), provider_ref = ref where id = p_payout;
    return jsonb_build_object('id', v_id, 'released', true);
  end if;
  insert into public.payout_releases (payout_id, reference, requested_by) values (p_payout, ref, auth.uid()) returning id into v_id;
  return jsonb_build_object('id', v_id, 'released', false);
end $$;

revoke execute on function public.add_payout_account(uuid, text, text, text, text, text, text, text, text) from public, anon;
revoke execute on function public.remove_payout_account(uuid) from public, anon;
revoke execute on function public.request_withdrawal(uuid, text) from public, anon;
revoke execute on function public.cancel_withdrawal(uuid) from public, anon;
revoke execute on function public.withdrawal_pay(uuid, text) from public, anon;
revoke execute on function public.withdrawal_decide(uuid, boolean, text) from public, anon;
grant execute on function public.add_payout_account(uuid, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.remove_payout_account(uuid) to authenticated;
grant execute on function public.request_withdrawal(uuid, text) to authenticated;
grant execute on function public.cancel_withdrawal(uuid) to authenticated;
grant execute on function public.withdrawal_pay(uuid, text) to authenticated;
grant execute on function public.withdrawal_decide(uuid, boolean, text) to authenticated;

-- Un versement réservé par une demande ne peut quitter « libérable » que par le paiement de cette demande.
-- Demande pas encore payée : elle est annulée et le vendeur prévenu. Virement déjà fait (seconde validation en attente) : refusé.
create or replace function private.payout_withdrawal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  if old.status = 'releasable' and new.status is distinct from old.status and new.status <> 'released' then
    if exists (select 1 from public.withdrawal_requests where old.id = any(payout_ids) and status = 'awaiting_approval') then
      raise exception 'Ce versement fait partie d''un retrait déjà viré, en attente de seconde validation : traitez d''abord cette validation' using errcode = '22023';
    end if;
    for w in update public.withdrawal_requests
               set status = 'cancelled', note = 'Annulée automatiquement : une commande de la demande n''est plus disponible au retrait', updated_at = now()
             where old.id = any(payout_ids) and status = 'requested' returning id, store_id loop
      perform private.notify_store(w.store_id, 'withdrawal_cancelled', 'Demande de retrait annulée',
        'Une commande de votre demande fait l''objet d''une vérification. Le reste du montant est de nouveau disponible : refaites votre demande.',
        jsonb_build_object('request_id', w.id));
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists payouts_withdrawal_guard on public.payouts;
create trigger payouts_withdrawal_guard before update of status on public.payouts for each row execute function private.payout_withdrawal_guard();

-- Paiement en ligne à vérifier (montant différent, commande déjà payée ou annulée) : l'équipe finance note ce qu'elle a fait
create or replace function public.resolve_payment_attention(p_attempt uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if v_note is null or char_length(v_note) < 4 then raise exception 'Décrivez ce qui a été fait (remboursement, vérification…)' using errcode = '22023'; end if;
  update public.payment_attempts set attention_note = left(v_note, 500), attention_resolved_by = auth.uid(), attention_resolved_at = now(), updated_at = now()
   where id = p_attempt and attention is not null and attention_resolved_at is null;
  if not found then raise exception 'Ce paiement n''attend pas de vérification' using errcode = '22023'; end if;
end $$;
revoke execute on function public.resolve_payment_attention(uuid, text) from public, anon;
grant execute on function public.resolve_payment_attention(uuid, text) to authenticated;

-- Cloche de la console : retraits à payer ou valider, paiements en ligne à vérifier
create or replace function public.admin_badges() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = auth.uid()) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'stores', case when private.has_permission('sellers.verify') then (select count(*) from public.stores where status in ('pending','in_review')) end,
    'kyc', case when private.has_permission('sellers.verify') then (select count(*) from public.kyc_documents where status = 'pending') end,
    'certifications', case when private.has_permission('sellers.verify') then (select count(*) from public.certifications where status = 'pending') end,
    'products', case when private.has_permission('catalog.moderate') then (select count(*) from public.products where status = 'pending_review') end,
    'product_reports', case when private.has_permission('catalog.moderate') then (select count(*) from public.product_reports where status = 'open') end,
    'payments', case when private.has_permission('payments.manage') then (select count(*) from public.payments where status = 'pending') end,
    'payouts', case when private.has_permission('payments.manage') then (select count(*) from public.payouts p where p.status = 'releasable' and not private.payout_in_open_request(p.id)) end,
    'withdrawals', case when private.has_permission('payments.manage') then (select count(*) from public.withdrawal_requests where status in ('requested','awaiting_approval')) end,
    'payment_attention', case when private.has_permission('payments.manage') then (select count(*) from public.payment_attempts where attention is not null and attention_resolved_at is null) end,
    'refunds', case when private.has_permission('payments.manage') then (select count(*) from public.refunds where status in ('requested','approved')) end,
    'disputes', case when private.has_permission('disputes.manage') then (select count(*) from public.disputes where status in ('open','under_review')) end,
    'tickets', case when private.has_permission('support.manage') then (select count(*) from public.support_tickets where status = 'open') end,
    'message_reports', case when private.has_permission('messages.moderate') then (select count(*) from public.message_reports where status = 'open') end,
    'app_errors', case when private.has_permission('settings.manage') then (select count(*) from public.app_errors where created_at > now() - interval '24 hours') end));
end $$;

-- Journal d'audit sur les nouvelles tables d'argent
do $$ declare t text; begin
  foreach t in array array['payment_attempts', 'payout_accounts', 'withdrawal_requests'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.audit()', t, t);
  end loop;
end $$;

-- Temps réel : compteurs du vendeur (retraits, devis) et de la finance (paiements en ligne), sous la RLS de chaque abonné
do $$ declare t text; begin
  foreach t in array array['payouts', 'withdrawal_requests', 'payment_attempts', 'rfqs', 'quotes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============ 5. Trésorerie de la plateforme ============
create or replace function public.admin_treasury(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d int := least(greatest(coalesce(p_days, 30), 1), 365); t0 timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
begin
  if not private.has_permission('payments.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'days', d,
    'collected', (select coalesce(jsonb_agg(x order by x.usd desc nulls last), '[]') from (
        select method, provider, count(*) n, round(sum(private.to_usd(amount, currency)), 2) usd,
               count(*) filter (where private.to_usd(amount, currency) is null) unknown
        from public.payments where status = 'confirmed' and confirmed_at >= t0 group by method, provider) x),
    'collected_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payments where status = 'confirmed' and confirmed_at >= t0),
    'commission_usd', (select coalesce(round(sum(private.to_usd(commission_amount, currency)), 2), 0) from public.orders where paid_at >= t0 and status in ('paid','preparing','shipped','delivered','completed')),
    'commission_earned_usd', (select coalesce(round(sum(private.to_usd(o.commission_amount, o.currency)), 2), 0)
        from public.orders o join public.payouts p on p.order_id = o.id where p.status = 'released' and p.released_at >= t0),
    'owed_held_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payouts where status = 'held'),
    'owed_releasable_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payouts where status = 'releasable'),
    'owed_unknown', (select count(*) from public.payouts where status in ('held','releasable') and private.to_usd(amount, currency) is null),
    'released_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.payouts where status = 'released' and released_at >= t0),
    'refunded_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.refunds where status = 'processed' and processed_at >= t0),
    'withdrawals', jsonb_build_object(
      'requested', (select count(*) from public.withdrawal_requests where status = 'requested'),
      'awaiting_approval', (select count(*) from public.withdrawal_requests where status = 'awaiting_approval'),
      'open_usd', (select coalesce(round(sum(private.to_usd(amount, currency)), 2), 0) from public.withdrawal_requests where status in ('requested','awaiting_approval'))),
    'online', jsonb_build_object(
      'succeeded', (select count(*) from public.payment_attempts where status = 'succeeded' and updated_at >= t0),
      'failed', (select count(*) from public.payment_attempts where status in ('failed','expired') and updated_at >= t0),
      'pending', (select count(*) from public.payment_attempts where status in ('pending','requires_action')),
      'attention', (select count(*) from public.payment_attempts where attention is not null and attention_resolved_at is null)),
    'monthly', (select coalesce(jsonb_agg(x order by x.month), '[]') from (
        select to_char(date_trunc('month', p.confirmed_at), 'YYYY-MM') as month,
               round(sum(private.to_usd(p.amount, p.currency)), 2) as collected,
               round(sum(private.to_usd(o.commission_amount, o.currency)), 2) as commission
        from public.payments p join public.orders o on o.id = p.order_id
        where p.status = 'confirmed' and p.confirmed_at >= date_trunc('month', now()) - interval '11 months'
        group by 1) x));
end $$;
revoke execute on function public.admin_treasury(int) from public, anon;
grant execute on function public.admin_treasury(int) to authenticated;

-- ============ 6. Accès rapides (moins d'allers-retours par page) ============
-- Profil, rôles, permissions et boutique de l'utilisateur connecté, en un seul appel.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('full_name', p.full_name, 'status', p.status) from public.profiles p where p.id = auth.uid()),
    'roles', coalesce((select jsonb_agg(ur.role_key) from public.user_roles ur where ur.user_id = auth.uid()), '[]'::jsonb),
    'staff', exists (select 1 from public.user_roles ur join public.roles r on r.key = ur.role_key where ur.user_id = auth.uid() and r.is_staff),
    'perms', coalesce((select jsonb_agg(distinct rp.permission_key) from public.role_permissions rp
                        join public.user_roles ur on ur.role_key = rp.role_key where ur.user_id = auth.uid()), '[]'::jsonb))
  where auth.uid() is not null;
$$;
revoke execute on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- Compteurs du menu vendeur en un seul appel
create or replace function public.seller_badges(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_store is null or not private.is_store_member(p_store) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'unread', (select coalesce(sum(store_unread), 0) from public.conversations where store_id = p_store),
    'rfqs', (select count(*) from public.rfqs where store_id = p_store and status = 'open'),
    'prepare', (select count(*) from public.orders where store_id = p_store and status = 'paid'),
    'ship', (select count(*) from public.orders where store_id = p_store and status = 'preparing'),
    'quoteChanges', (select count(*) from public.quotes where store_id = p_store and status = 'change_requested'),
    'productsRejected', (select count(*) from public.products where store_id = p_store and status = 'rejected'),
    'docsRejected', (select count(*) from public.kyc_documents where store_id = p_store and status = 'rejected'),
    'available', (select count(*) from public.payouts p where p.store_id = p_store and p.status = 'releasable' and not private.payout_in_open_request(p.id)
                    and not exists (select 1 from public.payout_releases r where r.payout_id = p.id and r.status = 'pending')));
end $$;
revoke execute on function public.seller_badges(uuid) from public, anon;
grant execute on function public.seller_badges(uuid) to authenticated;
