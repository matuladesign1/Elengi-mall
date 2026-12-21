-- Elengi Ads (0025). Joué après flows_test_0024.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
update stores set status = 'verified' where id = :'store_id';
insert into products (store_id, title, unit, price_min, price_max) values (:'store_id', 'Groupe électrogène 5 kVA', 'piece', 900, 950) returning id as p_gen \gset
update products set status = 'published' where id = :'p_gen';
select set_config('test.p_gen', :'p_gen', false);

select '— départ' as t, true as ok
union all select '7 emplacements d''origine, tous désactivés', (select count(*) = 7 and bool_and(not is_active) from ad_placements
  where key in ('search', 'category', 'home_products', 'home_store', 'home_banner', 'category_banner', 'promotions'))
union all select 'campagnes : plus d''écriture directe', not has_table_privilege('authenticated', 'ad_campaigns', 'insert');

-- ===== Emplacement désactivé, puis activé par la monétisation =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform ads_campaign_save(current_setting('test.store')::uuid, 'search', 'cpc', now(), now() + interval '10 days', 10, 0.2, 1, current_setting('test.p_gen')::uuid);
    raise exception 'ÉCHEC : emplacement désactivé accepté';
  exception when invalid_parameter_value then raise notice 'ok : emplacement désactivé refusé'; end;
  begin perform ad_placement_save('search', 'Recherche', array['cpc','cpm'], 0.05, 0.5, null, null, null, null, 2, true);
    raise exception 'ÉCHEC : vendeur change les tarifs';
  exception when insufficient_privilege then raise notice 'ok : tarifs réservés à la monétisation'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select ad_placement_save('search', 'Résultats de recherche', array['cpc','cpm'], 0.05, 0.5, null, null, null, null, 2, true);
select ad_placement_save('home_banner', 'Accueil : grande bannière', array['daily','weekly','monthly'], null, null, 5, 25, 80, 1, 1, true);
do $$ begin
  begin perform ad_placement_save('home_banner', 'x', array['cpc'], 0.1, null, null, null, null, 1, 1, true); raise exception 'ÉCHEC : CPC sur une bannière';
  exception when invalid_parameter_value then raise notice 'ok : CPC réservé aux produits'; end;
end $$;

-- ===== Crédit publicitaire : recharge, paiement constaté =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform ads_topup_request(current_setting('test.store')::uuid, 2); raise exception 'ÉCHEC : recharge sous le minimum';
  exception when invalid_parameter_value then raise notice 'ok : minimum de recharge'; end;
end $$;
select (ads_topup_request(:'store_id', 50) ->> 'id') as top1 \gset
select set_config('test.top1', :'top1', false);
select '— recharge' as t, true as ok
union all select 'recharge PUB de 50 en attente, crédit à 0', (select number like 'PUB-%' and status = 'open' and amount = 50 from ad_topups where id = :'top1')
  and (seller_ads(:'store_id') ->> 'credit')::numeric = 0;
do $$ begin
  begin perform ads_topup_confirm(current_setting('test.top1')::uuid, 'MM-ADS-1', 50); raise exception 'ÉCHEC : le vendeur confirme sa recharge';
  exception when insufficient_privilege then raise notice 'ok : recharge constatée par la finance'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
do $$ begin
  begin perform ads_topup_confirm(current_setting('test.top1')::uuid, 'VIR-0001', 50); raise exception 'ÉCHEC : référence d''abonnement réutilisée';
  exception when invalid_parameter_value then raise notice 'ok : référence unique, abonnements et publicité confondus'; end;
  begin perform ads_topup_confirm(current_setting('test.top1')::uuid, 'MM-ADS-1', 49); raise exception 'ÉCHEC : montant faux';
  exception when invalid_parameter_value then raise notice 'ok : montant exact exigé'; end;
