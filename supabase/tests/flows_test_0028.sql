-- Commission ajoutée au prix, bureaux et liens de paiement (0028). Joué après flows_test_0027.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update platform_settings set value = '"added"'::jsonb where key = 'commission_mode';
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
update stores set status = 'verified', plan_key = 'free' where id = :'store_id';
-- Les tests précédents ont porté la formule Free à 7 % : on revient à 5 % pour ces vérifications
update commission_rules set ends_at = now() where scope = 'plan' and plan_key = 'free' and ends_at is null;
insert into commission_rules (scope, plan_key, rate, label) values ('plan', 'free', 0.05, 'Formule Free');
select ledger_before from (select coalesce(sum(amount), 0) as ledger_before from fin_entries) x \gset

-- ===== Prix : le vendeur saisit 100, l'acheteur voit 105 (Free 5 %) =====
-- (produit créé hors limite de formule : la boutique de test a déjà beaucoup de produits)
insert into products (store_id, title, unit, currency) values (:'store_id', 'Chaise de bureau', 'piece', 'USD') returning id as p_chair \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
insert into price_tiers (product_id, min_qty, unit_price) values (:'p_chair', 1, 100), (:'p_chair', 10, 19.99);
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update products set status = 'published' where id = :'p_chair';
select '— prix' as t, true as ok
union all select 'palier 1 : vendeur 100, acheteur 105', (select seller_unit_price = 100 and unit_price = 105 from price_tiers where product_id = :'p_chair' and min_qty = 1)
union all select 'palier 10 : 19,99 → 20,99', (select seller_unit_price = 19.99 and unit_price = 20.99 from price_tiers where product_id = :'p_chair' and min_qty = 10)
union all select 'fourchette affichée = prix acheteur', (select price_min = 20.99 and price_max = 105 from products where id = :'p_chair');

-- Passage en Premium : 3 % ; retour en Free : 5 % (jamais d'empilement)
update stores set plan_key = 'premium' where id = :'store_id';
select 'Premium : 103' as t, (select unit_price = 103 and seller_unit_price = 100 from price_tiers where product_id = :'p_chair' and min_qty = 1) as ok;
update stores set plan_key = 'free' where id = :'store_id';
select 'retour Free : 105' as t, (select unit_price = 105 and seller_unit_price = 100 from price_tiers where product_id = :'p_chair' and min_qty = 1) as ok;
-- Une règle produit à 2 % s'applique aussi au prix affiché
insert into commission_rules (scope, product_id, rate, label) values ('product', :'p_chair', 0.02, 'Test 2 %') returning id as rule2 \gset
select 'règle produit 2 % : 102' as t, (select unit_price = 102 from price_tiers where product_id = :'p_chair' and min_qty = 1) as ok;
update commission_rules set ends_at = now() where id = :'rule2';
select 'règle retirée : 105' as t, (select unit_price = 105 from price_tiers where product_id = :'p_chair' and min_qty = 1) as ok;

-- ===== Panier : l'acheteur paie 105, le vendeur reçoit 100, la commission est 5 =====
delete from cart_items where user_id = :'buyer';
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'p_chair', 1) returning id as item1 \gset
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (checkout_cart(array[:'item1'::uuid], '{"full_name":"Grace K.","phone":"+243810000000","city":"Kinshasa","street":"Av. du Port 3"}'::jsonb))[1] as o_cart \gset
reset role;
select 'commande panier en mode ajouté, total 105' as t, (select commission_mode = 'added' and total = 105 from orders where id = :'o_cart') as ok;
do $$ begin
  begin update orders set commission_mode = 'deducted' where id = (select id from orders where commission_mode = 'added' limit 1);
    raise exception 'ÉCHEC : mode modifié';
  exception when insufficient_privilege then raise notice 'ok : mode de commission figé'; end;
end $$;
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'o_cart'::uuid], 'stripe') ->> 'id') as att_cart \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_online_payment(:'att_cart', 'pi_test_m6_cart', 105, 'USD', 'card', '{"source":"test"}') as r_cart \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select 'panier payé : commission 5, vendeur 100' as t,
  (select commission_amount = 5 from orders where id = :'o_cart') and (select amount = 100 from payouts where order_id = :'o_cart') as ok;

