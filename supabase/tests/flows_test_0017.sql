-- Hiérarchie de l'équipe (0016) et contrôle des versements aux vendeurs (0016 + 0017), joué après les autres fichiers de test.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'
\set fin2 '00000000-0000-0000-0000-0000000000f2'
\set adm2 '00000000-0000-0000-0000-0000000000a2'

reset role; select set_config('request.jwt.claim.sub', '', false);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (:'fin1', 'finance1@example.com', now(), '{"full_name":"Finance Un"}'),
  (:'fin2', 'finance2@example.com', now(), '{"full_name":"Finance Deux"}'),
  (:'adm2', 'admin2@example.com', now(), '{"full_name":"Admin Deux"}');
insert into user_roles (user_id, role_key) values (:'fin1', 'finance'), (:'fin2', 'finance'), (:'adm2', 'admin');

-- ===== Hiérarchie =====
select '— hiérarchie' as t, true as ok
union all select 'niveaux : propriétaire 0, super admin 10, admin 20, finance 60', (select array_agg(rank order by key) = array[20, 60, 0, 10] from roles where key in ('admin', 'finance', 'owner', 'super_admin'));

select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
do $$ begin
  begin insert into user_roles (user_id, role_key) values (auth.uid(), 'finance'); raise exception 'ÉCHEC : auto-attribution acceptée';
  exception when insufficient_privilege then raise notice 'ok : on ne s''attribue pas de rôle'; end;
  begin insert into user_roles (user_id, role_key) values ('00000000-0000-0000-0000-00000000000c', 'super_admin'); raise exception 'ÉCHEC : super admin nommé par un super admin';
  exception when insufficient_privilege then raise notice 'ok : rôle de même niveau refusé'; end;
end $$;
insert into user_roles (user_id, role_key) values (:'buyer', 'moderator');
select 'super admin : nomme un modérateur' as t, exists (select 1 from user_roles where user_id = :'buyer' and role_key = 'moderator') as ok;
delete from user_roles where user_id = :'buyer' and role_key = 'moderator';

reset role; select set_config('request.jwt.claim.sub', :'adm2', false); set role authenticated;
delete from user_roles where user_id = '00000000-0000-0000-0000-00000000000a' and role_key = 'super_admin';
select 'admin : ne retire rien à un super admin' as t, exists (select 1 from user_roles where user_id = :'admin' and role_key = 'super_admin') as ok;
do $$ begin
  begin perform admin_set_user_status('00000000-0000-0000-0000-00000000000a', 'suspended'); raise exception 'ÉCHEC : super admin suspendu par un admin';
  exception when insufficient_privilege then raise notice 'ok : suspension d''un supérieur refusée'; end;
end $$;
reset role;

-- ===== Versements : trois commandes livrées, chacune avec un versement en séquestre =====
select s.id as store_id from stores s order by created_at limit 1 \gset
insert into orders (buyer_id, store_id, subtotal, total, status) values (:'buyer', :'store_id', 5000, 5000, 'delivered') returning id as o1 \gset
insert into orders (buyer_id, store_id, subtotal, total, status) values (:'buyer', :'store_id', 200, 200, 'delivered') returning id as o2 \gset
insert into orders (buyer_id, store_id, subtotal, total, status) values (:'buyer', :'store_id', 10, 10, 'delivered') returning id as o3 \gset
insert into orders (buyer_id, store_id, subtotal, total, status) values (:'buyer', :'store_id', 10, 10, 'paid') returning id as o4 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'o1', 5000, 'USD', 'held') returning id as p1 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'o2', 200, 'USD', 'held') returning id as p2 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'o3', 10, 'CDF', 'held') returning id as p3 \gset
insert into payouts (store_id, order_id, amount, currency, status) values (:'store_id', :'o4', 10, 'USD', 'held') returning id as p4 \gset
update platform_settings set value = '1000' where key = 'payout_dual_approval_usd';
select set_config('test.p1', :'p1', false), set_config('test.p2', :'p2', false), set_config('test.p3', :'p3', false), set_config('test.p4', :'p4', false);