end $$;
select ads_topup_confirm(:'top1', 'MM-ADS-1', 50, 'mobile_money');
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select 'crédit de 50 après paiement' as t, (seller_ads(:'store_id') ->> 'credit')::numeric = 50 as ok;

-- ===== Campagne au clic sur la recherche =====
select ads_campaign_save(:'store_id', 'search', 'cpc', now() - interval '1 minute', now() + interval '10 days', 10, 0.20, 1.00, :'p_gen',
  p_keywords := array['groupe électrogène', 'Générateur'], p_name := 'Groupes électrogènes') as c1 \gset
select set_config('test.c1', :'c1', false);
do $$ begin
  begin perform ads_campaign_save(current_setting('test.store')::uuid, 'search', 'cpc', now(), now() + interval '10 days', 10, 0.01, null, current_setting('test.p_gen')::uuid);
    raise exception 'ÉCHEC : enchère sous le minimum';
  exception when invalid_parameter_value then raise notice 'ok : CPC minimum'; end;
  begin perform ads_campaign_save(current_setting('test.store')::uuid, 'search', 'cpc', now(), now() + interval '10 days', 10, 0.2, 20, current_setting('test.p_gen')::uuid);
    raise exception 'ÉCHEC : budget du jour au-dessus du total';
  exception when invalid_parameter_value then raise notice 'ok : budget du jour plafonné'; end;
end $$;
select ads_campaign_submit(:'c1');
select ads_campaign_save(:'store_id', 'search', 'cpc', now(), now() + interval '10 days', 45, 0.20, null, :'p_gen') as c_big \gset
select set_config('test.c_big', :'c_big', false);
do $$ begin
  begin perform ads_campaign_submit(current_setting('test.c_big')::uuid); raise exception 'ÉCHEC : budget non couvert';
  exception when invalid_parameter_value then raise notice 'ok : budget couvert par le crédit disponible'; end;
  begin perform ads_campaign_review(current_setting('test.c1')::uuid, true); raise exception 'ÉCHEC : le vendeur valide sa campagne';
  exception when insufficient_privilege then raise notice 'ok : validation par l''équipe'; end;
end $$;
select '— réservation' as t, true as ok
union all select 'crédit 50, réservé 10, disponible 40', (seller_ads(:'store_id') ->> 'reserved')::numeric = 10 and (seller_ads(:'store_id') ->> 'available')::numeric = 40;

-- Avant validation : rien n'est diffusé
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select 'en attente de validation : pas diffusée' as t, jsonb_array_length(ads_serve('search', p_query := 'générateur')) = 0 as ok;
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select ads_campaign_review(:'c1', true);

-- ===== Diffusion, affichages, clics =====
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select ads_serve('search', p_query := 'générateur diesel') as s1 \gset
select (:'s1'::jsonb -> 0 ->> 'token') as tok1 \gset
select ads_serve('search', p_query := 'générateur') as s2 \gset
select (:'s2'::jsonb -> 0 ->> 'token') as tok2 \gset
select jsonb_array_length(ads_serve('search', p_query := 'chaussures')) as n_off \gset
reset role;
select '— diffusion' as t, true as ok
union all select 'annonce servie avec la mention Sponsorisé', (:'s1'::jsonb -> 0 ->> 'label') = 'Sponsorisé' and (:'s1'::jsonb -> 0 -> 'product' ->> 'id') = :'p_gen'
union all select 'mot-clé hors sujet : rien', :n_off = 0
union all select 'second affichage en 30 min : non compté', (select impressions = 1 from ad_campaigns where id = :'c1');
set role authenticated;
select ads_click(:'tok1') ->> 'counted' as k1 \gset
select coalesce(ads_click(:'tok1') ->> 'counted', 'false') as k1b \gset
select ads_click(:'tok2') ->> 'counted' as k2 \gset
reset role;
select '— clics' as t, true as ok
union all select '1er clic compté et facturé 0,20', :'k1'::boolean and (select clicks = 1 and spent = 0.20 from ad_campaigns where id = :'c1')
union all select 'même jeton recliqué : non compté', not :'k1b'::boolean
union all select 'même visiteur dans les 24 h : non facturé', not :'k2'::boolean and (select clicks = 1 from ad_campaigns where id = :'c1');

