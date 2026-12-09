-- Elengi Mall · 0004 · Fichiers (Storage) et temps réel
-- Chemins : product-media/{boutique}/{produit}/…  store-assets/{boutique}/…  avatars/{utilisateur}/…
--           kyc-documents/{boutique}/…  chat-media/{conversation}/…  delivery-proofs/{commande}/…

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-media', 'product-media', true, 10485760, array['image/jpeg','image/png','image/webp','video/mp4']),
  ('store-assets', 'store-assets', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp']),
  ('kyc-documents', 'kyc-documents', false, 10485760, array['image/jpeg','image/png','application/pdf']),
  ('chat-media', 'chat-media', false, 26214400, array['image/jpeg','image/png','image/webp','application/pdf',
     'audio/mp4','audio/m4a','audio/x-m4a','audio/aac','audio/mpeg','audio/webm','audio/ogg']),
  ('delivery-proofs', 'delivery-proofs', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.folder_uuid(p_name text) returns uuid
language sql immutable set search_path = '' as $$ select private.try_uuid((storage.foldername(p_name))[1]) $$;

-- Une règle par action, couvrant tous les dossiers (les fichiers publics sont servis par URL publique, sans listage)
create policy elengi_objects_read on storage.objects for select to authenticated using (
     (bucket_id in ('product-media','store-assets') and private.is_store_member(private.folder_uuid(name)))
  or (bucket_id = 'avatars' and private.folder_uuid(name) = (select auth.uid()))
  or (bucket_id = 'kyc-documents' and (private.is_store_member(private.folder_uuid(name)) or (select private.has_permission('sellers.verify'))))
  or (bucket_id = 'chat-media' and (private.is_conversation_party(private.folder_uuid(name)) or (select private.has_permission('messages.moderate'))))
  or (bucket_id = 'delivery-proofs' and private.can_view_order(private.folder_uuid(name))));

create policy elengi_objects_insert on storage.objects for insert to authenticated with check (
     (bucket_id in ('product-media','store-assets') and private.is_store_member(private.folder_uuid(name)))
  or (bucket_id = 'avatars' and private.folder_uuid(name) = (select auth.uid()))
  or (bucket_id = 'kyc-documents' and private.is_store_owner(private.folder_uuid(name)))
  or (bucket_id = 'chat-media' and private.is_conversation_party(private.folder_uuid(name)))
  or (bucket_id = 'delivery-proofs' and private.can_handle_delivery(private.folder_uuid(name))));

create policy elengi_objects_update on storage.objects for update to authenticated
  using ((bucket_id in ('product-media','store-assets') and private.is_store_member(private.folder_uuid(name)))
      or (bucket_id = 'avatars' and private.folder_uuid(name) = (select auth.uid())))
  with check ((bucket_id in ('product-media','store-assets') and private.is_store_member(private.folder_uuid(name)))
      or (bucket_id = 'avatars' and private.folder_uuid(name) = (select auth.uid())));

create policy elengi_objects_delete on storage.objects for delete to authenticated using (
     (bucket_id in ('product-media','store-assets') and private.is_store_member(private.folder_uuid(name)))
  or (bucket_id = 'avatars' and private.folder_uuid(name) = (select auth.uid())));

-- Temps réel : messages, conversations, appels, notifications (les règles RLS s'appliquent aux abonnés)
alter publication supabase_realtime add table public.messages, public.conversations, public.calls, public.notifications;
