-- Boost (0031). Joué après flows_test_0030.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set china '00000000-0000-0000-0000-00000000000e'
\set fin1 '00000000-0000-0000-0000-0000000000f1'
\set client2 '00000000-0000-0000-0000-0000000000d2'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as s1 from stores where owner_id = :'seller' order by created_at limit 1 \gset
select id as s2 from stores where owner_id = :'china' order by created_at limit 1 \gset
select id as c_gen from categories where slug = 'groupes-electrogenes' \gset
select id as c_sol from categories where slug = 'energie-solaire' \gset
update products set category_id = :'c_gen' where store_id = :'s1' and title like 'Groupe électrogène%';
select id as p_gen from products where store_id = :'s1' and title = 'Groupe électrogène 5 kVA' and status = 'published' limit 1 \gset
select id as p_sil from products where store_id = :'s1' and title like 'Groupe électrogène 5 kVA silencieux%' limit 1 \gset
select id as p_tel from products where store_id = :'s2' and title like 'Smartphone%' and status = 'published' limit 1 \gset
update ad_campaigns set status = 'ended', ended_at = now(), end_notified = true, end_reason = 'stopped' where status = 'active';
update profiles set city = 'Kinshasa' where id = :'buyer';
update profiles set city = 'Goma' where id = :'client2';
select set_config('test.s1', :'s1', false), set_config('test.s2', :'s2', false), set_config('test.p_gen', :'p_gen', false), set_config('test.p_tel', :'p_tel', false);
select private.ads_tick() \gset x
select private.ads_credit(:'s1', 'USD') as cr1, private.ads_reserved(:'s1', 'USD') as rs1 \gset

-- ===== Réglages : lus par tous, changés par la monétisation seulement =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform boost_settings_save(true, 0.01, 0.1, 1, 10, 30, true, 0, 4); raise exception 'ÉCHEC : un vendeur change les prix';
  exception when insufficient_privilege then raise notice 'ok : prix réservés à la monétisation'; end;
  begin perform boost_launch(current_setting('test.s2')::uuid, current_setting('test.p_tel')::uuid, 'auto', '{}', 2, 5); raise exception 'ÉCHEC : boost pour la boutique d''un autre';
  exception when insufficient_privilege then raise notice 'ok : chacun sa boutique'; end;
  begin perform boost_launch(current_setting('test.s1')::uuid, current_setting('test.p_tel')::uuid, 'auto', '{}', 2, 5); raise exception 'ÉCHEC : produit d''un autre';
  exception when invalid_parameter_value then raise notice 'ok : produit de sa boutique exigé'; end;
  begin perform boost_launch(current_setting('test.s1')::uuid, current_setting('test.p_gen')::uuid, 'auto', '{}', 0.5, 5); raise exception 'ÉCHEC : sous le minimum';
  exception when invalid_parameter_value then raise notice 'ok : budget minimum par jour'; end;
  begin perform boost_launch(current_setting('test.s1')::uuid, current_setting('test.p_gen')::uuid, 'auto', '{"type":"custom"}', 2, 5); raise exception 'ÉCHEC : audience vide';
  exception when invalid_parameter_value then raise notice 'ok : audience personnalisée jamais vide'; end;