select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
update payouts set status = 'releasable' where id in (:'p1', :'p2', :'p3');
select '— versements' as t, true as ok
union all select 'commandes livrées : montants libérables', (select count(*) = 3 from payouts where id in (:'p1', :'p2', :'p3') and status = 'releasable');
do $$ begin
  begin update payouts set status = 'releasable' where id = current_setting('test.p4')::uuid; raise exception 'ÉCHEC : libérable avant livraison';
  exception when invalid_parameter_value then raise notice 'ok : pas libérable avant la livraison'; end;
  begin update payouts set amount = 1 where id = current_setting('test.p1')::uuid; raise exception 'ÉCHEC : montant modifié';
  exception when insufficient_privilege then raise notice 'ok : le montant ne se modifie pas'; end;
  begin update payouts set status = 'released' where id = current_setting('test.p2')::uuid; raise exception 'ÉCHEC : versé sans demande';
  exception when insufficient_privilege then raise notice 'ok : versé seulement par une demande'; end;
  begin insert into payout_releases (payout_id, reference, requested_by, decided_by, status)
        values (current_setting('test.p1')::uuid, 'FAUX-001', auth.uid(), '00000000-0000-0000-0000-0000000000f2', 'approved');
        raise exception 'ÉCHEC : validation écrite à la main';
  exception when insufficient_privilege then raise notice 'ok : validations écrites par la base seulement'; end;
  begin perform payout_release_request(current_setting('test.p1')::uuid, 'ab'); raise exception 'ÉCHEC : référence trop courte acceptée';
  exception when invalid_parameter_value then raise notice 'ok : référence exigée'; end;
end $$;

-- Au-delà du seuil : demande, puis validation par une seconde personne
select (payout_release_request(:'p1', 'RAWBANK-VIR-500') ->> 'released')::boolean as p1_direct \gset
select (payout_release_request(:'p2', 'RAWBANK-VIR-200') ->> 'released')::boolean as p2_direct \gset
select (payout_release_request(:'p3', 'RAWBANK-VIR-010') ->> 'released')::boolean as p3_direct \gset
select '5 000 USD : en attente d''une seconde personne' as t, not :'p1_direct'::boolean and (select status = 'releasable' from payouts where id = :'p1') as ok
union all select '200 USD : versé tout de suite', :'p2_direct'::boolean and (select status = 'released' and provider_ref = 'RAWBANK-VIR-200' from payouts where id = :'p2')
union all select '10 CDF sans taux connu : seconde personne exigée', not :'p3_direct'::boolean and (select status = 'releasable' from payouts where id = :'p3');
select id as r1 from payout_releases where payout_id = :'p1' and status = 'pending' \gset
select set_config('test.r1', :'r1', false);
do $$ begin
  begin perform payout_release_decide(current_setting('test.r1')::uuid, true); raise exception 'ÉCHEC : demandeur valide sa propre demande';
  exception when insufficient_privilege then raise notice 'ok : la seconde validation vient d''une autre personne'; end;
  begin perform payout_release_request(current_setting('test.p1')::uuid, 'RAWBANK-VIR-501'); raise exception 'ÉCHEC : deux demandes en attente';
  exception when invalid_parameter_value then raise notice 'ok : une seule demande en attente'; end;
  begin update payouts set status = 'held' where id = current_setting('test.p2')::uuid; raise exception 'ÉCHEC : versement versé modifié';
  exception when insufficient_privilege then raise notice 'ok : un versement versé ne change plus'; end;
end $$;

reset role; select set_config('request.jwt.claim.sub', :'fin2', false); set role authenticated;
do $$ begin
  begin perform payout_release_decide((select id from payout_releases where payout_id = current_setting('test.p3')::uuid and status = 'pending'), false);
        raise exception 'ÉCHEC : refus sans raison';
  exception when invalid_parameter_value then raise notice 'ok : un refus est motivé'; end;
end $$;
select payout_release_decide(:'r1', true) is not null as decided;
select payout_release_decide((select id from payout_releases where payout_id = :'p3' and status = 'pending'), false, 'Référence absente du relevé') is not null as rejected;
select 'seconde personne : versement libéré' as t, (select status = 'released' and provider_ref = 'RAWBANK-VIR-500' from payouts where id = :'p1') as ok
union all select 'refus : le versement reste à libérer', (select status = 'releasable' from payouts where id = :'p3')
union all select 'refus : motif conservé', (select note = 'Référence absente du relevé' from payout_releases where payout_id = :'p3' and status = 'rejected')
union all select 'historique : demandeur et validateur distincts', (select requested_by = :'fin1' and decided_by = :'fin2' from payout_releases where id = :'r1');
reset role;
select 'journal : décisions tracées' as t, (select count(*) >= 3 from audit_log where entity = 'payout_releases') as ok;
update platform_settings set value = '1000' where key = 'payout_dual_approval_usd';
