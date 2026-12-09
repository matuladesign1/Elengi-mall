-- Réglages publics et instructions de paiement (0009), joué après les autres fichiers de test.
\set ON_ERROR_STOP 1
\set QUIET 1
\set buyer '00000000-0000-0000-0000-00000000000c'
\set other '00000000-0000-0000-0000-00000000000d'
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as order_id from orders where buyer_id = :'buyer' order by created_at limit 1 \gset
update platform_settings set value = '{"beneficiary":"Elengi Mall SARL","bank":"Banque test","account":"0001"}' where key = 'bank_transfer_details';
set role anon;
select '— réglages publics' as t, true as ok
union all select 'visiteur : moyens de paiement lisibles', (select public_settings() ? 'accepted_payment_methods')
union all select 'visiteur : coordonnées bancaires absentes', (select not (public_settings() ? 'bank_transfer_details'));
do $$ begin
  begin perform payment_instructions(gen_random_uuid()); raise exception 'ÉCHEC : instructions lisibles sans compte';
  exception when insufficient_privilege then raise notice 'ok : instructions réservées aux comptes'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
select '— paiement de la commande' as t, true as ok
union all select 'acheteur : montant et numéro', (select (payment_instructions(:'order_id') -> 'order' ->> 'number') is not null)
union all select 'acheteur : coordonnées du virement', (select payment_instructions(:'order_id') -> 'bank' ->> 'beneficiary' = 'Elengi Mall SARL');
reset role; select set_config('request.jwt.claim.sub', :'other', false), set_config('test.order', :'order_id', false); set role authenticated;
do $$ begin
  begin perform payment_instructions(current_setting('test.order')::uuid); raise exception 'ÉCHEC : commande d''un autre acheteur lisible';
  exception when insufficient_privilege then raise notice 'ok : commande protégée'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
update platform_settings set value = 'null' where key = 'bank_transfer_details';
