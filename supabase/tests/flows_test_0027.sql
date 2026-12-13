-- Connecteurs de paiement (0027). Joué après flows_test_0026.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update platform_settings set value = '["bank_transfer","card","mpesa","airtel_money","orange_money"]' where key = 'accepted_payment_methods';
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
update ad_topups set status = 'void', void_reason = 'test' where store_id = :'store_id' and status = 'open';
update subscription_invoices set status = 'void', void_reason = 'test' where store_id = :'store_id' and status = 'open';
select ledger_before from (select coalesce(sum(amount), 0) as ledger_before from fin_entries) x \gset

select '— départ' as t, true as ok
union all select 'deux prestataires suivis, aucun vérifié', (select count(*) = 2 and bool_and(verified_at is null) from payment_provider_status)
union all select 'journal : pas d''écriture directe', not has_table_privilege('authenticated', 'payment_webhook_events', 'insert')
union all select 'confirmation réservée au serveur', not has_function_privilege('authenticated', 'confirm_online_payment(uuid, text, numeric, text, payment_method, jsonb)', 'execute')
union all select 'journal réservé au serveur', not has_function_privilege('authenticated', 'webhook_begin(text, text, text, text, boolean, jsonb)', 'execute')
union all select 'état des prestataires réservé au serveur', not has_function_privilege('authenticated', 'provider_status_report(text, text, jsonb)', 'execute');

-- ===== Recharge publicitaire payée en ligne =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (ads_topup_request(:'store_id', 40) ->> 'id') as top1 \gset
select set_config('test.top1', :'top1', false);
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform start_purpose_payment('ads_topup', current_setting('test.top1')::uuid, 'cinetpay'); raise exception 'ÉCHEC : un autre paie la recharge';
  exception when insufficient_privilege then raise notice 'ok : seul le propriétaire paie'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform start_purpose_payment('cadeau', current_setting('test.top1')::uuid, 'cinetpay'); raise exception 'ÉCHEC : objet inconnu';
  exception when invalid_parameter_value then raise notice 'ok : objet inconnu refusé'; end;
  begin perform start_purpose_payment('ads_topup', current_setting('test.top1')::uuid, 'paypal'); raise exception 'ÉCHEC : prestataire inconnu';
  exception when invalid_parameter_value then raise notice 'ok : prestataire inconnu refusé'; end;
end $$;
select (start_purpose_payment('ads_topup', :'top1', 'cinetpay') ->> 'id') as att0 \gset
select (start_purpose_payment('ads_topup', :'top1', 'cinetpay') ->> 'id') as att1 \gset
select '— recharge : tentative' as t, true as ok
union all select 'tentative liée à la recharge', (select purpose = 'ads_topup' and topup_id = :'top1' and cardinality(order_ids) = 0 and amount = 40 and currency = 'USD'
  from payment_attempts where id = :'att1')
union all select 'l''ancienne tentative est remplacée', (select status = 'cancelled' from payment_attempts where id = :'att0')
union all select 'le vendeur voit sa tentative', exists (select 1 from payment_attempts where id = :'att1');
do $$ begin
  begin perform confirm_online_payment(current_setting('test.top1')::uuid, 'x', 40, 'USD', null, null); raise exception 'ÉCHEC : vendeur confirme';
  exception when insufficient_privilege then raise notice 'ok : le navigateur ne confirme rien'; end;
end $$;

