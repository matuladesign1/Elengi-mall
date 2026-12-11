-- Elengi Mall · 0019 · Notifications push dans la barre du téléphone
-- Chaque notification du compte, chaque nouveau message, chaque appel entrant, chaque commande à payer,
-- chaque nouvelle connexion et chaque nouveau produit qui répond à une recherche récente part vers les
-- téléphones de la personne (Firebase Cloud Messaging), par la fonction serveur « push ».
-- La base ne bloque jamais une opération métier si l'envoi échoue.

-- ---------- Extensions : appels HTTP sortants et tâches planifiées ----------
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;

-- ---------- Appareils inscrits ----------
alter table public.push_tokens
  add column if not exists device_name text check (char_length(device_name) <= 80),
  add column if not exists updated_at timestamptz not null default now();
create index if not exists push_tokens_token_idx on public.push_tokens (token);

-- Inscrit ce téléphone pour la personne connectée ; un téléphone n'appartient qu'à un seul compte à la fois.
create or replace function public.register_push_device(p_token text, p_platform text, p_device text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if char_length(coalesce(p_token, '')) not between 20 and 4096 or p_platform not in ('android','ios') then
    raise exception 'Appareil non valide' using errcode = '22023';
  end if;
  delete from public.push_tokens where token = p_token and user_id <> v_uid;
  insert into public.push_tokens (user_id, token, platform, device_name, updated_at)
  values (v_uid, p_token, p_platform, left(nullif(btrim(p_device), ''), 80), now())
  on conflict (user_id, token) do update set platform = excluded.platform, device_name = excluded.device_name, updated_at = now();
  -- 10 appareils au plus par compte : les plus anciens sortent
  delete from public.push_tokens t where t.user_id = v_uid and t.token in (
    select x.token from public.push_tokens x where x.user_id = v_uid order by x.updated_at desc offset 10);
end $$;
create or replace function public.unregister_push_device(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;
revoke execute on function public.register_push_device(text, text, text) from public, anon;
revoke execute on function public.unregister_push_device(text) from public, anon;
grant execute on function public.register_push_device(text, text, text) to authenticated;
grant execute on function public.unregister_push_device(text) to authenticated;

-- ---------- Groupes et préférences ----------
-- Nouveaux groupes : messages (messages et appels), recherches, sécurité (toujours envoyée)
create or replace function private.notify_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind like 'order%' or p_kind like 'shipment%' or p_kind like 'dispute%' or p_kind like 'refund%' or p_kind like 'payment%' then 'orders'
    when p_kind like 'quote%' or p_kind like 'rfq%' then 'quotes'
    when p_kind like 'review%' then 'reviews'
    when p_kind like 'support%' then 'support'
    when p_kind like 'message%' or p_kind like 'call%' then 'messages'
    when p_kind like 'search%' then 'search'
    when p_kind like 'security%' then 'security'
    else 'other' end;
$$;

-- Toujours envoyées : paiements, sommes à payer, sécurité du compte, appels entrants
create or replace function private.notify_always(p_kind text) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('payment_confirmed','order_paid','order_payment_due','payment_reminder','call_incoming') or p_kind like 'security%';
$$;

create or replace function private.wants_notification(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and (private.notify_always(p_kind)
    or coalesce((select case when jsonb_typeof(up.notification_prefs -> private.notify_group(p_kind)) = 'boolean'
                             then (up.notification_prefs ->> private.notify_group(p_kind))::boolean end
                   from public.user_private up where up.user_id = p_user), true));
$$;

create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select p_user, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
   where private.wants_notification(p_user, p_kind);
$$;

-- Texte dans la langue de la personne (français par défaut)
create or replace function private.txt(p_user uuid, p_fr text, p_en text, p_ln text, p_sw text) returns text
language sql stable security definer set search_path = '' as $$
  select case coalesce((select p.lang from public.profiles p where p.id = p_user), 'fr')
    when 'en' then p_en when 'ln' then p_ln when 'sw' then p_sw else p_fr end;
$$;

-- ---------- File d'envoi vers les téléphones ----------
create table if not exists private.push_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null, title text not null, body text, data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), claimed_at timestamptz, sent_at timestamptz,
  devices int, error text);
create index if not exists push_outbox_created_idx on private.push_outbox (created_at desc);
create index if not exists push_outbox_user_idx on private.push_outbox (user_id);

-- Adresse de la fonction serveur qui parle à Firebase
create or replace function private.push_endpoint() returns text
language sql immutable set search_path = '' as $$
  select 'https://xcnbfywbzoxzcohapwnq.supabase.co/functions/v1/push';
$$;

create or replace function private.queue_push(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user is null or p_title is null
     or not exists (select 1 from public.push_tokens t where t.user_id = p_user and t.platform in ('android','ios')) then
    return;
  end if;
  insert into private.push_outbox (user_id, kind, title, body, data)
  values (p_user, p_kind, left(p_title, 120), left(p_body, 400), coalesce(p_data, '{}'::jsonb))
  returning id into v_id;
  -- L'appel part quand la transaction est validée (pg_net)
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 8000)'
    using private.push_endpoint(), jsonb_build_object('id', v_id), '{"Content-Type":"application/json"}'::jsonb;
exception when others then
  raise warning 'Notification push non envoyée : %', sqlerrm;
end $$;

-- Toute notification du compte part aussi vers le téléphone
create or replace function private.push_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_push(new.user_id, new.kind, new.title, new.body,
    coalesce(new.data, '{}'::jsonb) || jsonb_build_object('notification_id', new.id));
  return null;
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function private.push_notification();

-- ---------- Nouveaux messages : vers l'autre partie de la conversation ----------
create or replace function private.push_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c record; v_user uuid; v_title text; v_body text; v_buyer_name text;
begin
  if new.kind in ('system','call') or coalesce(new.moderation_status, 'ok') = 'hidden' then return null; end if;
  select cv.id, cv.buyer_id, cv.store_id, s.name as store_name, s.owner_id
    into c from public.conversations cv join public.stores s on s.id = cv.store_id where cv.id = new.conversation_id;
  if not found then return null; end if;
  select coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.company_name), '')) into v_buyer_name
    from public.profiles p where p.id = c.buyer_id;

  for v_user in
    select distinct u from (
      select c.buyer_id as u where new.sender_id is distinct from c.buyer_id
      union all select c.owner_id where new.sender_id = c.buyer_id
      union all select m.user_id from public.store_members m where m.store_id = c.store_id and new.sender_id = c.buyer_id
    ) r where u is not null and u is distinct from new.sender_id
  loop
    continue when not private.wants_notification(v_user, 'message_new');
    continue when new.sender_id is not null and exists
      (select 1 from public.user_blocks b where b.blocker_id = v_user and b.blocked_id = new.sender_id);
    v_title := case when v_user = c.buyer_id then c.store_name
                    else coalesce(v_buyer_name, private.txt(v_user, 'Nouveau message', 'New message', 'Nsango ya sika', 'Ujumbe mpya')) end;
    v_body := case new.kind
      when 'voice' then private.txt(v_user, '🎤 Message vocal', '🎤 Voice message', '🎤 Nsango ya mongongo', '🎤 Ujumbe wa sauti')
      when 'image' then private.txt(v_user, '📷 Photo', '📷 Photo', '📷 Foto', '📷 Picha')
      when 'document' then private.txt(v_user, '📄 Document', '📄 Document', '📄 Mokanda', '📄 Hati')
      when 'product' then private.txt(v_user, '🛍️ Produit partagé', '🛍️ Shared product', '🛍️ Eloko etindami', '🛍️ Bidhaa imeshirikiwa')
      when 'quote' then '📑 ' || coalesce(left(new.body, 140), private.txt(v_user, 'Devis', 'Quote', 'Devis', 'Nukuu'))
      when 'rfq' then '📝 ' || coalesce(left(new.body, 140), private.txt(v_user, 'Demande de devis', 'Quote request', 'Bosengi ntalo', 'Ombi la bei'))
      else left(coalesce(new.translations ->> (select p.lang from public.profiles p where p.id = v_user), new.body, ''), 200) end;
    perform private.queue_push(v_user, 'message_new', v_title, v_body,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id, 'url', '/chat/' || new.conversation_id));
  end loop;
  return null;
