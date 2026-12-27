-- Vitrine (0032), Elengi Live et pièces (0033), paiement en ligne des pièces (0034). Joué après flows_test_0031.sql.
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
select p.id as p_gen from products p where p.store_id = :'s1' and p.status = 'published' and p.deleted_at is null and exists (select 1 from price_tiers t where t.product_id = p.id) order by p.created_at limit 1 \gset
select id as p_tel from products where store_id <> :'s1' and status = 'published' limit 1 \gset
select set_config('test.s1', :'s1', false), set_config('test.p_gen', :'p_gen', false), set_config('test.p_tel', :'p_tel', false);
select min(unit_price) as price0, min(seller_unit_price) as seller0 from price_tiers where product_id = :'p_gen' \gset

-- ===== Promotion : vraie baisse du prix payé, prix d'origine remis à la fin =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform promo_start(current_setting('test.p_tel')::uuid, 10, 3); raise exception 'ÉCHEC : promotion sur le produit d''un autre';
  exception when insufficient_privilege then raise notice 'ok : promotion réservée à la boutique'; end;
  begin perform promo_start(current_setting('test.p_gen')::uuid, 95, 3); raise exception 'ÉCHEC : remise trop forte';
  exception when invalid_parameter_value then raise notice 'ok : remise plafonnée'; end;
end $$;
select promo_start(:'p_gen', 20, 3) as pr \gset
reset role;
select min(unit_price) as price1, min(seller_unit_price) as seller1 from price_tiers where product_id = :'p_gen' \gset
select feed_cards('promotions', null, null, null, null, 40, 0) as fc \gset
select product_commerce(:'p_gen') as pc \gset
select '— promotion' as t, true as ok
union all select 'prix vendeur baissé de 20 %', :seller1 = round(:seller0 * 0.8, 2)
union all select 'prix payé recalculé (plus bas)', :price1 < :price0
union all select 'carte : SALE, ancien prix et remise', exists (select 1 from jsonb_array_elements(:'fc'::jsonb) c where c->>'id' = :'p_gen' and c->'badges' ? 'sale'
    and (c->>'old_price_min')::numeric = :price0 and (c->>'discount_pct')::int between 19 and 21)
union all select 'fiche : paliers d''avant', jsonb_array_length(:'pc'::jsonb -> 'old_tiers') >= 1 and (:'pc'::jsonb ->> 'promo_pct')::numeric = 20;
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select promo_stop(:'p_gen');
reset role;
select '— fin de promotion' as t, true as ok
union all select 'prix d''origine remis', (select min(unit_price) = :price0 and min(seller_unit_price) = :seller0 from price_tiers where product_id = :'p_gen')
union all select 'promotion close', (select status = 'cancelled' from product_promotions where id = (:'pr'::jsonb ->> 'id')::uuid)
union all select 'fil : 10 modes répondent', (select bool_and(jsonb_typeof(feed_cards(m, null, null, null, null, 10, 0)) = 'array')
    from unnest(array['all','promotions','best_offers','best_sellers','new','popular','verified','fast_shipping','sponsored','live']) m)
union all select 'aucun badge sans condition (pas de LIVE ni SALE)', not exists (select 1 from jsonb_array_elements(feed_cards('all', null, null, null, null, 40, 0)) c
    where c->'badges' ? 'live' or c->'badges' ? 'sale');

-- ===== Live : préparation, lancement, abonnés prévenus =====
insert into store_follows (user_id, store_id) values (:'client2', :'s1') on conflict do nothing;
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform live_save(current_setting('test.s1')::uuid, 'Live pirate', null, null, null, 'public', null, '{}', '{}', 'app'); raise exception 'ÉCHEC : live pour la boutique d''un autre';
  exception when insufficient_privilege then raise notice 'ok : live réservé à la boutique'; end;
end $$;
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform live_save(current_setting('test.s1')::uuid, 'Live', null, null, null, 'public', null, array[current_setting('test.p_tel')::uuid], '{}', 'app');
    raise exception 'ÉCHEC : produit d''une autre boutique dans le live';
  exception when invalid_parameter_value then raise notice 'ok : seulement ses produits'; end;
