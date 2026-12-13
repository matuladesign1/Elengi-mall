-- Grand livre en partie double et moteur de commissions (0023). Joué après flows_test_0020.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'
\set fin2 '00000000-0000-0000-0000-0000000000f2'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
update platform_settings set value = '["bank_transfer","card"]' where key = 'accepted_payment_methods';
insert into categories (slug, name) values ('t23-materiaux', '{"fr":"Matériaux"}') returning id as cat_parent \gset
insert into categories (slug, name, parent_id) values ('t23-ciment', '{"fr":"Ciment"}', :'cat_parent') returning id as cat_child \gset
insert into products (store_id, title, unit, category_id) values (:'store_id', 'Ciment 50 kg T23', 'bag', :'cat_child') returning id as p_cim \gset
insert into products (store_id, title, unit) values (:'store_id', 'Clous T23', 'box') returning id as p_clou \gset
insert into products (store_id, title, unit) values (:'store_id', 'Peinture T23', 'can') returning id as p_peint \gset
select set_config('test.p_cim', :'p_cim', false), set_config('test.cat', :'cat_child', false);

select '— formules et règles de départ' as t, true as ok
union all select '3 formules (Free 0, Premium 10, Business 25)', (select array_agg(price_month order by sort) = array[0, 10, 25]::numeric[] from seller_plans)
union all select 'taux de départ Free 5 %, Premium 3 %, Business 3 %',
  (select array_agg(rate order by plan_key) = array[0.03, 0.05, 0.03]::numeric[] from commission_rules where scope = 'plan')
union all select 'boutique en formule Free', (select plan_key = 'free' from stores where id = :'store_id');

-- ===== Droits =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin update stores set plan_key = 'business' where id = current_setting('test.store')::uuid; raise exception 'ÉCHEC : vendeur change sa formule';
  exception when insufficient_privilege then raise notice 'ok : formule changée par l''équipe seulement'; end;
  begin insert into commission_rules (scope, store_id, rate) values ('store', current_setting('test.store')::uuid, 0); raise exception 'ÉCHEC : vendeur écrit une règle';
  exception when insufficient_privilege then raise notice 'ok : règles écrites par la monétisation'; end;
  begin perform commission_rule_save('store', current_setting('test.store'), 0); raise exception 'ÉCHEC : vendeur fixe sa commission';
  exception when insufficient_privilege then raise notice 'ok : vendeur ne fixe pas sa commission'; end;
  begin perform admin_platform_wallet(); raise exception 'ÉCHEC : vendeur lit la trésorerie';
  exception when insufficient_privilege then raise notice 'ok : trésorerie réservée à la finance'; end;
end $$;
select 'vendeur : grand livre invisible en direct' as t, (select count(*) = 0 from fin_entries) as ok
union all select 'vendeur : voit son taux standard (5 %)', (store_commission_rates(:'store_id') -> 'standard' ->> 'rate')::numeric = 0.05;

reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
do $$ begin
  begin perform commission_rule_save('plan', 'free', 0.01); raise exception 'ÉCHEC : la finance change les taux';
  exception when insufficient_privilege then raise notice 'ok : taux réservés à la monétisation'; end;
end $$;

-- ===== Règles : catégorie parente 8 %, promo produit 2 %, B2B 4 % =====
reset role; select set_config('request.jwt.claim.sub', :'admin', false); set role authenticated;
select commission_rule_save('category', :'cat_parent', 0.08, p_label := 'Matériaux') as r_cat \gset
select commission_rule_save('product', :'p_peint', 0.02, p_is_promo := true, p_label := 'Lancement peinture', p_ends_at := now() + interval '30 days') as r_promo \gset
select commission_rule_save('b2b', null, 0.04, p_label := 'Commandes B2B') as r_b2b \gset
select set_config('test.r_cat', :'r_cat', false);
do $$ begin
  begin perform commission_rule_save('plan', 'free', 0.6); raise exception 'ÉCHEC : taux au-delà de 50 %%';
  exception when invalid_parameter_value then raise notice 'ok : taux plafonné'; end;
  begin update commission_rules set rate = 0.01 where id = current_setting('test.r_cat')::uuid; raise exception 'ÉCHEC : règle modifiée en direct';
  exception when insufficient_privilege then raise notice 'ok : pas d''écriture directe'; end;
