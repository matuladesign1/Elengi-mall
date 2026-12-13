-- Abonnements des vendeurs (0024). Joué après flows_test_0023.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\set admin '00000000-0000-0000-0000-00000000000a'
\set seller '00000000-0000-0000-0000-00000000000b'
\set buyer '00000000-0000-0000-0000-00000000000c'
\set fin1 '00000000-0000-0000-0000-0000000000f1'

reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
select id as store_id from stores where owner_id = :'seller' order by created_at limit 1 \gset
select set_config('test.store', :'store_id', false);
select '— départ' as t, true as ok
union all select 'boutique en Free, sans abonnement', (select plan_key = 'free' from stores where id = :'store_id')
  and not exists (select 1 from seller_subscriptions where store_id = :'store_id');

-- ===== Droits =====
select set_config('request.jwt.claim.sub', :'buyer', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
do $$ begin
  begin perform subscribe_plan(current_setting('test.store')::uuid, 'premium', 'month'); raise exception 'ÉCHEC : un tiers abonne la boutique';
  exception when insufficient_privilege then raise notice 'ok : seul le propriétaire choisit la formule'; end;
  begin perform seller_subscription(current_setting('test.store')::uuid); raise exception 'ÉCHEC : un tiers lit l''abonnement';
  exception when insufficient_privilege then raise notice 'ok : abonnement privé'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
do $$ begin
  begin perform subscribe_plan(current_setting('test.store')::uuid, 'free', 'month'); raise exception 'ÉCHEC : facture pour Free';
  exception when invalid_parameter_value then raise notice 'ok : Free ne se facture pas'; end;
  begin insert into subscription_invoices (store_id, plan_key, period, kind, amount, currency, due_at)
        values (current_setting('test.store')::uuid, 'premium', 'month', 'new', 1, 'USD', now()); raise exception 'ÉCHEC : facture écrite en direct';
  exception when insufficient_privilege then raise notice 'ok : pas d''écriture directe'; end;
end $$;

-- ===== Souscription Premium au mois =====
select subscribe_plan(:'store_id', 'premium', 'month') as sub1 \gset
select (:'sub1'::jsonb ->> 'id') as inv1 \gset
select set_config('test.inv1', :'inv1', false);
do $$ begin
  begin perform confirm_subscription_payment(current_setting('test.inv1')::uuid, 'VIR-0001', 10, 'bank_transfer'); raise exception 'ÉCHEC : le vendeur confirme son paiement';
  exception when insufficient_privilege then raise notice 'ok : paiement constaté par la finance seulement'; end;
end $$;
select '— facture Premium' as t, true as ok
union all select 'facture de 10 USD, numéro FAC', (select amount = 10 and currency = 'USD' and status = 'open' and kind = 'new' and number like 'FAC-%'
  from subscription_invoices where id = :'inv1')
union all select 'formule pas encore active avant paiement', (select plan_key = 'free' from stores where id = :'store_id')
union all select 'le vendeur voit sa facture ouverte', (seller_subscription(:'store_id') -> 'open_invoice' ->> 'id') = :'inv1'
union all select 'les formules proposées avec leur commission', (select count(*) = 3 from jsonb_array_elements(seller_subscription(:'store_id') -> 'plans'));

reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
do $$ begin
  begin perform confirm_subscription_payment(current_setting('test.inv1')::uuid, 'VIR-0001', 9.99, 'bank_transfer'); raise exception 'ÉCHEC : montant faux accepté';
  exception when invalid_parameter_value then raise notice 'ok : montant exact exigé'; end;
  begin perform confirm_subscription_payment(current_setting('test.inv1')::uuid, 'ab', 10, 'bank_transfer'); raise exception 'ÉCHEC : sans référence';
  exception when invalid_parameter_value then raise notice 'ok : référence exigée'; end;
end $$;
select confirm_subscription_payment(:'inv1', 'VIR-0001', 10, 'bank_transfer') is not null as paid \gset
select '— paiement Premium' as t, true as ok
union all select 'facture payée, période d''un mois', (select status = 'paid' and period_end between now() + interval '27 days' and now() + interval '32 days'
  and confirmed_by = :'fin1' from subscription_invoices where id = :'inv1')
union all select 'boutique en Premium', (select plan_key = 'premium' from stores where id = :'store_id')
union all select 'abonnement actif', (select count(*) = 1 from seller_subscriptions where store_id = :'store_id' and status = 'active' and plan_key = 'premium')
union all select 'grand livre : trésorerie +10 / revenus abonnements −10',
  (select sum(e.amount) filter (where a.kind = 'platform_cash') = 10 and sum(e.amount) filter (where a.kind = 'subscription_revenue') = -10
   from fin_entries e join fin_transactions t on t.id = e.transaction_id join fin_accounts a on a.id = e.account_id
   where t.idem_key = 'subscription:' || :'inv1')
union all select 'Premium : commission 3 % pour les nouvelles commandes', (store_commission_rates(:'store_id') -> 'standard' ->> 'rate')::numeric = 0.03;
do $$ begin
  begin perform confirm_subscription_payment(current_setting('test.inv1')::uuid, 'VIR-0001b', 10, 'bank_transfer'); raise exception 'ÉCHEC : facture payée deux fois';
  exception when invalid_parameter_value then raise notice 'ok : pas de double paiement'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
do $$ begin
  begin update subscription_invoices set amount = 1 where id = current_setting('test.inv1')::uuid; raise exception 'ÉCHEC : facture payée modifiée';
  exception when insufficient_privilege then raise notice 'ok : facture payée figée'; end;
  begin delete from subscription_invoices where id = current_setting('test.inv1')::uuid; raise exception 'ÉCHEC : facture supprimée';
  exception when insufficient_privilege then raise notice 'ok : facture jamais supprimée'; end;
end $$;

-- ===== Renouvellement anticipé : la période repart de l'échéance =====
select current_period_end as end1 from seller_subscriptions where store_id = :'store_id' and status = 'active' \gset
select set_config('request.jwt.claim.sub', :'seller', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select (subscribe_plan(:'store_id', 'premium', 'month') ->> 'id') as inv2 \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select set_config('test.inv2', :'inv2', false);
do $$ begin
  begin perform confirm_subscription_payment(current_setting('test.inv2')::uuid, 'VIR-0001', 10, 'mobile_money'); raise exception 'ÉCHEC : référence réutilisée';
  exception when invalid_parameter_value then raise notice 'ok : une référence ne sert qu''une fois'; end;
end $$;
select confirm_subscription_payment(:'inv2', 'MM-778899', 10, 'mobile_money') is not null as paid2 \gset
select '— renouvellement' as t, true as ok
union all select 'facture de renouvellement', (select kind = 'renewal' and status = 'paid' from subscription_invoices where id = :'inv2')
union all select 'échéance prolongée d''un mois depuis l''ancienne', (select current_period_end = :'end1'::timestamptz + interval '1 month'
  from seller_subscriptions where store_id = :'store_id' and status = 'active')
union all select 'toujours un seul abonnement actif', (select count(*) = 1 from seller_subscriptions where store_id = :'store_id' and status = 'active');

-- ===== Passage à Business à l'année =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select (subscribe_plan(:'store_id', 'business', 'year') ->> 'id') as inv3 \gset
reset role; select set_config('request.jwt.claim.sub', :'fin1', false); set role authenticated;
select confirm_subscription_payment(:'inv3', 'VIR-BUS-2026', 250, 'bank_transfer') is not null as paid3 \gset
select '— changement de formule' as t, true as ok
union all select 'facture Business annuelle 250', (select kind = 'change' and amount = 250 and status = 'paid' from subscription_invoices where id = :'inv3')
union all select 'boutique en Business pour un an', (select s.plan_key = 'business' and s.current_period_end > now() + interval '360 days'
  from seller_subscriptions s where s.store_id = :'store_id' and s.status = 'active')
  and (select plan_key = 'business' from stores where id = :'store_id')
union all select 'ancien abonnement remplacé', (select count(*) = 1 from seller_subscriptions where store_id = :'store_id' and status = 'replaced');

-- ===== Annulation puis reprise =====
reset role; select set_config('request.jwt.claim.sub', :'seller', false); set role authenticated;
select cancel_subscription(:'store_id') is not null as c1 \gset
select '— annulation' as t, true as ok
union all select 'reste actif jusqu''à l''échéance, sans renouvellement',
  (select status = 'active' and cancel_at_period_end from seller_subscriptions where store_id = :'store_id' and status = 'active');
select resume_subscription(:'store_id');
select 'reprise : renouvellement rétabli' as t, (select not cancel_at_period_end from seller_subscriptions where store_id = :'store_id' and status = 'active') as ok;

-- ===== Échéances : rappel, facture de renouvellement, retour en Free =====
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
update seller_subscriptions set current_period_end = now() + interval '5 days' where store_id = :'store_id' and status = 'active';
select private.subscriptions_tick() as tick1 \gset
select private.subscriptions_tick() as tick2 \gset
select '— échéances' as t, true as ok
union all select 'rappel à 7 jours et facture de renouvellement préparée',
  (select count(*) = 1 from subscription_invoices where store_id = :'store_id' and status = 'open' and kind = 'renewal' and plan_key = 'business' and amount = 250)
  and (:'tick1'::jsonb ->> 'reminders')::int >= 1
union all select 'pas de rappel en double', (:'tick2'::jsonb ->> 'reminders')::int = 0;
update seller_subscriptions set current_period_end = now() + interval '12 hours' where store_id = :'store_id' and status = 'active';
select private.subscriptions_tick() as tick3 \gset
select 'rappel de la veille' as t, (:'tick3'::jsonb ->> 'reminders')::int >= 1 and (:'tick3'::jsonb ->> 'invoices')::int = 0 as ok;
update seller_subscriptions set current_period_end = now() - interval '1 minute' where store_id = :'store_id' and status = 'active';
select private.subscriptions_tick() as tick4 \gset
select 'échéance sans paiement : retour en Free' as t,
  (select plan_key = 'free' from stores where id = :'store_id')
  and not exists (select 1 from seller_subscriptions where store_id = :'store_id' and status = 'active')
  and exists (select 1 from seller_subscriptions where store_id = :'store_id' and status = 'expired')
  and not exists (select 1 from subscription_invoices where store_id = :'store_id' and status = 'open') as ok
union all select 'le vendeur est prévenu', exists (select 1 from notifications where user_id = :'seller' and kind = 'subscription_expired');

-- ===== Limites de la formule Free (50 produits, 1 membre) =====
insert into products (store_id, title, unit)
select :'store_id', 'Article limite ' || g, 'piece' from generate_series(1, greatest(0, 50 - (select count(*) from products where store_id = :'store_id' and status <> 'archived'))) g;
select set_config('request.jwt.claim.sub', :'seller', false);
do $$ begin
  begin insert into products (store_id, title, unit) values (current_setting('test.store')::uuid, 'Un de trop', 'piece'); raise exception 'ÉCHEC : 51e produit en Free';
  exception when invalid_parameter_value then raise notice 'ok : limite de produits appliquée'; end;
  if (select count(*) from store_members where store_id = current_setting('test.store')::uuid) >= 1 then
    begin insert into store_members (store_id, user_id, role) values (current_setting('test.store')::uuid, '00000000-0000-0000-0000-0000000000f2', 'staff');
      raise exception 'ÉCHEC : membre en trop en Free';
    exception when invalid_parameter_value then raise notice 'ok : limite d''équipe appliquée'; end;
  end if;
end $$;

-- ===== Paiement en ligne confirmé par le serveur =====
set role authenticated;
select (subscribe_plan(:'store_id', 'premium', 'month') ->> 'id') as inv4 \gset
reset role; select set_config('request.jwt.claim.sub', :'seller', false);
set role authenticated;
do $$ begin
  begin perform confirm_subscription_online(current_setting('test.inv1')::uuid, 'x', 'y', 10, 'USD'); raise exception 'ÉCHEC : confirmation en ligne par le vendeur';
  exception when insufficient_privilege then raise notice 'ok : confirmation en ligne réservée au serveur'; end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false); set role service_role;
select confirm_subscription_online(:'inv4', 'stripe', 'pi_123', 9, 'USD') as on1 \gset
select confirm_subscription_online(:'inv4', 'stripe', 'pi_123', 10, 'usd') as on2 \gset
select confirm_subscription_online(:'inv4', 'stripe', 'pi_123', 10, 'USD') as on3 \gset
reset role; select set_config('request.jwt.claim.role', '', false);
select '— paiement en ligne' as t, true as ok
union all select 'montant différent refusé et signalé', :'on1'::int = -1 and exists (select 1 from notifications where kind = 'payment_attention' and data ->> 'invoice_id' = :'inv4')
union all select 'paiement juste : formule activée', :'on2'::int = 1 and (select plan_key = 'premium' from stores where id = :'store_id')
union all select 'notification répétée sans effet', :'on3'::int = 0
  and (select count(*) = 1 from fin_transactions where idem_key = 'subscription:' || :'inv4');

-- ===== Contrôles =====
select set_config('request.jwt.claim.sub', :'fin1', false), set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;
select '— contrôles' as t, true as ok
union all select 'balance à zéro', (select bool_and(s = 0) from (select currency, sum(balance) s from admin_trial_balance() group by currency) x)
union all select 'revenus des abonnements : 280 USD (10 + 10 + 250 + 10)',
  (select (w ->> 'subscription_revenue')::numeric = 280 from jsonb_array_elements(admin_platform_wallet()) w where w ->> 'currency' = 'USD')
union all select 'liste des abonnements pour la finance', jsonb_array_length(admin_subscriptions() -> 'subscriptions') >= 1
union all select 'facture imprimable', (subscription_invoice(:'inv3') ->> 'number') like 'FAC-%';
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);
