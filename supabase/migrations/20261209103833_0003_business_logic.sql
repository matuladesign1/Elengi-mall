-- Elengi Mall · 0003 · Règles métier : comptes, boutiques, catalogue, devis → commande, messagerie, audit

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','user_private','stores','store_private','products','cart_items','quotes',
                           'orders','payments','shipments','disputes','support_tickets'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select p_user, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb) where p_user is not null;
$$;

-- ---------- Comptes : profil, rôle acheteur, super administrateur initial ----------
-- Le super administrateur est attribué seulement quand l'adresse e-mail listée ici est confirmée.
create table private.bootstrap_admins (email text primary key);

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_lang text := coalesce(new.raw_user_meta_data->>'lang', 'fr');
begin
  if v_lang not in ('fr','en','ln','sw') then v_lang := 'fr'; end if;
  insert into public.profiles (id, full_name, lang)
  values (new.id, nullif(left(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), 120), ''), v_lang)
  on conflict (id) do nothing;
  insert into public.user_private (user_id, email, phone) values (new.id, new.email, new.phone) on conflict (user_id) do nothing;
  insert into public.user_roles (user_id, role_key) values (new.id, 'buyer') on conflict do nothing;
  if new.email_confirmed_at is not null
     and exists (select 1 from private.bootstrap_admins b where lower(b.email) = lower(new.email)) then
    insert into public.user_roles (user_id, role_key) values (new.id, 'super_admin') on conflict do nothing;
  end if;
  return new;
end $$;

create or replace function private.handle_user_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.user_private set email = new.email, phone = coalesce(new.phone, phone) where user_id = new.id;
  if new.email_confirmed_at is not null and old.email_confirmed_at is null
     and exists (select 1 from private.bootstrap_admins b where lower(b.email) = lower(new.email)) then
    insert into public.user_roles (user_id, role_key) values (new.id, 'super_admin') on conflict do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_updated after update on auth.users
  for each row when (old.email is distinct from new.email or old.phone is distinct from new.phone
                     or old.email_confirmed_at is distinct from new.email_confirmed_at)
  execute function private.handle_user_update();

create or replace function private.stamp_role_grant() returns trigger
language plpgsql set search_path = '' as $$
begin new.granted_by := auth.uid(); new.granted_at := now(); return new; end $$;
create trigger user_roles_stamp before insert on public.user_roles for each row execute function private.stamp_role_grant();

-- ---------- Boutiques : le vendeur soumet, seule la vérification valide ----------
create or replace function private.guard_store() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    if new.status not in ('draft','pending') then new.status := 'draft'; end if;
    new.verified_at := null; new.verified_by := null; new.status_note := null;
    new.rating := 0; new.rating_count := 0; new.followers_count := 0; new.response_rate := null;
    return new;
  end if;
  if private.has_permission('sellers.verify') then
    if new.status = 'verified' and old.status is distinct from 'verified' then
      new.verified_at := now(); new.verified_by := auth.uid();
    end if;
    return new;
  end if;
  if new.status is distinct from old.status and not (old.status in ('draft','rejected') and new.status = 'pending') then
    raise exception 'Seule l''équipe ELENGI peut changer ce statut' using errcode = '42501';
  end if;
  new.owner_id := old.owner_id; new.verified_at := old.verified_at; new.verified_by := old.verified_by;
  new.status_note := case when new.status = old.status then old.status_note else null end;
  new.rating := old.rating; new.rating_count := old.rating_count;
  new.followers_count := old.followers_count; new.response_rate := old.response_rate;
  -- Un nom d'entreprise modifié doit être revérifié (protection contre l'usurpation)
  if old.status = 'verified' and new.name is distinct from old.name then new.status := 'in_review'; end if;
  return new;
end $$;
create trigger stores_guard before insert or update on public.stores for each row execute function private.guard_store();

create or replace function private.after_store_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.store_members (store_id, user_id, role) values (new.id, new.owner_id, 'owner') on conflict do nothing;
  insert into public.store_private (store_id) values (new.id) on conflict do nothing;
  insert into public.user_roles (user_id, role_key) values (new.owner_id, 'seller') on conflict do nothing;
  return new;