-- Visiteurs non connectés (un appareil chacun) jusqu'au plafond du jour (1,00)
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false); set role anon;
do $$ declare i int; s jsonb; begin
  for i in 1..7 loop
    s := ads_serve('search', p_query := 'groupe électrogène', p_device := 'appareil' || i);
    if jsonb_array_length(s) > 0 then perform ads_click((s -> 0 ->> 'token')::uuid, 'appareil' || i); end if;
  end loop;
  begin perform seller_ads(current_setting('test.store')::uuid); raise exception 'ÉCHEC : visiteur lit les campagnes';
  exception when insufficient_privilege then raise notice 'ok : campagnes privées'; end;
end $$;
select ads_serve('search', p_query := 'groupe électrogène', p_device := 'xx') as s_tok \gset
select coalesce(ads_click((:'s_tok'::jsonb -> 0 ->> 'token')::uuid, 'autre-appareil') ->> 'counted', 'false') as k_steal \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select '— plafonds' as t, true as ok
union all select 'dépense du jour arrêtée à 1,00', (select spent = 1.00 and clicks = 5 from ad_campaigns where id = :'c1')
  and (select spend = 1.00 from ad_campaign_daily where campaign_id = :'c1')
union all select 'plafond atteint : plus diffusée aujourd''hui', jsonb_array_length(:'s_tok'::jsonb) = 0 and not :'k_steal'::boolean;

-- L'équipe de la boutique ne compte pas
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select 'la boutique ne voit pas ses propres annonces' as t, jsonb_array_length(ads_serve('search', p_query := 'générateur')) = 0 as ok;

-- ===== Grand livre =====
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select private.ads_tick() as tick1 \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select '— grand livre' as t, true as ok
union all select 'dépense passée : 1,00 aux revenus Elengi Ads', (:'tick1'::jsonb ->> 'posted')::numeric = 1.00
union all select 'crédit 49, réservé 9, disponible 40', (seller_ads(:'store_id') ->> 'credit')::numeric = 49
  and (seller_ads(:'store_id') ->> 'reserved')::numeric = 9 and (seller_ads(:'store_id') ->> 'available')::numeric = 40
union all select 'statistiques par jour', (select (ad_campaign_stats(:'c1') -> 'days' -> 0 ->> 'clicks')::int = 5);

-- ===== Bannière au forfait (5 par jour, 1 place) =====
do $$ begin
  begin perform ads_campaign_save(current_setting('test.store')::uuid, 'home_banner', 'daily', now(), now() + interval '3 days', p_title := 'Promo', p_image_path := 'autre/x.png');
    raise exception 'ÉCHEC : image hors du dossier de la boutique';
  exception when invalid_parameter_value then raise notice 'ok : image de la boutique exigée'; end;
end $$;
select ads_campaign_save(:'store_id', 'home_banner', 'daily', now() - interval '1 minute', now() + interval '3 days' - interval '1 minute',
  p_title := 'Groupes en promotion', p_image_path := :'store_id' || '/ads/banniere.png', p_name := 'Bannière décembre') as c2 \gset
select set_config('test.c2', :'c2', false);
select 'forfait : budget = 3 jours x 5' as t, (select budget = 15 and bid = 5 and daily_budget is null from ad_campaigns where id = :'c2') as ok;
select ads_campaign_submit(:'c2');
select ads_campaign_save(:'store_id', 'home_banner', 'daily', now() + interval '1 day', now() + interval '2 days',
  p_title := 'Autre', p_image_path := :'store_id' || '/ads/b2.png') as c3 \gset
