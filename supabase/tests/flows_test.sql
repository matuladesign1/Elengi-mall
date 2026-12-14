-- Parcours complets joués avec les vrais rôles (RLS active) : ./run_local.sh flows_test.sql
-- Ces tests datent d’avant la commission ajoutée (module 6) : ils vérifient le mode « commission déduite ».
update platform_settings set value = '"deducted"'::jsonb where key = 'commission_mode';
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set other '00000000-0000-0000-0000-00000000000d'

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (:'admin', 'omalbac@gmail.com', now(), '{"full_name":"Admin ELENGI"}'),
  (:'seller', 'vendeur@example.com', now(), '{"full_name":"Maison Nguvu","lang":"sw"}'),
  (:'buyer', 'acheteur@example.com', now(), '{"full_name":"Grace K.","lang":"ln"}'),
  (:'other', 'autre@example.com', null, '{"lang":"xx"}');
select 'profils' as t, count(*) = 4 as ok from profiles
union all select 'super_admin si e-mail confirmé', exists (select 1 from user_roles where user_id = :'admin' and role_key = 'super_admin')
union all select 'langue invalide → fr', (select lang = 'fr' from profiles where id = :'other');

-- ===== Vendeur : création de boutique, tentative d'auto-vérification =====
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into stores (owner_id, name, slug, city, status) values (:'seller', 'Nguvu Ciment', 'nguvu-ciment', 'Lubumbashi', 'verified')
returning id as store_id, status = 'draft' as forced_draft \gset
select 'statut forcé en brouillon' as t, :'forced_draft'::boolean as ok
union all select 'rôle vendeur attribué', exists (select 1 from user_roles where user_id = :'seller' and role_key = 'seller');
do $$ begin
  begin update stores set status = 'verified' where owner_id = auth.uid();
        raise exception 'ÉCHEC : auto-vérification acceptée';
  exception when insufficient_privilege then raise notice 'ok : auto-vérification refusée'; end;
end $$;
update stores set status = 'pending' where id = :'store_id';
insert into kyc_documents (store_id, doc_type, file_path) values (:'store_id', 'rccm', :'store_id' || '/rccm.pdf');
insert into storage.objects (bucket_id, name) values ('kyc-documents', :'store_id' || '/rccm.pdf');

-- ===== Admin : vérification =====
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
update stores set status = 'verified', status_note = 'Documents conformes' where id = :'store_id';
update kyc_documents set status = 'approved' where store_id = :'store_id';
select 'boutique vérifiée' as t, (select status = 'verified' and verified_by = auth.uid() from stores where id = :'store_id') as ok
union all select 'KYC horodaté', (select reviewed_by = auth.uid() from kyc_documents limit 1);

-- ===== Vendeur : produit, paliers de prix, publication refusée =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into products (store_id, title, description, unit, moq, status, is_sponsored)
values (:'store_id', 'Ciment Portland 42.5 R', 'Sac de 50 kg, livraison Lubumbashi', 'bag', 100, 'published', true)
returning id as product_id \gset
insert into price_tiers (product_id, min_qty, unit_price) values (:'product_id', 100, 9.80), (:'product_id', 500, 9.20), (:'product_id', 1000, 8.60);
insert into storage.objects (bucket_id, name) values ('product-media', :'store_id' || '/' || :'product_id' || '/1.jpg');
select 'brouillon, non sponsorisé' as t, (select status = 'draft' and not is_sponsored from products where id = :'product_id') as ok
union all select 'fourchette de prix calculée', (select price_min = 8.60 and price_max = 9.80 from products where id = :'product_id');
do $$ begin
  begin update products set status = 'published'; raise exception 'ÉCHEC : auto-publication acceptée';
  exception when insufficient_privilege then raise notice 'ok : auto-publication refusée'; end;
end $$;
update products set status = 'pending_review' where id = :'product_id';

reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
update products set status = 'published' where id = :'product_id';

-- ===== Visiteur anonyme : catalogue public =====
reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;
select 'anon voit le produit publié' as t, (select count(*) = 1 from search_products('ciment')) as ok
union all select 'anon voit les paliers', (select count(*) = 3 from price_tiers)
union all select 'anon ne voit pas les docs KYC', (select count(*) = 0 from kyc_documents);