end $$;
create trigger stores_after_insert after insert on public.stores for each row execute function private.after_store_insert();

create or replace function private.stamp_kyc_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then new.reviewed_by := auth.uid(); new.reviewed_at := now(); end if;
  return new;
end $$;
create trigger kyc_review_stamp before update on public.kyc_documents for each row execute function private.stamp_kyc_review();

-- ---------- Produits : publication par la modération uniquement ----------
create or replace function private.guard_product() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or private.is_system() then return new; end if;
  if private.has_permission('catalog.moderate') then
    if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('published','rejected') then
      new.reviewed_by := auth.uid(); new.reviewed_at := now();
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft','pending_review') then new.status := 'draft'; end if;
    new.is_sponsored := false; new.sold_count := 0; new.rating := 0; new.rating_count := 0;
    new.reviewed_by := null; new.reviewed_at := null; new.status_note := null;
    return new;
  end if;
  if new.status is distinct from old.status and new.status not in ('draft','pending_review','archived') then
    raise exception 'Seule la modération peut publier ou refuser un produit' using errcode = '42501';
  end if;
  new.store_id := old.store_id; new.is_sponsored := old.is_sponsored; new.sold_count := old.sold_count;
  new.rating := old.rating; new.rating_count := old.rating_count;
  new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
  new.status_note := case when new.status = old.status then old.status_note else null end;
  -- Fiche publiée modifiée sur le fond : nouvelle vérification
  if old.status = 'published' and new.status = 'published'
     and (new.title, new.description, new.category_id, new.attributes)
         is distinct from (old.title, old.description, old.category_id, old.attributes) then
    new.status := 'pending_review';
  end if;
  return new;
end $$;
create trigger products_guard before insert or update on public.products for each row execute function private.guard_product();

create or replace function private.sync_price_range() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pid uuid := coalesce(new.product_id, old.product_id); v_prev text;
begin
  v_prev := private.enter_system();
  update public.products p set price_min = t.mn, price_max = t.mx
    from (select min(unit_price) mn, max(unit_price) mx from public.price_tiers where product_id = v_pid) t
   where p.id = v_pid;
  perform private.leave_system(v_prev);
  return null;
end $$;
create trigger price_tiers_sync after insert or update or delete on public.price_tiers
  for each row execute function private.sync_price_range();

-- ---------- Devis : totaux calculés par la base, envoi contrôlé ----------
create or replace function private.guard_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_sub numeric(14,2) := 0;
begin
  if tg_op = 'UPDATE' then
    select coalesce(sum(line_total), 0) into v_sub from public.quote_items where quote_id = new.id;
  end if;
  new.subtotal := v_sub;
  new.discount_amount := round(v_sub * new.discount_rate, 2);
  new.tax_amount := round((v_sub - new.discount_amount + new.shipping_fee) * new.tax_rate, 2);
  new.total := v_sub - new.discount_amount + new.shipping_fee + new.tax_amount;
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.sent_at := null; new.responded_at := null;
    if new.rfq_id is not null then
      select r.buyer_id, r.conversation_id into new.buyer_id, new.conversation_id
        from public.rfqs r where r.id = new.rfq_id and r.store_id = new.store_id;
      if not found then raise exception 'Demande de devis introuvable pour cette boutique' using errcode = '22023'; end if;
    end if;
    if new.conversation_id is null then
      select c.id into new.conversation_id from public.conversations c
       where c.buyer_id = new.buyer_id and c.store_id = new.store_id;
    end if;
    if new.conversation_id is null then
      raise exception 'Un devis répond à une demande ou à une conversation avec l''acheteur' using errcode = '22023';
    end if;
    return new;
  end if;
  new.number := old.number; new.store_id := old.store_id; new.buyer_id := old.buyer_id;
  new.rfq_id := old.rfq_id; new.conversation_id := old.conversation_id; new.responded_at := old.responded_at;
  if new.status is distinct from old.status then
    if new.status not in ('draft','sent','cancelled') then
      raise exception 'Seul l''acheteur peut accepter ou refuser un devis' using errcode = '42501';
    end if;
    if new.status = 'sent' then
      if v_sub <= 0 then raise exception 'Ajoutez au moins une ligne avant d''envoyer le devis' using errcode = '22023'; end if;
      new.sent_at := now();
      if new.valid_until <= now() then new.valid_until := now() + interval '7 days'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger quotes_guard before insert or update on public.quotes for each row execute function private.guard_quote();

