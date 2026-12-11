-- Notifications push (0019), joué après les autres fichiers de test.
-- Un faux pg_net garde les appels pour vérifier ce qui part vers les téléphones.
\set ON_ERROR_STOP 1
\set QUIET 1
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
create schema if not exists net;
create table if not exists net.calls (id serial, url text, body jsonb);
create or replace function net.http_post(url text, body jsonb, headers jsonb default null, timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.calls (url, body) values (url, body) returning id::bigint $$;
truncate net.calls; truncate private.push_outbox;
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select id as conv_id from conversations where buyer_id = :'buyer' and store_id = :'store_id' limit 1 \gset

-- Les deux téléphones s'inscrivent
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select register_push_device('tok-buyer-000000000000000000000001', 'android', 'Pixel 6');
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select register_push_device('tok-seller-00000000000000000000001', 'android', 'Galaxy A15');
-- Le téléphone change de compte : il quitte l'ancien
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select register_push_device('tok-seller-00000000000000000000001', 'android', 'Galaxy A15');
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select register_push_device('tok-seller-00000000000000000000001', 'android', 'Galaxy A15');
reset role;

select '— appareils' as t, true as ok
union all select 'un téléphone n''appartient qu''à un compte', (select count(*) = 1 from push_tokens where token = 'tok-seller-00000000000000000000001')
union all select 'téléphone du vendeur inscrit', (select user_id = :'seller' from push_tokens where token = 'tok-seller-00000000000000000000001');

-- Message de l'acheteur : part vers le vendeur seulement
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'buyer', 'text', 'Bonjour, le prix pour 100 pièces ?');
insert into messages (conversation_id, sender_id, kind, media_path, media_mime) values (:'conv_id', :'buyer', 'voice', 'x/voice.m4a', 'audio/m4a');
reset role;
select '— messages' as t, true as ok
union all select 'message texte envoyé au vendeur', (select count(*) = 1 from private.push_outbox where user_id = :'seller' and kind = 'message_new' and body like 'Bonjour%')
union all select 'message vocal annoncé', (select count(*) = 1 from private.push_outbox where user_id = :'seller' and body like '🎤%')
union all select 'rien vers l''expéditeur', (select count(*) = 0 from private.push_outbox where user_id = :'buyer')
union all select 'lien vers la conversation', (select bool_and(data ->> 'url' = '/chat/' || :'conv_id') from private.push_outbox where kind = 'message_new')
union all select 'appel HTTP vers la fonction push', (select count(*) = 2 and bool_and(url like '%/functions/v1/push') from net.calls);

-- Préférence « messages » coupée : plus d'envoi
update user_private set notification_prefs = '{"messages": false}' where user_id = :'seller';
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'buyer', 'text', 'Vous êtes là ?');
reset role;
update user_private set notification_prefs = '{}' where user_id = :'seller';
select 'préférence messages respectée' as t, (select count(*) = 0 from private.push_outbox where body = 'Vous êtes là ?') as ok;

-- Réponse du vendeur : part vers l'acheteur, avec le nom de la boutique
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select register_push_device('tok-buyer-000000000000000000000001', 'android', 'Pixel 6');
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'seller', 'text', 'Oui, 4,20 $ la pièce.');
reset role;
select 'réponse envoyée à l''acheteur avec le nom de la boutique' as t,
  (select count(*) = 1 from private.push_outbox o join stores s on s.id = :'store_id'
    where o.user_id = :'buyer' and o.title = s.name and o.body like 'Oui%') as ok;

-- Connexion : une notification, pas deux en deux minutes, et elle part vers le téléphone
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select record_sign_in('Pixel 6'); select record_sign_in('Pixel 6');
reset role;
select '— connexion' as t, true as ok
union all select 'notification de connexion', (select count(*) = 1 from notifications where user_id = :'buyer' and kind = 'security_sign_in')
union all select 'partie vers le téléphone', (select count(*) = 1 from private.push_outbox where user_id = :'buyer' and kind = 'security_sign_in');

-- Commande à payer : notification à l'acheteur au moment de la commande
select set_config('request.jwt.claim.sub', '', false);
insert into orders (buyer_id, store_id, subtotal, total, currency) values (:'buyer', :'store_id', 120, 120, 'USD');
select '— paiement' as t, true as ok
union all select 'commande à payer annoncée', (select count(*) = 1 from notifications where user_id = :'buyer' and kind = 'order_payment_due' and body like '%120.00 USD%')
union all select 'envoyée même si les commandes sont coupées', (select count(*) >= 1 from private.push_outbox where user_id = :'buyer' and kind = 'order_payment_due');
update orders set created_at = now() - interval '30 hours' where buyer_id = :'buyer' and status = 'pending_payment';
select 'rappel après un jour, une seule fois' as t, (select private.remind_unpaid_orders() >= 1 and private.remind_unpaid_orders() = 0) as ok;

-- Recherche : nouveau produit publié qui répond à une recherche de l'acheteur
insert into search_history (user_id, query) values (:'buyer', 'groupe électrogène');
insert into products (store_id, title, status) values (:'store_id', 'Groupe électrogène 5 kVA silencieux', 'draft');
update products set status = 'published' where title = 'Groupe électrogène 5 kVA silencieux';
select '— recherche' as t, true as ok
union all select 'alerte de recherche', (select count(*) = 1 from notifications where user_id = :'buyer' and kind = 'search_match')
union all select 'pas d''alerte au vendeur', (select count(*) = 0 from notifications where user_id = :'seller' and kind = 'search_match');

-- Serveur : prise en charge unique, réservée au rôle serveur
select id as out_id from private.push_outbox where user_id = :'buyer' order by created_at limit 1 \gset
select set_config('request.jwt.claim.role', 'service_role', false);
select '— serveur' as t, true as ok
union all select 'prise en charge avec les appareils', (select jsonb_array_length(push_claim(:'out_id') -> 'tokens') = 1)
union all select 'pas de seconde prise en charge', (select push_claim(:'out_id') is null);
select push_done(:'out_id', 0, 'test', array['tok-buyer-000000000000000000000001']);
select 'appareil périmé retiré' as t, (select count(*) = 0 from push_tokens where token = 'tok-buyer-000000000000000000000001') as ok;
select set_config('request.jwt.claim.role', 'authenticated', false), set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform push_claim(gen_random_uuid()); raise exception 'ÉCHEC : prise en charge possible depuis l''application';
  exception when insufficient_privilege then raise notice 'ok : prise en charge réservée au serveur'; end;
end $$;
reset role;