end $$;
select live_save(:'s1', 'Grande vente de groupes électrogènes', 'Prix du jour', null, null, 'public', null, array[:'p_gen']::uuid[], '{"slow_s":0,"banned_words":["arnaque"]}', 'browser') as ls \gset
select (:'ls'::jsonb ->> 'id') as live1 \gset
select set_config('test.live1', :'live1', false);
select live_token_check(:'live1', 'host') as tk_host \gset
select live_go(:'live1') as go \gset
select live_product_action(:'live1', :'p_gen', 'pin');
reset role;
select '— lancement du live' as t, true as ok
union all select 'jeton du vendeur accordé', (:'tk_host'::jsonb ->> 'ok')::boolean
union all select 'en direct', (select status = 'live' and started_at is not null from live_streams where id = :'live1')
union all select 'abonnés prévenus', exists (select 1 from notifications where user_id = :'client2' and kind = 'live_started' and data->>'stream_id' = :'live1')
union all select 'produit épinglé', (select pinned from live_products where stream_id = :'live1' and product_id = :'p_gen')
union all select 'badge LIVE sur la carte', exists (select 1 from jsonb_array_elements(feed_cards('live', null, null, null, null, 40, 0)) c where c->>'id' = :'p_gen' and c->'badges' ? 'live')
union all select 'section « en direct »', jsonb_array_length(live_explore('live')) >= 1
union all select 'un seul live à la fois', (select count(*) from live_streams where store_id = :'s1' and status in ('live','paused')) = 1;

-- ===== Spectateurs : présence, commentaires, modération =====
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false); set role anon;
select live_token_check(:'live1', 'viewer') as tk_anon \gset
select live_heartbeat(:'live1', 'appareil-123456') as hb0 \gset
select live_open(:'live1') as open0 \gset
reset role;
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select live_heartbeat(:'live1', null) as hb1 \gset
select live_comment(:'live1', 'Bonjour, appelez-moi au +243 812 345 678') as c1 \gset
do $$ begin
  begin perform live_comment(current_setting('test.live1')::uuid, 'Encore'); raise exception 'ÉCHEC : pas d''intervalle';
  exception when invalid_parameter_value then raise notice 'ok : intervalle entre deux commentaires'; end;
end $$;
select live_like(:'live1', 5) as likes \gset
select live_follow(:'live1');
reset role;
update live_messages set created_at = now() - interval '10 seconds' where user_id = :'buyer' and kind = 'comment';
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform live_comment(current_setting('test.live1')::uuid, 'C''est une ARNAQUE'); raise exception 'ÉCHEC : mot interdit publié';
  exception when invalid_parameter_value then raise notice 'ok : mot interdit refusé'; end;
end $$;
reset role;
select '— spectateurs' as t, true as ok
union all select 'visiteur sans compte : peut regarder', (:'tk_anon'::jsonb ->> 'ok')::boolean and (:'open0'::jsonb ->> 'title') is not null
union all select 'présence comptée (2 spectateurs)', (:'hb1'::jsonb ->> 'viewers_now')::int = 2 and (select unique_viewers = 2 and peak_viewers = 2 from live_streams where id = :'live1')
union all select 'numéro masqué dans le commentaire', (:'c1'::jsonb ->> 'body') like '%[numéro masqué]%'
union all select 'likes comptés', :likes = 5
union all select 'nouvel abonné compté et annoncé', (select new_followers = 1 from live_streams where id = :'live1')
     and exists (select 1 from live_messages where stream_id = :'live1' and kind = 'follow' and user_id = :'buyer');
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select live_moderate(:'live1', 'block', :'client2', null, 'spam');
reset role;
select set_config('request.jwt.claim.sub', :'client2', false); set role authenticated;
do $$ begin
  begin perform live_comment(current_setting('test.live1')::uuid, 'Bonjour'); raise exception 'ÉCHEC : bloqué qui commente';
  exception when insufficient_privilege then raise notice 'ok : personne bloquée ne commente plus'; end;
end $$;
select live_report_stream(:'live1', 'spam', 'test');
reset role;