end $$;
drop trigger if exists messages_push on public.messages;
create trigger messages_push after insert on public.messages
  for each row execute function private.push_message();

-- ---------- Appels entrants ----------
create or replace function private.push_call() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; v_user uuid; v_caller text;
begin
  if new.status <> 'ringing' then return null; end if;
  select cv.buyer_id, cv.store_id, s.name as store_name, s.owner_id
    into c from public.conversations cv join public.stores s on s.id = cv.store_id where cv.id = new.conversation_id;
  if not found then return null; end if;
  v_caller := case when new.caller_id = c.buyer_id
    then (select coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.company_name), '')) from public.profiles p where p.id = c.buyer_id)
    else c.store_name end;
  for v_user in
    select distinct u from (
      select c.buyer_id as u where new.caller_id is distinct from c.buyer_id
      union all select c.owner_id where new.caller_id = c.buyer_id
      union all select m.user_id from public.store_members m where m.store_id = c.store_id and new.caller_id = c.buyer_id
    ) r where u is not null and u is distinct from new.caller_id
  loop
    continue when exists (select 1 from public.user_blocks b where b.blocker_id = v_user and b.blocked_id = new.caller_id);
    perform private.queue_push(v_user, 'call_incoming',
      case when new.kind = 'video'
        then private.txt(v_user, 'Appel vidéo entrant', 'Incoming video call', 'Libiangi ya video', 'Simu ya video inaingia')
        else private.txt(v_user, 'Appel vocal entrant', 'Incoming voice call', 'Libiangi ya mongongo', 'Simu ya sauti inaingia') end,
      coalesce(v_caller, 'Elengi Mall'),
      jsonb_build_object('call_id', new.id, 'conversation_id', new.conversation_id,
                         'url', '/call/' || new.id || '?incoming=1&kind=' || new.kind));
  end loop;
  return null;
