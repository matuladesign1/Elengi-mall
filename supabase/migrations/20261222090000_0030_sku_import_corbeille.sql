-- Elengi Mall · 0030 · Références (SKU) automatiques, import de produits par fichier, suppression des produits
--
-- · SKU : toujours donné par Elengi Mall, jamais saisi : « EMS- » suivi de dix chiffres (année et mois, puis numéro), par exemple
--   EMS-2612000123. Il ne change plus jamais. Les déclinaisons suivent : EMS-2612000123-01, -02…
--   La référence propre au vendeur (ancienne saisie, colonne SKU de son fichier) est gardée à part dans « seller_ref ».
-- · Import : le fichier est lu dans l'application ou le navigateur ; la base contrôle chaque ligne et dit pourquoi une ligne est refusée.
--   Chaque import reçoit son numéro (IMP-2026-00001). Une ligne qui porte un SKU EMS- de la boutique met ce produit à jour.
-- · Suppression : possible dans tous les états. Le produit quitte aussitôt la boutique, les paniers et la publicité ; les commandes,
--   devis et avis gardent leur historique. Le vendeur peut le restaurer pendant 30 jours.

-- ============ 1. Références automatiques ============
create sequence if not exists private.seq_sku;
create or replace function private.next_sku(p_at timestamptz default now()) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare n bigint := nextval('private.seq_sku');
begin
  return 'EMS-' || to_char(p_at at time zone 'Africa/Kinshasa', 'YYMM') || case when n < 1000000 then lpad(n::text, 6, '0') else n::text end;
end $$;

alter table public.products
  add column seller_ref text check (char_length(seller_ref) <= 80),
  add column variant_seq int not null default 0,
  add column deleted_at timestamptz,
  add column deleted_by uuid references auth.users(id) on delete set null;
alter table public.product_variants add column seller_ref text check (char_length(seller_ref) <= 80);
comment on column public.products.sku is 'Référence Elengi Mall, donnée automatiquement (EMS-…) et définitive';
comment on column public.products.seller_ref is 'Référence propre au vendeur (facultative), par exemple la colonne SKU de son fichier';
comment on column public.products.deleted_at is 'Produit supprimé par le vendeur : invisible partout, restaurable pendant 30 jours';

-- Produits et déclinaisons déjà en ligne : la référence saisie est gardée, le SKU devient automatique.
-- Déclencheurs coupés pendant cette reprise : ni date de modification changée, ni nouvelle vérification.
alter table public.products disable trigger user;
alter table public.product_variants disable trigger user;
do $$ declare r record; v_sku text; n int; v record; begin
  for r in select id, sku, created_at from public.products order by created_at, id loop
    v_sku := private.next_sku(r.created_at);
    update public.products set sku = v_sku,
      seller_ref = case when r.sku like 'EMS-%' then null else left(nullif(btrim(r.sku), ''), 80) end where id = r.id;
    n := 0;
    for v in select id, sku from public.product_variants where product_id = r.id order by created_at, id loop
      n := n + 1;
      update public.product_variants set sku = v_sku || '-' || case when n < 100 then lpad(n::text, 2, '0') else n::text end,
        seller_ref = case when v.sku like 'EMS-%' then null else left(nullif(btrim(v.sku), ''), 80) end where id = v.id;
    end loop;
    if n > 0 then update public.products set variant_seq = n where id = r.id; end if;
  end loop;
end $$;
alter table public.products enable trigger user;
alter table public.product_variants enable trigger user;
alter table public.products alter column sku set not null;
create unique index products_sku_key on public.products (sku);
create unique index product_variants_sku_key on public.product_variants (sku);
create index products_deleted_idx on public.products (store_id, deleted_at desc) where deleted_at is not null;

-- Personne ne choisit un SKU ni ne le change ; une application plus ancienne qui en envoie un le voit rangé dans « seller_ref »
create or replace function private.product_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ref text := left(nullif(btrim(coalesce(new.sku, '')), ''), 80); v_free boolean := auth.uid() is null or private.is_system();
begin
  if v_ref like 'EMS-%' then v_ref := null; end if;
  if tg_op = 'INSERT' then
    new.seller_ref := coalesce(new.seller_ref, v_ref);
    new.sku := private.next_sku(); new.variant_seq := 0;
    if not v_free then new.deleted_at := null; new.deleted_by := null; end if;
    return new;
  end if;
  if new.sku is distinct from old.sku then
    if v_ref is not null and new.seller_ref is not distinct from old.seller_ref then new.seller_ref := v_ref; end if;
    new.sku := old.sku;
  end if;
  new.variant_seq := greatest(coalesce(new.variant_seq, 0), old.variant_seq);
  if not v_free then new.deleted_at := old.deleted_at; new.deleted_by := old.deleted_by; end if;
  return new;