end $$;
reset role;
do $$ begin
  begin update commission_rules set rate = 0.01 where id = current_setting('test.r_cat')::uuid; raise exception 'ÉCHEC : règle en vigueur modifiée';
  exception when insufficient_privilege then raise notice 'ok : une règle en vigueur ne change pas'; end;
  begin delete from commission_rules where id = current_setting('test.r_cat')::uuid; raise exception 'ÉCHEC : règle supprimée';
  exception when insufficient_privilege then raise notice 'ok : une règle ne se supprime pas'; end;
end $$;
select '— résolution des règles' as t, true as ok
union all select 'sous-catégorie héritée de la catégorie parente (8 %)',
  (select rate = 0.08 from private.commission_rule_for(:'store_id', :'p_cim', :'cat_child', false))
union all select 'promo produit prioritaire (2 %)', (select rate = 0.02 from private.commission_rule_for(:'store_id', :'p_peint', null, false))
union all select 'produit sans règle : formule (5 %)', (select rate = 0.05 from private.commission_rule_for(:'store_id', :'p_clou', null, false))
union all select 'commande B2B : 4 %', (select rate = 0.04 from private.commission_rule_for(:'store_id', :'p_clou', null, true));

-- ===== Commande payée par virement : 3 lignes, remise 10 =====
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into orders (buyer_id, store_id, subtotal, discount_amount, shipping_fee, total, commission_amount, commission_rate)
values (:'buyer', :'store_id', 200, 10, 15, 205, 0, 0) returning id as o1 \gset
select number as o1_number from orders where id = :'o1' \gset
insert into order_items (order_id, product_id, description, quantity, unit_price) values
  (:'o1', :'p_cim', 'Ciment', 10, 10), (:'o1', :'p_clou', 'Clous', 5, 10), (:'o1', :'p_peint', 'Peinture', 1, 50);
select set_config('test.o1', :'o1', false);

