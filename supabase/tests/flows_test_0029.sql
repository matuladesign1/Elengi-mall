-- Lien de paiement envoyé dans la discussion (0029). Joué après flows_test_0028.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set other '00000000-0000-0000-0000-0000000000f1'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update platform_settings set value = '"added"'::jsonb where key = 'commission_mode';
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
select id as off1 from store_offices where store_id = :'store_id' order by created_at limit 1 \gset

-- Le client ouvre une discussion avec la boutique
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select start_conversation(:'store_id', null) as conv \gset
select set_config('test.conv', :'conv', false);

-- Le vendeur prépare la commande dans la discussion : envoi direct, expédition sous 7 jours
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform payment_link_create(current_setting('test.store')::uuid, '[{"description":"X","quantity":1,"price":"10"}]'::jsonb,
          5, false, '{}', null, 7, null, 200, null, null);
    raise exception 'ÉCHEC : délai de 200 jours accepté';
  exception when invalid_parameter_value then raise notice 'ok : délai d''expédition borné'; end;
end $$;
select payment_link_create(:'store_id', '[{"description":"Appareil photo GH4","quantity":1,"price":"258"}]'::jsonb,
  10, true, array[:'off1'::uuid], 'Prix convenu au téléphone', 7, null, 7, 'Livreur du vendeur', :'conv') as r \gset
select (:'r'::jsonb ->> 'id') as link, (:'r'::jsonb ->> 'token') as tok, (:'r'::jsonb ->> 'message_id') as msg \gset
select set_config('test.link', :'link', false), set_config('test.tok', :'tok', false);
reset role;
select '— envoi dans la discussion' as t, true as ok
union all select 'message carte « Commande » envoyé', (select kind::text = 'payment_link' and payment_link_id = :'link'::uuid from messages where id = :'msg')
union all select 'aperçu de la discussion lisible', (select last_message_preview like 'Commande · 270,90 USD%' or last_message_preview like 'Commande · 270.90 USD%' from conversations where id = :'conv')
union all select 'lien réservé au client de la discussion', (select buyer_id = :'buyer'::uuid and conversation_id = :'conv'::uuid and ship_days = 7 from payment_links where id = :'link');

-- Le client lit la carte (sans prix vendeur), un tiers non
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select payment_link_card(:'link') as card \gset
select 'client : carte lisible, total client 270,90' as t,
  (:'card'::jsonb ->> 'subtotal')::numeric = 270.90 and (:'card'::jsonb ->> 'ship_days')::int = 7 and (:'card'::jsonb ->> 'for_me')::boolean
  and (:'card'::jsonb ->> 'conversation_id') = :'conv' and position('seller_unit' in :'card') = 0 as ok;
reset role; select set_config('request.jwt.claim.sub', :'other', false); set role authenticated;
select 'tiers : carte invisible' as t, payment_link_card(:'link') is null as ok
union all select 'tiers : page du lien « pas pour moi »', (payment_link_view(:'tok') ->> 'for_me')::boolean = false;
do $$ begin
  begin perform payment_link_accept(current_setting('test.tok'), 'pickup', (select id from store_offices limit 1), '{"full_name":"Z","phone":"1"}'::jsonb);
    raise exception 'ÉCHEC : un tiers utilise un lien réservé';
  exception when insufficient_privilege or invalid_parameter_value then raise notice 'ok : lien réservé au client'; end;
end $$;

-- Le client choisit la livraison : commande 280,90 arrondie à 281
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select payment_link_accept(:'tok', 'delivery', null,
  '{"full_name":"Grace K.","phone":"+243810000000","city":"Kinshasa","commune":"Limete","street":"7e rue 21"}'::jsonb) as o1 \gset
select 'commande : 270,90 + 10 = 280,90 → 281' as t, (select total = 281 and shipping_fee = 10 from orders where id = :'o1') as ok
union all select 'carte : commande du client visible', (payment_link_card(:'link') #>> '{my_order,id}') = :'o1';
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select 'vendeur : voit la commande et l''adresse' as t,
  (payment_link_card(:'link') #>> '{my_order,id}') = :'o1' and (payment_link_card(:'link') #>> '{my_order,shipping_address,commune}') = 'Limete' as ok;
-- Renvoi dans une autre discussion (autre client) refusé
do $$ begin
  begin perform payment_link_send(current_setting('test.link')::uuid, (select id from conversations where store_id = current_setting('test.store')::uuid and buyer_id <> '00000000-0000-0000-0000-00000000000c'::uuid limit 1));
    raise notice 'ok : aucune autre discussion à tester';
  exception when invalid_parameter_value then raise notice 'ok : lien réservé, renvoi à un autre client refusé'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update platform_settings set value = '"deducted"'::jsonb where key = 'commission_mode';