-- ===== Bureaux =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
insert into store_offices (store_id, name, city, commune, street, phone, hours)
values (:'store_id', 'Bureau Gombe', 'Kinshasa', 'Gombe', 'Av. du Commerce 12', '+243820000000', 'Lun–Sam 9 h–17 h') returning id as off1 \gset
select set_config('test.off1', :'off1', false);
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select 'acheteur : ne voit pas les bureaux en direct' as t, (select count(*) = 0 from store_offices) as ok;
do $$ begin
  begin insert into store_offices (store_id, name, city, street) values (current_setting('test.store')::uuid, 'Faux', 'Kinshasa', 'Rue X');
    raise exception 'ÉCHEC : acheteur ajoute un bureau';
  exception when insufficient_privilege then raise notice 'ok : bureaux réservés à la boutique'; end;
end $$;

-- ===== Lien de paiement =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform payment_link_create(current_setting('test.store')::uuid, '[]'::jsonb); raise exception 'ÉCHEC : lien vide';
  exception when invalid_parameter_value then raise notice 'ok : au moins un article'; end;
  begin perform payment_link_create(current_setting('test.store')::uuid, '[{"description":"X","quantity":1,"price":"10"}]'::jsonb, null, false);
    raise exception 'ÉCHEC : ni retrait ni livraison';
  exception when invalid_parameter_value then raise notice 'ok : retrait ou livraison exigé'; end;
end $$;
-- 2 chaises au prix vendeur (100) + 1 article libre à 50 ; livraison 7 $ calculée par le vendeur
select payment_link_create(:'store_id',
  jsonb_build_array(jsonb_build_object('product_id', :'p_chair', 'quantity', 2),
                    jsonb_build_object('description', 'Coussin assorti', 'quantity', 1, 'price', '50')),
  7, true, array[:'off1'::uuid], 'Livraison selon votre quartier', 7) as link \gset
select (:'link'::jsonb ->> 'token') as tok, (:'link'::jsonb ->> 'id') as link_id \gset
select set_config('test.tok', :'tok', false);
select 'lien : acheteur 262,50 ; vendeur 250' as t,
  (:'link'::jsonb ->> 'subtotal')::numeric = 262.50 and (:'link'::jsonb ->> 'seller_subtotal')::numeric = 250 as ok;

-- Vue publique : sans prix vendeur
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false); set role anon;
select payment_link_view(:'tok') as v \gset
reset role;
select 'vue publique : articles, livraison, bureau' as t,
  jsonb_array_length(:'v'::jsonb -> 'items') = 2 and (:'v'::jsonb #>> '{delivery,fee}')::numeric = 7
  and jsonb_array_length(:'v'::jsonb -> 'offices') = 1 and (:'v'::jsonb ->> 'status') = 'active' as ok
union all select 'vue publique : aucun prix vendeur', position('seller_unit' in :'v') = 0 and position('seller_subtotal' in :'v') = 0
union all select 'jeton invalide : rien', payment_link_view('nimportequoi') is null
union all select 'anon ne peut pas accepter', not has_function_privilege('anon', 'payment_link_accept(text, text, uuid, jsonb)', 'execute')
union all select 'anon ne lit pas les liens', not has_table_privilege('anon', 'payment_links', 'select');

-- Le vendeur ne peut pas accepter son propre lien ; l'acheteur choisit le retrait puis change pour la livraison
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform payment_link_accept(current_setting('test.tok'), 'pickup', current_setting('test.off1')::uuid, '{"full_name":"V","phone":"1"}'::jsonb);
    raise exception 'ÉCHEC : vendeur achète chez lui';
  exception when invalid_parameter_value then raise notice 'ok : pas sa propre boutique'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform payment_link_accept(current_setting('test.tok'), 'delivery', null, '{"full_name":"Grace K.","phone":"+243810000000"}'::jsonb);
    raise exception 'ÉCHEC : livraison sans adresse';
  exception when invalid_parameter_value then raise notice 'ok : adresse exigée pour la livraison'; end;
end $$;
select payment_link_accept(:'tok', 'pickup', :'off1', '{"full_name":"Grace K.","phone":"+243810000000"}'::jsonb) as o_pick \gset
select 'retrait : 262,50 arrondi à 263 (mobile money), sans livraison, bureau noté' as t,
  (select total = 263 and rounding_amount = 0.50 and shipping_fee = 0 and pickup_office ->> 'name' = 'Bureau Gombe' and commission_mode = 'added'
     from orders where id = :'o_pick') as ok;
select payment_link_accept(:'tok', 'delivery', null,
  '{"full_name":"Grace K.","phone":"+243810000000","city":"Kinshasa","commune":"Limete","street":"7e rue 21"}'::jsonb) as o_del \gset
reset role;
select 'changement d''avis : retrait annulé' as t, (select status = 'cancelled' from orders where id = :'o_pick') as ok
union all select 'livraison : 262,50 + 7 = 269,50 arrondi à 270', (select total = 270 and rounding_amount = 0.50 and shipping_fee = 7 and pickup_office is null from orders where id = :'o_del')
union all select 'lignes au prix acheteur', (select sum(line_total) = 262.50 from order_items where order_id = :'o_del');

-- Paiement confirmé par le serveur : le vendeur reçoit 250 + 7 de livraison ; commission 12,50
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'o_del'::uuid], 'cinetpay') ->> 'id') as att_link \gset
select set_config('test.att_link', :'att_link', false);
do $$ begin
  begin perform payment_link_accept(current_setting('test.tok'), 'pickup', current_setting('test.off1')::uuid, '{"full_name":"G","phone":"1"}'::jsonb);
    raise exception 'ÉCHEC : changement pendant un paiement';
  exception when invalid_parameter_value then raise notice 'ok : pas de changement pendant un paiement'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_online_payment(:'att_link', 'cp-m6-link', 270, 'USD', 'mpesa', '{"source":"test"}') as r_link \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select 'payé : commission 12,50 + arrondi 0,50 = 13' as t, (select status = 'paid' and commission_amount = 13 from orders where id = :'o_del') as ok
