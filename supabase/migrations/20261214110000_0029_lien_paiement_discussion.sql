-- Lien de paiement envoyé dans la discussion, sous forme de carte « Commande » (comme une commande préparée par le
-- fournisseur) : le client voit l'état, le total, le délai d'expédition convenu et son adresse, puis « Effectuer le
-- paiement » ouvre les détails de la commande et « Payer maintenant » le choix du moyen de paiement.
-- Ajouts : client désigné, délai d'expédition après paiement, mode de livraison, envoi dans une discussion,
-- lecture du lien par les deux participants de la discussion (jamais les prix du vendeur ni la commission pour le client).

alter type public.message_kind add value if not exists 'payment_link';

alter table public.payment_links
  add column buyer_id uuid references auth.users(id),                         -- client désigné (sinon : toute personne ayant le lien)
  add column conversation_id uuid references public.conversations(id),        -- discussion où le lien a été envoyé
  add column ship_days int check (ship_days between 0 and 120),               -- expédition N jours après le paiement
  add column shipping_method text check (char_length(shipping_method) <= 60); -- ex. « Livreur du vendeur », « Express »
alter table public.messages add column payment_link_id uuid references public.payment_links(id) on delete set null;
create index messages_payment_link_idx on public.messages (payment_link_id) where payment_link_id is not null;

-- Création : mêmes règles que 0028, avec délai d'expédition, mode de livraison et discussion facultative
-- (si p_conversation est donnée, le lien est réservé au client de cette discussion et y est envoyé tout de suite).
drop function if exists public.payment_link_create(uuid, jsonb, numeric, boolean, uuid[], text, int, text);
create or replace function public.payment_link_create(p_store uuid, p_items jsonb, p_delivery_fee numeric default null,
  p_pickup boolean default true, p_offices uuid[] default '{}', p_note text default null, p_days int default 7,
  p_currency text default null, p_ship_days int default null, p_shipping_method text default null, p_conversation uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); s public.stores; v_link uuid; v_token text; v_cur text; x jsonb; p public.products;
  v_qty int; v_seller numeric; v_buyer numeric; v_desc text; v_sub numeric := 0; v_ssub numeric := 0; v_i int := 0;
  v_offices uuid[]; v_msg uuid;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not private.is_store_member(p_store) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store;
  if s.status <> 'verified' then raise exception 'Votre boutique doit être vérifiée pour créer un lien de paiement' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Ajoutez au moins un article' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception '50 articles au plus par lien' using errcode = '22023'; end if;
  if p_delivery_fee is not null and p_delivery_fee < 0 then raise exception 'Frais de livraison invalides' using errcode = '22023'; end if;
  if not coalesce(p_pickup, false) and p_delivery_fee is null then
    raise exception 'Proposez le retrait à un bureau, la livraison, ou les deux' using errcode = '22023';
  end if;
  if coalesce(p_days, 0) not between 1 and 60 then raise exception 'Durée de validité : de 1 à 60 jours' using errcode = '22023'; end if;
  if p_ship_days is not null and p_ship_days not between 0 and 120 then
    raise exception 'Délai d''expédition : de 0 à 120 jours' using errcode = '22023';
  end if;
  if p_conversation is not null and not exists (select 1 from public.conversations where id = p_conversation and store_id = p_store) then
    raise exception 'Discussion introuvable pour cette boutique' using errcode = '22023';
  end if;
  v_offices := coalesce(p_offices, '{}');
  if exists (select 1 from unnest(v_offices) o where not exists
             (select 1 from public.store_offices f where f.id = o and f.store_id = p_store and f.is_active)) then
    raise exception 'Bureau inconnu ou fermé' using errcode = '22023';
  end if;
  if coalesce(p_pickup, false) and not exists (select 1 from public.store_offices f where f.store_id = p_store and f.is_active
       and (cardinality(v_offices) = 0 or f.id = any (v_offices))) then
    raise exception 'Ajoutez d''abord l''adresse d''un bureau pour proposer le retrait' using errcode = '22023';
  end if;
  v_cur := upper(nullif(btrim(p_currency), ''));
  for x in select * from jsonb_array_elements(p_items) loop
    if private.try_uuid(x ->> 'product_id') is not null then
      select currency into v_cur from public.products where id = private.try_uuid(x ->> 'product_id') and store_id = p_store
        and (v_cur is null or currency = v_cur);
      if not found then raise exception 'Produit inconnu, d''une autre boutique ou dans une autre devise' using errcode = '22023'; end if;
    end if;
  end loop;
  v_cur := coalesce(v_cur, 'USD');
  if not exists (select 1 from public.currencies where code = v_cur) then raise exception 'Devise inconnue' using errcode = '22023'; end if;

  insert into public.payment_links (store_id, created_by, currency, note, delivery_fee, pickup, office_ids, subtotal, seller_subtotal,
                                    expires_at, ship_days, shipping_method)
  values (p_store, v_uid, v_cur, nullif(left(btrim(p_note), 500), ''),
          case when p_delivery_fee is null then null else private.money_round(p_delivery_fee, v_cur) end,
          coalesce(p_pickup, false), v_offices, 1, 1, now() + make_interval(days => p_days),
          p_ship_days, nullif(left(btrim(p_shipping_method), 60), ''))
  returning id, token into v_link, v_token;

  for x in select * from jsonb_array_elements(p_items) loop
    v_i := v_i + 1; p := null;
    v_qty := case when (x ->> 'quantity') ~ '^[0-9]{1,7}$' then (x ->> 'quantity')::int else 0 end;
    if v_qty < 1 then raise exception 'Quantité invalide (article %)', v_i using errcode = '22023'; end if;
    if private.try_uuid(x ->> 'product_id') is not null then
      select * into p from public.products where id = private.try_uuid(x ->> 'product_id');
      if p.status <> 'published' then raise exception '« % » n''est pas en ligne', p.title using errcode = '22023'; end if;
    end if;
    v_seller := case when (x ->> 'price') ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then (x ->> 'price')::numeric end;
    if v_seller is null and p.id is not null then
      select coalesce(t.seller_unit_price, t.unit_price) into v_seller from public.price_tiers t
       where t.product_id = p.id and t.min_qty <= v_qty order by t.min_qty desc limit 1;
      if v_seller is null then
        select coalesce(t.seller_unit_price, t.unit_price) into v_seller from public.price_tiers t
         where t.product_id = p.id order by t.min_qty limit 1;
      end if;
    end if;
    if v_seller is null or v_seller <= 0 then raise exception 'Prix manquant (article %)', v_i using errcode = '22023'; end if;
    v_seller := private.money_round(v_seller, v_cur);
    v_desc := left(coalesce(nullif(btrim(x ->> 'description'), ''), p.title, ''), 300);
    if v_desc = '' then raise exception 'Décrivez l''article %', v_i using errcode = '22023'; end if;
    v_buyer := private.buyer_price(v_seller, p_store, p.id, v_cur);
    insert into public.payment_link_items (link_id, product_id, description, quantity, seller_unit_price, unit_price, sort)
    values (v_link, p.id, v_desc, v_qty, v_seller, v_buyer, v_i);
    v_sub := v_sub + round(v_qty * v_buyer, 2); v_ssub := v_ssub + round(v_qty * v_seller, 2);
  end loop;
  update public.payment_links set subtotal = v_sub, seller_subtotal = v_ssub where id = v_link;
  if p_conversation is not null then v_msg := public.payment_link_send(v_link, p_conversation); end if;
  return jsonb_build_object('id', v_link, 'token', v_token, 'subtotal', v_sub, 'seller_subtotal', v_ssub, 'currency', v_cur, 'message_id', v_msg);