end $$;
create trigger products_identity before insert or update on public.products for each row execute function private.product_identity();

create or replace function private.variant_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_sku text; n int; v_ref text := left(nullif(btrim(coalesce(new.sku, '')), ''), 80);
begin
  if tg_op = 'UPDATE' then
    if new.sku is distinct from old.sku then
      if v_ref is not null and v_ref not like 'EMS-%' then new.seller_ref := v_ref; end if;
      new.sku := old.sku;
    end if;
    return new;
  end if;
  if v_ref is not null and v_ref not like 'EMS-%' then new.seller_ref := coalesce(new.seller_ref, v_ref); end if;
  -- le numéro d'une déclinaison retirée n'est jamais redonné à une autre
  update public.products set variant_seq = variant_seq + 1 where id = new.product_id returning sku, variant_seq into v_sku, n;
  if not found then raise exception 'Produit introuvable' using errcode = '22023'; end if;
  new.sku := v_sku || '-' || case when n < 100 then lpad(n::text, 2, '0') else n::text end;
  return new;
end $$;
create trigger product_variants_identity before insert or update of sku on public.product_variants for each row execute function private.variant_identity();

-- Chaque ligne de commande garde le SKU du produit commandé (ou de sa déclinaison), même si le produit est supprimé plus tard.
-- Le numéro de commande (ELS-2026-00001) reste donné automatiquement à la création de la commande.
alter table public.order_items add column sku text;
create or replace function private.order_item_sku() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.product_id is null then return new; end if;
  select coalesce((select v.sku from public.product_variants v where v.product_id = p.id and new.description = left(p.title || ' — ' || v.name, 300) limit 1), p.sku)
    into new.sku from public.products p where p.id = new.product_id;
  return new;
end $$;
create trigger order_items_sku before insert on public.order_items for each row execute function private.order_item_sku();
alter table public.order_items disable trigger user;
update public.order_items i set sku = coalesce(
    (select v.sku from public.product_variants v where v.product_id = p.id and i.description = left(p.title || ' — ' || v.name, 300) limit 1), p.sku)
  from public.products p where p.id = i.product_id;
alter table public.order_items enable trigger user;

-- ============ 2. Produits supprimés : invisibles, y compris pour la boutique ============
drop policy if exists products_read on public.products;
create policy products_read on public.products for select to authenticated using (deleted_at is null and (
  (status = 'published' and exists (select 1 from public.stores s where s.id = store_id and s.status = 'verified'))
  or private.is_store_member(store_id)
  or (select private.has_permission('catalog.moderate'))));

-- Propriétaire et gérants : tout produit. Autres membres : seulement ce qui n'a jamais été en ligne (brouillon, refusé).
create or replace function public.delete_products(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.products; v_prev text; n int := 0; v_ads int := 0; k int; v_names text[] := '{}';
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Choisissez au moins un produit' using errcode = '22023'; end if;
  if cardinality(p_ids) > 500 then raise exception '500 produits au plus à la fois' using errcode = '22023'; end if;
  for r in select * from public.products where id = any (p_ids) and deleted_at is null order by id for update loop
    if not private.is_store_member(r.store_id) then raise exception 'Ce produit n''appartient pas à votre boutique' using errcode = '42501'; end if;
    if r.status not in ('draft', 'rejected') and not private.ads_can_manage(r.store_id) then
      raise exception 'Seuls le propriétaire et les gérants suppriment un produit envoyé en vérification ou en ligne' using errcode = '42501';
    end if;
    -- Publicités du produit : arrêtées, le budget non dépensé revient au crédit du vendeur
    select count(*) into k from public.ad_campaigns where product_id = r.id and status in ('pending', 'active', 'paused');
    v_ads := v_ads + k;
    update public.ad_campaigns set status = 'ended', ended_at = now(), end_reason = 'stopped', reject_reason = 'Produit supprimé', updated_at = now(),
      end_notified = status in ('draft', 'rejected') or end_notified
    where product_id = r.id and status in ('draft', 'pending', 'active', 'paused', 'rejected');
    delete from public.cart_items where product_id = r.id;
    v_prev := private.enter_system();
    update public.products set status = 'archived', deleted_at = now(), deleted_by = auth.uid(), featured = false, is_sponsored = false where id = r.id;
    perform private.leave_system(v_prev);
    n := n + 1; v_names := v_names || r.title;
  end loop;
  if n = 0 then raise exception 'Produit introuvable ou déjà supprimé' using errcode = '22023'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'delete', 'products', (p_ids)[1]::text, jsonb_build_object('count', n, 'ids', to_jsonb(p_ids), 'titles', to_jsonb(v_names[1:20])));
  return jsonb_build_object('deleted', n, 'ads_stopped', v_ads, 'days', 30);
