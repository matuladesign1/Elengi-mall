-- ELENGI · 0034 : paiement en ligne des pièces Elengi Coins (même circuit que les abonnements et la publicité).
-- La confirmation reste réservée au serveur de paiement, après lecture chez le prestataire.

alter table public.payment_attempts add column if not exists coin_order_id uuid references public.coin_orders(id);
alter table public.payment_attempts drop constraint if exists payment_attempts_purpose_check;
alter table public.payment_attempts add constraint payment_attempts_purpose_check check (
  (purpose = 'orders' and cardinality(order_ids) between 1 and 20 and invoice_id is null and topup_id is null and coin_order_id is null)
  or (purpose = 'subscription' and cardinality(order_ids) = 0 and invoice_id is not null and topup_id is null and coin_order_id is null)
  or (purpose = 'ads_topup' and cardinality(order_ids) = 0 and topup_id is not null and invoice_id is null and coin_order_id is null)
  or (purpose = 'coins' and cardinality(order_ids) = 0 and coin_order_id is not null and invoice_id is null and topup_id is null));
create index if not exists payment_attempts_coin_idx on public.payment_attempts (coin_order_id) where coin_order_id is not null;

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
  elsif p_purpose = 'coins' then
    select amount, currency, status, number into v_amount, v_cur, v_status, v_number
    from public.coin_orders where id = p_id and user_id = uid;
    if v_number is null then raise exception 'Commande de pièces introuvable' using errcode = '22023'; end if;
  else
    raise exception 'Objet de paiement inconnu' using errcode = '22023';
  end if;
  if p_purpose <> 'coins' then
    if v_store is null then raise exception 'Facture introuvable' using errcode = '22023'; end if;
    if private.store_owner(v_store) is distinct from uid then raise exception 'Seul le propriétaire de la boutique peut payer' using errcode = '42501'; end if;
  end if;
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
     and ((p_purpose = 'subscription' and invoice_id = p_id) or (p_purpose = 'ads_topup' and topup_id = p_id) or (p_purpose = 'coins' and coin_order_id = p_id));
  insert into public.payment_attempts (payer_id, provider, method, purpose, order_ids, invoice_id, topup_id, coin_order_id, amount, currency)
  values (uid, p_provider, case when p_provider = 'stripe' then 'card'::public.payment_method end, p_purpose, '{}',
          case when p_purpose = 'subscription' then p_id end, case when p_purpose = 'ads_topup' then p_id end, case when p_purpose = 'coins' then p_id end, v_amount, v_cur)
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
    elsif a.purpose = 'coins' then
      v_r := public.coins_confirm_online(a.coin_order_id, a.provider, p_provider_ref, p_amount, upper(p_currency), v_m);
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

