-- Paiements en ligne, comptes de reversement, demandes de retrait, trésorerie (0020). Joué après flows_test_0017.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'
\set fin2 '00000000-0000-0000-0000-0000000000f2'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update platform_settings set value = '["bank_transfer","card","mpesa","airtel_money","orange_money"]' where key = 'accepted_payment_methods';
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
insert into orders (buyer_id, store_id, subtotal, total) values (:'buyer', :'store_id', 800, 800) returning id as a1 \gset
insert into orders (buyer_id, store_id, subtotal, total) values (:'buyer', :'store_id', 700, 700) returning id as a2 \gset
insert into orders (buyer_id, store_id, subtotal, total, currency) values (:'buyer', :'store_id', 150000, 150000, 'CDF') returning id as a3 \gset
select set_config('test.a1', :'a1', false), set_config('test.a2', :'a2', false), set_config('test.a3', :'a3', false), set_config('test.store', :'store_id', false);

-- ===== Paiement en ligne =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'a1', :'a2']::uuid[], 'stripe')) ->> 'id' as att \gset
select '— paiements en ligne' as t, true as ok
union all select 'montant calculé par la base (1 500 USD)', (select amount = 1500 and currency = 'USD' and method = 'card' from payment_attempts where id = :'att');
do $$ begin
  begin perform start_online_payment(array[current_setting('test.a1')::uuid, current_setting('test.a3')::uuid], 'stripe'); raise exception 'ÉCHEC : deux devises';
  exception when invalid_parameter_value then raise notice 'ok : une devise par paiement'; end;
  begin perform confirm_online_payment((select id from payment_attempts order by created_at desc limit 1), 'pi_faux', 1500, 'USD'); raise exception 'ÉCHEC : acheteur confirme son paiement';
  exception when insufficient_privilege then raise notice 'ok : seul le serveur confirme'; end;
  begin insert into payment_cards (user_id, provider_method, brand, last4, exp_month, exp_year) values (auth.uid(), 'pm_faux', 'visa', '4242', 12, 2030);
        raise exception 'ÉCHEC : carte écrite par le client';
  exception when insufficient_privilege then raise notice 'ok : cartes écrites par le serveur seulement'; end;
  begin perform start_online_payment(array[current_setting('test.a3')::uuid], 'cinetpay'); raise notice 'ok : mobile money en CDF accepté';
  end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform start_online_payment(array[current_setting('test.a1')::uuid], 'stripe'); raise exception 'ÉCHEC : paiement des commandes d''un autre';
  exception when invalid_parameter_value then raise notice 'ok : seulement ses propres commandes'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_online_payment(:'att', 'pi_test_1', 1499, 'USD') as wrong \gset
select confirm_online_payment(:'att', 'pi_test_1', 1500, 'usd') as n1 \gset
select confirm_online_payment(:'att', 'pi_test_1', 1500, 'USD') as n2 \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select 'montant différent : rien de confirmé' as t, (:wrong = -1) as ok
union all select 'deux commandes payées', (:n1 = 2) and (select count(*) = 2 from orders where id in (:'a1', :'a2') and status = 'paid')
union all select 'versements en séquestre créés', (select count(*) = 2 from payouts where order_id in (:'a1', :'a2') and status = 'held')
union all select 'paiements enregistrés au nom du prestataire', (select count(*) = 2 from payments where order_id in (:'a1', :'a2') and provider = 'stripe' and status = 'confirmed')
union all select 'notification répétée sans effet', (:n2 = 0)
union all select 'écart signalé à l''équipe', exists (select 1 from notifications where kind = 'payment_attention');

-- ===== Comptes de reversement =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select add_payout_account(:'store_id', 'mobile_money', 'Nguvu Ciment SARL', null, null, null, 'mpesa', '081 234 5678', 'USD') as acc \gset
select set_config('test.acc', :'acc', false);
select '— retraits' as t, true as ok
union all select 'numéro mis au format international', (select phone = '+243812345678' from payout_accounts where id = :'acc')
union all select 'utilisable dans 72 heures', (select active_from > now() + interval '71 hours' from payout_accounts where id = :'acc');
do $$ begin
  begin perform request_withdrawal(current_setting('test.acc')::uuid, 'USD'); raise exception 'ÉCHEC : retrait avant le délai';
  exception when invalid_parameter_value then raise notice 'ok : délai de sécurité de 72 heures'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform add_payout_account(current_setting('test.store')::uuid, 'bank', 'Pirate', 'Banque', '12345678'); raise exception 'ÉCHEC : compte ajouté par un inconnu';
  exception when insufficient_privilege then raise notice 'ok : propriétaire seulement'; end;
