-- IA (0008), joué après flows_test.sql et flows_test_0007.sql :
--   ./run_local.sh flows_test.sql flows_test_0007.sql flows_test_0008.sql
\set ON_ERROR_STOP 1
\set QUIET 1
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set other '00000000-0000-0000-0000-00000000000d'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where slug = 'nguvu-ciment' \gset
select c.id as conv_id from conversations c where c.buyer_id = :'buyer' and c.store_id = :'store_id' \gset

-- L'acheteur écrit
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'buyer', 'text', 'Quel est le délai de livraison ?')
returning id as q1 \gset
do $$ begin
  begin perform post_ai_reply(current_setting('request.jwt.claim.sub')::uuid, null, 'x', 'fr'); raise exception 'ÉCHEC : réponse IA écrite par un client';
  exception when insufficient_privilege then raise notice 'ok : réponse IA réservée au service'; end;
end $$;
do $$ begin
  begin insert into ai_usage (user_id, action) values (auth.uid(), 'sourcing'); raise exception 'ÉCHEC : quota écrit par un client';
  exception when insufficient_privilege then raise notice 'ok : quotas tenus par le service'; end;
end $$;

-- Le service répond une fois ; un second appel pour le même message n'écrit rien
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select coalesce(post_ai_reply(:'conv_id', :'q1', 'Le délai indiqué par la boutique est de 3 à 7 jours.', 'fr')::text, '') as a1 \gset
select coalesce(post_ai_reply(:'conv_id', :'q1', 'Doublon', 'fr')::text, '') as a2 \gset
insert into ai_usage (user_id, action, units) values (:'buyer', 'assistant', 1), (:'other', 'sourcing', 2);
reset role; select set_config('request.jwt.claim.role', '', false);
select '— assistant IA' as t, true as ok
union all select 'réponse écrite, marquée IA, sans expéditeur',
  (select ai_generated and sender_id is null and lang = 'fr' from messages where id = nullif(:'a1', '')::uuid)
union all select 'second appel : aucun doublon', (select :'a2' = '' and count(*) = 1 from messages where conversation_id = :'conv_id' and body like 'Le délai indiqué%');

-- Le vendeur répond : l'assistant ne répond plus à l'ancien message
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'seller', 'text', 'Je confirme : 5 jours.');
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'buyer', 'text', 'Merci') returning id as q2 \gset
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
insert into messages (conversation_id, sender_id, kind, body) values (:'conv_id', :'seller', 'text', 'Avec plaisir');
update stores set ai_assistant = false where id = :'store_id';
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select coalesce(post_ai_reply(:'conv_id', :'q2', 'Trop tard', 'fr')::text, '') as a3 \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select 'vendeur déjà intervenu : rien écrit' as t, (:'a3' = '') as ok
union all select 'assistant désactivé par la boutique', (select not ai_assistant from stores where id = :'store_id');

-- Quotas : chacun ne lit que les siens
select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select '— quotas' as t, true as ok
union all select 'acheteur : ses appels seulement', (select count(*) = 1 and bool_and(user_id = auth.uid()) from ai_usage);
reset role; select set_config('request.jwt.claim.sub', '', false);
update stores set ai_assistant = true where id = :'store_id';