-- ===== Pièces : achat confirmé côté serveur seulement =====
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select id as pack30 from coin_packs where coins = 30 \gset
select coin_order_create(:'pack30', null) as co \gset
select coin_order_create(null, 10) as co_custom \gset
do $$ begin
  begin perform confirm_coin_order((select id from coin_orders where user_id = auth.uid() order by created_at limit 1), 'bank_transfer', 'REF1', 10);
    raise exception 'ÉCHEC : un client confirme son propre paiement';
  exception when insufficient_privilege then raise notice 'ok : confirmation réservée à la finance'; end;
  begin perform live_send_gift(current_setting('test.live1')::uuid, (select id from live_gift_catalog where key = 'diamant'), 1, 'essai-sans-solde');
    raise exception 'ÉCHEC : cadeau sans pièces';
  exception when invalid_parameter_value then raise notice 'ok : solde insuffisant'; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', :'admin', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform confirm_coin_order((select id from coin_orders where number = (select max(number) from coin_orders where coins = 30)), 'bank_transfer', 'VIR-001', 9.99);
    raise exception 'ÉCHEC : montant faux accepté';
  exception when invalid_parameter_value then raise notice 'ok : montant exact exigé'; end;
end $$;
select confirm_coin_order((:'co'::jsonb ->> 'id')::uuid, 'bank_transfer', 'VIR-001', 10) as conf;
select confirm_coin_order((:'co'::jsonb ->> 'id')::uuid, 'bank_transfer', 'VIR-001', 10) as conf_again;
select admin_coin_grant(:'buyer', 5, 'Bienvenue sur Elengi Live');
reset role;
select '— pièces' as t, true as ok
union all select 'montant personnalisé : 10 pièces = 3,34 USD', (:'co_custom'::jsonb ->> 'amount')::numeric = 3.34
union all select 'solde : 30 achetées + 5 offertes', (select purchased = 30 and promo = 5 from coin_wallets where user_id = :'buyer')
union all select 'deuxième confirmation sans effet', (select count(*) from coin_ledger where user_id = :'buyer' and kind = 'purchase') = 1
union all select 'grand livre : 10 USD encaissés = dette de 10 USD', (select sum(e.amount) from fin_entries e join fin_transactions t on t.id = e.transaction_id
    join fin_accounts a on a.id = e.account_id where t.ref_id = (:'co'::jsonb ->> 'id')::uuid and a.kind = 'coins_liability') = -10;

-- ===== Cadeau : pièces offertes d'abord, commission, gains en attente =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select live_send_gift(:'live1', (select id from live_gift_catalog where key = 'etoile'), 1, 'cadeau-0001-abcdef') as g1 \gset
select live_send_gift(:'live1', (select id from live_gift_catalog where key = 'etoile'), 1, 'cadeau-0001-abcdef') as g1b \gset
select live_top_donors(:'live1', 3) as donors \gset
reset role;
select '— cadeau' as t, true as ok
union all select 'double envoi ignoré', (:'g1b'::jsonb ->> 'duplicate')::boolean and (select count(*) from live_gifts where idem_key = 'cadeau-0001-abcdef') = 1
union all select '10 pièces : 5 offertes puis 5 achetées', (select coins_promo = 5 and coins_purchased = 5 from live_gifts where idem_key = 'cadeau-0001-abcdef')
union all select 'solde restant : 25 achetées, 0 offerte', (select purchased = 25 and promo = 0 from coin_wallets where user_id = :'buyer')
union all select 'valeur 3,34 USD, commission 30 %, net vendeur', (select value_usd = 3.34 and commission_usd = 1.00 and net_usd = 2.34 and status = 'pending' from live_gifts where idem_key = 'cadeau-0001-abcdef')
union all select 'classement des donateurs', (:'donors'::jsonb -> 0 ->> 'user_id') = :'buyer'
union all select 'animation dans le live', exists (select 1 from live_messages where stream_id = :'live1' and kind = 'gift' and data->>'gift_key' = 'etoile')
union all select 'grand livre équilibré', (select sum(amount) from fin_entries) = 0;