-- ===== Acheteur : demande de devis, message avec numéro =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select create_rfq(:'store_id', :'product_id', 600, 'Kolwezi', 'Livraison avant fin du mois ?') as rfq_id \gset
select id as conv_id from conversations where buyer_id = auth.uid() \gset
insert into messages (conversation_id, sender_id, kind, body)
values (:'conv_id', :'buyer', 'text', 'Appelez-moi au +243 812 345 678 ou payez direct sur mon M-Pesa');
select 'numéro masqué' as t, (select body like '%[numéro masqué]%' and risk_flag from messages where kind = 'text') as ok
union all select 'motifs détectés', (select risk_reasons @> array['phone','off_platform_payment'] from messages where kind = 'text')
union all select 'acheteur ne lit pas le journal', (select count(*) = 0 from audit_log)
union all select 'compteur vendeur = 2', (select store_unread = 2 from conversations where id = :'conv_id');
do $$ begin
  begin insert into messages (conversation_id, sender_id, kind, body) select id, auth.uid(), 'quote', 'faux devis' from conversations;
        raise exception 'ÉCHEC : faux devis accepté';
  exception when insufficient_privilege then raise notice 'ok : type de message réservé refusé'; end;
end $$;

-- ===== Autre utilisateur : aucune fuite =====
reset role; select set_config('request.jwt.claim.sub', :'other', false); set role authenticated;
select 'autre : 0 conversation' as t, (select count(*) = 0 from conversations) as ok
union all select 'autre : 0 message', (select count(*) = 0 from messages)
union all select 'autre : 0 profil tiers', (select count(*) = 1 from profiles)
union all select 'autre : fichier KYC invisible', (select count(*) = 0 from storage.objects where bucket_id = 'kyc-documents');
do $$ begin
  begin insert into storage.objects (bucket_id, name) select 'product-media', id || '/x/pirate.jpg' from stores limit 1;
        raise exception 'ÉCHEC : dépôt de fichier dans une boutique tierce';
  exception when insufficient_privilege then raise notice 'ok : dépôt refusé hors de sa boutique'; end;
end $$;

-- ===== Vendeur : devis à partir de la demande =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select 'vendeur voit le nom de l''acheteur' as t, (select full_name = 'Grace K.' from profiles where id = :'buyer') as ok
union all select 'mais pas son e-mail', (select count(*) = 0 from user_private where user_id = :'buyer');
insert into quotes (store_id, rfq_id, buyer_id, discount_rate, shipping_fee, tax_rate, delivery_min_days, delivery_max_days)
values (:'store_id', :'rfq_id', :'other', 0.05, 120, 0.16, 5, 9) returning id as quote_id \gset
insert into quote_items (quote_id, product_id, description, quantity, unit_price) values (:'quote_id', :'product_id', 'Ciment 42.5 R — sac 50 kg', 600, 9.20);
update quotes set status = 'sent' where id = :'quote_id';
select 'acheteur pris de la demande' as t, (select buyer_id = :'buyer' from quotes where id = :'quote_id') as ok
union all select 'totaux : 5520 − 276 + 120 + TVA 16 %', (select subtotal = 5520 and discount_amount = 276 and tax_amount = 858.24 and total = 6222.24 from quotes where id = :'quote_id')
union all select 'message devis posté', (select count(*) = 1 from messages where kind = 'quote');

-- ===== Acheteur : acceptation → commande =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
update quotes set status = 'accepted' where id = :'quote_id';
select 'acheteur ne peut pas forcer le statut' as t, (select status = 'sent' from quotes where id = :'quote_id') as ok;
select respond_quote(:'quote_id', 'accept') as order_id \gset
select 'commande créée' as t, (select status = 'pending_payment' and total = 6222.24 and number like 'ELS-%' from orders where id = :'order_id') as ok
union all select 'lignes copiées', (select count(*) = 1 from order_items where order_id = :'order_id');
do $$ begin
  begin perform update_order_status(id, 'delivered') from orders; raise exception 'ÉCHEC : livraison déclarée sans paiement';
  exception when insufficient_privilege then raise notice 'ok : transition interdite'; end;
end $$;

-- ===== Finance : virement constaté =====
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
do $$ begin
  begin perform confirm_bank_transfer(id, 'RAWBANK-001', 100) from orders; raise exception 'ÉCHEC : montant faux accepté';
  exception when invalid_parameter_value then raise notice 'ok : montant incorrect refusé'; end;
end $$;
select confirm_bank_transfer(:'order_id', 'RAWBANK-001', 6222.24) is not null as paiement_ok;

-- ===== Vendeur puis acheteur : expédition et réception =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select update_order_status(:'order_id', 'preparing'); select update_order_status(:'order_id', 'shipped');
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select update_order_status(:'order_id', 'delivered');
select 'commande livrée' as t, (select status = 'delivered' from orders where id = :'order_id') as ok;

