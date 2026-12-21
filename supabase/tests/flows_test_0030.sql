-- SKU automatiques, import par fichier, suppression et corbeille (0030). Joué après flows_test_0029.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set staff '00000000-0000-0000-0000-0000000000f1'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
select id as cat from categories where slug = 'vetements-hommes' \gset
-- Les tests précédents ont rempli la formule Free (50 produits) : on les archive
update products set status = 'archived' where store_id = :'store_id' and title like 'Article limite %';
select '— reprise de l''existant' as t, true as ok
union all select 'tous les produits ont un SKU EMS- unique', (select bool_and(sku ~ '^EMS-[0-9]{10,}$') and count(distinct sku) = count(*) from products)
union all select 'toutes les déclinaisons suivent leur produit', (select coalesce(bool_and(v.sku ~ ('^' || p.sku || '-[0-9]{2,}$')), true) from product_variants v join products p on p.id = v.product_id)
union all select 'lignes de commande : SKU recopié', (select coalesce(bool_and(i.sku like 'EMS-%'), true) from order_items i where i.product_id is not null);

-- ===== SKU : jamais choisi par le vendeur =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
insert into products (store_id, title, category_id, sku) values (:'store_id', 'Chemise en lin blanc', :'cat', 'MA-REF-7') returning id as p1, sku as sku1, seller_ref as ref1 \gset
select set_config('test.p1', :'p1', false);
update products set sku = 'EMS-0000000001', stock = 4 where id = :'p1';
insert into product_variants (product_id, name, options, sku) values (:'p1', 'Blanc · M', '{"Couleur":"Blanc","Taille":"M"}', 'BL-M'), (:'p1', 'Blanc · L', '{"Couleur":"Blanc","Taille":"L"}', null);
delete from product_variants where product_id = :'p1' and name = 'Blanc · L';
insert into product_variants (product_id, name, options) values (:'p1', 'Blanc · XL', '{"Couleur":"Blanc","Taille":"XL"}');
select '— SKU' as t, true as ok
union all select 'SKU donné par Elengi Mall, référence du vendeur gardée à part', :'sku1' ~ '^EMS-[0-9]{10}$' and :'ref1' = 'MA-REF-7'
union all select 'SKU définitif', (select sku = :'sku1' and stock = 4 and seller_ref = 'MA-REF-7' from products where id = :'p1')
union all select 'déclinaisons numérotées, numéro retiré jamais redonné', (select array_agg(right(sku, 3) order by sku) = array['-01', '-03'] from product_variants where product_id = :'p1')
union all select 'référence de la déclinaison gardée', (select seller_ref = 'BL-M' from product_variants where product_id = :'p1' and name = 'Blanc · M');

-- ===== Import =====
select import_products(:'store_id', jsonb_build_array(
  jsonb_build_object('line', 2, 'ref', 'T-100', 'title', 'Tee-shirt coton bio', 'category_id', :'cat', 'unit', 'piece', 'moq', 10, 'stock', 200, 'currency', 'USD', 'weight_kg', '0.2',
    'description', 'Tee-shirt 100 % coton bio, coupe droite, coutures doublées, lavable en machine.', 'prices', '[{"q":10,"p":5},{"q":100,"p":4.5}]'::jsonb,
    'attributes', '[{"k":"Matière","v":"Coton"},{"k":"","v":"x"}]'::jsonb, 'options', '[{"key":"Couleur","values":["Noir","Blanc","Noir"]},{"key":"Taille","values":["M","L"]}]'::jsonb),
  jsonb_build_object('line', 3, 'title', 'Tee-shirt coton bio', 'prices', '[{"q":1,"p":5}]'::jsonb),
  jsonb_build_object('line', 4, 'title', 'ab'),
  jsonb_build_object('line', 5, 'title', 'Casquette brodée', 'unit', 'lot'),
  jsonb_build_object('line', 6, 'title', 'Casquette brodée', 'prices', '[{"q":1,"p":-3}]'::jsonb),
  jsonb_build_object('line', 7, 'title', 'Casquette brodée', 'category_id', :'cat', 'prices', '[{"q":1,"p":7.25}]'::jsonb)), 'catalogue.csv') as im \gset
select (:'im'::jsonb ->> 'import_id') as imp, (select value ->> 'id' from jsonb_array_elements(:'im'::jsonb -> 'products') where value ->> 'line' = '2') as p2,
  (select value ->> 'sku' from jsonb_array_elements(:'im'::jsonb -> 'products') where value ->> 'line' = '2') as sku2 \gset
select set_config('test.p2', :'p2', false), set_config('test.imp', :'imp', false);
select '— import' as t, true as ok
union all select 'numéro d''import automatique', (:'im'::jsonb ->> 'number') ~ '^IMP-[0-9]{4}-[0-9]{5}$'
union all select '2 créés, 4 refusés avec leur ligne et leur raison', (:'im'::jsonb ->> 'created') = '2' and (:'im'::jsonb ->> 'refused') = '4'
  and (select array_agg((value ->> 'line')::int order by (value ->> 'line')::int) = array[3,4,5,6] and bool_and(length(value ->> 'error') > 10) from jsonb_array_elements(:'im'::jsonb -> 'errors'))