-- Garde : personne ne passe une commande à « payée » à la main
select set_config('request.jwt.claim.sub', :'admin', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin update orders set status = 'paid', paid_at = now() where id = current_setting('test.o1')::uuid; raise exception 'ÉCHEC : commande marquée payée à la main';
  exception when insufficient_privilege then raise notice 'ok : « payée » seulement par le serveur'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select confirm_bank_transfer(:'o1', 'VIR-T23-001', 205) as pay1 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
-- Bases : ciment 100 → 95, clous 50 → 47,50, peinture 50 → 47,50 (remise 10 au prorata)
-- Commissions : 95 × 8 % = 7,60 ; 47,50 × 5 % = 2,38 ; 47,50 × 2 % = 0,95 → 10,93
select '— règlement de la commande' as t, true as ok
union all select '3 lignes de commission figées', (select count(*) = 3 from order_commission_lines where order_id = :'o1')
union all select 'remise répartie (bases 95 + 47,50 + 47,50 = 190)', (select sum(base) = 190 from order_commission_lines where order_id = :'o1')
union all select 'commission 10,93 (8 % ciment, 5 % clous, 2 % peinture)', (select commission_amount = 10.93 from orders where id = :'o1')
union all select 'taux effectif enregistré (≈ 5,75 %)', (select commission_rate = 0.0575 from orders where id = :'o1')
union all select 'versement vendeur = 205 − 10,93 = 194,07', (select amount = 194.07 and status = 'held' from payouts where order_id = :'o1')
union all select 'écriture : trésorerie +205, vendeur −194,07, commission −10,93',
  (select array_agg(a.kind || ':' || e.amount order by a.kind) = array['commission_revenue:-10.93', 'platform_cash:205.00', 'seller_pending:-194.07']
   from fin_entries e join fin_accounts a on a.id = e.account_id where e.order_id = :'o1')
union all select 'règlement rejoué sans doublon', (select count(*) = 1 from fin_transactions where order_id = :'o1' and kind = 'order_payment');
select private.settle_paid_order(:'o1');
select 'second appel de règlement sans effet' as t, (select count(*) = 3 from fin_entries where order_id = :'o1') as ok;

-- Montants figés après paiement
select set_config('request.jwt.claim.sub', :'admin', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin update orders set total = 1 where id = current_setting('test.o1')::uuid; raise exception 'ÉCHEC : total d''une commande payée modifié';
  exception when insufficient_privilege then raise notice 'ok : montants figés'; end;
  begin update orders set commission_amount = 0 where id = current_setting('test.o1')::uuid; raise exception 'ÉCHEC : commission modifiée';
  exception when insufficient_privilege then raise notice 'ok : commission figée'; end;
end $$;
reset role;
do $$ begin
  begin update fin_entries set amount = 1; raise exception 'ÉCHEC : écriture modifiée';
  exception when insufficient_privilege then raise notice 'ok : grand livre non modifiable'; end;
  begin delete from fin_transactions; raise exception 'ÉCHEC : écriture supprimée';
  exception when insufficient_privilege then raise notice 'ok : grand livre non supprimable'; end;
  begin
    perform private.fin_post('adjustment', 'test-desequilibre', 'USD', 'test', null, null,
      jsonb_build_array(jsonb_build_object('account', private.fin_account('platform_cash', 'USD'), 'amount', 10)));
    set constraints all immediate;
    raise exception 'ÉCHEC : écriture déséquilibrée acceptée';
  exception when check_violation then raise notice 'ok : écriture déséquilibrée refusée'; end;
end $$;

-- ===== Changement de taux : la commande payée garde le sien =====
select set_config('request.jwt.claim.sub', :'admin', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select commission_rule_save('plan', 'free', 0.07, p_label := 'Formule Free 2027',
  p_replaces := (select id from commission_rules where scope = 'plan' and plan_key = 'free' and ends_at is null)) as r_free7 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
insert into orders (buyer_id, store_id, subtotal, total) values (:'buyer', :'store_id', 100, 100) returning id as o2 \gset
insert into order_items (order_id, product_id, description, quantity, unit_price) values (:'o2', :'p_clou', 'Clous', 10, 10);
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (start_online_payment(array[:'o2']::uuid[], 'stripe')) ->> 'id' as att2 \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_online_payment(:'att2', 'pi_t23', 100, 'USD') as n2 \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select '— historique des taux' as t, true as ok
union all select 'ancienne règle Free terminée, nouvelle à 7 %',
  (select count(*) = 1 from commission_rules where scope = 'plan' and plan_key = 'free' and ends_at is not null)
  and (select rate = 0.07 from commission_rules where id = :'r_free7')
union all select 'commande déjà payée inchangée (10,93)', (select commission_amount = 10.93 from orders where id = :'o1')
union all select 'nouvelle commande au nouveau taux (7 %)', (select commission_amount = 7 from orders where id = :'o2')
union all select 'paiement en ligne réglé (versement 93)', (:n2 = 1) and (select amount = 93 from payouts where order_id = :'o2');

-- ===== Portefeuille vendeur : séquestre, livraison, litige =====
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (w ->> 'pending')::numeric as pend0, (w ->> 'available')::numeric as avail0
from jsonb_array_elements(seller_wallet(:'store_id') -> 'currencies') w where w ->> 'currency' = 'USD' \gset
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update orders set status = 'delivered' where id = :'o1';
update payouts set status = 'releasable' where order_id = :'o1';
update orders set status = 'disputed' where id = :'o2';
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (w ->> 'pending')::numeric as pend1, (w ->> 'available')::numeric as avail1, (w ->> 'blocked')::numeric as blk1
from jsonb_array_elements(seller_wallet(:'store_id') -> 'currencies') w where w ->> 'currency' = 'USD' \gset
select '— portefeuille du vendeur' as t, true as ok
union all select 'livrée : 194,07 passent de « en attente » à « disponible »', (:avail1 - :avail0 = 194.07)
union all select 'litige : 93 bloqués', (:blk1 = 93)
union all select 'en attente diminué d''autant', (:pend0 - :pend1 = 194.07 + 93)
union all select 'historique visible par le vendeur', (select count(*) >= 3 from seller_wallet_history(:'store_id', 'USD'));
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update orders set status = 'preparing' where id = :'o2';
select 'fin du litige : montant débloqué' as t, (private.fin_order_seller_balance(:'o2', 'seller_blocked') = 0 and private.fin_order_seller_balance(:'o2', 'seller_pending') = 93) as ok;

-- ===== Remboursement partiel de 20 sur o2 (payé 100, commission 7) =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
insert into refunds (order_id, amount, currency, reason, requested_by) values (:'o2', 20, 'USD', 'Colis abîmé', :'buyer') returning id as rf1 \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
update refunds set status = 'processed' where id = :'rf1';
reset role; select set_config('request.jwt.claim.sub', '', false);
select '— remboursements' as t, true as ok
union all select 'part vendeur 18,60 et commission 1,40 reprises, trésorerie −20',
  (select array_agg(a.kind || ':' || e.amount order by a.kind) = array['commission_revenue:1.40', 'platform_cash:-20.00', 'seller_pending:18.60']
   from fin_entries e join fin_accounts a on a.id = e.account_id join fin_transactions t on t.id = e.transaction_id where t.idem_key = 'refund:' || :'rf1');
select set_config('test.o2', :'o2', false), set_config('test.rf1', :'rf1', false);
select set_config('request.jwt.claim.sub', :'fin1', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin insert into refunds (order_id, amount, currency, reason, status) values (current_setting('test.o2')::uuid, 90, 'USD', 'trop', 'processed');
        raise exception 'ÉCHEC : remboursement au-delà du montant payé';
  exception when invalid_parameter_value then raise notice 'ok : pas plus que le montant payé'; end;
  begin update refunds set amount = 5 where id = current_setting('test.rf1')::uuid; raise exception 'ÉCHEC : remboursement traité modifié';
  exception when insufficient_privilege then raise notice 'ok : remboursement traité figé'; end;
end $$;

-- ===== Versement annulé : la part du vendeur devient due à l'acheteur, puis remboursée =====
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update payouts set status = 'cancelled' where order_id = :'o2';
insert into refunds (order_id, amount, currency, reason, status) values (:'o2', 80, 'USD', 'Commande annulée', 'processed') returning id as rf2 \gset
select 'annulation : 74,40 dus à l''acheteur puis remboursés, commission restante 5,60 rendue' as t,
  (select coalesce(sum(e.amount), 0) = 0 from fin_entries e join fin_accounts a on a.id = e.account_id where e.order_id = :'o2' and a.kind = 'refunds_payable')
  and (select coalesce(-sum(e.amount), 0) = 0 from fin_entries e join fin_accounts a on a.id = e.account_id where e.order_id = :'o2' and a.kind = 'commission_revenue')
  and (select coalesce(sum(e.amount), 0) = 0 from fin_entries e join fin_accounts a on a.id = e.account_id where e.order_id = :'o2' and a.kind = 'platform_cash') as ok;

-- ===== Retrait : le versement payé sort de la trésorerie =====
select set_config('request.jwt.claim.sub', :'fin1', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (payout_release_request((select id from payouts where order_id = :'o1'), 'VIR-SORTIE-T23')) ->> 'released' as rel \gset
reset role; select set_config('request.jwt.claim.sub', :'fin2', false); set role authenticated;
select set_config('test.o1', :'o1', false);
do $$ declare r uuid; begin
  select id into r from payout_releases where payout_id = (select id from payouts where order_id = current_setting('test.o1')::uuid) and status = 'pending';
  if r is not null then perform payout_release_decide(r, true); end if;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false);
select '— versements payés' as t, true as ok
union all select 'versement de o1 payé (double validation)', (select status = 'released' from payouts where order_id = :'o1')
union all select 'disponible de o1 soldé, trésorerie −194,07',
  private.fin_order_seller_balance(:'o1', 'seller_available') = 0
  and (select sum(e.amount) = -194.07 from fin_entries e join fin_transactions t on t.id = e.transaction_id join fin_accounts a on a.id = e.account_id
       where t.kind = 'payout_paid' and t.order_id = :'o1' and a.kind = 'platform_cash');

-- ===== Contrôles globaux =====
select set_config('request.jwt.claim.sub', :'fin1', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select '— contrôles' as t, true as ok
union all select 'balance : chaque devise à zéro', (select bool_and(s = 0) from (select currency, sum(balance) s from admin_trial_balance() group by currency) x)
union all select 'trésorerie = dû vendeurs + dû acheteurs + revenus',
  (select bool_and((w ->> 'check_zero')::numeric = 0
     and (w ->> 'cash')::numeric = (w ->> 'sellers_pending')::numeric + (w ->> 'sellers_available')::numeric + (w ->> 'sellers_blocked')::numeric
         + (w ->> 'refunds_owed')::numeric + (w ->> 'couriers_owed')::numeric + (w ->> 'platform_revenue')::numeric)
   from jsonb_array_elements(admin_platform_wallet()) w)
union all select 'commission gagnée sur o1 visible (10,93)',
  (select coalesce(sum(credit), 0) - coalesce(sum(debit), 0) = 10.93 from admin_ledger(p_order := :'o1') where account = 'commission_revenue')
union all select 'grand livre consultable par la finance', (select count(*) > 0 from admin_ledger())
union all select 'portefeuilles des boutiques listés', (select count(*) > 0 from admin_store_wallets(p_currency := 'USD'));
reset role;
select 'reprise : commandes payées avant 0023 présentes au grand livre' as t,
  (select count(*) = 0 from payments p where p.status = 'confirmed'
     and not exists (select 1 from fin_transactions t where t.idem_key = 'order_payment:' || p.order_id)) as ok;
