-- Parcours de la grande plateforme (0007), joués après flows_test.sql dans la même base :
--   ./run_local.sh flows_test.sql flows_test_0007.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set other '00000000-0000-0000-0000-00000000000d'
\set cn '00000000-0000-0000-0000-00000000000e'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where slug = 'nguvu-ciment' \gset
select id as product_id from products where title = 'Ciment Portland 42.5 R' \gset
select id as order_id from orders where quote_id is not null \gset
select id as cat_root from categories where slug = 'construction' \gset
select id as cat_cement from categories where slug = 'ciment-granulats' \gset
select id as cat_phone from categories where slug = 'smartphones' \gset

-- Données de départ : le ciment rangé dans sa sous-catégorie, un fournisseur chinois vérifié avec un produit publié
update products set category_id = :'cat_cement' where id = :'product_id';
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values (:'cn', 'cn@example.com', now(), '{"full_name":"Li Na","lang":"en"}');
insert into stores (owner_id, name, slug, city, country_code, status, seller_type, lang)
values (:'cn', 'Shenzhen Mobile Factory', 'shenzhen-mobile', 'Shenzhen', 'CN', 'verified', 'manufacturer', 'zh') returning id as cn_store \gset
insert into products (store_id, title, unit, moq, status, category_id, currency)
values (:'cn_store', 'Smartphone 6,5 pouces 128 Go', 'piece', 10, 'published', :'cat_phone', 'USD') returning id as cn_product \gset
insert into price_tiers (product_id, min_qty, unit_price) values (:'cn_product', 10, 62), (:'cn_product', 100, 55);

select '— référentiels' as t, true as ok
union all select 'sous-catégories créées', (select count(*) >= 90 from categories where parent_id is not null)
union all select 'pays fournisseurs (Chine, Turquie)', (select count(*) = 2 from countries where code in ('CN','TR'))
union all select 'langue de traduction zh', exists (select 1 from languages where code = 'zh' and not enabled)
union all select 'icônes des catégories mises à jour', (select icon = 'home-city' from categories where slug = 'construction');

-- ===== Visiteur : catégories, flux, fabricants =====
set role anon;
select '— catalogue public' as t, true as ok
union all select '12 catégories principales', (select jsonb_array_length(category_tiles()) = 12)
union all select 'sous-catégories de la construction', (select jsonb_array_length(category_tiles(:'cat_root')) >= 9)
union all select 'tuile : produits comptés avec les sous-catégories',
  (select (t->>'product_count')::int = 1 from jsonb_array_elements(category_tiles()) t where t->>'slug' = 'construction')
union all select 'recommandations sans compte', (select jsonb_array_length(recommended_categories(6)) = 6)
union all select 'flux : stock local (CD)', (select array_agg(id) = array[:'product_id'::uuid] from feed_products(p_tab => 'local', p_country => 'CD'))
union all select 'flux : mondial (hors CD)', (select array_agg(id) = array[:'cn_product'::uuid] from feed_products(p_tab => 'global', p_country => 'CD'))
union all select 'flux : catégorie mère inclut les sous-catégories', (select count(*) = 1 from feed_products(p_category => :'cat_root'))
union all select 'flux : personnalisation (OEM)', (select array_agg(id) = array[:'product_id'::uuid] from feed_products(p_filter => 'custom'))
union all select 'flux : certifiés', (select array_agg(id) = array[:'product_id'::uuid] from feed_products(p_filter => 'certified'))
union all select 'flux : fabricants', (select array_agg(id) = array[:'cn_product'::uuid] from feed_products(p_filter => 'manufacturer'))
union all select 'flux : commande min. ≤ 50', (select array_agg(id) = array[:'cn_product'::uuid] from feed_products(p_max_moq => 50))
union all select 'flux : aucune promo sans coupon', (select count(*) = 0 from feed_products(p_filter => 'deals'))
union all select 'fabricants : le fabricant en premier', (select feed_stores() -> 0 ->> 'slug' = 'shenzhen-mobile')
union all select 'fabricants : 3 produits phares au plus', (select jsonb_array_length(feed_stores() -> 0 -> 'products') = 1)
union all select 'fabricants : filtre local', (select jsonb_array_length(feed_stores(p_tab => 'local', p_country => 'CD')) = 1)
union all select 'tendances : rien sous 3 personnes', (select trending_searches() = '[]'::jsonb);
do $$ begin
  begin perform account_summary(); raise exception 'ÉCHEC : résumé du compte ouvert aux visiteurs';
  exception when insufficient_privilege then raise notice 'ok : résumé réservé aux comptes'; end;