end $$;

create or replace function public.restore_products(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.products; v_prev text; n int := 0; lim int; v_used int;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  for r in select * from public.products where id = any (p_ids) and deleted_at is not null order by id for update loop
    if not (private.is_store_member(r.store_id) or private.has_permission('catalog.moderate')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
    if r.deleted_at < now() - interval '30 days' and not private.has_permission('catalog.moderate') then
      raise exception 'Ce produit a été supprimé il y a plus de 30 jours' using errcode = '22023';
    end if;
    lim := private.plan_limit(r.store_id, 'max_products');
    if lim is not null then
      select count(*) into v_used from public.products where store_id = r.store_id and status <> 'archived';
      if v_used >= lim then raise exception 'Votre formule permet % produits au maximum : supprimez ou archivez un autre produit d''abord', lim using errcode = '22023'; end if;
    end if;
    v_prev := private.enter_system();
    update public.products set status = 'draft', deleted_at = null, deleted_by = null where id = r.id;
    perform private.leave_system(v_prev);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Produit introuvable' using errcode = '22023'; end if;
  return jsonb_build_object('restored', n);
end $$;

create or replace function public.deleted_products(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_store_member(p_store) or private.has_permission('catalog.moderate')) then raise exception 'Permission refusée' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.deleted_at desc) from (
    select p.id, p.title, p.sku, p.price_min, p.price_max, p.currency, p.deleted_at, p.deleted_at + interval '30 days' as until,
      (select m.path from public.product_media m where m.product_id = p.id and m.kind = 'image' order by m.sort limit 1) as image
    from public.products p where p.store_id = p_store and p.deleted_at > now() - interval '30 days' order by p.deleted_at desc limit 200) x), '[]'::jsonb);
end $$;