create or replace function private.quote_items_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  v_prev := private.enter_system();
  update public.quotes set updated_at = now() where id = coalesce(new.quote_id, old.quote_id);
  perform private.leave_system(v_prev);
  return null;
end $$;
create trigger quote_items_changed after insert or update or delete on public.quote_items
  for each row execute function private.quote_items_changed();

create or replace function private.after_quote_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    insert into public.messages (conversation_id, sender_id, kind, body, quote_id)
    values (new.conversation_id, auth.uid(), 'quote', new.number, new.id);
    if new.rfq_id is not null then update public.rfqs set status = 'quoted' where id = new.rfq_id and status = 'open'; end if;
    perform private.notify(new.buyer_id, 'quote_received', 'Nouveau devis ' || new.number, null,
                           jsonb_build_object('quote_id', new.id, 'conversation_id', new.conversation_id));
  end if;
  return null;
end $$;
create trigger quotes_after_update after update on public.quotes for each row execute function private.after_quote_update();

-- ---------- Messagerie : filtrage anti-contournement, compteurs, blocages ----------
create or replace function private.screen_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations%rowtype;
  v_owner uuid;
  v_body text := coalesce(new.body, '');
  v_masked text;
  v_reasons text[] := '{}';
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  if not found then raise exception 'Conversation introuvable' using errcode = '22023'; end if;
  select owner_id into v_owner from public.stores where id = v_conv.store_id;
  if new.sender_id is not null and exists (
      select 1 from public.user_blocks b
       where b.blocked_id = new.sender_id
         and b.blocker_id = case when new.sender_id = v_conv.buyer_id then v_owner else v_conv.buyer_id end) then
    raise exception 'Ce contact ne reçoit plus vos messages' using errcode = '42501';
  end if;
  new.risk_flag := false; new.risk_reasons := '{}'; new.moderation_status := 'ok'; new.translations := '{}';
  if new.lang is null and new.sender_id is not null then
    select lang into new.lang from public.profiles where id = new.sender_id;
  end if;
  if new.kind <> 'system' and length(v_body) > 0 then
    v_masked := v_body;
    if v_body ~ '(\+|00)\s?\d([-\s.]?\d){7,13}' or v_body ~ '(^|[^0-9])0[-\s.]?[89]\d([-\s.]?\d){7}($|[^0-9])' then
      v_reasons := v_reasons || 'phone'::text;
      v_masked := regexp_replace(v_masked, '(\+|00)\s?\d([-\s.]?\d){7,13}', '[numéro masqué]', 'g');
      v_masked := regexp_replace(v_masked, '0[-\s.]?[89]\d([-\s.]?\d){7}', '[numéro masqué]', 'g');
    end if;
    if v_body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
      v_reasons := v_reasons || 'email'::text;
      v_masked := regexp_replace(v_masked, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[e-mail masqué]', 'g');
    end if;
    if v_body ~* '(whats\s?app|wa\.me|telegram|t\.me/|wechat|\msignal\M)' then
      v_reasons := v_reasons || 'external_app'::text;
    end if;
    if v_body ~* '(western\s?union|money\s?gram|hors\s+(de\s+)?(l.)?app|en\s+dehors\s+de|paie(ment|z|r)?\s+(en\s+)?direct|pay\s+direct|outside\s+(the\s+)?app|off.platform|\m(mon|ma)\s+(m-?pesa|airtel|orange\s?money|compte|num[eé]ro)|\mmy\s+(m-?pesa|number|account)|tinda\s+mbongo|tuma\s+pesa|nitumie\s+pesa|lipa\s+moja\s+kwa\s+moja)' then
      v_reasons := v_reasons || 'off_platform_payment'::text;
    end if;
    if cardinality(v_reasons) > 0 then
      new.risk_flag := true; new.risk_reasons := v_reasons;
      if v_masked <> v_body then
        -- Le texte original reste consultable par la modération, jamais par l'autre partie
        insert into public.audit_log (actor_id, action, entity, entity_id, data)
        values (new.sender_id, 'message.masked', 'messages', new.id::text,
                jsonb_build_object('conversation_id', new.conversation_id, 'original', v_body, 'reasons', v_reasons));
        new.body := v_masked;
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger messages_screen before insert on public.messages for each row execute function private.screen_message();

create or replace function private.after_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_buyer uuid;
begin
  select buyer_id into v_buyer from public.conversations where id = new.conversation_id;
  update public.conversations set
    last_message_at = new.created_at,
    last_message_kind = new.kind,
    last_message_preview = case when new.kind in ('text','quote','system','rfq') then left(new.body, 140) end,
    buyer_unread = buyer_unread + case when new.sender_id is distinct from v_buyer then 1 else 0 end,
    store_unread = store_unread + case when new.sender_id = v_buyer then 1 else 0 end,
    buyer_archived = false, store_archived = false
  where id = new.conversation_id;
  return null;
end $$;
create trigger messages_after_insert after insert on public.messages for each row execute function private.after_message();

-- ---------- Avis et abonnés : compteurs tenus par la base ----------
create or replace function private.refresh_ratings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_store uuid := coalesce(new.store_id, old.store_id); v_product uuid := coalesce(new.product_id, old.product_id); v_prev text;
begin
  v_prev := private.enter_system();
  update public.stores s set rating = coalesce(r.avg, 0), rating_count = r.n
    from (select round(avg(rating)::numeric, 2) avg, count(*) n from public.reviews where store_id = v_store and status = 'published') r
   where s.id = v_store;
  if v_product is not null then
    update public.products p set rating = coalesce(r.avg, 0), rating_count = r.n
      from (select round(avg(rating)::numeric, 2) avg, count(*) n from public.reviews where product_id = v_product and status = 'published') r
     where p.id = v_product;
  end if;
  perform private.leave_system(v_prev);
  return null;
end $$;
create trigger reviews_ratings after insert or update or delete on public.reviews for each row execute function private.refresh_ratings();

create or replace function private.refresh_followers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_store uuid := coalesce(new.store_id, old.store_id); v_prev text;
begin
  v_prev := private.enter_system();
  update public.stores set followers_count = (select count(*) from public.store_follows where store_id = v_store) where id = v_store;
  perform private.leave_system(v_prev);
  return null;
end $$;
create trigger store_follows_count after insert or delete on public.store_follows for each row execute function private.refresh_followers();

-- ---------- Journal d'audit ----------
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_new jsonb; v_old jsonb;
begin
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_new->>'id', v_old->>'id', v_new->>'key', v_old->>'key', v_new->>'user_id', v_old->>'user_id'),
          jsonb_strip_nulls(jsonb_build_object('old', v_old, 'new', v_new)));
  return null;