end $$;
select boost_start(:'s1', :'p_gen') as st \gset
select boost_estimate(:'s1', 'visits', '{"type":"auto"}', 2, 5) as es \gset
select '— préparation' as t, true as ok
union all select 'page : produit, prix, crédit', (:'st'::jsonb #>> '{product,id}') = :'p_gen' and (:'st'::jsonb #>> '{cfg,cpc}')::numeric = 0.05 and (:'st'::jsonb ->> 'available')::numeric = :cr1 - :rs1
union all select 'estimation : 10 USD à 0,05 = 200 visites au plus', (:'es'::jsonb ->> 'max_clicks')::int = 200 and (:'es'::jsonb ->> 'budget')::numeric = 10
union all select 'portée jamais au-dessus des visiteurs réels', (:'es'::jsonb ->> 'reach_high')::int <= (:'es'::jsonb ->> 'people')::int;

-- ===== Lancement avec du crédit : diffusion immédiate =====
select boost_launch(:'s1', :'p_gen', 'auto', '{"type":"auto"}', 2, 5) as l1 \gset
select (:'l1'::jsonb ->> 'id') as b1 \gset
select set_config('test.b1', :'b1', false);
do $$ begin
  begin perform boost_launch(current_setting('test.s1')::uuid, current_setting('test.p_gen')::uuid, 'visits', '{}', 2, 5); raise exception 'ÉCHEC : deux boosts du même produit';
  exception when invalid_parameter_value then raise notice 'ok : un seul boost à la fois par produit'; end;
end $$;
reset role;
select '— lancement' as t, true as ok
union all select 'actif tout de suite, budget réservé', (:'l1'::jsonb ->> 'status') = 'active' and private.ads_reserved(:'s1', 'USD') = :rs1 + 10
union all select '5 jours, au clic, validation automatique', (select billing = 'cpc' and bid = 0.05 and budget = 10 and daily_budget = 2 and auto_approved and ends_at between now() + interval '4 days 23 hours' and now() + interval '5 days' from ad_campaigns where id = :'b1')
union all select 'vendeur prévenu', exists (select 1 from notifications where kind = 'ad_approved' and data ->> 'campaign_id' = :'b1');

-- ===== Diffusion partout, comptée à l'écran =====
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select jsonb_array_length(ads_serve('feed')) as own \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select ads_serve('feed', p_defer := true) as f1 \gset
select (:'f1'::jsonb -> 0 ->> 'token') as tk1 \gset
reset role; select impressions as i0 from ad_campaigns where id = :'b1' \gset
set role authenticated;
select ads_seen(array[:'tk1'::uuid]) as sn1 \gset
select ads_seen(array[:'tk1'::uuid]) as sn2 \gset
select ads_serve('search', p_query := 'groupe electrogene silencieux générateur', p_defer := true) as q1 \gset
select ads_serve('search', p_query := 'un groupe électrogène pour la maison', p_defer := true) as q2 \gset
select ads_serve('search', p_query := 'chaussures', p_defer := true) as q3 \gset
select ads_serve('category', :'c_sol'::uuid, p_defer := true) as c1 \gset
select ads_serve('product_page', p_product := :'p_sil', p_defer := true) as pp \gset
select ads_serve('product_page', p_product := :'p_gen', p_defer := true) as pp0 \gset
select ads_serve('promotions', p_defer := true) as pr \gset
reset role;
select '— diffusion' as t, true as ok
union all select 'jamais montré à la boutique elle-même', :own = 0
union all select 'fil d''accueil : mention Sponsorisé', (:'f1'::jsonb -> 0 ->> 'label') = 'Sponsorisé' and (:'f1'::jsonb -> 0 -> 'product' ->> 'id') = :'p_gen'
union all select 'servi mais pas encore à l''écran : pas compté', :i0 = 0
union all select 'à l''écran : compté une seule fois', :sn1 = 1 and :sn2 = 0 and (select impressions = 1 and reach = 1 from ad_campaigns where id = :'b1')
union all select 'recherche : la moitié des mots suffit, rien sans rapport', jsonb_array_length(:'q2'::jsonb) = 1 and jsonb_array_length(:'q3'::jsonb) = 0
union all select 'catégorie parente et fiche d''un produit voisin', jsonb_array_length(:'c1'::jsonb) = 1 and jsonb_array_length(:'pp'::jsonb) = 1
union all select 'pas sur sa propre fiche, ni dans les promotions', jsonb_array_length(:'pp0'::jsonb) = 0 and jsonb_array_length(:'pr'::jsonb) = 0;

set role authenticated;
select ads_click(:'tk1') as k1 \gset
select ads_click((:'q2'::jsonb -> 0 ->> 'token')::uuid) as k2 \gset
reset role;
select '— visite' as t, true as ok
union all select '1 visite facturée 0,05, la suivante du même client gratuite', (:'k1'::jsonb ->> 'counted')::boolean and not (:'k2'::jsonb ->> 'counted')::boolean and (select clicks = 1 and spent = 0.05 from ad_campaigns where id = :'b1')
union all select 'détail par endroit et par ville', (select impressions = 1 and clicks = 1 and spend = 0.05 from ad_campaign_split where campaign_id = :'b1' and kind = 'surface' and key = 'feed')
  and exists (select 1 from ad_campaign_split where campaign_id = :'b1' and kind = 'city' and key = 'Kinshasa');

-- Budget du jour étalé : au plus 2 USD par jour, jamais plus que la part de la journée écoulée
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false); set role anon;
do $$ declare i int; s jsonb; begin
  for i in 1..70 loop
    s := ads_serve('feed', p_device := 'tel' || i, p_country := 'CD', p_city := 'Kinshasa');
    if jsonb_array_length(s) > 0 then perform ads_click((s -> 0 ->> 'token')::uuid, 'tel' || i); end if;
  end loop;
  begin perform boost_center(current_setting('test.s1')::uuid); raise exception 'ÉCHEC : visiteur lit le centre publicitaire';
  exception when insufficient_privilege then raise notice 'ok : centre publicitaire privé'; end;
end $$;
reset role; select set_config('request.jwt.claim.role', '', false);
select spent as sp1 from ad_campaigns where id = :'b1' \gset
select '— budget du jour' as t, true as ok
union all select 'étalé sur la journée et plafonné', :sp1 <= 2 and :sp1 between private.boost_pace(2, (select starts_at from ad_campaigns where id = :'b1')) - 0.05 and private.boost_pace(2, (select starts_at from ad_campaigns where id = :'b1')) + 0.06;

