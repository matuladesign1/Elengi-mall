-- 0037 : alertes Elengi Live et pastilles de la console
-- * Quand un vendeur passe en direct : notification (et envoi vers le téléphone quand Firebase est branché) à ses abonnés,
--   aux clients qui ont déjà acheté chez lui et à ceux qui lui ont déjà écrit, une seule fois chacun, jamais à son équipe.
-- * Compteurs de la console : publicités à valider, candidatures vendeurs, signalements et retraits Elengi Live,
--   lives en cours et notifications non lues, en plus des compteurs existants.
-- Rien n'est supprimé.

-- Membre d'une boutique (pour un utilisateur donné, pas seulement la personne connectée)
create or replace function private.is_store_member_of(p_user uuid, p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stores s where s.id = p_store and s.owner_id = p_user)
      or exists (select 1 from public.store_members m where m.store_id = p_store and m.user_id = p_user);
$$;
revoke execute on function private.is_store_member_of(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.live_go(p_stream uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.live_streams; st public.stores;
begin
  select * into s from public.live_streams where id = p_stream for update;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  perform private.live_store_can(s.store_id);
  if s.status in ('ended', 'cancelled', 'banned') then raise exception 'Ce live est terminé : préparez-en un nouveau' using errcode = '22023'; end if;
  if s.status = 'paused' then
    update public.live_streams set status = 'live', host_seen_at = now(), updated_at = now() where id = s.id;
    insert into public.live_messages (stream_id, kind, body) values (s.id, 'system', 'resumed');
    return jsonb_build_object('status', 'live');
  end if;
  if s.status = 'live' then update public.live_streams set host_seen_at = now() where id = s.id; return jsonb_build_object('status', 'live'); end if;
  if exists (select 1 from public.live_streams where store_id = s.store_id and status in ('live', 'paused') and id <> s.id) then
    raise exception 'Un autre live de votre boutique est déjà en cours' using errcode = '22023';
  end if;
  select * into st from public.stores where id = s.store_id;
  update public.live_streams set status = 'live', started_at = now(), host_seen_at = now(), host_id = auth.uid(), updated_at = now(), notified_at = coalesce(notified_at, now())
   where id = s.id;
  insert into public.live_messages (stream_id, kind, body) values (s.id, 'system', 'started');
  if s.notified_at is null then
    -- Prévenus : abonnés de la boutique, clients qui y ont déjà acheté et clients qui lui ont déjà écrit (une fois chacun)
    perform private.notify(a.user_id, 'live_started',
      private.txt(a.user_id, st.name || ' est en direct', st.name || ' is live now', st.name || ' azali na live', st.name || ' yuko live sasa'),
      s.title, jsonb_build_object('stream_id', s.id, 'store_id', s.store_id, 'url', '/live/' || s.id))
    from (
      select f.user_id from public.store_follows f where f.store_id = s.store_id
      union select o.buyer_id from public.orders o where o.store_id = s.store_id and o.paid_at is not null
      union select c.buyer_id from public.conversations c where c.store_id = s.store_id
    ) a
    where a.user_id is not null and not private.is_store_member_of(a.user_id, s.store_id);
  end if;
  return jsonb_build_object('status', 'live');
end $function$;

CREATE OR REPLACE FUNCTION public.admin_badges()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.user_roles ur join public.roles ro on ro.key = ur.role_key and ro.is_staff where ur.user_id = auth.uid()) then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'stores', case when private.has_permission('sellers.verify') then (select count(*) from public.stores where status in ('pending','in_review')) end,
    'kyc', case when private.has_permission('sellers.verify') then (select count(*) from public.kyc_documents where status = 'pending') end,
    'certifications', case when private.has_permission('sellers.verify') then (select count(*) from public.certifications where status = 'pending') end,
    'products', case when private.has_permission('catalog.moderate') then (select count(*) from public.products where status = 'pending_review') end,
    'product_reports', case when private.has_permission('catalog.moderate') then (select count(*) from public.product_reports where status = 'open') end,
    'payments', case when private.has_permission('payments.manage') then (select count(*) from public.payments where status = 'pending') end,
    'payouts', case when private.has_permission('payments.manage') then (select count(*) from public.payouts p where p.status = 'releasable' and not private.payout_in_open_request(p.id)) end,
    'withdrawals', case when private.has_permission('payments.manage') then (select count(*) from public.withdrawal_requests where status in ('requested','awaiting_approval')) end,
    'payment_attention', case when private.has_permission('payments.manage') then (select count(*) from public.payment_attempts where attention is not null and attention_resolved_at is null) end,
    'refunds', case when private.has_permission('payments.manage') then (select count(*) from public.refunds where status in ('requested','approved')) end,
    'disputes', case when private.has_permission('disputes.manage') then (select count(*) from public.disputes where status in ('open','under_review')) end,
    'tickets', case when private.has_permission('support.manage') then (select count(*) from public.support_tickets where status = 'open') end,
    'message_reports', case when private.has_permission('messages.moderate') then (select count(*) from public.message_reports where status = 'open') end,
    'ads', case when private.has_permission('marketing.manage') then (select count(*) from public.ad_campaigns where status = 'pending') end,
    'applications', case when private.has_permission('sellers.read') then (select count(*) from public.seller_applications where status = 'pending') end,
    'live_reports', case when private.has_permission('live.manage') then (select count(*) from public.live_reports where status = 'open') end,
    'live_withdrawals', case when private.has_permission('payments.manage') then (select count(*) from public.live_withdrawals where status = 'requested') end,
    'live_now', case when private.has_permission('live.manage') then (select count(*) from public.live_streams where status in ('live', 'paused')) end,
    'notifications', (select count(*) from public.notifications n where n.user_id = auth.uid() and n.read_at is null),
    'app_errors', case when private.has_permission('settings.manage') then (select count(*) from public.app_errors where created_at > now() - interval '24 hours') end));
end $function$;

-- Temps réel : la console recompte dès qu'une publicité, une candidature, un signalement ou un retrait Elengi Live arrive
do $$ declare t text; begin
  foreach t in array array['ad_campaigns', 'seller_applications', 'live_reports', 'live_withdrawals', 'notifications', 'live_streams'] loop
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
