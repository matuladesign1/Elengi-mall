-- Elengi Mall · 0002 · Contrôle d'accès : fonctions d'autorisation et règles RLS sur chaque table

-- ---------- Fonctions d'autorisation (schéma privé, non exposé) ----------
create or replace function private.has_role(p_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role_key = p_role);
$$;

-- Un compte suspendu perd toutes ses permissions ; super_admin les a toutes.
create or replace function private.has_permission(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.status = 'active'
    where ur.user_id = auth.uid()
      and (ur.role_key = 'super_admin'
           or exists (select 1 from public.role_permissions rp where rp.role_key = ur.role_key and rp.permission_key = p_perm)));
$$;

create or replace function private.is_store_owner(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stores s where s.id = p_store and s.owner_id = auth.uid());
$$;

create or replace function private.is_store_member(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stores s where s.id = p_store and s.owner_id = auth.uid())
      or exists (select 1 from public.store_members m where m.store_id = p_store and m.user_id = auth.uid());
$$;

create or replace function private.is_conversation_party(p_conv uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations c
                 where c.id = p_conv and (c.buyer_id = auth.uid() or private.is_store_member(c.store_id)));
$$;

-- Accès à une commande : acheteur, vendeur, livreur ou personnel habilité
create or replace function private.can_view_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o where o.id = p_order
                   and (o.buyer_id = auth.uid() or private.is_store_member(o.store_id)))
      or exists (select 1 from public.shipments s where s.order_id = p_order and s.courier_id = auth.uid())
      or private.has_permission('orders.read');
$$;

create or replace function private.can_handle_delivery(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o where o.id = p_order and private.is_store_member(o.store_id))
      or exists (select 1 from public.shipments s where s.order_id = p_order and s.courier_id = auth.uid())
      or private.has_permission('orders.manage');
$$;

create or replace function private.try_uuid(p text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;

-- Écritures faites par le système (déclencheurs, RPC) : elles passent les gardes métier.
-- Le réglage est local à la transaction et ne peut pas être modifié par un client de l'API.
create or replace function private.is_system() returns boolean
language sql stable set search_path = '' as $$ select coalesce(current_setting('elengi.system', true), '') = 'on' $$;

create or replace function private.enter_system() returns text
language plpgsql set search_path = '' as $$
declare v text := coalesce(current_setting('elengi.system', true), '');
begin perform set_config('elengi.system', 'on', true); return v; end $$;

create or replace function private.leave_system(p_prev text) returns void
language plpgsql set search_path = '' as $$
begin perform set_config('elengi.system', coalesce(nullif(p_prev, ''), 'off'), true); end $$;

-- ---------- RLS activée partout ; anon ne peut jamais écrire ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon', t);
  end loop;
end $$;

-- Colonnes modifiables par les utilisateurs (le reste passe par des fonctions contrôlées)
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_path, country_code, city, lang, currency, account_type, company_name) on public.profiles to authenticated;
revoke insert, update on public.user_private from authenticated;
grant update (phone) on public.user_private to authenticated;
revoke update on public.conversations from authenticated;
grant update (buyer_archived, store_archived, buyer_unread, store_unread) on public.conversations to authenticated;
revoke update on public.messages from authenticated;
grant update (moderation_status) on public.messages to authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke insert, update, delete, truncate on public.audit_log from authenticated;
revoke insert, update, delete on public.payments, public.orders, public.order_items from authenticated;
grant update on public.orders to authenticated;  -- filtré par la règle orders_update (permission orders.manage)

-- ---------- Référentiels : lecture publique, écriture réservée ----------
-- roles.define n'est attribuée à aucun rôle : seul super_admin peut modifier rôles et permissions.
do $$ declare r record; begin
  for r in select * from (values
      ('languages','settings.manage'), ('currencies','settings.manage'), ('countries','settings.manage'),
      ('exchange_rates','settings.manage'), ('platform_settings','settings.manage'), ('categories','catalog.manage'),
      ('roles','roles.define'), ('permissions','roles.define'), ('role_permissions','roles.define')) v(tbl, perm)
  loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', r.tbl || '_read', r.tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.has_permission(%L)))', r.tbl || '_insert', r.tbl, r.perm);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.has_permission(%L))) with check ((select private.has_permission(%L)))', r.tbl || '_update', r.tbl, r.perm, r.perm);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.has_permission(%L)))', r.tbl || '_delete', r.tbl, r.perm);
  end loop;