-- ===== Prolonger, changer le budget =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select boost_extend(:'b1', 5, 3) as x1 \gset
select boost_extend(:'b1', 20, 400) as x2 \gset
reset role;
select '— prolongation' as t, true as ok
union all select '5 jours de plus à 3 USD par jour', (:'x1'::jsonb ->> 'missing')::numeric = 0 and (select daily_budget = 3 and budget between 29.5 and 31 and ends_at > now() + interval '9 days 23 hours' from ad_campaigns where id = :'b1')
union all select 'crédit insuffisant : rien n''est changé, le manque est dit', (:'x2'::jsonb ->> 'missing')::numeric > 1000 and (select daily_budget = 3 from ad_campaigns where id = :'b1');

-- ===== Résultats : message et commande après la visite =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select start_conversation(:'s1', :'p_gen') as conv \gset
insert into messages (conversation_id, sender_id, body) values (:'conv', :'buyer', 'Bonjour, est-il disponible ?');
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into orders (buyer_id, store_id, currency, subtotal, total, status, paid_at) values (:'buyer', :'s1', 'USD', 900, 900, 'paid', now()) returning id as o1 \gset
insert into order_items (order_id, product_id, description, quantity, unit_price) values (:'o1', :'p_gen', 'Groupe électrogène 5 kVA', 1, 900);
select private.ads_convert() as cv1 \gset
select private.ads_convert() as cv2 \gset
select '— résultats' as t, true as ok
union all select '1 message, 1 commande, 900 USD vendus, comptés une fois', (select messages = 1 and orders_count = 1 and revenue_usd = 900 from ad_campaigns where id = :'b1') and :cv2 = 0;

-- ===== Sans crédit : brouillon, recharge liée, départ automatique après paiement =====
select set_config('request.jwt.claim.sub', :'china', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select boost_launch(:'s2', :'p_tel', 'awareness', '{"type":"custom","countries":["CD"],"cities":["kinshasa"]}', 1, 5) as l2 \gset
select (:'l2'::jsonb ->> 'id') as b2 \gset
select ads_topup_request(:'s2', (:'l2'::jsonb ->> 'missing')::numeric, 'USD', :'b2'::uuid) ->> 'id' as top \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select ads_topup_confirm(:'top', 'MM-BOOST-1', 5, 'mobile_money');
reset role;
select '— sans crédit' as t, true as ok
union all select 'gardé en brouillon, il manque 5 USD', (:'l2'::jsonb ->> 'status') = 'draft' and (:'l2'::jsonb ->> 'missing')::numeric = 5
union all select 'lancé dès le paiement constaté', (select status = 'active' and billing = 'cpm' and bid = 0.5 from ad_campaigns where id = :'b2')
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries);

-- Audience personnalisée : Kinshasa oui, Goma non
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select count(*) as a1 from jsonb_array_elements(ads_serve('feed', p_limit := 4, p_defer := true)) where value ->> 'campaign_id' = :'b2' \gset
reset role; select set_config('request.jwt.claim.sub', :'client2', false); set role authenticated;
select count(*) as a2 from jsonb_array_elements(ads_serve('feed', p_limit := 4, p_defer := true)) where value ->> 'campaign_id' = :'b2' \gset
reset role;
select '— audience' as t, true as ok union all select 'montré à Kinshasa, pas à Goma', :a1 = 1 and :a2 = 0;

-- ===== Clients qui connaissent la boutique ; boutique boostée =====
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select boost_launch(:'s1', null, 'visits', '{"type":"warm"}', 1, 3) ->> 'id' as b3 \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select count(*) as w1 from jsonb_array_elements(ads_serve('home_store', p_defer := true)) where value ->> 'campaign_id' = :'b3' \gset
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select count(*) as w2 from jsonb_array_elements(ads_serve('home_store', p_defer := true)) where value ->> 'campaign_id' = :'b3' \gset
reset role;
select '— boutique boostée' as t, true as ok union all select 'montrée aux clients qui la connaissent, pas aux autres', :w1 = 1 and :w2 = 0;

-- ===== Contrôle de l'équipe =====
insert into product_reports (product_id, reporter_id, reason) values (:'p_sil', :'buyer', 'other');
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select boost_launch(:'s1', :'p_sil', 'messages', '{}', 1, 2) as l4 \gset
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select admin_ads_bulk(array[(:'l4'::jsonb ->> 'id')::uuid, :'b1'::uuid], 'approve') as bk \gset
select admin_ads_overview(28) as ov \gset
select admin_ads_list(null, 'boost', null, null, 'spend') as li \gset
select admin_ads_advertisers(28) as av \gset
select ad_campaign_stats(:'b1') as sta \gset
select boost_settings_save(true, 0.06, 0.6, 1, 100, 14, false, 50, 3) as cfg2 \gset
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select boost_center(:'s1') as ce \gset
do $$ begin
  begin perform admin_ads_overview(28); raise exception 'ÉCHEC : un vendeur lit la console';
  exception when insufficient_privilege then raise notice 'ok : console réservée à l''équipe'; end;
