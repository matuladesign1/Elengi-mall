-- Livraison Elengi (0026). Joué après flows_test_0025.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'
\set logi '00000000-0000-0000-0000-0000000000d1'
\set cour '00000000-0000-0000-0000-0000000000d2'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (:'logi', 'logistique@example.com', now(), '{"full_name":"Logistique"}'),
  (:'cour', 'livreur@example.com', now(), '{"full_name":"Jonas Livreur"}');
insert into user_roles (user_id, role_key) values (:'logi', 'logistics');
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
update stores set status = 'verified', country_code = 'CD', city = 'Kinshasa' where id = :'store_id';
insert into products (store_id, title, unit, price_min, price_max, currency, weight_kg, dimensions_cm)
values (:'store_id', 'Ventilateur sur pied', 'piece', 30, 30, 'USD', 2, '40 x 30 x 20') returning id as p_fan \gset
update products set status = 'published' where id = :'p_fan';
insert into price_tiers (product_id, min_qty, unit_price) values (:'p_fan', 1, 30);
delete from cart_items where user_id = :'buyer';
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'p_fan', 2) returning id as item1 \gset
select set_config('test.item1', :'item1', false);
select '{"full_name":"Grace K.","phone":"+243810000000","country_code":"CD","city":"Kinshasa","commune":"Gombe","street":"Av. du Port 3"}' as addr \gset
select set_config('test.addr', :'addr', false);
select ledger_before from (select coalesce(sum(amount), 0) as ledger_before from fin_entries) x \gset

select '— départ' as t, true as ok
union all select 'livraison Elengi fermée au départ', (select value #>> '{}' = 'false' from platform_settings where key = 'delivery_enabled')
union all select 'zones et tarifs : pas d''écriture directe', not has_table_privilege('authenticated', 'delivery_rates', 'insert')
union all select 'poids volumique 40x30x20 = 4,8 kg', private.volumetric_kg('40 x 30 x 20') = 4.8;

-- ===== Fermée : rien ne change au panier =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select 'options : fermée' as t, (delivery_options(array[:'item1'::uuid], :'addr'::jsonb) ->> 'enabled')::boolean = false as ok;
do $$ begin
  begin perform checkout_cart(array[current_setting('test.item1')::uuid], current_setting('test.addr')::jsonb, '{}'::jsonb, 'standard');
    raise exception 'ÉCHEC : livraison Elengi fermée acceptée';
  exception when invalid_parameter_value then raise notice 'ok : livraison fermée refusée'; end;
end $$;

-- ===== Réglages : monétisation pour les prix, logistique pour les partenaires =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform delivery_zone_save(null, 'CD', 'Kinshasa', 'Gombe', 'Kinshasa · Gombe', 5, true); raise exception 'ÉCHEC : vendeur crée une zone';
  exception when insufficient_privilege then raise notice 'ok : zones réservées à la monétisation'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select delivery_zone_save(null, 'CD', 'Kinshasa', 'Gombe', 'Kinshasa · Gombe', 5, false) as z1 \gset
select set_config('test.z1', :'z1', false);
do $$ begin
  begin perform delivery_zone_save(null, 'CD', 'kinshasa', 'GOMBE', 'doublon', 1, false); raise exception 'ÉCHEC : zone en double';
  exception when invalid_parameter_value then raise notice 'ok : zone unique'; end;
  begin perform delivery_rate_save(null, current_setting('test.z1')::uuid, 'standard', 'USD', 3, 0.5, 0.2, 4, 30, 'percent', 120, 1, 2, true);
    raise exception 'ÉCHEC : coût au-dessus de 100 %%';
  exception when invalid_parameter_value then raise notice 'ok : coût en pourcentage borné'; end;
  begin perform delivery_settings_save(true, 2); raise exception 'ÉCHEC : ouverte sans zone active';
  exception when invalid_parameter_value then raise notice 'ok : zone active exigée'; end;
end $$;
select delivery_rate_save(null, :'z1', 'standard', 'USD', 3, 0.5, 0.2, 4, 30, 'percent', 80, 1, 2, true) as r1 \gset
select delivery_zone_save(:'z1', 'CD', 'Kinshasa', 'Gombe', 'Kinshasa · Gombe', 5, true);
do $$ begin
  begin perform delivery_settings_save(true, 2); raise exception 'ÉCHEC : ouverte sans partenaire';
  exception when invalid_parameter_value then raise notice 'ok : partenaire exigé'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'logi', false); set role authenticated;