union all select 'versement vendeur 257 (250 + livraison 7)', (select amount = 257 from payouts where order_id = :'o_del')
union all select 'lien soldé', (select status = 'paid' and order_id = :'o_del'::uuid from payment_links where id = :'link_id')
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries)
union all select 'lignes : prix vendeur gardé', (select bool_and(seller_unit_price is not null) from order_items where order_id = :'o_del');

-- Arrondi : jamais au-dessous du prix du vendeur (commission trop petite → arrondi vers le haut)
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (payment_link_create(:'store_id', '[{"description":"Stylo","quantity":1,"price":"2"}]'::jsonb, 0.30, false) ->> 'token') as tok3 \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select payment_link_accept(:'tok3', 'delivery', null, '{"full_name":"Grace K.","phone":"+2438","city":"Kinshasa","street":"Rue 1"}'::jsonb) as o3 \gset
reset role;
select 'stylo 2,10 + 0,30 = 2,40 → 3 et non 2 (sinon le vendeur perdrait)' as t, (select total = 3 and rounding_amount = 0.60 from orders where id = :'o3') as ok;

-- Lien soldé : plus d'acceptation ; vue « payé »
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform payment_link_accept(current_setting('test.tok'), 'pickup', current_setting('test.off1')::uuid, '{"full_name":"G","phone":"1"}'::jsonb);
    raise exception 'ÉCHEC : lien payé réutilisé';
  exception when invalid_parameter_value then raise notice 'ok : lien payé fermé'; end;
end $$;
select 'vue acheteur : payé, sa commande' as t,
  (payment_link_view(:'tok') ->> 'status') = 'paid' and (payment_link_view(:'tok') #>> '{my_order,id}') = :'o_del' as ok;

-- Annulation par le vendeur : les commandes impayées sont annulées
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select (payment_link_create(:'store_id', '[{"description":"Table basse","quantity":1,"price":"80"}]'::jsonb, 5, false) ->> 'token') as tok2 \gset
select id as link2 from payment_links where token = :'tok2' \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select payment_link_accept(:'tok2', 'delivery', null, '{"full_name":"Grace K.","phone":"+2438","city":"Kinshasa","street":"Rue 1"}'::jsonb) as o2 \gset
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select payment_link_cancel(:'link2');
reset role;
select 'annulé : commande annulée, lien fermé' as t,
  (select status = 'cancelled' from orders where id = :'o2') and (select status = 'cancelled' from payment_links where id = :'link2') as ok
union all select 'article libre 80 → 84 pour l''acheteur', (select unit_price = 84 and seller_unit_price = 80 from payment_link_items i join payment_links l on l.id = i.link_id where l.token = :'tok2');

-- Mode déduit rétabli pour les autres tests éventuels
update platform_settings set value = '"deducted"'::jsonb where key = 'commission_mode';
select 'mode déduit : prix vendeur = prix affiché' as t, (select unit_price = 100 from price_tiers where product_id = :'p_chair' and min_qty = 1) as ok;