select ads_campaign_submit(:'c3');
select set_config('test.c3', :'c3', false);
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select ads_campaign_review(:'c2', true);
do $$ begin
  begin perform ads_campaign_review(current_setting('test.c3')::uuid, true); raise exception 'ÉCHEC : place déjà prise';
  exception when invalid_parameter_value then raise notice 'ok : nombre de places respecté'; end;
  begin perform ads_campaign_review(current_setting('test.c3')::uuid, false); raise exception 'ÉCHEC : refus sans motif';
  exception when invalid_parameter_value then raise notice 'ok : motif de refus exigé'; end;
end $$;
select ads_campaign_review(:'c3', false, 'Une seule bannière par boutique sur ces dates');
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform ads_campaign_set(current_setting('test.c2')::uuid, 'pause'); raise exception 'ÉCHEC : forfait mis en pause';
  exception when invalid_parameter_value then raise notice 'ok : un forfait s''arrête, il ne se met pas en pause'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select private.ads_tick() as tick2 \gset
select private.ads_tick() as tick3 \gset
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false); set role anon;
select ads_serve('home_banner', p_device := 'tel-1') as sb \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select '— forfait' as t, true as ok
union all select 'bannière servie avec son image', (:'sb'::jsonb -> 0 -> 'banner' ->> 'image_path') like '%/ads/banniere.png'
union all select 'refus : vendeur prévenu, budget libéré', (select status = 'rejected' from ad_campaigns where id = :'c3')
  and exists (select 1 from notifications where kind = 'ad_rejected' and user_id = :'seller')
union all select '1er jour facturé une seule fois (5)', (select spent = 5 and accrued_until is not null from ad_campaigns where id = :'c2')
  and (:'tick3'::jsonb ->> 'posted')::numeric = 0;

-- Arrêt : le reste revient au crédit
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select ads_campaign_set(:'c2', 'end');
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select private.ads_tick() as tick4 \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select '— fin de campagne' as t, true as ok
union all select 'arrêtée : 5 dépensés, 10 rendus au crédit', (select status = 'ended' and end_reason = 'stopped' and posted_spend = 5 from ad_campaigns where id = :'c2')
  and (seller_ads(:'store_id') ->> 'credit')::numeric = 44 and (seller_ads(:'store_id') ->> 'available')::numeric = 35
union all select 'vendeur prévenu de la fin', exists (select 1 from notifications where kind = 'ad_ended' and user_id = :'seller')
union all select 'portefeuille : crédit publicitaire 44', (select (w ->> 'ads_credit')::numeric = 44 from jsonb_array_elements(seller_wallet(:'store_id') -> 'currencies') w where w ->> 'currency' = 'USD');

-- ===== Contrôles =====
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select '— contrôles' as t, true as ok
union all select 'balance à zéro', (select bool_and(s = 0) from (select currency, sum(balance) s from admin_trial_balance() group by currency) x)
union all select 'trésorerie = dettes + revenus (crédit publicitaire compris)',
  (select bool_and((w ->> 'check_zero')::numeric = 0
     and (w ->> 'cash')::numeric = (w ->> 'sellers_pending')::numeric + (w ->> 'sellers_available')::numeric + (w ->> 'sellers_blocked')::numeric
         + (w ->> 'sellers_ads_credit')::numeric + (w ->> 'refunds_owed')::numeric + (w ->> 'couriers_owed')::numeric + (w ->> 'platform_revenue')::numeric)
   from jsonb_array_elements(admin_platform_wallet()) w)
union all select 'revenus Elengi Ads : 6', (select (w ->> 'ads_revenue')::numeric = 6 from jsonb_array_elements(admin_platform_wallet()) w where w ->> 'currency' = 'USD')
union all select 'vue de la finance', (select (x ->> 'revenue')::numeric = 6 and (x ->> 'credit_owed')::numeric = 44 from jsonb_array_elements(admin_ads() -> 'totals') x where x ->> 'currency' = 'USD');
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