end $$;

do $$ declare r record; t text; begin
  for r in select * from (values ('stores','status'), ('products','status'), ('kyc_documents','status'), ('orders','status'),
      ('payments','status'), ('payouts','status'), ('refunds','status'), ('disputes','status'), ('messages','moderation_status')) v(tbl, col)
  loop
    execute format('create trigger %I after update on public.%I for each row when (old.%I is distinct from new.%I) execute function private.audit()',
                   r.tbl || '_audit_status', r.tbl, r.col, r.col);
  end loop;
  foreach t in array array['stores','orders','payments','refunds','disputes','exchange_rates'] loop
    execute format('create trigger %I after insert on public.%I for each row execute function private.audit()', t || '_audit_insert', t);
  end loop;
  foreach t in array array['user_roles','role_permissions','platform_settings','categories','currencies','countries'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()', t || '_audit', t);
  end loop;
end $$;

-- ---------- Fonctions appelées par les applications ----------
create or replace function public.start_conversation(p_store uuid, p_product uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores where id = p_store and status = 'verified') then
    raise exception 'Boutique indisponible' using errcode = '22023'; end if;
  if private.is_store_member(p_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
  insert into public.conversations (buyer_id, store_id, product_id) values (auth.uid(), p_store, p_product)
  on conflict (buyer_id, store_id) do update set product_id = coalesce(excluded.product_id, public.conversations.product_id)
  returning id into v_conv;
  return v_conv;
end $$;

create or replace function public.create_rfq(p_store uuid, p_product uuid, p_quantity int, p_destination text, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_rfq uuid; v_owner uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantité invalide' using errcode = '22023'; end if;
  if coalesce(trim(p_destination), '') = '' then raise exception 'Indiquez la ville de livraison' using errcode = '22023'; end if;
  select owner_id into v_owner from public.stores where id = p_store and status = 'verified';
  if not found then raise exception 'Boutique indisponible' using errcode = '22023'; end if;
  if private.is_store_member(p_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
  if p_product is not null and not exists (
      select 1 from public.products where id = p_product and store_id = p_store and status = 'published') then
    raise exception 'Produit indisponible' using errcode = '22023'; end if;
  insert into public.conversations (buyer_id, store_id, product_id) values (auth.uid(), p_store, p_product)
  on conflict (buyer_id, store_id) do update set product_id = coalesce(excluded.product_id, public.conversations.product_id)
  returning id into v_conv;
  insert into public.rfqs (buyer_id, store_id, product_id, conversation_id, quantity, destination, note)
  values (auth.uid(), p_store, p_product, v_conv, p_quantity, left(trim(p_destination), 200), left(p_note, 2000))
  returning id into v_rfq;
  insert into public.messages (conversation_id, sender_id, kind, body, rfq_id, product_id)
  values (v_conv, auth.uid(), 'rfq', left(p_note, 2000), v_rfq, p_product);
  perform private.notify(v_owner, 'rfq_received', 'Nouvelle demande de devis', null,
                         jsonb_build_object('rfq_id', v_rfq, 'conversation_id', v_conv));
  return v_rfq;
end $$;

create or replace function public.mark_conversation_read(p_conv uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.conversations set buyer_unread = 0 where id = p_conv and buyer_id = auth.uid() and buyer_unread > 0;
  update public.conversations set store_unread = 0 where id = p_conv and store_unread > 0 and private.is_store_member(store_id);
end $$;

-- Réponse de l'acheteur : accepter crée la commande (en attente de paiement), refuser, ou demander une révision
create or replace function public.respond_quote(p_quote uuid, p_action text, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.quotes%rowtype; v_order uuid; v_rate numeric; v_prev text; v_owner uuid;
begin
  select * into q from public.quotes where id = p_quote for update;
  if not found or q.buyer_id is distinct from auth.uid() then raise exception 'Devis introuvable' using errcode = '42501'; end if;
  if q.status <> 'sent' then raise exception 'Ce devis n''attend plus de réponse' using errcode = '22023'; end if;
  if q.valid_until < now() then raise exception 'Ce devis a expiré : demandez-en un nouveau au vendeur' using errcode = '22023'; end if;
  if p_action not in ('accept','decline','change') then raise exception 'Action inconnue' using errcode = '22023'; end if;
  select owner_id into v_owner from public.stores where id = q.store_id;
  v_prev := private.enter_system();
  if p_action = 'accept' then
    update public.quotes set status = 'accepted', responded_at = now() where id = q.id;
    select coalesce((value #>> '{}')::numeric, 0) into v_rate from public.platform_settings where key = 'commission_rate';
    v_rate := coalesce(v_rate, 0);
    insert into public.orders (buyer_id, store_id, quote_id, currency, subtotal, discount_amount, shipping_fee,
                               tax_amount, total, commission_rate, commission_amount)
    values (q.buyer_id, q.store_id, q.id, q.currency, q.subtotal, q.discount_amount, q.shipping_fee,
            q.tax_amount, q.total, v_rate, round(q.total * v_rate, 2))
    returning id into v_order;
    insert into public.order_items (order_id, product_id, description, quantity, unit_price)
      select v_order, product_id, description, quantity, unit_price from public.quote_items where quote_id = q.id;
    if q.rfq_id is not null then update public.rfqs set status = 'closed' where id = q.rfq_id; end if;
    perform private.notify(v_owner, 'quote_accepted', 'Devis ' || q.number || ' accepté', null,
                           jsonb_build_object('quote_id', q.id, 'order_id', v_order));
  else
    update public.quotes set status = case p_action when 'decline' then 'declined'::public.quote_status
                                                    else 'change_requested'::public.quote_status end,
           responded_at = now() where id = q.id;
    perform private.notify(v_owner, 'quote_' || p_action, 'Réponse au devis ' || q.number, left(p_note, 500),
                           jsonb_build_object('quote_id', q.id));
  end if;
  insert into public.messages (conversation_id, sender_id, kind, body, quote_id)
  values (q.conversation_id, auth.uid(), 'system', p_action || coalesce(E'\n' || left(p_note, 500), ''), q.id);
  perform private.leave_system(v_prev);
  return v_order;
end $$;

-- Suivi de commande : chaque partie ne peut faire que les transitions qui la concernent.
-- « Payée » n'est jamais posée ici : seul un paiement confirmé (prestataire ou virement vérifié) la déclenche.
create or replace function public.update_order_status(p_order uuid, p_status public.order_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v_seller boolean; v_buyer boolean; v_staff boolean; v_owner uuid;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Commande introuvable' using errcode = '22023'; end if;
  v_seller := private.is_store_member(o.store_id);
  v_buyer := o.buyer_id = auth.uid();
  v_staff := private.has_permission('orders.manage');
  if not ((v_seller and ((o.status = 'paid' and p_status = 'preparing') or (o.status = 'preparing' and p_status = 'shipped')
                         or (o.status = 'pending_payment' and p_status = 'cancelled')))
       or (v_buyer and ((o.status = 'shipped' and p_status = 'delivered') or (o.status = 'pending_payment' and p_status = 'cancelled')))
       or (v_staff and p_status not in ('paid','refunded','pending_payment'))) then
    raise exception 'Changement de statut non autorisé' using errcode = '42501';
  end if;
  update public.orders set status = p_status,
         shipped_at = case when p_status = 'shipped' then now() else shipped_at end,
         delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
         completed_at = case when p_status = 'completed' then now() else completed_at end
   where id = o.id;
  select owner_id into v_owner from public.stores where id = o.store_id;
  perform private.notify(case when v_buyer then v_owner else o.buyer_id end, 'order_status',
                         'Commande ' || o.number, p_note, jsonb_build_object('order_id', o.id, 'status', p_status));
end $$;

-- Virement bancaire constaté par la finance : montant exact, référence obligatoire, tout est journalisé
create or replace function public.confirm_bank_transfer(p_order uuid, p_reference text, p_amount numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v_pay uuid;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'pending_payment' then raise exception 'Cette commande n''attend pas de paiement' using errcode = '22023'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Référence du virement requise' using errcode = '22023'; end if;
  if p_amount is distinct from o.total then
    raise exception 'Le montant reçu (%) doit être égal au total de la commande (%)', p_amount, o.total using errcode = '22023';
  end if;
  insert into public.payments (order_id, payer_id, method, provider, amount, currency, status, provider_ref, confirmed_at)
  values (o.id, o.buyer_id, 'bank_transfer', 'manual', o.total, o.currency, 'confirmed', 'virement:' || trim(p_reference), now())
  returning id into v_pay;
  update public.orders set status = 'paid', paid_at = now() where id = o.id;
  insert into public.payouts (store_id, order_id, amount, currency, status)
  values (o.store_id, o.id, o.total - o.commission_amount, o.currency, 'held') on conflict (order_id) do nothing;
  perform private.notify(o.buyer_id, 'payment_confirmed', 'Paiement reçu pour ' || o.number, null, jsonb_build_object('order_id', o.id));
  perform private.notify((select owner_id from public.stores where id = o.store_id), 'order_paid',
                         'Commande ' || o.number || ' payée', null, jsonb_build_object('order_id', o.id));
  return v_pay;
end $$;

create or replace function public.search_products(p_query text default null, p_category uuid default null,
  p_max_price numeric default null, p_city text default null, p_limit int default 30, p_offset int default 0)
returns setof public.products language sql stable security invoker set search_path = '' as $$
  select p.* from public.products p
  join public.stores s on s.id = p.store_id
  where p.status = 'published' and s.status = 'verified'
    and (p_category is null or p.category_id = p_category
         or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
    and (p_max_price is null or p.price_min <= p_max_price)
    and (p_city is null or s.city ilike p_city)
    and (coalesce(trim(p_query), '') = ''
         or p.search @@ websearch_to_tsquery('simple', p_query)
         or p.title operator(extensions.%) p_query
         or p.title ilike '%' || p_query || '%')
  order by p.is_sponsored desc,
    case when coalesce(trim(p_query), '') = '' then 0
         else ts_rank(p.search, websearch_to_tsquery('simple', p_query)) + extensions.similarity(p.title, p_query) end desc,
    p.sold_count desc, p.created_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

create or replace view public.latest_exchange_rates with (security_invoker = true) as
  select distinct on (base, quote) base, quote, rate, source, fetched_at
  from public.exchange_rates order by base, quote, fetched_at desc;

-- ---------- Console d'administration ----------
create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('dashboard.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'stores', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.stores group by status) s),
    'products', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.products group by status) s),
    'orders', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.orders group by status) s),
    'gmv', (select coalesce(jsonb_object_agg(currency, amount), '{}') from (select currency, sum(total) amount from public.orders
              where status in ('paid','preparing','shipped','delivered','completed') group by currency) s),
    'quotes_30d', (select count(*) from public.quotes where created_at > now() - interval '30 days'),
    'rfqs_open', (select count(*) from public.rfqs where status = 'open'),
    'disputes_open', (select count(*) from public.disputes where status in ('open','under_review')),
    'kyc_pending', (select count(*) from public.kyc_documents where status = 'pending'),
    'flagged_7d', (select count(*) from public.messages where risk_flag and created_at > now() - interval '7 days'),
    'reports_open', (select count(*) from public.message_reports where status = 'open'));
end $$;

create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, full_name text, status text, created_at timestamptz, last_sign_in_at timestamptz, roles text[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission('users.read') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return query
    select u.id, u.email::text, p.full_name, p.status, u.created_at, u.last_sign_in_at,
           coalesce(array_agg(ur.role_key order by ur.role_key) filter (where ur.role_key is not null), '{}')
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.user_roles ur on ur.user_id = u.id
    where coalesce(trim(p_search), '') = '' or u.email ilike '%' || trim(p_search) || '%' or p.full_name ilike '%' || trim(p_search) || '%'
    group by u.id, u.email, p.full_name, p.status, u.created_at, u.last_sign_in_at
    order by u.created_at desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('users.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_status not in ('active','suspended') then raise exception 'Statut invalide' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'Vous ne pouvez pas changer votre propre statut' using errcode = '22023'; end if;
  if exists (select 1 from public.user_roles where user_id = p_user and role_key = 'super_admin')
     and not private.has_role('super_admin') then
    raise exception 'Seul un super administrateur peut suspendre ce compte' using errcode = '42501';
  end if;
  update public.profiles set status = p_status where id = p_user;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'user.' || p_status, 'profiles', p_user::text, jsonb_build_object('reason', p_reason));
end $$;

-- ---------- Droits d'exécution ----------
revoke execute on function public.start_conversation(uuid, uuid), public.create_rfq(uuid, uuid, int, text, text),
  public.mark_conversation_read(uuid), public.respond_quote(uuid, text, text),
  public.update_order_status(uuid, public.order_status, text), public.confirm_bank_transfer(uuid, text, numeric),
  public.admin_dashboard_stats(), public.admin_list_users(text, int, int), public.admin_set_user_status(uuid, text, text)
  from public, anon;
grant execute on function public.start_conversation(uuid, uuid), public.create_rfq(uuid, uuid, int, text, text),
  public.mark_conversation_read(uuid), public.respond_quote(uuid, text, text),
  public.update_order_status(uuid, public.order_status, text), public.confirm_bank_transfer(uuid, text, numeric),
  public.admin_dashboard_stats(), public.admin_list_users(text, int, int), public.admin_set_user_status(uuid, text, text)
  to authenticated;
grant execute on function public.search_products(text, uuid, numeric, text, int, int) to anon, authenticated;
grant select on public.latest_exchange_rates to anon, authenticated;