end $$;

-- Le délai passe, les commandes sont livrées
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update payout_accounts set active_from = now() - interval '1 minute' where id = :'acc';
update orders set status = 'delivered' where id in (:'a1', :'a2');
update payouts set status = 'releasable' where order_id in (:'a1', :'a2');

select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (request_withdrawal(:'acc', 'USD')) ->> 'id' as req \gset
select set_config('test.req', :'req', false);
select 'demande : tout le disponible en USD (1 500 moins la commission, 0023)' as t, (select amount = (select sum(amount) from payouts where order_id in (:'a1', :'a2')) and cardinality(payout_ids) = 2 from withdrawal_requests where id = :'req') as ok
union all select 'menu : disponible hors demande', (select (seller_badges(:'store_id') ->> 'available')::int =
  (select count(*) from payouts p where p.store_id = :'store_id' and p.status = 'releasable'
     and not exists (select 1 from withdrawal_requests w where p.id = any(w.payout_ids) and w.status in ('requested', 'awaiting_approval'))));
do $$ begin
  begin perform request_withdrawal(current_setting('test.acc')::uuid, 'USD'); raise exception 'ÉCHEC : deux demandes';
  exception when invalid_parameter_value then raise notice 'ok : une demande ouverte par devise'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
do $$ begin
  begin perform payout_release_request((select payout_ids[1] from withdrawal_requests where id = current_setting('test.req')::uuid), 'VIR-0001');
        raise exception 'ÉCHEC : versement d''une demande libéré à part';
  exception when invalid_parameter_value then raise notice 'ok : la demande se traite en entier'; end;
end $$;
select (withdrawal_pay(:'req', 'MPESA-TX-90812') ->> 'paid')::boolean as paid_now \gset
do $$ begin
  begin perform withdrawal_decide(current_setting('test.req')::uuid, true); raise exception 'ÉCHEC : payeur valide lui-même';
  exception when insufficient_privilege then raise notice 'ok : seconde personne exigée'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin2', false); set role authenticated;
select withdrawal_decide(:'req', true);
reset role;
select '1 500 USD : seconde validation exigée' as t, not :'paid_now'::boolean as ok
union all select 'validée : demande payée', (select status = 'paid' and approved_by = :'fin2' and paid_by = :'fin1' from withdrawal_requests where id = :'req')
union all select 'versements libérés avec la référence', (select count(*) = 2 from payouts where order_id in (:'a1', :'a2') and status = 'released' and provider_ref = 'MPESA-TX-90812')
union all select 'vendeur prévenu', exists (select 1 from notifications where kind = 'withdrawal_paid');

-- Découpage en petits versements : le plafond compte sur 24 heures
insert into orders (buyer_id, store_id, subtotal, total, status, paid_at) values (:'buyer', :'store_id', 600, 600, 'delivered', now()) returning id as b1 \gset
insert into orders (buyer_id, store_id, subtotal, total, status, paid_at) values (:'buyer', :'store_id', 500, 500, 'delivered', now()) returning id as b2 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'b1', 600, 'USD', 'releasable') returning id as q1 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'b2', 500, 'USD', 'releasable') returning id as q2 \gset
select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select (payout_release_request(:'q1', 'VIR-Q1-0001') ->> 'released')::boolean as q1_now \gset
select (payout_release_request(:'q2', 'VIR-Q2-0001') ->> 'released')::boolean as q2_now \gset
select admin_treasury(30) is not null as treasury_ok \gset
reset role;
select '600 USD : versé seul (200 déjà versés aujourd''hui)' as t, :'q1_now'::boolean as ok
union all select '500 USD de plus : seconde personne (plafond sur 24 h)', not :'q2_now'::boolean
union all select 'trésorerie lisible par la finance', :'treasury_ok'::boolean;

select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform admin_treasury(30); raise exception 'ÉCHEC : trésorerie lisible par un client';
  exception when insufficient_privilege then raise notice 'ok : trésorerie réservée à la finance'; end;