end $$;

-- ---------- Données personnelles de l'utilisateur ----------
do $$ declare r record; begin
  for r in select * from (values ('favorites','user_id'), ('store_follows','user_id'), ('cart_items','user_id'),
      ('search_history','user_id'), ('addresses','user_id'), ('push_tokens','user_id'), ('user_blocks','blocker_id')) v(tbl, col)
  loop
    execute format('create policy %I on public.%I for all to authenticated using (%I = (select auth.uid())) with check (%I = (select auth.uid()))', r.tbl || '_own', r.tbl, r.col, r.col);
  end loop;
end $$;

create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or (select private.has_permission('users.read'))
  or exists (select 1 from public.conversations c where c.buyer_id = profiles.id and private.is_store_member(c.store_id)));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy user_private_read on public.user_private for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.read')));
create policy user_private_update on public.user_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('roles.manage')));
create policy user_roles_insert on public.user_roles for insert to authenticated with check (
  (select private.has_permission('roles.manage')) and (role_key <> 'super_admin' or (select private.has_role('super_admin'))));
create policy user_roles_delete on public.user_roles for delete to authenticated using (
  (select private.has_permission('roles.manage')) and user_id <> (select auth.uid())
  and (role_key <> 'super_admin' or (select private.has_role('super_admin'))));

-- ---------- Boutiques et vérification ----------
create policy stores_read_public on public.stores for select to anon using (status = 'verified');
create policy stores_read on public.stores for select to authenticated using (
  status = 'verified' or owner_id = (select auth.uid()) or private.is_store_member(id)
  or (select private.has_permission('sellers.read')));
create policy stores_insert on public.stores for insert to authenticated
  with check (owner_id = (select auth.uid()) and status in ('draft','pending'));
create policy stores_update on public.stores for update to authenticated
  using (private.is_store_member(id) or (select private.has_permission('sellers.verify')))
  with check (private.is_store_member(id) or (select private.has_permission('sellers.verify')));

create policy store_private_read on public.store_private for select to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('sellers.read')));
create policy store_private_insert on public.store_private for insert to authenticated
  with check (private.is_store_owner(store_id));
create policy store_private_update on public.store_private for update to authenticated
  using (private.is_store_owner(store_id)) with check (private.is_store_owner(store_id));

create policy store_members_read on public.store_members for select to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('sellers.read')));
create policy store_members_insert on public.store_members for insert to authenticated
  with check (private.is_store_owner(store_id) and role <> 'owner');
create policy store_members_delete on public.store_members for delete to authenticated
  using (private.is_store_owner(store_id) and role <> 'owner');

create policy kyc_read on public.kyc_documents for select to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('sellers.verify')));
create policy kyc_insert on public.kyc_documents for insert to authenticated
  with check (private.is_store_owner(store_id) and status = 'pending');
create policy kyc_update on public.kyc_documents for update to authenticated
  using ((select private.has_permission('sellers.verify'))) with check ((select private.has_permission('sellers.verify')));

-- ---------- Catalogue ----------
create policy products_read_public on public.products for select to anon using (
  status = 'published' and exists (select 1 from public.stores s where s.id = store_id and s.status = 'verified'));
create policy products_read on public.products for select to authenticated using (
  (status = 'published' and exists (select 1 from public.stores s where s.id = store_id and s.status = 'verified'))
  or private.is_store_member(store_id) or (select private.has_permission('catalog.moderate')));
create policy products_insert on public.products for insert to authenticated with check (private.is_store_member(store_id));
create policy products_update on public.products for update to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('catalog.moderate')))
  with check (private.is_store_member(store_id) or (select private.has_permission('catalog.moderate')));
create policy products_delete on public.products for delete to authenticated
  using (private.is_store_member(store_id) and status in ('draft','rejected'));

do $$ declare t text; begin
  foreach t in array array['product_media','price_tiers','product_variants'] loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (exists (select 1 from public.products p where p.id = product_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.products p where p.id = product_id and private.is_store_member(p.store_id)))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.products p where p.id = product_id and private.is_store_member(p.store_id))) with check (exists (select 1 from public.products p where p.id = product_id and private.is_store_member(p.store_id)))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.products p where p.id = product_id and private.is_store_member(p.store_id)))', t || '_delete', t);
  end loop;
end $$;