do $$ begin
  begin perform delivery_partner_save(null, 'courier', 'Inconnu', 'personne@example.com', null, array['Kinshasa'], array['standard'], 'active');
    raise exception 'ÉCHEC : partenaire sans compte';
  exception when invalid_parameter_value then raise notice 'ok : compte Elengi Mall exigé'; end;
  begin perform delivery_partner_save(null, 'courier', 'Jonas', 'livreur@example.com', null, array['Kinshasa'], array['standard'], 'active', 'percent', 90);
    raise exception 'ÉCHEC : coût fixé par la logistique';
  exception when insufficient_privilege then raise notice 'ok : coût partenaire réservé à la monétisation'; end;
end $$;
select delivery_partner_save(null, 'courier', 'Jonas Livreur', 'livreur@example.com', '0812345678', array['Kinshasa'], array['standard'], 'active') as partner \gset
select set_config('test.partner', :'partner', false);
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select delivery_settings_save(true, 2);

select '— réglages' as t, true as ok
union all select 'livreur : rôle Livreur donné', exists (select 1 from user_roles where user_id = :'cour' and role_key = 'courier')
union all select 'livreur : téléphone mis au format', (select phone = '+243812345678' from delivery_partners where id = :'partner')
union all select 'livraison ouverte', private.delivery_open();

-- ===== Panier : prix calculé par la base =====
-- 2 ventilateurs : 2 × max(2 kg, 4,8 kg) = 9,6 kg → arrondi au demi-kilo 10 kg
-- prix = 3 + 0,5 × 10 + 0,2 × 5 km = 9,00 ; coût transporteur 80 % = 7,20 ; marge 1,80
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select delivery_options(array[:'item1'::uuid], :'addr'::jsonb) as opts \gset
select '— panier' as t, true as ok
union all select 'une option : standard à 9,00 USD', (select jsonb_array_length(s -> 'options') = 1 and (s -> 'options' -> 0 ->> 'price')::numeric = 9
  and s -> 'options' -> 0 ->> 'service' = 'standard' from jsonb_array_elements(:'opts'::jsonb -> 'stores') s);
do $$ begin
  begin perform checkout_cart(array[current_setting('test.item1')::uuid], current_setting('test.addr')::jsonb, '{}'::jsonb, 'express');
    raise exception 'ÉCHEC : express sans tarif';
  exception when invalid_parameter_value then raise notice 'ok : service sans tarif refusé'; end;
  begin perform checkout_cart(array[current_setting('test.item1')::uuid],
      (current_setting('test.addr')::jsonb || '{"commune":"Limete"}')::jsonb, '{}'::jsonb, 'standard');
    raise exception 'ÉCHEC : commune non desservie';
  exception when invalid_parameter_value then raise notice 'ok : commune non desservie refusée'; end;
end $$;
select (checkout_cart(array[:'item1'::uuid], :'addr'::jsonb, '{}'::jsonb, 'standard'))[1] as o1 \gset
select set_config('test.o1', :'o1', false);
select 'commande : 60 + 9 de livraison, coût 7,20' as t,
  (select subtotal = 60 and shipping_fee = 9 and total = 69 and delivery_mode = 'elengi' and delivery_cost = 7.20 and delivery_service = 'standard'
   from orders where id = :'o1') as ok;

-- ===== Personne ne change les frais hors du panier =====
reset role; select set_config('request.jwt.claim.sub', :'logi', false); set role authenticated;
do $$ begin
  begin update orders set shipping_fee = 1 where id = current_setting('test.o1')::uuid; raise exception 'ÉCHEC : frais modifiés';
  exception when insufficient_privilege then raise notice 'ok : frais de livraison figés'; end;
  begin perform delivery_assign(current_setting('test.o1')::uuid, current_setting('test.partner')::uuid); raise exception 'ÉCHEC : course avant paiement';
  exception when invalid_parameter_value then raise notice 'ok : affectation après paiement seulement'; end;
end $$;

