-- 0039 : cadeaux Elengi Mall de la boutique (16, prix choisis par Elengi Mall), textes et stickers sur l'écran du live
-- Rien n'est supprimé : les cadeaux précédents restent dans la base pour l'historique, simplement retirés de la vente.

-- ============ 1. Les 16 cadeaux Elengi Mall (3 pièces E = 1 $US) ============
insert into public.live_gift_catalog (key, name, description, category, coins, icon, animation, sort, image_path) values
  ('jadore_or', '{"fr":"J''adore en Or","en":"Gold Love it","ln":"Nalingi ya wolo","sw":"Napenda ya dhahabu"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 1, '👍', 'float', 201, '/gifts/jadore_or.webp'),
  ('kamata_motema', '{"fr":"Kamata Motema","en":"Take my heart","ln":"Kamata motema","sw":"Chukua moyo"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 12, '🫶', 'float', 202, '/gifts/kamata_motema.webp'),
  ('chouchou', '{"fr":"Chouchou","en":"Sweetie","ln":"Chouchou","sw":"Mpenzi"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 18, '🧸', 'burst', 203, '/gifts/chouchou.webp'),
  ('diamant_fort', '{"fr":"Diamant fort","en":"Strong diamond","ln":"Diama makasi","sw":"Almasi imara"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 30, '💎', 'burst', 204, '/gifts/diamant_fort.webp'),
  ('bouquet_parfume', '{"fr":"Bouquet de fleurs parfumées","en":"Scented bouquet","ln":"Bafololo ya nsolo kitoko","sw":"Shada la maua yenye harufu"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 36, '💐', 'burst', 205, '/gifts/bouquet_parfume.webp'),
  ('trop_amour', '{"fr":"Trop d''amour","en":"So much love","ln":"Bolingo mingi","sw":"Upendo mwingi"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 45, '🤍', 'burst', 206, '/gifts/trop_amour.webp'),
  ('dent_argent', '{"fr":"Dent argent","en":"Silver smile","ln":"Lino ya palata","sw":"Jino la fedha"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 90, '😁', 'crown', 207, '/gifts/dent_argent.webp'),
  ('fleur_matula', '{"fr":"Fleur posé Matula","en":"Matula flower","ln":"Fololo ya Matula","sw":"Ua la Matula"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 120, '🌹', 'crown', 208, '/gifts/fleur_matula.webp'),
  ('coeur_dore_vala', '{"fr":"Cœur Doré Vala","en":"Golden heart Vala","ln":"Motema ya wolo Vala","sw":"Moyo wa dhahabu Vala"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'classic', 15, '💛', 'burst', 209, '/gifts/coeur_dore_vala.webp'),
  ('amour_apoutchou', '{"fr":"Amour Apoutchou","en":"Apoutchou love","ln":"Bolingo Apoutchou","sw":"Upendo Apoutchou"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 150, '💑', 'fullscreen', 210, '/gifts/amour_apoutchou.webp'),
  ('michk_amour', '{"fr":"Michkd''amour","en":"Love cub","ln":"Ourson ya bolingo","sw":"Dubu wa upendo"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 267, '🐻', 'fullscreen', 211, '/gifts/michk_amour.webp'),
  ('bouquet_argent', '{"fr":"Bouquet d''argent","en":"Cash bouquet","ln":"Bouquet ya mbongo","sw":"Shada la pesa"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 450, '💵', 'rain', 212, '/gifts/bouquet_argent.webp'),
  ('bisous_wouah', '{"fr":"Bisous wouah","en":"Wow kisses","ln":"Babeze wouah","sw":"Mabusu wow"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 300, '💋', 'fullscreen', 213, '/gifts/bisous_wouah.webp'),
  ('coeur_chocolate', '{"fr":"Cœur chocolaté","en":"Chocolate heart","ln":"Motema ya chocolat","sw":"Moyo wa chokoleti"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 900, '🍫', 'fullscreen', 214, '/gifts/coeur_chocolate.webp'),
  ('amour_infini', '{"fr":"Amour infini","en":"Infinite love","ln":"Bolingo ya libela","sw":"Upendo usio na mwisho"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 1500, '♾️', 'rain', 215, '/gifts/amour_infini.webp'),
  ('livraison_coeurs', '{"fr":"Livraison des cœurs","en":"Heart delivery","ln":"Kopesa mitema","sw":"Usafirishaji wa mioyo"}', '{"fr":"Cadeau Elengi Mall animé","en":"Animated Elengi Mall gift","ln":"Likabo ya Elengi Mall","sw":"Zawadi ya Elengi Mall"}', 'premium', 2100, '🚚', 'rocket', 216, '/gifts/livraison_coeurs.webp')
on conflict (key) do nothing;

update public.live_gift_catalog set active = false, updated_at = now()
 where active and key in ('bisou','tulipes','coeur_love','priere','sourire_diamant','charmeur','coeur_50','diamant_violet','ourson_fleurs','bouquet_billets','bouquet_billets_roses','caddie_coeurs','camion_coeurs');

-- ============ 2. Textes et stickers posés par la boutique sur l'écran du live ============
create table if not exists public.live_overlays (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('text', 'sticker', 'image')),
  body text check (body is null or char_length(body) <= 80),
  style text not null default 'bold' check (style in ('bold', 'neon', 'banner', 'outline', 'price', 'tag', 'bubble')),
  color text not null default '#FFFFFF' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  image_path text check (image_path is null or image_path ~ '^(/stickers/[a-z0-9_-]{1,40}\.(webp|png)|[0-9a-f-]{36}/stickers/[A-Za-z0-9_.-]{1,80})$'),
  x numeric not null default 0.5 check (x between 0 and 1),
  y numeric not null default 0.3 check (y between 0 and 1),
  scale numeric not null default 1 check (scale between 0.3 and 3),
  rotation numeric not null default 0 check (rotation between -180 and 180),
  z int not null default 0,
  visible boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists live_overlays_stream_idx on public.live_overlays (stream_id) where visible;
alter table public.live_overlays enable row level security;
drop policy if exists live_overlays_read on public.live_overlays;
-- même visibilité que le live lui-même (la règle de lecture de live_streams s'applique dans la sous-requête)
create policy live_overlays_read on public.live_overlays for select using (
  exists (select 1 from public.live_streams s where s.id = stream_id));
revoke insert, update, delete on public.live_overlays from anon, authenticated;

-- Ajouter ou modifier un texte, un sticker ou une photo (12 au plus à l'écran)
create or replace function public.live_overlay_save(p_stream uuid, p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams; o public.live_overlays; v_kind text := coalesce(p->>'kind', 'text');
begin
  select * into s from public.live_streams where id = p_stream;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  perform private.live_store_can(s.store_id);
  if s.status in ('ended', 'cancelled', 'banned') then raise exception 'Ce live est terminé' using errcode = '22023'; end if;
  if p_id is null and v_kind = 'text' and coalesce(btrim(p->>'body'), '') = '' then raise exception 'Écrivez un texte' using errcode = '22023'; end if;
  if p_id is null and v_kind in ('sticker', 'image') and coalesce(p->>'image_path', '') = '' and coalesce(p->>'body', '') = '' then raise exception 'Choisissez un sticker' using errcode = '22023'; end if;
  if p_id is null and v_kind = 'image' and split_part(p->>'image_path', '/', 1) <> s.store_id::text then raise exception 'Photo invalide' using errcode = '22023'; end if;
  if p_id is null then
    if (select count(*) from public.live_overlays where stream_id = s.id and visible) >= 12 then raise exception '12 éléments au plus à l''écran : retirez-en un' using errcode = '22023'; end if;
    insert into public.live_overlays (stream_id, store_id, kind, body, style, color, image_path, x, y, scale, rotation, z, created_by)
    values (s.id, s.store_id, v_kind, nullif(btrim(p->>'body'), ''), coalesce(p->>'style', 'bold'), coalesce(p->>'color', '#FFFFFF'), nullif(p->>'image_path', ''),
      coalesce((p->>'x')::numeric, 0.5), coalesce((p->>'y')::numeric, 0.3), coalesce((p->>'scale')::numeric, 1), coalesce((p->>'rotation')::numeric, 0),
      coalesce((select max(z) + 1 from public.live_overlays where stream_id = s.id), 0), auth.uid())
    returning * into o;
  else
    update public.live_overlays set
      body = case when p ? 'body' and kind = 'text' and coalesce(btrim(p->>'body'), '') <> '' then btrim(p->>'body') when p ? 'body' and kind <> 'text' then nullif(btrim(p->>'body'), '') else body end,
      style = coalesce(p->>'style', style), color = coalesce(p->>'color', color),
      x = coalesce(least(greatest((p->>'x')::numeric, 0), 1), x), y = coalesce(least(greatest((p->>'y')::numeric, 0), 1), y),
      scale = coalesce(least(greatest((p->>'scale')::numeric, 0.3), 3), scale), rotation = coalesce((p->>'rotation')::numeric, rotation),
      z = case when (p->>'front')::boolean then (select max(z) + 1 from public.live_overlays where stream_id = s.id) else z end,
      updated_at = now()
    where id = p_id and stream_id = s.id and visible returning * into o;
    if not found then raise exception 'Élément introuvable' using errcode = '22023'; end if;
  end if;
  return to_jsonb(o);
end $$;

-- Retirer un élément de l'écran (gardé pour l'historique du live)
create or replace function public.live_overlay_remove(p_stream uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams;
begin
  select * into s from public.live_streams where id = p_stream;
  if not found then raise exception 'Live introuvable' using errcode = '22023'; end if;
  perform private.live_store_can(s.store_id);
  update public.live_overlays set visible = false, updated_at = now() where id = p_id and stream_id = s.id;
end $$;
revoke execute on function public.live_overlay_save(uuid, uuid, jsonb), public.live_overlay_remove(uuid, uuid) from public, anon;
grant execute on function public.live_overlay_save(uuid, uuid, jsonb), public.live_overlay_remove(uuid, uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_overlays') then
    alter publication supabase_realtime add table public.live_overlays;
  end if;
end $$;