union all select 'produit importé : brouillon, SKU automatique, référence du vendeur', (select status = 'draft' and sku like 'EMS-%' and seller_ref = 'T-100' and moq = 10 and stock = 200 and import_id = :'imp'::uuid from products where id = :'p2')
union all select 'prix par quantité (prix du vendeur)', (select array_agg(seller_unit_price order by min_qty) = array[5, 4.5]::numeric[] from price_tiers where product_id = :'p2')
union all select '4 déclinaisons dans l''ordre du fichier', (select array_agg(name order by sku) = array['Noir · M', 'Noir · L', 'Blanc · M', 'Blanc · L'] from product_variants where product_id = :'p2')
union all select 'caractéristique vide ignorée', (select attributes = '[{"k":"Matière","v":"Coton"}]'::jsonb from products where id = :'p2')
union all select 'historique de l''import', (select created_count = 2 and refused_count = 4 and file_name = 'catalogue.csv' from product_imports where id = :'imp'::uuid);

-- Suite du même fichier : mise à jour par SKU, SKU inconnu refusé
select import_products(:'store_id', jsonb_build_array(
  jsonb_build_object('line', 8, 'sku', lower(:'sku2'), 'stock', 150, 'prices', '[{"q":1,"p":6}]'::jsonb),
  jsonb_build_object('line', 9, 'sku', 'EMS-0000000009', 'title', 'Inconnu')), null, :'imp'::uuid) as im2 \gset
select '— mise à jour par le fichier' as t, true as ok
union all select '1 mis à jour, 1 refusé, même numéro', (:'im2'::jsonb ->> 'updated') = '1' and (:'im2'::jsonb ->> 'refused') = '1' and (:'im2'::jsonb ->> 'number') = (:'im'::jsonb ->> 'number')
union all select 'stock et prix remplacés, le reste gardé', (select p.stock = 150 and p.title = 'Tee-shirt coton bio' and p.moq = 10 and (select count(*) = 1 and min(seller_unit_price) = 6 from price_tiers where product_id = p.id) from products p where p.id = :'p2');

-- Envoi en vérification : ce qui manque est dit
select submit_products(array[:'p2'::uuid]) as sub1 \gset
insert into product_media (product_id, path, kind, sort) values (:'p2', :'store_id' || '/' || :'p2' || '/a.jpg', 'image', 1);
select submit_products(array[:'p2'::uuid]) as sub2 \gset
select '— envoi en vérification' as t, true as ok
union all select 'sans photo : refusé avec la raison', (:'sub1'::jsonb ->> 'submitted') = '0' and (:'sub1'::jsonb #>> '{skipped,0,missing,0}') = 'une photo'
union all select 'complet : envoyé', (:'sub2'::jsonb ->> 'submitted') = '1' and (select status = 'pending_review' from products where id = :'p2');

-- ===== Suppression =====
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into store_members (store_id, user_id, role) values (:'store_id', :'staff', 'staff') on conflict do nothing;
update products set status = 'published' where id = :'p2';
insert into cart_items (user_id, product_id, qty) values (:'buyer', :'p2', 10) on conflict do nothing;
select set_config('request.jwt.claim.sub', :'staff', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform delete_products(array[current_setting('test.p2')::uuid]); raise exception 'ÉCHEC : un employé supprime un produit en ligne';
  exception when insufficient_privilege then raise notice 'ok : employé limité aux brouillons'; end;
end $$;
select delete_products(array[:'p1'::uuid]) ->> 'deleted' as d_staff \gset
reset role; select set_config('request.jwt.claim.sub', :'buyer', false); set role authenticated;
do $$ begin
  begin perform delete_products(array[current_setting('test.p2')::uuid]); raise exception 'ÉCHEC : un acheteur supprime un produit';
  exception when insufficient_privilege then raise notice 'ok : produit d''une autre boutique protégé'; end;
  begin perform import_products(current_setting('test.store')::uuid, '[{"title":"Piratage"}]'::jsonb); raise exception 'ÉCHEC : import dans la boutique d''un autre';
  exception when insufficient_privilege then raise notice 'ok : import réservé à la boutique'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select delete_products(array[:'p2'::uuid]) as del \gset
select count(*) as seen from products where id = :'p2' \gset
select deleted_products(:'store_id') as bin \gset
reset role;
select '— suppression' as t, true as ok
union all select 'brouillon supprimé par un employé', :'d_staff' = '1'
union all select 'produit en ligne supprimé par le propriétaire, invisible aussitôt', (:'del'::jsonb ->> 'deleted') = '1' and :seen = 0
union all select 'retiré des paniers', not exists (select 1 from cart_items where product_id = :'p2')
union all select 'dans la corbeille pendant 30 jours', (select count(*) = 2 from jsonb_array_elements(:'bin'::jsonb))
union all select 'suppression au journal', exists (select 1 from audit_log where action = 'delete' and entity = 'products' and entity_id = :'p2');
select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
update products set deleted_at = null, status = 'published' where id = :'p2';
select restore_products(array[:'p2'::uuid]) ->> 'restored' as back \gset
select '— restauration' as t, true as ok
union all select 'restauré en brouillon avec le même SKU', :'back' = '1' and (select status = 'draft' and sku = :'sku2' from products where id = :'p2');
reset role;
delete from store_members where store_id = :'store_id' and user_id = :'staff';

-- Droits : rien pour les visiteurs
select 'visiteur : aucune de ces fonctions' as t, not has_function_privilege('anon', 'public.import_products(uuid, jsonb, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.delete_products(uuid[])', 'execute') and not has_table_privilege('authenticated', 'product_imports', 'insert')
  and not has_function_privilege('authenticated', 'private.next_sku(timestamptz)', 'execute') as ok;