-- ===== Fin du live, rapport, mise à disposition et retrait =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select live_end(:'live1') as rep \gset
select live_studio(:'s1') as studio \gset
reset role;
update live_gifts set available_at = now() - interval '1 minute' where stream_id = :'live1';
select private.live_tick() as tick \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select live_earnings(:'s1') as earn \gset
reset role;
select '— fin et gains' as t, true as ok
union all select 'live terminé', (select status = 'ended' from live_streams where id = :'live1')
union all select 'rapport : spectateurs, likes, cadeaux', (:'rep'::jsonb ->> 'unique_viewers')::int = 2 and (:'rep'::jsonb ->> 'likes')::int = 5 and (:'rep'::jsonb ->> 'gifts_coins')::int = 10
union all select 'studio : un live réalisé', (:'studio'::jsonb #>> '{totals,lives}')::int >= 1
union all select 'gains disponibles après le délai', (:'earn'::jsonb ->> 'available')::numeric >= 2.34 and (:'earn'::jsonb ->> 'pending')::numeric = 0
union all select 'grand livre : attente → disponible', (select -sum(e.amount) from fin_entries e join fin_accounts a on a.id = e.account_id where a.kind = 'seller_live_available' and a.store_id = :'s1') >= 2.34
union all select 'retrait sous le minimum refusé (10 USD)', (:'earn'::jsonb ->> 'min_withdrawal')::numeric = 10;
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform live_withdraw_request(current_setting('test.s1')::uuid, 2, gen_random_uuid()); raise exception 'ÉCHEC : retrait sous le minimum';
  exception when invalid_parameter_value then raise notice 'ok : retrait minimum ou compte exigé'; end;
end $$;
reset role;

-- ===== Console =====
select set_config('request.jwt.claim.sub', :'admin', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select admin_live_overview() as ov \gset
select admin_live_reports('open') as reps \gset
select admin_live_report_handle(((admin_live_reports('open')) -> 0 ->> 'id')::uuid, 'dismiss', 'sans suite');
select live_settings_save('{"gift_commission_pct": 25, "coins_per_usd": 3}'::jsonb) as cfg \gset
reset role;
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform live_settings_save('{"gift_commission_pct": 0}'); raise exception 'ÉCHEC : un vendeur change la commission';
  exception when insufficient_privilege then raise notice 'ok : réglages réservés'; end;
  begin perform admin_live_overview(); raise exception 'ÉCHEC : tableau de bord ouvert';
  exception when insufficient_privilege then raise notice 'ok : tableau de bord réservé'; end;
end $$;
reset role;
select '— console' as t, true as ok
union all select 'tableau de bord', (:'ov'::jsonb ->> 'lives_30d')::int >= 1 and (:'ov'::jsonb ->> 'coins_revenue_30d')::numeric = 10
union all select 'signalement listé puis traité', jsonb_array_length(:'reps'::jsonb) = 1 and (select status = 'dismissed' from live_reports limit 1)
union all select 'commission modifiable', (:'cfg'::jsonb ->> 'gift_commission_pct')::numeric = 25
union all select 'grand livre toujours équilibré', (select sum(amount) from fin_entries) = 0;

-- ===== Pièces payées en ligne : seulement par le serveur de paiement =====
insert into platform_settings (key, value) values ('accepted_payment_methods', '["card","bank_transfer"]') on conflict (key) do update set value = '["card","bank_transfer"]';
select set_config('request.jwt.claim.sub', :'client2', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select coin_order_create((select id from coin_packs where coins = 60), null) as co2 \gset
select start_purpose_payment('coins', (:'co2'::jsonb ->> 'id')::uuid, 'stripe') as att \gset
do $$ begin
  begin perform confirm_online_payment((select id from payment_attempts where purpose = 'coins' order by created_at desc limit 1), 'pi_x', 20, 'USD', 'card', null);
    raise exception 'ÉCHEC : le client confirme son paiement en ligne';
  exception when insufficient_privilege then raise notice 'ok : confirmation en ligne réservée au serveur'; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false);
select confirm_online_payment((:'att'::jsonb ->> 'id')::uuid, 'pi_test_123', 20, 'USD', 'card', null) as r_ok \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select '— pièces en ligne' as t, true as ok
union all select 'tentative de paiement liée à la commande', (:'att'::jsonb ->> 'amount')::numeric = 20
union all select 'pièces créditées après confirmation du serveur', :r_ok = 1 and (select purchased = 60 from coin_wallets where user_id = :'client2')
union all select 'commande payée avec la référence du prestataire', (select status = 'paid' and provider_ref = 'stripe:pi_test_123' from coin_orders where id = (:'co2'::jsonb ->> 'id')::uuid)
union all select 'grand livre équilibré', (select sum(amount) from fin_entries) = 0;