end $$;
drop trigger if exists calls_push on public.calls;
create trigger calls_push after insert on public.calls
  for each row execute function private.push_call();

-- ---------- Commandes à payer ----------
create or replace function private.notify_payment_due() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'pending_payment' then
    perform private.notify(new.buyer_id, 'order_payment_due',
      private.txt(new.buyer_id, 'Commande ' || new.number || ' à payer', 'Order ' || new.number || ' to pay',
                  'Komandi ' || new.number || ' ya kofuta', 'Agizo ' || new.number || ' la kulipa'),
      private.txt(new.buyer_id,
        'Total : ' || to_char(new.total, 'FM999G999G990D00') || ' ' || new.currency || '. Payez pour que le vendeur prépare votre commande.',
        'Total: ' || to_char(new.total, 'FM999G999G990D00') || ' ' || new.currency || '. Pay so the seller can prepare your order.',
        'Mobimba : ' || to_char(new.total, 'FM999G999G990D00') || ' ' || new.currency || '. Futa mpo moteki abongisa komandi na yo.',
        'Jumla: ' || to_char(new.total, 'FM999G999G990D00') || ' ' || new.currency || '. Lipa ili muuzaji aandae agizo lako.'),
      jsonb_build_object('order_id', new.id, 'url', '/order/' || new.id));
  end if;
  return null;
end $$;
drop trigger if exists orders_payment_due on public.orders;
create trigger orders_payment_due after insert on public.orders
  for each row execute function private.notify_payment_due();