end $$;
select 'accès en un appel : profil et rôles' as t, (select (my_access() -> 'roles') ? 'buyer') as ok;
reset role;

-- ===== Garde des demandes : un versement réservé ne quitte « libérable » que par le paiement de la demande =====
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into platform_settings (key, value) values ('payout_dual_approval_usd', '100') on conflict (key) do update set value = '100';
insert into orders (buyer_id, store_id, subtotal, total, status, paid_at) values (:'buyer', :'store_id', 300, 300, 'delivered', now()) returning id as c1 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'c1', 300, 'USD', 'releasable') returning id as p1 \gset
select set_config('test.p1', :'p1', false);
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (request_withdrawal(:'acc', 'USD')) ->> 'id' as r2 \gset
reset role;
select '— garde des demandes' as t, true as ok
union all select 'versement en attente de seconde validation laissé hors de la demande', (select amount = 300 and payout_ids = array[:'p1']::uuid[] from withdrawal_requests where id = :'r2');
select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
update payouts set status = 'held' where id = :'p1';
reset role;
select 'versement remis en séquestre : demande annulée' as t, (select status = 'cancelled' from withdrawal_requests where id = :'r2') as ok
union all select 'vendeur prévenu de l''annulation', exists (select 1 from notifications where kind = 'withdrawal_cancelled' and data ->> 'request_id' = :'r2');
update payouts set status = 'releasable' where id = :'p1';
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select (request_withdrawal(:'acc', 'USD')) ->> 'id' as r3 \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select (withdrawal_pay(:'r3', 'MPESA-TX-77001') ->> 'paid')::boolean as r3_paid \gset
do $$ begin
  begin update payouts set status = 'held' where id = current_setting('test.p1')::uuid; raise exception 'ÉCHEC : versement déjà viré remis en séquestre';
  exception when invalid_parameter_value then raise notice 'ok : retrait viré, versement verrouillé jusqu''à la validation'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin2', false); set role authenticated;
select withdrawal_decide(:'r3', true);
reset role;
select 'au-dessus du seuil : seconde validation' as t, not :'r3_paid'::boolean as ok
union all select 'validé : demande payée', (select status = 'paid' from withdrawal_requests where id = :'r3');
delete from platform_settings where key = 'payout_dual_approval_usd';

-- ===== Paiement à vérifier, cloche de la finance, mobile money générique =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'a3']::uuid[], 'cinetpay')) ->> 'id' as att2 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_online_payment(:'att2', 'tx_cdf_1', 149000, 'CDF') as w2 \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform resolve_payment_attention((select id from payment_attempts where attention is not null order by created_at desc limit 1), 'Rien à faire');
        raise exception 'ÉCHEC : un client clôt une vérification';
  exception when insufficient_privilege then raise notice 'ok : vérification réservée à la finance'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select (admin_badges() ->> 'payment_attention')::int as att_before \gset
do $$ begin
  begin perform resolve_payment_attention((select id from payment_attempts where attention is not null order by created_at desc limit 1), '');
        raise exception 'ÉCHEC : vérification close sans explication';
  exception when invalid_parameter_value then raise notice 'ok : explication exigée'; end;
end $$;
select resolve_payment_attention(:'att2', 'Écart vérifié chez CinetPay, client recontacté');
select (admin_badges() ->> 'payment_attention')::int as att_after \gset
select (admin_badges() ? 'withdrawals') as has_w \gset
reset role;
select 'montant différent : rien de confirmé (mobile money)' as t, (:w2 = -1) as ok
union all select 'écart visible dans la cloche de la finance', (:att_before >= 1)
union all select 'vérification notée par la finance', (select attention_resolved_by = :'fin1' and attention_note like 'Écart%' from payment_attempts where id = :'att2')
union all select 'cloche à jour après vérification', (:att_after = :att_before - 1)
union all select 'cloche : demandes de retrait', :'has_w'::boolean;
update platform_settings set value = '["mobile_money"]' where key = 'accepted_payment_methods';
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'a3']::uuid[], 'cinetpay') ->> 'id') is not null as mm_ok \gset
reset role;
select 'mobile money générique accepté' as t, :'mm_ok'::boolean as ok;
update platform_settings set value = '["bank_transfer"]' where key = 'accepted_payment_methods';