end $$;

-- Envoi d'un lien actif dans une discussion de la boutique : le lien est alors réservé au client de cette discussion
create or replace function public.payment_link_send(p_link uuid, p_conversation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links; c public.conversations; v_msg uuid;
begin
  select * into l from public.payment_links where id = p_link for update;
  if not found or not private.is_store_member(l.store_id) then raise exception 'Lien introuvable' using errcode = '42501'; end if;
  if l.status <> 'active' or l.expires_at <= now() then raise exception 'Ce lien n''est plus actif' using errcode = '22023'; end if;
  select * into c from public.conversations where id = p_conversation;
  if not found or c.store_id <> l.store_id then raise exception 'Discussion introuvable pour cette boutique' using errcode = '22023'; end if;
  if l.buyer_id is not null and l.buyer_id <> c.buyer_id then
    raise exception 'Ce lien est déjà réservé à un autre client' using errcode = '22023';
  end if;
  if exists (select 1 from public.orders where payment_link_id = l.id and buyer_id <> c.buyer_id and status <> 'cancelled') then
    raise exception 'Un autre client a déjà ouvert une commande avec ce lien' using errcode = '22023';
  end if;
  update public.payment_links set buyer_id = c.buyer_id, conversation_id = c.id, updated_at = now() where id = l.id;
  insert into public.messages (conversation_id, sender_id, kind, body, payment_link_id)
  values (c.id, auth.uid(), 'payment_link', 'Commande · ' || to_char(l.subtotal, 'FM999G999G990D00') || ' ' || l.currency, l.id)
  returning id into v_msg;
  return v_msg;
end $$;

-- Aperçu de la discussion : la carte « Commande » a un texte lisible dans la liste des discussions
create or replace function private.after_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_buyer uuid;
begin
  select buyer_id into v_buyer from public.conversations where id = new.conversation_id;
  update public.conversations set
    last_message_at = new.created_at,
    last_message_kind = new.kind,
    last_message_preview = case when new.kind::text in ('text','quote','system','rfq','payment_link') then left(new.body, 140) end,
    buyer_unread = buyer_unread + case when new.sender_id is distinct from v_buyer then 1 else 0 end,
    store_unread = store_unread + case when new.sender_id = v_buyer then 1 else 0 end,
    buyer_archived = false, store_archived = false
  where id = new.conversation_id;
  return null;
end $$;

-- Lecture commune : par jeton (page web) ou par identifiant (carte de la discussion, pour ses deux participants)
create or replace function private.payment_link_json(l public.payment_links) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.stores; v_mine uuid; v_state text; v_seller boolean;
begin
  select * into s from public.stores where id = l.store_id;
  v_state := case when l.status = 'active' and l.expires_at <= now() then 'expired' else l.status end;
  v_seller := private.is_store_member(l.store_id);
  if auth.uid() is not null and not v_seller then
    select id into v_mine from public.orders where payment_link_id = l.id and buyer_id = auth.uid()
     order by (status = 'pending_payment') desc, created_at desc limit 1;
  elsif v_seller then
    select id into v_mine from public.orders where payment_link_id = l.id
     order by (status = 'paid') desc, (status = 'pending_payment') desc, created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'id', l.id, 'token', l.token, 'reference', upper(left(l.token, 8)), 'status', v_state, 'created_at', l.created_at,
    'expires_at', l.expires_at, 'currency', l.currency, 'note', l.note, 'ship_days', l.ship_days, 'shipping_method', l.shipping_method,
    'reserved', l.buyer_id is not null, 'for_me', l.buyer_id is null or l.buyer_id = auth.uid(), 'is_seller', v_seller,
    'conversation_id', case when v_seller or l.buyer_id = auth.uid() then l.conversation_id end,
    'store', jsonb_build_object('id', s.id, 'name', s.name, 'logo_path', s.logo_path, 'city', s.city, 'country_code', s.country_code),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('description', i.description, 'quantity', i.quantity,
                'unit_price', i.unit_price, 'line_total', round(i.quantity * i.unit_price, 2), 'product_id', i.product_id,
                'image', (select m.path from public.product_media m where m.product_id = i.product_id order by m.sort limit 1)) order by i.sort), '[]')
              from public.payment_link_items i where i.link_id = l.id),
    'subtotal', l.subtotal,
    'delivery', case when l.delivery_fee is null then null else jsonb_build_object('fee', l.delivery_fee) end,
    'pickup', l.pickup,
    'offices', case when not l.pickup then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'city', f.city, 'commune', f.commune,
               'street', f.street, 'details', f.details, 'phone', f.phone, 'hours', f.hours) order by f.name), '[]')
        from public.store_offices f where f.store_id = l.store_id and f.is_active
         and (cardinality(l.office_ids) = 0 or f.id = any (l.office_ids))) end,
    'my_order', case when v_mine is null then null else (
      select jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total, 'currency', o.currency,
                                'subtotal', o.subtotal, 'shipping_fee', o.shipping_fee, 'rounding', o.rounding_amount,
                                'pickup_office', o.pickup_office, 'created_at', o.created_at, 'paid_at', o.paid_at,
                                'shipping_address', case when v_seller or o.buyer_id = auth.uid() then o.shipping_address end)
        from public.orders o where o.id = v_mine) end,
    'bank_transfer', (select value from public.platform_settings where key = 'bank_transfer_details'));