-- ---------- Messagerie et appels ----------
create policy conversations_read on public.conversations for select to authenticated using (
  buyer_id = (select auth.uid()) or private.is_store_member(store_id) or (select private.has_permission('messages.moderate')));
create policy conversations_insert on public.conversations for insert to authenticated with check (
  buyer_id = (select auth.uid()) and not private.is_store_member(store_id)
  and exists (select 1 from public.stores s where s.id = store_id and s.status = 'verified'));
create policy conversations_update on public.conversations for update to authenticated
  using (buyer_id = (select auth.uid()) or private.is_store_member(store_id))
  with check (buyer_id = (select auth.uid()) or private.is_store_member(store_id));

create policy messages_read on public.messages for select to authenticated using (
  (moderation_status <> 'hidden' and private.is_conversation_party(conversation_id))
  or (select private.has_permission('messages.moderate')));
create policy messages_insert on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and private.is_conversation_party(conversation_id)
  and kind in ('text','voice','image','document','product'));
create policy messages_update on public.messages for update to authenticated
  using ((select private.has_permission('messages.moderate'))) with check ((select private.has_permission('messages.moderate')));

create policy message_reports_read on public.message_reports for select to authenticated using (
  reporter_id = (select auth.uid()) or (select private.has_permission('messages.moderate')));
create policy message_reports_insert on public.message_reports for insert to authenticated with check (
  reporter_id = (select auth.uid()) and exists (select 1 from public.messages m where m.id = message_id));
create policy message_reports_update on public.message_reports for update to authenticated
  using ((select private.has_permission('messages.moderate'))) with check ((select private.has_permission('messages.moderate')));

create policy calls_read on public.calls for select to authenticated using (
  private.is_conversation_party(conversation_id) or (select private.has_permission('messages.moderate')));
create policy calls_insert on public.calls for insert to authenticated with check (
  caller_id = (select auth.uid()) and private.is_conversation_party(conversation_id));
create policy calls_update on public.calls for update to authenticated
  using (private.is_conversation_party(conversation_id)) with check (private.is_conversation_party(conversation_id));

-- ---------- Demandes de devis et devis ----------
create policy rfqs_read on public.rfqs for select to authenticated using (
  buyer_id = (select auth.uid()) or private.is_store_member(store_id) or (select private.has_permission('quotes.read')));
create policy rfqs_insert on public.rfqs for insert to authenticated
  with check (buyer_id = (select auth.uid()) and status = 'open');
create policy rfqs_update on public.rfqs for update to authenticated
  using (buyer_id = (select auth.uid()) or private.is_store_member(store_id))
  with check (buyer_id = (select auth.uid()) or private.is_store_member(store_id));

create policy quotes_read on public.quotes for select to authenticated using (
  (buyer_id = (select auth.uid()) and status <> 'draft') or private.is_store_member(store_id)
  or (select private.has_permission('quotes.read')));
create policy quotes_insert on public.quotes for insert to authenticated with check (private.is_store_member(store_id));
create policy quotes_update on public.quotes for update to authenticated
  using (private.is_store_member(store_id) and status in ('draft','sent','change_requested'))
  with check (private.is_store_member(store_id));

create policy quote_items_read on public.quote_items for select to authenticated using (
  exists (select 1 from public.quotes q where q.id = quote_id));
-- Lignes modifiables uniquement par le vendeur, tant que le devis est en brouillon ou en révision
create policy quote_items_insert on public.quote_items for insert to authenticated with check (
  exists (select 1 from public.quotes q where q.id = quote_id and private.is_store_member(q.store_id) and q.status in ('draft','change_requested')));
create policy quote_items_update on public.quote_items for update to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_id and private.is_store_member(q.store_id) and q.status in ('draft','change_requested')))
  with check (exists (select 1 from public.quotes q where q.id = quote_id and private.is_store_member(q.store_id) and q.status in ('draft','change_requested')));
create policy quote_items_delete on public.quote_items for delete to authenticated using (
  exists (select 1 from public.quotes q where q.id = quote_id and private.is_store_member(q.store_id) and q.status in ('draft','change_requested')));

-- ---------- Commandes, paiements, livraisons, litiges ----------
-- Les commandes naissent d'un devis accepté (respond_quote) ; les paiements ne sont écrits que par le serveur.
create policy orders_read on public.orders for select to authenticated using (
  buyer_id = (select auth.uid()) or private.is_store_member(store_id) or (select private.has_permission('orders.read')));