end $$;

-- ===== Vendeur : coupon de boutique =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into coupons (code, store_id, discount_type, value, min_order, currency, title, used_count, usage_limit)
values ('nguvu-10', :'store_id', 'percent', 10, 1000, 'USD', '10 % dès 1 000 $', 99, 50) returning id as coupon_id \gset
select '— coupons' as t, true as ok
union all select 'code en majuscules, compteur remis à zéro', (select code = 'NGUVU-10' and used_count = 0 and created_by = auth.uid() from coupons where id = :'coupon_id')
union all select 'promo visible dans le flux', (select count(*) = 1 from feed_products(p_filter => 'deals'));
do $$ begin
  begin perform claim_coupon(id) from coupons limit 1; raise exception 'ÉCHEC : vendeur réclame son propre coupon';
  exception when invalid_parameter_value then raise notice 'ok : coupon de sa propre boutique refusé'; end;
end $$;
do $$ begin
  begin insert into coupons (code, discount_type, value) values ('PLATEFORME', 'amount', 5); raise exception 'ÉCHEC : coupon plateforme créé par un vendeur';
  exception when insufficient_privilege then raise notice 'ok : coupon plateforme refusé'; end;
end $$;

-- ===== Acheteur : réclamation, panier, paiement de la sélection =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select 'coupon proposé par la boutique' as t, (select jsonb_array_length(store_coupons(:'store_id')) = 1 and not (store_coupons(:'store_id') -> 0 ->> 'claimed')::boolean) as ok;
select claim_coupon(:'coupon_id') ->> 'claim_id' as claim_id \gset
do $$ begin
  begin perform claim_coupon(p_code => 'nguvu-10'); raise exception 'ÉCHEC : coupon réclamé deux fois';
  exception when invalid_parameter_value then raise notice 'ok : une réclamation par acheteur'; end;
end $$;
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'product_id', 600) returning id as item_cement \gset
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'cn_product', 20) returning id as item_phone \gset
do $$ begin
  begin perform checkout_cart(array[(select id from cart_items limit 1)], '{"full_name":"Grace"}'); raise exception 'ÉCHEC : adresse incomplète acceptée';
  exception when invalid_parameter_value then raise notice 'ok : adresse complète exigée'; end;
end $$;
select (checkout_cart(array[:'item_cement'::uuid], '{"full_name":"Grace K.","phone":"+243810000000","city":"Kolwezi","street":"Av. Lumumba 12"}',
                      jsonb_build_object(:'store_id', :'claim_id')))[1] as coupon_order \gset
select 'commande avec coupon : 5 520 − 10 % = 4 968' as t,
       (select subtotal = 5520 and discount_amount = 552 and total = 4968 and coupon_id = :'coupon_id' from orders where id = :'coupon_order') as ok