-- ===== Paiement : les frais de livraison ne vont ni au vendeur ni aux revenus =====
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select confirm_bank_transfer(:'o1', 'RAWBANK-LIV-1', 69) is not null as paid;
reset role;
select commission_amount as comm1 from orders where id = :'o1' \gset
select '— paiement' as t, true as ok
union all select 'vendeur : 60 − commission (pas les 9 de livraison)', (select amount = 60 - :comm1 from payouts where order_id = :'o1')
union all select 'livraison encaissée, à effectuer : 9', private.fin_order_balance(:'o1', 'delivery_held') = 9
union all select 'aucun revenu logistique avant la livraison', private.fin_order_balance(:'o1', 'logistics_revenue') = 0;

-- ===== Vendeur : prépare, mais ne marque pas « expédiée » =====
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select update_order_status(:'o1', 'preparing');
do $$ begin
  begin perform update_order_status(current_setting('test.o1')::uuid, 'shipped'); raise exception 'ÉCHEC : vendeur expédie une commande Elengi';
  exception when insufficient_privilege then raise notice 'ok : expédiée = prise en charge par le livreur'; end;
  begin insert into shipments (order_id, status) values (current_setting('test.o1')::uuid, 'in_transit'); raise exception 'ÉCHEC : vendeur crée l''envoi';
  exception when insufficient_privilege then raise notice 'ok : envoi Elengi créé par la logistique'; end;
end $$;

-- ===== Affectation =====
reset role; select set_config('request.jwt.claim.sub', :'logi', false); set role authenticated;
select delivery_assign(:'o1', :'partner') as s1 \gset
select set_config('test.s1', :'s1', false);
reset role;
select 'course confiée : prix 9, coût 7,20, livreur visible' as t,
  (select partner_id = :'partner' and courier_id = :'cour' and price = 9 and cost = 7.20 and status = 'pending' from shipments where id = :'s1') as ok;
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin update shipments set cost = 0 where id = current_setting('test.s1')::uuid; raise exception 'ÉCHEC : vendeur change la course';
  exception when insufficient_privilege then raise notice 'ok : course Elengi intouchable par le vendeur'; end;
end $$;

-- ===== Le livreur prend le colis puis le remet, avec photo =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform delivery_update(current_setting('test.s1')::uuid, 'picked_up'); raise exception 'ÉCHEC : acheteur fait avancer la course';
  exception when insufficient_privilege then raise notice 'ok : seul le livreur affecté'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'cour', false); set role authenticated;
select (delivery_me() -> 'shipments' -> 0 ->> 'number') is not null as livreur_voit_sa_course;
select delivery_update(:'s1', 'picked_up', 'Colis récupéré', 'Kinshasa');
do $$ begin
  begin perform delivery_update(current_setting('test.s1')::uuid, 'delivered'); raise exception 'ÉCHEC : remise sans photo';
  exception when invalid_parameter_value then raise notice 'ok : photo de remise obligatoire'; end;
  begin perform delivery_update(current_setting('test.s1')::uuid, 'delivered', null, null, current_setting('test.o1') || '/remise.jpg');
    raise exception 'ÉCHEC : photo absente acceptée';
  exception when invalid_parameter_value then raise notice 'ok : la photo doit être envoyée'; end;
end $$;
insert into storage.objects (bucket_id, name) values ('delivery-proofs', :'o1' || '/remise.jpg');
select delivery_update(:'s1', 'delivered', 'Remis à Grace', 'Gombe', :'o1' || '/remise.jpg');
reset role;
select '— livraison' as t, true as ok
union all select 'commande : expédiée puis livrée', (select status = 'delivered' and shipped_at is not null and delivered_at is not null from orders where id = :'o1')
union all select 'plus rien en livraison encaissée', private.fin_order_balance(:'o1', 'delivery_held') = 0
union all select 'livreur : 7,20 en attente', private.courier_balance(:'cour', 'courier_pending', 'USD') = 7.20
union all select 'marge : 1,80 en revenus logistiques', private.fin_order_balance(:'o1', 'logistics_revenue') = 1.80
union all select 'écriture unique même si rejouée', private.delivery_post_done(:'s1') = (select id from fin_transactions where idem_key = 'delivery_done:' || :'s1');