-- Le serveur relit le paiement chez le prestataire, puis confirme
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
update payment_attempts set provider_ref = 'cp-top-1', status = 'requires_action' where id = :'att1';
select confirm_online_payment(:'att1', 'cp-top-1', 39, 'USD', 'mpesa', '{"source":"test"}') as wrong_amount \gset
select confirm_online_payment(:'att1', 'cp-top-1', 40, 'USD', 'mpesa', '{"source":"test"}') as r1 \gset
select confirm_online_payment(:'att1', 'cp-top-1', 40, 'USD', 'mpesa', '{"source":"test"}') as r2 \gset
reset role;
select '— recharge : confirmation' as t, true as ok
union all select 'montant faux : rien n''est crédité', :'wrong_amount'::int = -1
union all select 'bon montant : recharge payée', :'r1'::int = 1 and (select status = 'paid' and payment_ref = 'cinetpay:cp-top-1' and payment_method = 'mpesa' from ad_topups where id = :'top1')
union all select 'tentative réussie', (select status = 'succeeded' and attention is null from payment_attempts where id = :'att1')
union all select 'deuxième notification sans effet', :'r2'::int = 0
union all select 'crédit publicitaire de 40 au vendeur', (select count(*) = 1 from fin_transactions where kind = 'ads_topup' and idem_key = 'ads_topup:' || :'top1')
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries);

-- ===== Facture d'abonnement payée en ligne =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (subscribe_plan(:'store_id', 'premium', 'month') ->> 'id') as inv1 \gset
select (start_purpose_payment('subscription', :'inv1', 'stripe') ->> 'id') as att2 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
update payment_attempts set provider_ref = 'pi_test_sub1' where id = :'att2';
select confirm_online_payment(:'att2', 'pi_test_sub1', 10, 'usd', 'card', '{"source":"test"}') as r3 \gset
reset role;
select '— abonnement en ligne' as t, true as ok
union all select 'tentative par carte', (select purpose = 'subscription' and invoice_id = :'inv1' and method = 'card' from payment_attempts where id = :'att2')
union all select 'facture payée', :'r3'::int = 1 and (select status = 'paid' and payment_ref = 'stripe:pi_test_sub1' from subscription_invoices where id = :'inv1')
union all select 'boutique en Premium', (select plan_key = 'premium' from stores where id = :'store_id')
union all select 'revenu d''abonnement au grand livre', (select count(*) = 1 from fin_transactions where kind = 'subscription' and ref_id = :'inv1'::uuid);
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select set_config('test.inv1', :'inv1', false);
do $$ begin
  begin perform start_purpose_payment('subscription', current_setting('test.inv1')::uuid, 'stripe'); raise exception 'ÉCHEC : facture payée repayée';
  exception when invalid_parameter_value then raise notice 'ok : facture payée fermée'; end;
end $$;

-- ===== Commandes : rien ne change =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select id as o1 from orders where buyer_id = :'buyer' and status = 'pending_payment' order by created_at desc limit 1 \gset
select (start_online_payment(array[:'o1'::uuid], 'stripe') ->> 'id') as att3 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
update payment_attempts set provider_ref = 'pi_test_o1' where id = :'att3';
select amount as o1_amount from payment_attempts where id = :'att3' \gset
select confirm_online_payment(:'att3', 'pi_test_o1', :'o1_amount', 'USD', 'card', '{"source":"test"}') as r4 \gset
reset role;
select '— commandes' as t, true as ok
union all select 'commande payée comme avant', :'r4'::int = 1 and (select status = 'paid' from orders where id = :'o1')
union all select 'paiement et écriture au grand livre', exists (select 1 from payments where order_id = :'o1' and provider_ref = 'stripe:pi_test_o1:' || (select number from orders where id = :'o1'))
  and exists (select 1 from fin_transactions where kind = 'order_payment' and order_id = :'o1');