-- Envoi en vérification de plusieurs produits ; chaque produit incomplet est rendu avec ce qui lui manque
create or replace function public.submit_products(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.products; n int := 0; v_skip jsonb := '[]'::jsonb; v_why text[];
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 500 then raise exception 'Choisissez entre 1 et 500 produits' using errcode = '22023'; end if;
  for r in select * from public.products where id = any (p_ids) and deleted_at is null order by created_at for update loop
    if not private.is_store_member(r.store_id) then raise exception 'Ce produit n''appartient pas à votre boutique' using errcode = '42501'; end if;
    if r.status not in ('draft', 'rejected') then continue; end if;
    v_why := '{}';
    if not exists (select 1 from public.product_media where product_id = r.id and kind = 'image') then v_why := v_why || 'une photo'::text; end if;
    if not exists (select 1 from public.price_tiers where product_id = r.id) then v_why := v_why || 'un prix'::text; end if;
    if r.category_id is null then v_why := v_why || 'la catégorie'::text; end if;
    if char_length(coalesce(btrim(r.description), '')) < 40 then v_why := v_why || 'une description de 40 caractères'::text; end if;
    if cardinality(v_why) > 0 then
      v_skip := v_skip || jsonb_build_object('id', r.id, 'title', r.title, 'missing', to_jsonb(v_why));
    else
      update public.products set status = 'pending_review' where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('submitted', n, 'skipped', v_skip);
end $$;

-- ============ 3. Import par fichier ============
create sequence if not exists private.seq_import;
create table public.product_imports (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('IMP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('private.seq_import')::text, 5, '0')),
  store_id uuid not null references public.stores(id) on delete cascade,
  file_name text check (char_length(file_name) <= 200),
  created_count int not null default 0,
  updated_count int not null default 0,
  refused_count int not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now());
create index product_imports_store_idx on public.product_imports (store_id, created_at desc);
alter table public.product_imports enable row level security;
create policy product_imports_read on public.product_imports for select to authenticated
  using ((select private.is_store_member(store_id)) or (select private.has_permission('catalog.moderate')));
revoke insert, update, delete, truncate on public.product_imports from anon, authenticated;
grant select on public.product_imports to authenticated;
alter table public.products add column import_id uuid references public.product_imports(id) on delete set null;
create index products_import_idx on public.products (import_id) where import_id is not null;

-- Contrôles d'une ligne, avec des messages que le vendeur comprend
create or replace function private.import_number(p jsonb, p_label text, p_min numeric, p_max numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if p is null or jsonb_typeof(p) = 'null' or (jsonb_typeof(p) = 'string' and btrim(p #>> '{}') = '') then return null; end if;
  begin v := (p #>> '{}')::numeric; exception when others then raise exception '% : nombre illisible', p_label using errcode = '22023'; end;
  if v < p_min or v > p_max then raise exception '% : la valeur doit être comprise entre % et %', p_label, p_min, p_max using errcode = '22023'; end if;
  return v;
end $$;

-- Une ligne : { line, sku, ref, title, description, category_id, unit, moq, stock, currency, weight_kg, lead_min, lead_max,
--   shipping_terms, return_policy, attributes: [{k, v}], options: [{key, values: []}], prices: [{q, p}] }
create or replace function public.import_products(p_store uuid, p_rows jsonb, p_file text default null, p_import uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; x jsonb; ax jsonb; imp public.product_imports; p public.products; v_id uuid; v_prev text; v_title text; v_cat uuid; v_unit text; v_cur text;
  v_moq int; v_attr jsonb; v_names text[]; v_opts jsonb[]; n2 text[]; o2 jsonb[]; v_val text; i int; v_new int := 0; v_upd int := 0;
  v_err jsonb := '[]'::jsonb; v_out jsonb := '[]'::jsonb; v_update boolean; v_ref text; v_q numeric; v_p numeric;
begin
  if auth.uid() is null or not private.is_store_member(p_store) then raise exception 'Cette boutique n''est pas la vôtre' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then
    raise exception 'Envoyez entre 1 et 100 lignes à la fois' using errcode = '22023';
  end if;
  if p_import is null then
    insert into public.product_imports (store_id, file_name, created_by) values (p_store, left(p_file, 200), auth.uid()) returning * into imp;
  else
    select * into imp from public.product_imports where id = p_import and store_id = p_store and created_by = auth.uid() for update;
    if not found then raise exception 'Import introuvable' using errcode = '22023'; end if;
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    begin
      v_ref := upper(btrim(coalesce(r ->> 'sku', '')));
      p := null; v_update := false;
      if v_ref like 'EMS-%' then
        select * into p from public.products where sku = v_ref and store_id = p_store and deleted_at is null;
        if not found then raise exception 'Le SKU % n''est pas dans votre boutique : laissez la colonne vide pour un nouveau produit', v_ref using errcode = '22023'; end if;
        v_update := true;
      end if;
      v_title := left(regexp_replace(btrim(coalesce(r ->> 'title', '')), '\s+', ' ', 'g'), 200);
      if not v_update and char_length(v_title) < 3 then raise exception 'Le titre doit faire au moins 3 caractères' using errcode = '22023'; end if;
      if not v_update and exists (select 1 from public.products q where q.store_id = p_store and q.deleted_at is null and lower(q.title) = lower(v_title)) then
        raise exception 'Un produit porte déjà ce titre dans votre boutique' using errcode = '22023';
      end if;
      v_cat := private.try_uuid(r ->> 'category_id');
      if v_cat is not null and not exists (select 1 from public.categories where id = v_cat and is_active) then raise exception 'Catégorie inconnue' using errcode = '22023'; end if;
      v_unit := nullif(btrim(coalesce(r ->> 'unit', '')), '');
      if v_unit is not null and v_unit not in ('piece','bag','can','box','carton','kg','ton','litre','metre','set','pair','pallet') then
        raise exception 'Unité inconnue : %', v_unit using errcode = '22023';
      end if;
      v_cur := nullif(upper(btrim(coalesce(r ->> 'currency', ''))), '');
      if v_cur is not null and not exists (select 1 from public.currencies where code = v_cur and enabled) then raise exception 'Devise non acceptée : %', v_cur using errcode = '22023'; end if;
      v_moq := private.import_number(r -> 'moq', 'Commande minimale', 1, 10000000)::int;
      if jsonb_typeof(coalesce(r -> 'prices', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(r -> 'prices', '[]'::jsonb)) > 10 then
        raise exception 'Dix prix au plus par produit' using errcode = '22023';
      end if;
      for x in select value from jsonb_array_elements(coalesce(r -> 'prices', '[]'::jsonb)) loop
        v_q := private.import_number(x -> 'q', 'Quantité du prix', 1, 10000000); v_p := private.import_number(x -> 'p', 'Prix', 0, 1000000000);
        if v_p is null or v_p = 0 then raise exception 'Le prix doit être supérieur à zéro' using errcode = '22023'; end if;
      end loop;
      select coalesce(jsonb_agg(jsonb_build_object('k', left(btrim(a.value ->> 'k'), 60), 'v', left(btrim(a.value ->> 'v'), 300))), '[]'::jsonb) into v_attr
      from (select value from jsonb_array_elements(case when jsonb_typeof(r -> 'attributes') = 'array' then r -> 'attributes' else '[]'::jsonb end) limit 40) a
      where nullif(btrim(coalesce(a.value ->> 'k', '')), '') is not null and nullif(btrim(coalesce(a.value ->> 'v', '')), '') is not null;

      if v_update then
        update public.products set
          title = case when char_length(v_title) >= 3 then v_title else title end,
          description = coalesce(left(nullif(btrim(coalesce(r ->> 'description', '')), ''), 8000), description),
          category_id = coalesce(v_cat, category_id), unit = coalesce(v_unit, unit), currency = coalesce(v_cur, currency), moq = coalesce(v_moq, moq),
          stock = coalesce(private.import_number(r -> 'stock', 'Stock', 0, 100000000)::int, stock),
          weight_kg = coalesce(private.import_number(r -> 'weight_kg', 'Poids', 0, 1000000), weight_kg),
          lead_min_days = coalesce(private.import_number(r -> 'lead_min', 'Délai minimum', 0, 365)::int, lead_min_days),
          lead_max_days = coalesce(private.import_number(r -> 'lead_max', 'Délai maximum', 0, 365)::int, lead_max_days),
          shipping_terms = coalesce(left(nullif(btrim(coalesce(r ->> 'shipping_terms', '')), ''), 2000), shipping_terms),
          return_policy = coalesce(left(nullif(btrim(coalesce(r ->> 'return_policy', '')), ''), 2000), return_policy),
          seller_ref = coalesce(left(nullif(btrim(coalesce(r ->> 'ref', '')), ''), 80), seller_ref),
          attributes = case when jsonb_array_length(v_attr) > 0 then v_attr else attributes end
        where id = p.id;
        v_id := p.id;
      else
        insert into public.products (store_id, title, description, category_id, unit, currency, moq, stock, weight_kg, lead_min_days, lead_max_days,
          shipping_terms, return_policy, seller_ref, attributes, status)
        values (p_store, v_title, left(nullif(btrim(coalesce(r ->> 'description', '')), ''), 8000), v_cat, coalesce(v_unit, 'piece'), coalesce(v_cur, 'USD'),
          coalesce(v_moq, 1), coalesce(private.import_number(r -> 'stock', 'Stock', 0, 100000000)::int, 0),
          private.import_number(r -> 'weight_kg', 'Poids', 0, 1000000), private.import_number(r -> 'lead_min', 'Délai minimum', 0, 365)::int,
          private.import_number(r -> 'lead_max', 'Délai maximum', 0, 365)::int, left(nullif(btrim(coalesce(r ->> 'shipping_terms', '')), ''), 2000),
          left(nullif(btrim(coalesce(r ->> 'return_policy', '')), ''), 2000), left(nullif(btrim(coalesce(r ->> 'ref', '')), ''), 80), v_attr, 'draft')
        returning id into v_id;
        v_prev := private.enter_system();
        update public.products set import_id = imp.id where id = v_id;
        perform private.leave_system(v_prev);
      end if;

      -- Prix par quantité : le fichier remplace les anciens paliers
      if jsonb_array_length(coalesce(r -> 'prices', '[]'::jsonb)) > 0 then
        delete from public.price_tiers where product_id = v_id;
        insert into public.price_tiers (product_id, min_qty, unit_price)
        select v_id, q, min(pr) from (select coalesce((value ->> 'q')::int, 1) q, round((value ->> 'p')::numeric, 2) pr from jsonb_array_elements(r -> 'prices')) t group by q order by q;
      end if;

      -- Déclinaisons : toutes les combinaisons (couleur × taille…), dans l'ordre du fichier
      if jsonb_typeof(r -> 'options') = 'array' and jsonb_array_length(r -> 'options') > 0 then
        v_names := array['']; v_opts := array['{}'::jsonb];
        for ax in select value from jsonb_array_elements(r -> 'options') limit 3 loop
          n2 := '{}'; o2 := '{}';
          for i in 1 .. cardinality(v_names) loop
            for v_val in select left(btrim(e.v), 60) from jsonb_array_elements_text(ax -> 'values') with ordinality e(v, n)
                         where btrim(e.v) <> '' group by 1 order by min(e.n) loop
              n2 := n2 || case when v_names[i] = '' then v_val else v_names[i] || ' · ' || v_val end;
              o2 := o2 || (v_opts[i] || jsonb_build_object(left(btrim(ax ->> 'key'), 40), v_val));
            end loop;
          end loop;
          if cardinality(n2) > 0 then v_names := n2; v_opts := o2; end if;
          if cardinality(v_names) > 100 then raise exception '100 déclinaisons au plus par produit' using errcode = '22023'; end if;
        end loop;
        if v_names[1] <> '' then
          insert into public.product_variants (product_id, name, options, stock)
          select v_id, v_names[g], v_opts[g], (select stock from public.products where id = v_id) from generate_subscripts(v_names, 1) g
          where not exists (select 1 from public.product_variants v where v.product_id = v_id and v.name = v_names[g]) order by g;
        end if;
      end if;

      select v_out || jsonb_build_object('line', r -> 'line', 'id', q.id, 'sku', q.sku, 'title', q.title, 'action', case when v_update then 'updated' else 'created' end)
        into v_out from public.products q where q.id = v_id;
    exception when others then
      -- la ligne entière est annulée ; les autres continuent
      if sqlstate not in ('22023', '42501', 'P0001') then
        v_err := v_err || jsonb_build_object('line', r -> 'line', 'title', left(r ->> 'title', 80), 'error', 'Ligne refusée par la base : ' || left(sqlerrm, 160));
      else
        v_err := v_err || jsonb_build_object('line', r -> 'line', 'title', left(r ->> 'title', 80), 'error', sqlerrm);
      end if;
    end;
  end loop;

  select count(*) filter (where value ->> 'action' = 'created'), count(*) filter (where value ->> 'action' = 'updated') into v_new, v_upd from jsonb_array_elements(v_out);
  update public.product_imports set created_count = created_count + v_new, updated_count = updated_count + v_upd,
    refused_count = refused_count + jsonb_array_length(v_err),
    errors = case when jsonb_array_length(errors) < 200 then errors || v_err else errors end
  where id = imp.id;
  return jsonb_build_object('import_id', imp.id, 'number', imp.number, 'created', v_new, 'updated', v_upd, 'refused', jsonb_array_length(v_err),
    'products', v_out, 'errors', v_err);
end $$;

-- ============ 4. Droits ============
do $$ declare f text; begin
  foreach f in array array['public.delete_products(uuid[])', 'public.restore_products(uuid[])', 'public.deleted_products(uuid)',
    'public.submit_products(uuid[])', 'public.import_products(uuid, jsonb, text, uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function private.next_sku(timestamptz), private.product_identity(), private.variant_identity(), private.order_item_sku(), private.import_number(jsonb, text, numeric, numeric)
  from public, anon, authenticated;
