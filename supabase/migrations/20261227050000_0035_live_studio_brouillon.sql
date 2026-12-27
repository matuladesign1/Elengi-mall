-- ELENGI · 0035 : l'équipe de la boutique ouvre son studio pour un live en préparation (brouillon) ou terminé.
-- Avant : live_open (donc live_host_view) renvoyait vide pour un brouillon, le studio restait en chargement
-- dans l'application et affichait « Live introuvable » sur le navigateur.
create or replace function private.live_visible(s public.live_streams) returns boolean
language sql stable security definer set search_path = '' as $$
  select (s.status in ('scheduled', 'live', 'paused', 'ended')
          and (s.visibility = 'public'
               or exists (select 1 from public.store_follows f where f.store_id = s.store_id and f.user_id = auth.uid())))
      or private.is_store_member(s.store_id) or private.has_permission('live.manage');
$$;
revoke execute on function private.live_visible(public.live_streams) from public, anon, authenticated;