end $$;

create or replace function public.payment_link_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.payment_links;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into l from public.payment_links where token = p_token;
  if not found then return null; end if;
  return private.payment_link_json(l);
end $$;

create or replace function public.payment_link_card(p_link uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.payment_links;
begin
  select * into l from public.payment_links where id = p_link;
  if not found then return null; end if;
  if not (private.is_store_member(l.store_id) or l.buyer_id = auth.uid()
          or exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
                      where m.payment_link_id = l.id and c.buyer_id = auth.uid())) then
    return null;
  end if;
  return private.payment_link_json(l);
end $$;

-- Acceptation : un lien réservé ne peut être utilisé que par son client
create or replace function private.payment_link_reserved_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_buyer uuid;
begin
  if new.payment_link_id is null then return new; end if;
  select buyer_id into v_buyer from public.payment_links where id = new.payment_link_id;
  if v_buyer is not null and v_buyer <> new.buyer_id then
    raise exception 'Ce lien de paiement est destiné à un autre client' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger orders_payment_link_reserved before insert on public.orders
  for each row execute function private.payment_link_reserved_guard();

revoke execute on function public.payment_link_create(uuid, jsonb, numeric, boolean, uuid[], text, int, text, int, text, uuid) from public, anon;
revoke execute on function public.payment_link_send(uuid, uuid) from public, anon;
revoke execute on function public.payment_link_card(uuid) from public, anon;
revoke execute on function public.payment_link_view(text) from public;
grant execute on function public.payment_link_create(uuid, jsonb, numeric, boolean, uuid[], text, int, text, int, text, uuid) to authenticated;
grant execute on function public.payment_link_send(uuid, uuid) to authenticated;
grant execute on function public.payment_link_card(uuid) to authenticated;
grant execute on function public.payment_link_view(text) to anon, authenticated;
revoke execute on function private.payment_link_json(public.payment_links) from public, anon, authenticated;