create policy orders_update on public.orders for update to authenticated
  using ((select private.has_permission('orders.manage'))) with check ((select private.has_permission('orders.manage')));
create policy order_items_read on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id));

create policy payments_read on public.payments for select to authenticated using (
  payer_id = (select auth.uid()) or (select private.has_permission('payments.read')));
create policy payouts_read on public.payouts for select to authenticated using (
  private.is_store_member(store_id) or (select private.has_permission('payments.read')));
create policy payouts_update on public.payouts for update to authenticated
  using ((select private.has_permission('payments.manage'))) with check ((select private.has_permission('payments.manage')));
create policy refunds_read on public.refunds for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.buyer_id = (select auth.uid()) or private.is_store_member(o.store_id)))
  or (select private.has_permission('payments.read')));
create policy refunds_insert on public.refunds for insert to authenticated with check (
  requested_by = (select auth.uid()) and status = 'requested'
  and exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = (select auth.uid())));
create policy refunds_update on public.refunds for update to authenticated
  using ((select private.has_permission('payments.manage'))) with check ((select private.has_permission('payments.manage')));

create policy shipments_read on public.shipments for select to authenticated using (private.can_view_order(order_id));
create policy shipments_insert on public.shipments for insert to authenticated with check (private.can_handle_delivery(order_id));
create policy shipments_update on public.shipments for update to authenticated
  using (private.can_handle_delivery(order_id)) with check (private.can_handle_delivery(order_id));
create policy shipment_events_read on public.shipment_events for select to authenticated using (
  exists (select 1 from public.shipments s where s.id = shipment_id));
create policy shipment_events_insert on public.shipment_events for insert to authenticated with check (
  created_by = (select auth.uid())
  and exists (select 1 from public.shipments s where s.id = shipment_id and private.can_handle_delivery(s.order_id)));

create policy disputes_read on public.disputes for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.buyer_id = (select auth.uid()) or private.is_store_member(o.store_id)))
  or (select private.has_permission('disputes.manage')));
create policy disputes_insert on public.disputes for insert to authenticated with check (
  opened_by = (select auth.uid()) and status = 'open'
  and exists (select 1 from public.orders o where o.id = order_id and (o.buyer_id = (select auth.uid()) or private.is_store_member(o.store_id))));
create policy disputes_update on public.disputes for update to authenticated
  using ((select private.has_permission('disputes.manage'))) with check ((select private.has_permission('disputes.manage')));

-- ---------- Avis, promotions, publicité ----------
create policy reviews_read_public on public.reviews for select to anon using (status = 'published');
create policy reviews_read on public.reviews for select to authenticated using (
  status = 'published' or buyer_id = (select auth.uid()) or (select private.has_permission('catalog.moderate')));
create policy reviews_insert on public.reviews for insert to authenticated with check (
  buyer_id = (select auth.uid())
  and exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = (select auth.uid())
                and o.store_id = reviews.store_id and o.status in ('delivered','completed')));
create policy reviews_update on public.reviews for update to authenticated
  using (buyer_id = (select auth.uid()) or (select private.has_permission('catalog.moderate')))
  with check (buyer_id = (select auth.uid()) or (select private.has_permission('catalog.moderate')));

create policy coupons_all on public.coupons for all to authenticated
  using ((store_id is not null and private.is_store_member(store_id)) or (select private.has_permission('marketing.manage')))
  with check ((store_id is not null and private.is_store_member(store_id)) or (select private.has_permission('marketing.manage')));
create policy ad_campaigns_all on public.ad_campaigns for all to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('marketing.manage')))
  with check (private.is_store_member(store_id) or (select private.has_permission('marketing.manage')));

-- ---------- Notifications, assistance, journal ----------
create policy notifications_read on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

create policy support_read on public.support_tickets for select to authenticated using (
  user_id = (select auth.uid()) or (select private.has_permission('support.manage')));
create policy support_insert on public.support_tickets for insert to authenticated with check (user_id = (select auth.uid()));
create policy support_update on public.support_tickets for update to authenticated
  using ((select private.has_permission('support.manage'))) with check ((select private.has_permission('support.manage')));

-- Journal d'audit : lecture réservée, aucune écriture possible depuis l'API (append-only)
create policy audit_read on public.audit_log for select to authenticated using ((select private.has_permission('audit.read')));