-- ===== Délai de sécurité, puis disponible =====
select private.delivery_tick() ->> 'released' = '0' as rien_avant_le_delai;
select set_config('elengi.finance', 'on', false);
update shipments set delivered_at = now() - interval '3 days' where id = :'s1';
select set_config('elengi.finance', 'off', false);
select private.delivery_tick() ->> 'released' = '1' as libere_apres_le_delai;
select 'livreur : 7,20 disponible, 0 en attente' as t,
  private.courier_balance(:'cour', 'courier_available', 'USD') = 7.20 and private.courier_balance(:'cour', 'courier_pending', 'USD') = 0 as ok;

-- ===== Retrait du livreur =====
select set_config('request.jwt.claim.sub', :'cour', false); set role authenticated;
select delivery_payout_account_add('mobile_money', 'Jonas Livreur', null, null, 'mpesa', '0812345678', 'USD') as acc \gset
select set_config('test.acc', :'acc', false);
do $$ begin
  begin perform delivery_withdrawal_request(current_setting('test.acc')::uuid, 'USD'); raise exception 'ÉCHEC : compte neuf utilisé';
  exception when invalid_parameter_value then raise notice 'ok : délai de 72 heures'; end;
end $$;
reset role; update delivery_payout_accounts set active_from = now() - interval '1 hour' where id = :'acc';
select set_config('request.jwt.claim.sub', :'cour', false); set role authenticated;
select (delivery_withdrawal_request(:'acc', 'USD') ->> 'id') as w1 \gset
select set_config('test.w1', :'w1', false);
do $$ begin
  begin perform delivery_withdrawal_request(current_setting('test.acc')::uuid, 'USD'); raise exception 'ÉCHEC : deux demandes';
  exception when invalid_parameter_value then raise notice 'ok : une demande à la fois'; end;
  begin perform delivery_withdrawal_pay(current_setting('test.w1')::uuid, 'MPESA-1'); raise exception 'ÉCHEC : livreur paie son retrait';
  exception when insufficient_privilege then raise notice 'ok : paiement par la finance'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
do $$ begin
  begin perform delivery_withdrawal_pay(current_setting('test.w1')::uuid, 'x'); raise exception 'ÉCHEC : sans référence';
  exception when invalid_parameter_value then raise notice 'ok : référence exigée'; end;
end $$;
select delivery_withdrawal_pay(:'w1', 'MPESA-REF-001');
reset role;
select '— retrait' as t, true as ok
union all select 'retrait de 7,20 payé', (select status = 'paid' and amount = 7.20 from delivery_withdrawals where id = :'w1')
union all select 'livreur : plus rien de dû', private.courier_balance(:'cour', 'courier_available', 'USD') = 0
union all select 'portefeuille : 7,20 gagnés et retirés', (select (w ->> 'earned')::numeric = 7.20 and (w ->> 'withdrawn')::numeric = 7.20
  from jsonb_array_elements(private.courier_wallet(:'cour')) w where w ->> 'currency' = 'USD');

-- ===== Remboursement avant livraison : les 9 reviennent de la livraison encaissée =====
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'p_fan', 2) returning id as item2 \gset
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select (checkout_cart(array[:'item2'::uuid], :'addr'::jsonb, '{}'::jsonb, 'standard'))[1] as o2 \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select confirm_bank_transfer(:'o2', 'RAWBANK-LIV-2', 69) is not null as paid2;
reset role;
insert into refunds (order_id, amount, currency, reason, status) values (:'o2', 69, 'USD', 'Annulée avant expédition', 'processed');
select '— remboursement' as t, true as ok
union all select 'livraison encaissée rendue : 0', private.fin_order_balance(:'o2', 'delivery_held') = 0
union all select 'pas de perte logistique', private.fin_order_balance(:'o2', 'logistics_revenue') = 0
union all select 'part du vendeur reprise', private.fin_order_seller_balance(:'o2', 'seller_pending') = 0;

-- ===== Sans livraison Elengi : comme avant =====
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'p_fan', 1) returning id as item3 \gset
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select (checkout_cart(array[:'item3'::uuid], :'addr'::jsonb, '{}'::jsonb))[1] as o3 \gset
reset role;
select '— sans livraison Elengi' as t, true as ok
union all select 'appel à 3 paramètres : frais 0, mode vendeur', (select shipping_fee = 0 and total = 30 and delivery_mode = 'seller' from orders where id = :'o3')
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries)
union all select 'balance par devise à zéro', (select bool_and(s = 0) from (select sum(e.amount) s from fin_entries e
  join fin_accounts a on a.id = e.account_id group by a.currency) x);