-- ===== Admin : tableau de bord, utilisateurs, journal =====
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select 'stats' as t, (select (admin_dashboard_stats()->'orders'->>'delivered')::int = 1) as ok
union all select 'liste utilisateurs', (select count(*) = 4 from admin_list_users())
union all select 'journal : texte original conservé', (select count(*) = 1 from audit_log where action = 'message.masked' and data->>'original' like '%+243%')
union all select 'journal : paiement tracé', (select count(*) >= 1 from audit_log where entity = 'payments');

-- ===== Compte suspendu : perd ses permissions =====
reset role;
insert into user_roles (user_id, role_key) values (:'other', 'moderator');
select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select admin_set_user_status(:'other', 'suspended');
reset role; select set_config('request.jwt.claim.sub', :'other', false); set role authenticated;
select 'modérateur suspendu sans accès' as t, (select count(*) = 0 from kyc_documents) as ok;
reset role;

-- ===== Panier → commande : prix fixé par la base, minimum de commande respecté =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'product_id', 50);
do $$ begin
  begin perform checkout_store_cart(store_id) from products limit 1; raise exception 'ÉCHEC : minimum de commande ignoré';
  exception when invalid_parameter_value then raise notice 'ok : minimum de commande appliqué'; end;
end $$;
update cart_items set qty = 600 where user_id = auth.uid();
select checkout_store_cart(:'store_id') as cart_order \gset
select 'commande panier au palier 500 (9,20)' as t, (select total = 5520 and status = 'pending_payment' from orders where id = :'cart_order') as ok
union all select 'panier vidé', (select count(*) = 0 from cart_items);
reset role;

-- ===== Vitrine, certifications, vues et ventes =====
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
update stores set province = 'Haut-Katanga', year_established = 2015, employees_range = '51-200', services = array['oem','samples'],
  customization = array['minor','from_samples'], contact_name = 'Maison Nguvu', trademark_verified = true where id = :'store_id';
update products set view_count = 999, featured = true, lead_times = '[{"min_qty":100,"days":7},{"min_qty":5000,"days":null}]',
  disclaimer = 'Usage professionnel' where id = :'product_id';
insert into products (store_id, title, unit) values (:'store_id', 'Fer à béton 12 mm', 'piece') returning id as product2 \gset
insert into store_media (store_id, kind, path) values (:'store_id', 'banner', :'store_id' || '/banniere.jpg');
insert into store_faqs (store_id, question, answer) values (:'store_id', 'Livrez-vous à Kolwezi ?', 'Oui, sous 5 jours.');
insert into certifications (store_id, product_id, name, document_path, status)
values (:'store_id', :'product_id', 'NF EN 197-1', :'store_id' || '/certs/nf.pdf', 'verified') returning id as cert_id \gset
select 'marque déposée réservée à l''équipe' as t, (select not trademark_verified and province = 'Haut-Katanga' from stores where id = :'store_id') as ok
union all select 'vues non modifiables, choix marchand libre', (select view_count = 0 and featured from products where id = :'product_id')
union all select 'ventes tenues par la base (600)', (select sold_count = 600 from products where id = :'product_id')
union all select 'certification en attente', (select status = 'pending' from certifications where id = :'cert_id');
do $$ begin
  begin insert into store_media (store_id, kind, path) select id, 'banner', gen_random_uuid() || '/x.jpg' from stores limit 1;
        raise exception 'ÉCHEC : média rangé hors du dossier de la boutique';
  exception when insufficient_privilege then raise notice 'ok : dossier des médias contrôlé'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;
select track_product_view(:'product_id', 'appareil-1'); select track_product_view(:'product_id', 'appareil-1');
select track_product_view(:'product_id', 'appareil-2');
select 'certification cachée avant vérification' as t, (select jsonb_array_length(product_page(:'product_id')->'certifications') = 0) as ok
union all select 'fiche produit publique', (select (product_page(:'product_id')->'store'->>'verified')::boolean)
union all select 'acheteurs servis = 1', (select (product_page(:'product_id')->'store'->'stats'->>'buyers_served')::int = 1)
union all select 'expédition dans les délais = 100 %', (select (product_page(:'product_id')->'store'->'stats'->>'on_time_rate')::numeric = 1)
union all select 'réponse du vendeur mesurée', (select product_page(:'product_id')->'store'->'stats'->>'response_minutes' is not null)
union all select 'vues : une par appareil et par jour', (select view_count = 2 from products where id = :'product_id')
union all select 'brouillon invisible', (select product_page(:'product2') is null);
do $$ begin
  begin perform count(*) from product_views; raise exception 'ÉCHEC : vues brutes lisibles';
  exception when insufficient_privilege then raise notice 'ok : vues brutes protégées'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