end $$;
reset role;
select '— contrôle' as t, true as ok
union all select 'produit signalé : vérifié par l''équipe avant diffusion', (:'l4'::jsonb ->> 'status') = 'pending'
union all select 'validation en lot : 1 faite, 1 erreur expliquée', (:'bk'::jsonb ->> 'done') = '1' and jsonb_array_length(:'bk'::jsonb -> 'errors') = 1
union all select 'console : dépense, visites, résultats, répartition', (:'ov'::jsonb #>> '{kpis,clicks}')::int > 1 and (:'ov'::jsonb #>> '{kpis,orders}')::int = 1 and jsonb_array_length(:'ov'::jsonb -> 'daily') = 28
  and jsonb_array_length(:'ov'::jsonb -> 'goals') >= 1 and jsonb_array_length(:'ov'::jsonb -> 'surfaces') >= 1 and (:'ov'::jsonb #>> '{todo,active}')::int >= 3
union all select 'console : liste triée par dépense', (:'li'::jsonb #>> '{rows,0,id}') = :'b1' and (:'li'::jsonb ->> 'total')::int = 4
union all select 'console : annonceurs avec leur crédit', jsonb_array_length(:'av'::jsonb) = 2
union all select 'détail : jours, endroits, villes, audience', jsonb_array_length(:'sta'::jsonb -> 'days') >= 1 and jsonb_array_length(:'sta'::jsonb -> 'surfaces') >= 1 and jsonb_array_length(:'sta'::jsonb -> 'cities') >= 1 and (:'sta'::jsonb ->> 'people')::int > 10
union all select 'centre du vendeur : bilan, campagnes, suggestions', (:'ce'::jsonb #>> '{totals,messages}')::int = 1 and jsonb_array_length(:'ce'::jsonb -> 'campaigns') >= 4 and jsonb_array_length(:'ce'::jsonb -> 'suggestions') >= 1
union all select 'réglages enregistrés', (:'cfg2'::jsonb ->> 'cpc')::numeric = 0.06 and (select min_cpc = 0.06 from ad_placements where key = 'boost')
union all select 'journal : décisions seulement, pas chaque affichage', (select count(*) < 12 from audit_log where entity = 'ad_campaigns' and entity_id = :'b1');

-- ===== Forfait : jusqu'à la date de fin =====
select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select ad_placement_save('home_products', 'Accueil', array['daily'], null, null, 2, null, null, 12, 4, true);
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select ads_campaign_save(:'s1', 'home_products', 'daily', now() - interval '1 minute', now() + interval '1 day' - interval '2 minutes', p_product := :'p_gen', p_name := 'Un jour') as fl \gset
select ads_campaign_submit(:'fl');
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select ads_campaign_review(:'fl', true);
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select private.ads_tick() \gset y
select status as fl1, spent as fls from ad_campaigns where id = :'fl' \gset
update ad_campaigns set ends_at = now() - interval '1 second' where id = :'fl';
select private.ads_tick() \gset z
select '— forfait' as t, true as ok
union all select 'facturé, et toujours diffusé jusqu''à la fin de sa journée', :'fl1' = 'active' and :fls = 2
union all select 'terminé à la date de fin', (select status = 'ended' and end_reason = 'date' from ad_campaigns where id = :'fl');

-- ===== Produit supprimé : boost arrêté, crédit rendu =====
select private.ads_reserved(:'s1', 'USD') as rs2 \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select delete_products(array[:'p_gen'::uuid]) ->> 'ads_stopped' as st1 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select private.ads_tick() \gset w
select '— suppression' as t, true as ok
union all select 'boost arrêté, budget rendu', :st1 = 1 and private.ads_reserved(:'s1', 'USD') < :rs2 and (select status = 'ended' from ad_campaigns where id = :'b1')
union all select 'bilan envoyé avec les résultats', exists (select 1 from notifications where kind = 'ad_ended' and data ->> 'campaign_id' = :'b1' and body like '%1 message%1 commande%')
union all select 'grand livre équilibré', (select coalesce(sum(amount), 0) = 0 from fin_entries);
update platform_settings set value = '{"enabled":true,"cpc":0.05,"cpm":0.5,"min_daily":1,"max_daily":500,"max_days":30,"auto_approve":true,"manual_above":200,"frequency":4}' where key = 'boost';