union all select 'adresse enregistrée', (select shipping_address ->> 'city' = 'Kolwezi' and shipping_address ->> 'country_code' = 'CD' from orders where id = :'coupon_order')
union all select 'seule la sélection a été commandée', (select array_agg(id) = array[:'item_phone'::uuid] from cart_items)
union all select 'coupon utilisé', (select jsonb_path_query_first(my_coupons(), '$[0].state') #>> '{}' = 'used');
select update_order_status(:'coupon_order', 'cancelled');
select 'annulation avant paiement : coupon rendu' as t, (select jsonb_path_query_first(my_coupons(), '$[0].state') #>> '{}' = 'available') as ok;
reset role; select 'compteur d''utilisation revenu à 0' as t, (select used_count = 0 from coupons where id = :'coupon_id') as ok;

-- ===== Acheteur : demande de devis groupée, raccourcis, historique, compte =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select create_multi_rfq(:'cat_root', 'Ciment 42.5 en gros', 1000, 'sacs', 'Kinshasa', 'Livraison en mars') as n_rfq \gset
select track_product_view(:'cn_product'); select track_product_view(:'cn_product');
select '— acheteur' as t, true as ok
union all select 'devis groupé : 1 fournisseur de la catégorie', (select :'n_rfq'::int = 1)
union all select 'devis groupé : titre et lot', (select count(*) = 1 from rfqs where batch_id is not null and title = 'Ciment 42.5 en gros' and unit = 'sacs')
union all select 'raccourci : dernier produit regardé', (select home_shortcuts() -> 'history' ->> 'id' = :'cn_product')
union all select 'raccourci : commander à nouveau', (select home_shortcuts() -> 'reorder' ->> 'id' = :'product_id')
union all select 'historique', (select array_agg(id) = array[:'cn_product'::uuid] from my_history())
union all select 'vue comptée une seule fois', (select view_count = 1 from products where id = :'cn_product')
union all select 'inspiré de l''historique : même catégorie, sans doublon', (select count(*) = 0 from inspired_products('history'))
union all select 'résumé : commandes comptées', (select (account_summary() -> 'orders' ->> 'total')::int >= 3)
union all select 'résumé : rien à évaluer (avis déjà laissé)', (select (account_summary() -> 'orders' ->> 'to_review')::int = 0)
union all select 'résumé : 1 coupon disponible', (select (account_summary() ->> 'coupons')::int = 1)
union all select 'pastilles : panier = 1', (select (unread_counts() ->> 'cart')::int = 1)
union all select 'recommandations personnalisées', (select recommended_categories(3) -> 0 ->> 'slug' in ('smartphones','ciment-granulats'));
reset role; select set_config('request.jwt.claim.sub', '', false);
select '— suivi et fidélité' as t, true as ok
union all select 'colis : étapes créées à l''expédition et à la livraison',
  (select count(*) = 2 from shipment_events e join shipments s on s.id = e.shipment_id where s.order_id = :'order_id')
union all select 'colis : statut livré', (select status = 'delivered' from shipments where order_id = :'order_id')
union all select 'boutique : 1 acheteur servi', (select buyers_count = 1 and repeat_buyers = 0 from stores where id = :'store_id');

-- ===== Messagerie : liste, étiquettes, archives, en-tête, assistant IA =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select id as conv_id from conversations where buyer_id = auth.uid() and store_id = :'store_id' \gset
insert into conversation_tags (user_id, conversation_id, label) values (:'buyer', :'conv_id', 'ciment');
select '— messagerie' as t, true as ok
union all select 'liste : conversation présente', (select jsonb_array_length(my_conversations()) >= 1)
union all select 'filtre : commandé', (select my_conversations('ordered') -> 0 ->> 'id' = :'conv_id')
union all select 'filtre : étiquette', (select jsonb_array_length(my_conversations('label', 'ciment')) = 1)
union all select 'recherche par boutique', (select jsonb_array_length(my_conversations(p_query => 'nguvu')) = 1)
union all select 'en-tête : rôle acheteur, langue de la boutique', (select conversation_info(:'conv_id') ->> 'role' = 'buyer' and conversation_info(:'conv_id') -> 'store' ->> 'lang' = 'fr');
update conversations set buyer_archived = true where id = :'conv_id';
select 'archivée : sortie de la liste' as t, (select jsonb_array_length(my_conversations('archived')) = 1 and not exists (
  select 1 from jsonb_array_elements(my_conversations()) x where x ->> 'id' = :'conv_id')) as ok;
insert into messages (conversation_id, sender_id, kind, body, ai_generated) values (:'conv_id', :'buyer', 'text', 'Bonjour', true) returning id as fake_ai \gset
select 'client : marque IA refusée' as t, (select not ai_generated from messages where id = :'fake_ai') as ok
union all select 'nouveau message : désarchivée', (select not buyer_archived from conversations where id = :'conv_id');
reset role; select set_config('request.jwt.claim.sub', :'other', false), set_config('test.conv', :'conv_id', false); set role authenticated;
do $$ begin
  begin perform conversation_info(current_setting('test.conv')::uuid); raise exception 'ÉCHEC : en-tête lisible par un tiers';
  exception when insufficient_privilege then raise notice 'ok : conversation protégée'; end;
end $$;
select 'tiers : aucune étiquette visible' as t, (select count(*) = 0 from conversation_tags) as ok;
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
insert into messages (conversation_id, sender_id, kind, body, lang, ai_generated)
values (:'conv_id', null, 'text', 'Bonjour ! Le ciment 42.5 R est disponible dès 100 sacs.', 'fr', true) returning id as ai_msg \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select 'service : réponse de l''assistant marquée IA' as t, (select ai_generated and sender_id is null from messages where id = :'ai_msg') as ok
union all select 'acheteur : message non lu compté', (select buyer_unread >= 1 from conversations where id = :'conv_id');

-- ===== Préférences de notification =====
update user_private set notification_prefs = '{"orders": false}' where user_id = :'buyer';
select private.notify(:'buyer', 'order_status', 'Test coupé', null, null);
select private.notify(:'buyer', 'payment_confirmed', 'Test toujours envoyé', null, null);
select '— notifications' as t, true as ok
union all select 'suivi de commande coupé par l''acheteur', (select count(*) = 0 from notifications where title = 'Test coupé')
union all select 'paiement confirmé toujours envoyé', (select count(*) = 1 from notifications where title = 'Test toujours envoyé');
update user_private set notification_prefs = '{}' where user_id = :'buyer';

-- ===== Assistance et avis sur l'application =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into support_tickets (user_id, subject, body) values (:'buyer', 'Virement', 'Où envoyer mon virement ?') returning id as ticket_id \gset
insert into support_messages (ticket_id, sender_id, body) values (:'ticket_id', :'buyer', 'Merci de me répondre vite');
update user_private set company_role = 'reseller', company_address = 'Av. Kunzulu 93, Limete, Kinshasa',
  tax_info = '{"nif":"A1234567B","rccm":"CD/KIN/RCCM/24-B-0001"}', sourcing_frequency = 'monthly', sourcing_budget = '10k_100k' where user_id = :'buyer';
insert into app_feedback (rating, comment, app_version, platform) values (5, 'Très pratique', '1.0.0 (7)', 'android');
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
insert into support_messages (ticket_id, sender_id, body) values (:'ticket_id', :'admin', 'Les coordonnées bancaires sont dans Mon Elengi > Virement bancaire.');
select '— assistance' as t, true as ok
union all select 'réponse de l''équipe : ticket en attente du client', (select status = 'pending' from support_tickets where id = :'ticket_id')
union all select 'équipe : avis sur l''application lisible', (select count(*) = 1 from app_feedback);
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select 'client prévenu de la réponse' as t, (select count(*) = 1 from notifications where kind = 'support_reply') as ok
union all select 'fil complet visible', (select count(*) = 2 from support_messages where ticket_id = :'ticket_id')
union all select 'profil privé enregistré', (select tax_info ->> 'nif' = 'A1234567B' and sourcing_budget = '10k_100k' from user_private where user_id = auth.uid())
union all select 'pastille assistance', (select (unread_counts() ->> 'support')::int = 1);
reset role; select set_config('request.jwt.claim.sub', :'cn', false); set role authenticated;
select '— confidentialité' as t, true as ok
union all select 'autre client : ticket invisible', (select count(*) = 0 from support_messages)
union all select 'autre client : avis des autres invisibles', (select count(*) = 0 from app_feedback)
union all select 'autre client : coupons des autres invisibles', (select count(*) = 0 from coupon_claims);
reset role;