-- Rappel unique pour une commande toujours impayée après un jour
create or replace function private.remind_unpaid_orders() returns int
language plpgsql security definer set search_path = '' as $$
declare o record; n int := 0;
begin
  for o in
    select x.* from public.orders x
     where x.status = 'pending_payment' and x.created_at between now() - interval '7 days' and now() - interval '1 day'
       and not exists (select 1 from public.notifications nt where nt.user_id = x.buyer_id
                        and nt.kind = 'payment_reminder' and nt.data ->> 'order_id' = x.id::text)
     limit 500
  loop
    perform private.notify(o.buyer_id, 'payment_reminder',
      private.txt(o.buyer_id, 'Rappel : commande ' || o.number || ' à payer', 'Reminder: order ' || o.number || ' to pay',
                  'Bokundoli : komandi ' || o.number || ' ya kofuta', 'Kumbusho: agizo ' || o.number || ' la kulipa'),
      private.txt(o.buyer_id, 'Votre commande attend toujours son paiement.', 'Your order is still waiting for payment.',
                  'Komandi na yo ezali kozela kofutama.', 'Agizo lako bado linasubiri malipo.'),
      jsonb_build_object('order_id', o.id, 'url', '/order/' || o.id));
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Connexion au compte ----------
create or replace function public.record_sign_in(p_device text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_dev text := left(nullif(btrim(p_device), ''), 80);
begin
  if v_uid is null then return; end if;
  if exists (select 1 from public.notifications n where n.user_id = v_uid and n.kind = 'security_sign_in'
              and n.created_at > now() - interval '2 minutes') then return; end if;
  perform private.notify(v_uid, 'security_sign_in',
    private.txt(v_uid, 'Nouvelle connexion à votre compte', 'New sign-in to your account', 'Bokoti ya sika na konti na yo', 'Kuingia kupya kwenye akaunti yako'),
    private.txt(v_uid,
      'Connexion sur ' || coalesce(v_dev, 'un téléphone') || '. Si ce n’est pas vous, changez votre mot de passe.',
      'Signed in on ' || coalesce(v_dev, 'a phone') || '. If this wasn’t you, change your password.',
      'Bokoti na ' || coalesce(v_dev, 'telefone moko') || '. Soki ezali yo te, bongola liloba ya sekele.',
      'Umeingia kwenye ' || coalesce(v_dev, 'simu') || '. Kama si wewe, badilisha nenosiri lako.'),
    jsonb_build_object('url', '/settings/security'));
end $$;
revoke execute on function public.record_sign_in(text) from public, anon;
grant execute on function public.record_sign_in(text) to authenticated;

-- ---------- Recherches : nouveau produit publié qui répond à une recherche récente ----------
create or replace function private.notify_search_matches() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then return null; end if;
  for r in
    select distinct on (h.user_id) h.user_id, h.query
      from public.search_history h
     where h.created_at > now() - interval '30 days'
       and char_length(btrim(h.query)) >= 3
       and new.search @@ plainto_tsquery('simple', h.query)
       and h.user_id not in (select s.owner_id from public.stores s where s.id = new.store_id
                             union select m.user_id from public.store_members m where m.store_id = new.store_id)
     order by h.user_id, h.created_at desc
     limit 300
  loop
    continue when exists (select 1 from public.notifications n where n.user_id = r.user_id and n.kind = 'search_match'
                           and n.created_at > now() - interval '6 hours');
    perform private.notify(r.user_id, 'search_match',
      private.txt(r.user_id, 'Nouveau produit pour « ' || left(r.query, 60) || ' »', 'New product for “' || left(r.query, 60) || '”',
                  'Eloko ya sika mpo na « ' || left(r.query, 60) || ' »', 'Bidhaa mpya kwa “' || left(r.query, 60) || '”'),
      left(new.title, 140),
      jsonb_build_object('product_id', new.id, 'query', left(r.query, 200), 'url', '/product/' || new.id));
  end loop;
  return null;
exception when others then
  raise warning 'Alerte de recherche non envoyée : %', sqlerrm;
  return null;
end $$;
drop trigger if exists products_search_alerts on public.products;
create trigger products_search_alerts after insert or update of status on public.products
  for each row execute function private.notify_search_matches();

-- ---------- Fonctions réservées au serveur « push » ----------
-- Prend un envoi en charge une seule fois (moins de 15 minutes après sa création) et donne les appareils
create or replace function public.push_claim(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o private.push_outbox;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur' using errcode = '42501'; end if;
  update private.push_outbox set claimed_at = now()
   where id = p_id and claimed_at is null and created_at > now() - interval '15 minutes'
  returning * into o;
  if not found then return null; end if;
  return jsonb_build_object('id', o.id, 'kind', o.kind, 'title', o.title, 'body', o.body, 'data', o.data,
    'badge', (select count(*) from public.notifications n where n.user_id = o.user_id and n.read_at is null),
    'tokens', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform))
                          from public.push_tokens t where t.user_id = o.user_id and t.platform in ('android','ios')), '[]'::jsonb));
end $$;
create or replace function public.push_done(p_id uuid, p_devices int, p_error text, p_dead_tokens text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Réservé au serveur' using errcode = '42501'; end if;
  update private.push_outbox set sent_at = now(), devices = p_devices, error = left(p_error, 500) where id = p_id;
  if cardinality(coalesce(p_dead_tokens, '{}')) > 0 then
    delete from public.push_tokens where token = any(p_dead_tokens);
  end if;
end $$;
revoke execute on function public.push_claim(uuid) from public, anon, authenticated;
revoke execute on function public.push_done(uuid, int, text, text[]) from public, anon, authenticated;
grant execute on function public.push_claim(uuid) to service_role;
grant execute on function public.push_done(uuid, int, text, text[]) to service_role;

-- État des envois pour la console (Super Admin)
create or replace function public.push_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('settings.manage') and not private.has_permission('dashboard.read') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'devices', (select count(*) from public.push_tokens),
    'sent_24h', (select count(*) from private.push_outbox where sent_at > now() - interval '1 day' and coalesce(devices, 0) > 0),
    'failed_24h', (select count(*) from private.push_outbox where created_at > now() - interval '1 day' and error is not null),
    'last_error', (select error from private.push_outbox where error is not null order by created_at desc limit 1));
end $$;
revoke execute on function public.push_stats() from public, anon;
grant execute on function public.push_stats() to authenticated;

-- ---------- Tâches planifiées : rappel de paiement toutes les heures, nettoyage chaque nuit ----------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('elengi-rappel-paiement', 'elengi-nettoyage-push');
    perform cron.schedule('elengi-rappel-paiement', '17 * * * *', 'select private.remind_unpaid_orders()');
    perform cron.schedule('elengi-nettoyage-push', '41 3 * * *', $c$delete from private.push_outbox where created_at < now() - interval '14 days'$c$);
  end if;
end $$;