update certifications set status = 'verified' where id = :'cert_id';
update stores set trademark_verified = true where id = :'store_id';
select 'certification vérifiée et horodatée' as t, (select status = 'verified' and reviewed_by = auth.uid() from certifications where id = :'cert_id') as ok
union all select 'vendeur notifié', (select count(*) = 1 from certifications where id = :'cert_id');

reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;
select 'certification visible après vérification' as t, (select jsonb_array_length(product_page(:'product_id')->'certifications') = 1) as ok
union all select 'marque déposée affichée', (select (store_profile(:'store_id')->>'trademark_verified')::boolean)
union all select 'profil : bannière et FAQ', (select jsonb_array_length(store_profile(:'store_id')->'media') = 1 and jsonb_array_length(store_profile(:'store_id')->'faqs') = 1)
union all select 'flux : produit présent', (select count(*) = 1 from browse_products())
union all select 'flux : choix marchand', (select count(*) = 1 from browse_products(p_store => :'store_id', p_featured => true))
union all select 'bandeaux : aucun doublon du produit', (select count(*) = 0 from related_products(:'product_id', 'more'));

-- ===== Avis vérifiés =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select set_config('test.product2', :'product2', false);
insert into reviews (order_id, product_id, store_id, buyer_id, rating, comment, status)
values (:'order_id', :'product_id', :'store_id', :'buyer', 5, 'Ciment de bonne qualité, livré à temps.', 'hidden') returning id as review_id \gset
insert into reviews (order_id, product_id, store_id, buyer_id, rating, comment) values (:'order_id', null, :'store_id', :'buyer', 4, 'Vendeur réactif');
do $$ begin
  begin insert into reviews (order_id, product_id, store_id, buyer_id, rating) select order_id, null, store_id, buyer_id, 5 from reviews limit 1;
        raise exception 'ÉCHEC : deux avis boutique pour une commande';
  exception when unique_violation then raise notice 'ok : un avis boutique par commande'; end;
  begin insert into reviews (order_id, product_id, store_id, buyer_id, rating)
        select order_id, current_setting('test.product2')::uuid, store_id, buyer_id, 5 from reviews limit 1;
        raise exception 'ÉCHEC : avis sur un produit non acheté';
  exception when insufficient_privilege or invalid_parameter_value then raise notice 'ok : avis réservé aux produits achetés'; end;
end $$;
update reviews set status = 'hidden', rating = 4 where id = :'review_id';
select 'avis publié même si « masqué » demandé' as t, (select status = 'published' and rating = 4 from reviews where id = :'review_id') as ok
union all select 'note du produit recalculée', (select rating = 4 and rating_count = 1 from products where id = :'product_id')
union all select 'note de la boutique (2 avis)', (select rating = 4 and rating_count = 2 from stores where id = :'store_id');
do $$ begin
  begin perform reply_review(id, 'merci') from reviews limit 1; raise exception 'ÉCHEC : l''acheteur répond à la place du vendeur';
  exception when insufficient_privilege then raise notice 'ok : réponse réservée au vendeur'; end;
end $$;
insert into product_reports (product_id, reporter_id, reason, details) values (:'product_id', :'buyer', 'misleading', 'Le poids ne correspond pas');

reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select reply_review(:'review_id', 'Merci pour votre confiance !');
select 'réponse du vendeur publiée' as t, (select seller_reply like 'Merci%' from list_reviews(p_product => :'product_id') limit 1) as ok
union all select 'vendeur notifié de l''avis', (select count(*) = 2 from notifications where kind = 'review_received');

reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
update reviews set status = 'hidden', comment = 'modifié' where id = :'review_id';
select 'modération : avis masqué, texte intact' as t, (select status = 'hidden' and comment like 'Ciment%' from reviews where id = :'review_id') as ok
union all select 'note recalculée sans l''avis masqué', (select rating_count = 0 from products where id = :'product_id')
union all select 'signalement transmis à la modération', (select count(*) = 1 from product_reports where status = 'open');

reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;
select 'avis masqué exclu' as t, (select count(*) = 1 from list_reviews(p_store => :'store_id')) as ok
union all select 'nom de l''acheteur masqué', (select buyer_label = 'G***K' from list_reviews(p_store => :'store_id') limit 1)
union all select 'résumé des avis', (select (review_summary(null, :'store_id')->>'count')::int = 1);
reset role;