-- ===== Journal des notifications et état des prestataires =====
set role service_role;
select webhook_begin('stripe', 'evt_test_1', 'payment_intent.succeeded', 'valid', false, '{"id":"evt_test_1"}') as w1 \gset
select set_config('test.w1', :'w1'::jsonb ->> 'id', false);
select webhook_finish((:'w1'::jsonb ->> 'id')::uuid, 'processed', :'att3', null);
select webhook_begin('stripe', 'evt_test_1', 'payment_intent.succeeded', 'valid', false, null) as w1b \gset
select webhook_begin('stripe', 'evt_test_2', 'payment_intent.payment_failed', 'valid', false, null) as w2 \gset
select webhook_finish((:'w2'::jsonb ->> 'id')::uuid, 'failed', null, 'Stripe indisponible');
select webhook_begin('stripe', 'evt_test_2', 'payment_intent.payment_failed', 'valid', false, null) as w2b \gset
select provider_status_report('stripe', 'config', '{"key_present":true,"webhook_secret_present":true,"mode":"test"}');
select provider_status_report('stripe', 'webhook_rejected', '{}');
select provider_status_report('stripe', 'webhook_ok', '{"mode":"test"}');
select provider_status_report('stripe', 'verified', '{"mode":"test"}');
select provider_status_report('cinetpay', 'check_error', '{"error":"Clé refusée"}');
reset role;
select '— journal et état' as t, true as ok
union all select 'notification déjà traitée : doublon', (:'w1b'::jsonb ->> 'duplicate')::boolean and (select deliveries = 2 from payment_webhook_events where event_id = 'evt_test_1')
union all select 'notification en échec : rejouable', not (:'w2b'::jsonb ->> 'duplicate')::boolean
union all select 'échec signalé à la finance', exists (select 1 from notifications where kind = 'payment_attention' and data ? 'webhook_event_id')
union all select 'Stripe vérifié en mode test seulement', (select verified_mode = 'test' and verified_at is not null and mode = 'test' and rejected_count = 1 from payment_provider_status where provider = 'stripe')
union all select 'CinetPay non vérifié, erreur gardée', (select verified_at is null and last_check_error = 'Clé refusée' from payment_provider_status where provider = 'cinetpay');
set role service_role;
select provider_status_report('stripe', 'verified', '{"mode":"live"}');
reset role;
select 'passage en réel : nouvelle vérification datée' as t, (select verified_mode = 'live' from payment_provider_status where provider = 'stripe') as ok;

-- ===== Rapprochement =====
set role service_role;
insert into payment_attempts (payer_id, provider, method, order_ids, amount, currency, status, provider_ref, created_at)
values (:'buyer', 'cinetpay', 'mpesa', array[:'o1'::uuid], 5, 'USD', 'requires_action', 'cp-stuck-1', now() - interval '3 hours');
select reconciliation_run_record(:'fin1', '{"checked":1,"still_pending":1,"details":[{"attempt":"x"}]}') as run1 \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform admin_payment_reconciliation(30); raise exception 'ÉCHEC : acheteur lit le rapprochement';
  exception when insufficient_privilege then raise notice 'ok : rapprochement réservé à la finance'; end;
end $$;
select 'acheteur : pas de journal' as t, (select count(*) = 0 from payment_webhook_events) as ok;
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select admin_payment_reconciliation(30) as rec \gset
select has_function_privilege('authenticated', 'can_manage_payments(uuid)', 'execute') as nope \gset
reset role; select set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select can_manage_payments(:'fin1') as fin_ok, can_manage_payments(:'buyer') as buyer_ok \gset
reset role;
select '— rapprochement' as t, true as ok
union all select 'tentative bloquée repérée', jsonb_array_length(:'rec'::jsonb -> 'stuck') = 1
union all select 'aucun paiement sans écriture', jsonb_array_length(:'rec'::jsonb -> 'payment_ledger_gap') = 0
union all select 'aucune tentative réussie sans paiement', jsonb_array_length(:'rec'::jsonb -> 'attempt_without_payment') = 0
union all select 'aucune facture payée non appliquée', jsonb_array_length(:'rec'::jsonb -> 'purpose_not_applied') = 0
union all select 'échec de notification listé', jsonb_array_length(:'rec'::jsonb -> 'webhook_failures') = 1
union all select 'doublons comptés', (:'rec'::jsonb -> 'webhooks' ->> 'duplicates')::int = 2
union all select 'dernière relance listée', jsonb_array_length(:'rec'::jsonb -> 'runs') = 1
union all select 'relance : finance oui, acheteur non, hors serveur non', :'fin_ok'::boolean and not :'buyer_ok'::boolean and not :'nope'::boolean
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries);
