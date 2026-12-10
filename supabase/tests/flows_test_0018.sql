-- Tableau de bord de l'espace vendeur (0018), joué après les autres fichiers de test.
\set ON_ERROR_STOP 1
\set QUIET 1
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'

reset role; select set_config('request.jwt.claim.sub', '', false);
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
-- Valeurs attendues, calculées directement dans les tables
select count(*) as n_orders from orders where store_id = :'store_id' \gset
select coalesce(round(sum(total), 2), 0) as paid_usd from orders
 where store_id = :'store_id' and paid_at is not null and status in ('paid','preparing','shipped','delivered','completed') and currency = 'USD' \gset
select count(*) as n_published from products where store_id = :'store_id' and status = 'published' \gset
select count(*) as n_rfqs from rfqs where store_id = :'store_id' \gset
select count(*) as n_held from payouts where store_id = :'store_id' and status = 'held' \gset
select count(*) as n_ai from messages m join conversations c on c.id = m.conversation_id
 where c.store_id = :'store_id' and m.ai_generated and m.created_at >= date_trunc('day', now()) - interval '29 days' \gset
select coalesce(sum(store_unread), 0) as n_unread from conversations where store_id = :'store_id' \gset

select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select '— tableau du vendeur' as t, true as ok
union all select 'commandes de la boutique', (select (seller_overview(:'store_id') -> 'kpis' -> 'orders' ->> 'total')::int = :n_orders)
union all select 'ventes payées (USD)', (select (seller_overview(:'store_id') -> 'kpis' -> 'revenue' ->> 'total')::numeric = :paid_usd)
union all select 'produits publiés', (select (seller_overview(:'store_id') -> 'products' ->> 'published')::int = :n_published)
union all select 'demandes de devis', (select (seller_overview(:'store_id') -> 'kpis' -> 'rfqs' ->> 'total')::int = :n_rfqs)
union all select 'versements en séquestre', (select (seller_overview(:'store_id') -> 'payouts' -> 'held' ->> 'count')::int = :n_held)
union all select 'réponses de l''assistant IA', (select (seller_overview(:'store_id') -> 'ai' ->> 'replies')::int = :n_ai)
union all select 'messages non lus', (select (seller_overview(:'store_id') -> 'pending' ->> 'unread_messages')::int = :n_unread)
union all select '30 jours de ventes', (select jsonb_array_length(seller_overview(:'store_id') -> 'sales_daily') = 30)
union all select 'séries de la même longueur', (select jsonb_array_length(seller_overview(:'store_id', 90) -> 'kpis' -> 'views' -> 'series') = 90)
union all select 'période bornée à 365 jours', (select (seller_overview(:'store_id', 5000) -> 'period' ->> 'days')::int = 365);

reset role; select set_config('request.jwt.claim.sub', :'buyer', false), set_config('test.store', :'store_id', false); set role authenticated;
do $$ begin
  begin perform seller_overview(current_setting('test.store')::uuid); raise exception 'ÉCHEC : tableau d''une autre boutique lisible';
  exception when insufficient_privilege then raise notice 'ok : tableau réservé aux membres de la boutique'; end;
end $$;
reset role; set role anon;
do $$ begin
  begin perform seller_overview(current_setting('test.store')::uuid); raise exception 'ÉCHEC : tableau lisible sans compte';
  exception when insufficient_privilege then raise notice 'ok : tableau réservé aux comptes'; end;
end $$;
reset role;
