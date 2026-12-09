-- Elengi Mall · 0006 · Commande depuis le panier, fiche produit complète, vitrine des boutiques,
-- avis vérifiés, certifications vérifiées, signalements, vues et ventes tenues par la base.

-- =====================================================================
-- 1. Profil public des boutiques et des produits
-- =====================================================================
alter table public.stores
  add column province text check (char_length(province) <= 80),
  add column year_established int check (year_established between 1900 and 2100),
  add column employees_range text check (employees_range in ('1-10','11-50','51-200','201-500','501-1000','1000+')),
  add column factory_area_m2 int check (factory_area_m2 between 1 and 10000000),
  add column main_markets text[] not null default '{}' check (cardinality(main_markets) <= 20),
  add column services text[] not null default '{}'
    check (services <@ array['oem','odm','obm','private_label','samples','design','packaging','logistics']::text[]),
  add column customization text[] not null default '{}'
    check (customization <@ array['minor','from_samples','from_designs','full']::text[]),
  add column contact_name text check (char_length(contact_name) <= 80),
  add column contact_title text check (char_length(contact_title) <= 80),
  add column contact_avatar_path text,
  add column trademark_verified boolean not null default false;

alter table public.products
  add column lead_times jsonb not null default '[]'::jsonb check (jsonb_typeof(lead_times) = 'array'),
  add column disclaimer text check (char_length(disclaimer) <= 2000),
  add column customization_note text check (char_length(customization_note) <= 1000),
  add column featured boolean not null default false,
  add column view_count int not null default 0;
create index products_feed_idx on public.products (is_sponsored desc, sold_count desc, created_at desc, id) where status = 'published';
create index products_store_featured_idx on public.products (store_id, featured) where status = 'published';

alter table public.reviews
  add column seller_reply text check (char_length(seller_reply) <= 2000),
  add column seller_replied_at timestamptz;
-- Un seul avis « boutique » par commande (les avis produit sont déjà uniques par commande et produit)
create unique index reviews_store_once_idx on public.reviews (order_id) where product_id is null;
create index reviews_product_recent_idx on public.reviews (product_id, created_at desc) where status = 'published';
create index reviews_store_recent_idx on public.reviews (store_id, created_at desc) where status = 'published';

-- Photos de la vitrine : bannières, entreprise, usine, clients (store-assets/{boutique}/…)
create table public.store_media (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('banner','company','factory','customers')),
  path text not null, caption text check (char_length(caption) <= 140), sort int not null default 0,
  created_at timestamptz not null default now());
create index store_media_store_idx on public.store_media (store_id, kind, sort);

create table public.store_faqs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  question text not null check (char_length(question) between 3 and 300),
  answer text not null check (char_length(answer) between 1 and 2000),
  sort int not null default 0, created_at timestamptz not null default now());
create index store_faqs_store_idx on public.store_faqs (store_id, sort);

-- Certifications : justificatif privé (kyc-documents/{boutique}/…), aperçu public facultatif (store-assets/{boutique}/…).
-- Affichées comme « vérifiées » seulement après examen par l'équipe.
create table public.certifications (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  issuer text check (char_length(issuer) <= 160), number text check (char_length(number) <= 120),
  valid_until date, document_path text not null, image_path text,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  note text, reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  created_at timestamptz not null default now());
create index certifications_store_idx on public.certifications (store_id, status);
create index certifications_product_idx on public.certifications (product_id);

create table public.product_reports (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('counterfeit','prohibited','misleading','wrong_info','scam','other')),
  details text check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','reviewed','actioned')),
  handled_by uuid references auth.users(id), created_at timestamptz not null default now(),
  unique (product_id, reporter_id));
create index product_reports_status_idx on public.product_reports (status, created_at desc);

-- Une vue par produit, visiteur et jour : le compteur public ne se gonfle pas en rechargeant la page
create table public.product_views (
  product_id uuid not null references public.products(id) on delete cascade,
  viewer text not null, day date not null default current_date,
  primary key (product_id, viewer, day));

-- =====================================================================
-- 2. Règles d'accès des nouvelles tables
-- =====================================================================
alter table public.store_media enable row level security;
alter table public.store_faqs enable row level security;
alter table public.certifications enable row level security;
alter table public.product_reports enable row level security;
alter table public.product_views enable row level security;
revoke insert, update, delete, truncate on public.store_media, public.store_faqs, public.certifications, public.product_reports from anon;
revoke all on public.product_views from anon, authenticated;

-- Lecture publique adossée aux règles des boutiques (visiteurs : boutiques vérifiées seulement)
create policy store_media_read on public.store_media for select to anon, authenticated
  using (exists (select 1 from public.stores s where s.id = store_id));
create policy store_media_insert on public.store_media for insert to authenticated
  with check (private.is_store_member(store_id) and split_part(path, '/', 1) = store_id::text);
create policy store_media_update on public.store_media for update to authenticated
  using (private.is_store_member(store_id))
  with check (private.is_store_member(store_id) and split_part(path, '/', 1) = store_id::text);
create policy store_media_delete on public.store_media for delete to authenticated using (private.is_store_member(store_id));

create policy store_faqs_read on public.store_faqs for select to anon, authenticated
  using (exists (select 1 from public.stores s where s.id = store_id));
create policy store_faqs_insert on public.store_faqs for insert to authenticated with check (private.is_store_member(store_id));
create policy store_faqs_update on public.store_faqs for update to authenticated
  using (private.is_store_member(store_id)) with check (private.is_store_member(store_id));
create policy store_faqs_delete on public.store_faqs for delete to authenticated using (private.is_store_member(store_id));

create policy certifications_read_public on public.certifications for select to anon, authenticated
  using (status = 'verified' and exists (select 1 from public.stores s where s.id = store_id and s.status = 'verified'));
create policy certifications_read_own on public.certifications for select to authenticated
  using (private.is_store_member(store_id) or (select private.has_permission('sellers.verify')));
create policy certifications_insert on public.certifications for insert to authenticated with check (
  private.is_store_owner(store_id) and status = 'pending'
  and (product_id is null or exists (select 1 from public.products p where p.id = product_id and p.store_id = certifications.store_id)));
create policy certifications_update on public.certifications for update to authenticated
  using ((select private.has_permission('sellers.verify'))) with check ((select private.has_permission('sellers.verify')));
create policy certifications_delete on public.certifications for delete to authenticated using (private.is_store_owner(store_id));

create policy product_reports_insert on public.product_reports for insert to authenticated with check (
  reporter_id = (select auth.uid()) and status = 'open' and exists (select 1 from public.products p where p.id = product_id));
create policy product_reports_read on public.product_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.has_permission('catalog.moderate')));
create policy product_reports_update on public.product_reports for update to authenticated
  using ((select private.has_permission('catalog.moderate'))) with check ((select private.has_permission('catalog.moderate')));

-- =====================================================================
-- 3. Gardes : ce que seuls l'équipe ou la base peuvent écrire
-- =====================================================================
-- « Marque déposée » : constatée par l'équipe ; fichiers de la vitrine rangés dans le dossier de la boutique
create or replace function private.guard_store_extra() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.contact_avatar_path is distinct from old.contact_avatar_path)
     and new.contact_avatar_path is not null and split_part(new.contact_avatar_path, '/', 1) <> new.id::text then
    raise exception 'Fichier non valide pour cette boutique' using errcode = '22023';
  end if;
  if auth.uid() is null or private.is_system() or private.has_permission('sellers.verify') then return new; end if;
  if tg_op = 'INSERT' then new.trademark_verified := false;
  else new.trademark_verified := old.trademark_verified; end if;
  return new;
end $$;
create trigger stores_guard_extra before insert or update on public.stores for each row execute function private.guard_store_extra();

-- Compteur de vues : écrit uniquement par track_product_view
create or replace function private.guard_product_extra() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then new.view_count := 0; else new.view_count := old.view_count; end if;
  return new;
end $$;
create trigger products_guard_extra before insert or update on public.products for each row execute function private.guard_product_extra();

-- Avis : publiés d'office, liés à un produit réellement acheté ; l'acheteur ne touche pas à la visibilité,
-- la modération ne touche pas au texte ; la réponse du vendeur passe par reply_review.
create or replace function private.guard_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.buyer_id := auth.uid(); new.status := 'published'; new.created_at := now();
    new.seller_reply := null; new.seller_replied_at := null;
    new.comment := nullif(left(btrim(coalesce(new.comment, '')), 2000), '');
    new.photo_paths := coalesce(new.photo_paths, '{}');
    if cardinality(new.photo_paths) > 6
       or exists (select 1 from unnest(new.photo_paths) x where split_part(x, '/', 1) <> auth.uid()::text) then
      raise exception 'Photos non valides (six au maximum, envoyées depuis votre compte)' using errcode = '22023';
    end if;
    if new.product_id is not null and not exists (
        select 1 from public.order_items i where i.order_id = new.order_id and i.product_id = new.product_id) then
      raise exception 'Ce produit ne fait pas partie de cette commande' using errcode = '22023';
    end if;
    return new;
  end if;
  new.id := old.id; new.order_id := old.order_id; new.product_id := old.product_id; new.store_id := old.store_id;
  new.buyer_id := old.buyer_id; new.created_at := old.created_at;
  new.seller_reply := old.seller_reply; new.seller_replied_at := old.seller_replied_at;
  if old.buyer_id = auth.uid() then
    new.status := old.status;
    new.comment := nullif(left(btrim(coalesce(new.comment, '')), 2000), '');
    new.photo_paths := coalesce(new.photo_paths, '{}');
    if cardinality(new.photo_paths) > 6
       or exists (select 1 from unnest(new.photo_paths) x where split_part(x, '/', 1) <> auth.uid()::text) then
      raise exception 'Photos non valides (six au maximum, envoyées depuis votre compte)' using errcode = '22023';
    end if;
  else
    new.rating := old.rating; new.comment := old.comment; new.photo_paths := old.photo_paths;
  end if;
  return new;
end $$;
create trigger reviews_guard before insert or update on public.reviews for each row execute function private.guard_review();

create or replace function private.after_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify((select owner_id from public.stores where id = new.store_id), 'review_received',
                         'Nouvel avis : ' || new.rating || '/5', left(new.comment, 140),
                         jsonb_build_object('review_id', new.id, 'product_id', new.product_id));
  return null;
end $$;
create trigger reviews_after_insert after insert on public.reviews for each row execute function private.after_review();

-- Certifications : toujours « en attente » à l'envoi ; seule l'équipe les vérifie
create or replace function private.guard_certification() returns trigger
language plpgsql set search_path = '' as $$
begin
  if split_part(new.document_path, '/', 1) <> new.store_id::text
     or (new.image_path is not null and split_part(new.image_path, '/', 1) <> new.store_id::text) then
    raise exception 'Fichier non valide pour cette boutique' using errcode = '22023';
  end if;
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.note := null; new.reviewed_by := null; new.reviewed_at := null; new.created_at := now();
    return new;
  end if;
  new.store_id := old.store_id; new.product_id := old.product_id; new.document_path := old.document_path;
  if new.status is distinct from old.status then new.reviewed_by := auth.uid(); new.reviewed_at := now(); end if;
  return new;
end $$;
create trigger certifications_guard before insert or update on public.certifications for each row execute function private.guard_certification();

create or replace function private.after_certification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status in ('verified','rejected') then
    perform private.notify((select owner_id from public.stores where id = new.store_id), 'certification_' || new.status,
                           case new.status when 'verified' then 'Certification vérifiée : ' else 'Certification refusée : ' end || new.name,
                           new.note, jsonb_build_object('certification_id', new.id));
  end if;
  return null;
end $$;
create trigger certifications_after_update after update on public.certifications for each row execute function private.after_certification();

-- Journal : décisions de l'équipe
create trigger certifications_audit_status after update on public.certifications
  for each row when (old.status is distinct from new.status) execute function private.audit();
create trigger reviews_audit_status after update on public.reviews
  for each row when (old.status is distinct from new.status) execute function private.audit();
create trigger product_reports_audit_status after update on public.product_reports
  for each row when (old.status is distinct from new.status) execute function private.audit();

-- Quantités vendues : comptées quand une commande est payée, retirées si elle est annulée ou remboursée
create or replace function private.track_sales() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_was boolean; v_is boolean; v_prev text;
begin
  v_was := old.status in ('paid','preparing','shipped','delivered','completed','disputed');
  v_is := new.status in ('paid','preparing','shipped','delivered','completed','disputed');
  if v_was = v_is then return null; end if;
  v_prev := private.enter_system();
  update public.products p set sold_count = greatest(0, p.sold_count + case when v_is then x.q else -x.q end)
    from (select i.product_id, sum(i.quantity)::int as q from public.order_items i
           where i.order_id = new.id and i.product_id is not null group by i.product_id) x
   where p.id = x.product_id;
  perform private.leave_system(v_prev);
  return null;
end $$;
create trigger orders_track_sales after update of status on public.orders
  for each row when (old.status is distinct from new.status) execute function private.track_sales();

-- =====================================================================
-- 4. Fonctions de lecture pour l'application (fiche produit, boutique, avis, flux)
-- =====================================================================
create or replace function private.mask_name(p text) returns text
language sql immutable set search_path = '' as $$
  select case when char_length(n) <= 1 then coalesce(nullif(n, ''), 'A') || '***'
              else left(n, 1) || '***' || right(n, 1) end
  from (select regexp_replace(btrim(coalesce(p, '')), '[^[:alnum:]]+$', '') as n) x;
$$;

create or replace function private.to_usd(p_amount numeric, p_cur text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_cur = 'USD' then p_amount
              else p_amount * coalesce(
                (select r.rate from public.latest_exchange_rates r where r.base = p_cur and r.quote = 'USD'),
                (select 1 / r.rate from public.latest_exchange_rates r where r.base = 'USD' and r.quote = p_cur)) end;
$$;

-- Champs publics d'une boutique (jamais les informations légales ni les notes internes)
create or replace function private.store_public(st public.stores) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', st.id, 'name', st.name, 'slug', st.slug, 'seller_type', st.seller_type, 'description', st.description,
    'logo_path', st.logo_path, 'banner_path', st.banner_path, 'country_code', st.country_code, 'province', st.province,
    'city', st.city, 'status', st.status, 'verified', st.status = 'verified', 'verified_at', st.verified_at,
    'rating', st.rating, 'rating_count', st.rating_count, 'followers_count', st.followers_count, 'joined_at', st.created_at,
    'year_established', st.year_established, 'employees_range', st.employees_range, 'factory_area_m2', st.factory_area_m2,
    'main_markets', to_jsonb(st.main_markets), 'services', to_jsonb(st.services), 'customization', to_jsonb(st.customization),
    'contact_name', st.contact_name, 'contact_title', st.contact_title, 'contact_avatar_path', st.contact_avatar_path,
    'trademark_verified', st.trademark_verified, 'calls_enabled', st.calls_enabled);
$$;

-- Indicateurs calculés sur l'activité réelle (12 derniers mois ; 90 jours pour la réactivité)
create or replace function private.store_stats(p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ord as (
    select o.id, o.buyer_id, o.total, o.currency, o.paid_at, o.shipped_at
      from public.orders o
     where o.store_id = p_store and o.paid_at is not null and o.paid_at > now() - interval '365 days'
       and o.status in ('paid','preparing','shipped','delivered','completed','disputed')),
  ship as (
    select o.paid_at, o.shipped_at,
           o.paid_at + make_interval(days => coalesce((
             select max(p.lead_max_days) from public.order_items i join public.products p on p.id = i.product_id
              where i.order_id = o.id), 15)) as deadline
      from ord o),
  conv as (
    select c.id, c.buyer_id,
           (select min(m.created_at) from public.messages m
             where m.conversation_id = c.id and m.sender_id = c.buyer_id and m.created_at > now() - interval '90 days') as asked
      from public.conversations c where c.store_id = p_store),
  resp as (
    select cv.asked,
           (select min(m.created_at) from public.messages m
             where m.conversation_id = cv.id and m.created_at > cv.asked and m.sender_id is not null
               and m.sender_id <> cv.buyer_id and m.kind <> 'system') as answered
      from conv cv where cv.asked is not null),
  cat as (
    select p.category_id from public.products p
     where p.store_id = p_store and p.status = 'published' and p.category_id is not null
     group by p.category_id order by count(*) desc, p.category_id limit 1),
  sales as (
    select pr.store_id, sum(i.quantity) as q
      from public.order_items i
      join public.orders o on o.id = i.order_id
      join public.products pr on pr.id = i.product_id
     where pr.category_id = (select category_id from cat) and o.paid_at > now() - interval '365 days'
       and o.status in ('paid','preparing','shipped','delivered','completed','disputed')
     group by pr.store_id),
  ranked as (select store_id, rank() over (order by q desc) as rk from sales)
  select jsonb_build_object(
    'buyers_served', (select count(distinct buyer_id) from ord),
    'orders_12m', (select count(*) from ord),
    'revenue_usd_12m', (select round(sum(private.to_usd(total, currency)), 2) from ord),
    'on_time_rate', (select case when count(*) filter (where shipped_at is not null or deadline < now()) > 0
                            then round(count(*) filter (where shipped_at is not null and shipped_at <= deadline)::numeric
                                       / count(*) filter (where shipped_at is not null or deadline < now()), 4) end from ship),
    'avg_ship_days', (select round((avg(extract(epoch from (shipped_at - paid_at))) / 86400.0)::numeric, 1)
                        from ship where shipped_at is not null),
    'dispute_rate', (select case when count(*) > 0
                            then round((select count(distinct d.order_id) from public.disputes d where d.order_id in (select id from ord))::numeric
                                       / count(*), 4) end from ord),
    'response_minutes', (select round((percentile_cont(0.5) within group (order by extract(epoch from (answered - asked)) / 60.0))::numeric)
                           from resp where answered is not null),
    'response_rate', (select case when count(*) > 0
                             then round(count(*) filter (where answered <= asked + interval '24 hours')::numeric / count(*), 4) end from resp),
    'active_recently', exists (select 1 from public.conversations c join public.messages m on m.conversation_id = c.id
                                where c.store_id = p_store and m.created_at > now() - interval '30 minutes'
                                  and m.sender_id is not null and m.sender_id <> c.buyer_id),
    'top_category', (select jsonb_build_object('id', c.id, 'name', c.name, 'rank', (select rk from ranked where store_id = p_store))
                       from public.categories c where c.id = (select category_id from cat)));
$$;

create or replace function private.store_certifications(p_store uuid, p_product uuid, p_all boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'issuer', c.issuer, 'number', c.number,
           'valid_until', c.valid_until, 'image_path', c.image_path,
           'scope', case when c.product_id is null then 'store' else 'product' end, 'product_id', c.product_id)
           order by (c.product_id is null), c.created_at), '[]'::jsonb)
    from public.certifications c
   where c.store_id = p_store and c.status = 'verified' and (c.valid_until is null or c.valid_until >= current_date)
     and (p_all or c.product_id is null or c.product_id = p_product);
$$;

-- Avis publiés : nom masqué (B***s), pays, acheteur régulier, réponse du vendeur
create or replace function public.list_reviews(p_product uuid default null, p_store uuid default null, p_rating int default null,
  p_with_photos boolean default false, p_limit int default 20, p_offset int default 0)
returns table (id uuid, rating int, comment text, photo_paths text[], created_at timestamptz, buyer_label text, buyer_country text,
  repeat_buyer boolean, seller_reply text, seller_replied_at timestamptz, product_id uuid, product_title text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.rating, r.comment, r.photo_paths, r.created_at,
         private.mask_name(coalesce(pf.full_name, 'Acheteur')), pf.country_code,
         (select count(*) from public.orders o where o.buyer_id = r.buyer_id and o.store_id = r.store_id
            and o.status in ('delivered','completed')) >= 2,
         r.seller_reply, r.seller_replied_at, r.product_id, p.title
    from public.reviews r
    left join public.profiles pf on pf.id = r.buyer_id
    left join public.products p on p.id = r.product_id
   where r.status = 'published' and (p_product is not null or p_store is not null)
     and (p_product is null or r.product_id = p_product) and (p_store is null or r.store_id = p_store)
     and (p_rating is null or r.rating = p_rating)
     and (not coalesce(p_with_photos, false) or cardinality(r.photo_paths) > 0)
     and exists (select 1 from public.stores s where s.id = r.store_id and s.status = 'verified')
   order by r.created_at desc, r.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.review_summary(p_product uuid default null, p_store uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'avg', coalesce(round(avg(r.rating)::numeric, 2), 0), 'count', count(*),
    'with_photos', count(*) filter (where cardinality(r.photo_paths) > 0),
    'last_90d', count(*) filter (where r.created_at > now() - interval '90 days'),
    'dist', jsonb_build_object('5', count(*) filter (where r.rating = 5), '4', count(*) filter (where r.rating = 4),
                               '3', count(*) filter (where r.rating = 3), '2', count(*) filter (where r.rating = 2),
                               '1', count(*) filter (where r.rating = 1)))
    from public.reviews r
   where r.status = 'published' and (p_product is not null or p_store is not null)
     and (p_product is null or r.product_id = p_product) and (p_store is null or r.store_id = p_store)
     and exists (select 1 from public.stores s where s.id = r.store_id and s.status = 'verified');
$$;

-- Fiche produit complète en un appel (visiteurs : produit publié d'une boutique vérifiée ; vendeur et modération : aperçu)
create or replace function public.product_page(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.products%rowtype; st public.stores%rowtype; v_uid uuid := auth.uid();
begin
  select * into v from public.products where id = p_product;
  if not found then return null; end if;
  select * into st from public.stores where id = v.store_id;
  if not (v.status = 'published' and st.status = 'verified')
     and (v_uid is null or not (private.is_store_member(v.store_id) or private.has_permission('catalog.moderate'))) then
    return null;
  end if;
  return jsonb_build_object(
    'product', to_jsonb(v) - 'search' - 'reviewed_by' - 'reviewed_at' - 'status_note',
    'media', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'path', m.path, 'kind', m.kind) order by m.sort, m.created_at), '[]'::jsonb)
                from public.product_media m where m.product_id = v.id),
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('min_qty', t.min_qty, 'unit_price', t.unit_price) order by t.min_qty), '[]'::jsonb)
                from public.price_tiers t where t.product_id = v.id),
    'variants', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'options', x.options, 'price', x.price, 'stock', x.stock)
                   order by x.created_at, x.name), '[]'::jsonb) from public.product_variants x where x.product_id = v.id),
    'category', (select jsonb_build_object('id', c.id, 'name', c.name) from public.categories c where c.id = v.category_id),
    'store', private.store_public(st) || jsonb_build_object('stats', private.store_stats(st.id),
               'product_count', (select count(*) from public.products x where x.store_id = st.id and x.status = 'published')),
    'certifications', private.store_certifications(st.id, v.id, false),
    'reviews', public.review_summary(v.id, null),
    'store_reviews', public.review_summary(null, st.id),
    'latest_reviews', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from public.list_reviews(v.id, null, null, false, 3, 0) r),
    'latest_store_reviews', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from public.list_reviews(null, st.id, null, false, 3, 0) r),
    'faqs', (select coalesce(jsonb_agg(jsonb_build_object('q', f.question, 'a', f.answer) order by f.sort, f.created_at), '[]'::jsonb)
               from public.store_faqs f where f.store_id = st.id),
    'company_media', (select coalesce(jsonb_agg(jsonb_build_object('path', m.path, 'kind', m.kind, 'caption', m.caption) order by m.sort, m.created_at), '[]'::jsonb)
                        from public.store_media m where m.store_id = st.id and m.kind in ('company','factory','customers')),
    'is_favorite', v_uid is not null and exists (select 1 from public.favorites f where f.user_id = v_uid and f.product_id = v.id),
    'protection', (select s.value from public.platform_settings s where s.key = 'order_protection'),
    'payment_methods', (select s.value from public.platform_settings s where s.key = 'accepted_payment_methods'),
    'support_email', (select s.value from public.platform_settings s where s.key = 'support_email'),
    'buyer_country', (select pf.country_code from public.profiles pf where pf.id = v_uid));
end $$;

create or replace function public.store_profile(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.stores%rowtype; v_uid uuid := auth.uid();
begin
  select * into st from public.stores where id = p_store;
  if not found then return null; end if;
  if st.status <> 'verified' and (v_uid is null or not (private.is_store_member(st.id) or private.has_permission('sellers.read'))) then
    return null;
  end if;
  return private.store_public(st) || jsonb_build_object(
    'stats', private.store_stats(st.id),
    'reviews', public.review_summary(null, st.id),
    'media', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'path', m.path, 'caption', m.caption) order by m.sort, m.created_at), '[]'::jsonb)
                from public.store_media m where m.store_id = st.id),
    'faqs', (select coalesce(jsonb_agg(jsonb_build_object('q', f.question, 'a', f.answer) order by f.sort, f.created_at), '[]'::jsonb)
               from public.store_faqs f where f.store_id = st.id),
    'certifications', private.store_certifications(st.id, null, true),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'count', x.n) order by x.n desc, c.sort), '[]'::jsonb)
                     from (select category_id, count(*) as n from public.products
                            where store_id = st.id and status = 'published' and category_id is not null group by category_id) x
                     join public.categories c on c.id = x.category_id),
    'product_count', (select count(*) from public.products where store_id = st.id and status = 'published'),
    'featured_count', (select count(*) from public.products where store_id = st.id and status = 'published' and featured),
    'is_following', v_uid is not null and exists (select 1 from public.store_follows f where f.user_id = v_uid and f.store_id = st.id));
end $$;

-- Catalogue en pages (défilement sans fin), filtres et tris ; ordre stable grâce à l'identifiant final
create or replace function public.browse_products(
  p_query text default null, p_category uuid default null, p_store uuid default null, p_featured boolean default null,
  p_exclude uuid default null, p_sort text default 'popular', p_limit int default 20, p_offset int default 0)
returns setof public.products language sql stable security invoker set search_path = '' as $$
  select p.* from public.products p
  join public.stores s on s.id = p.store_id
  where p.status = 'published' and s.status = 'verified'
    and (p_store is null or p.store_id = p_store)
    and (p_exclude is null or p.id <> p_exclude)
    and (p_featured is null or p.featured = p_featured)
    and (p_category is null or p.category_id = p_category
         or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
    and (coalesce(trim(p_query), '') = ''
         or p.search @@ websearch_to_tsquery('simple', p_query)
         or p.title operator(extensions.%) p_query
         or p.title ilike '%' || p_query || '%')
  order by
    case when p_sort = 'relevance' and coalesce(trim(p_query), '') <> ''
         then ts_rank(p.search, websearch_to_tsquery('simple', p_query)) + extensions.similarity(p.title, p_query) end desc nulls last,
    case when p_sort = 'price_asc' then p.price_min end asc nulls last,
    case when p_sort = 'price_desc' then p.price_max end desc nulls last,
    case when p_sort = 'new' then p.created_at end desc nulls last,
    case when p_sort = 'views' then p.view_count end desc nulls last,
    p.is_sponsored desc, p.sold_count desc, p.rating_count desc, p.created_at desc, p.id
  limit least(greatest(coalesce(p_limit, 20), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Bandeaux de la fiche produit : même fournisseur, meilleures ventes, « nos clients ont aussi aimé », autres produits
create or replace function public.related_products(p_product uuid, p_scope text, p_limit int default 12, p_offset int default 0)
returns setof public.products language plpgsql stable security definer set search_path = '' as $$
declare v public.products%rowtype; v_lim int := least(greatest(coalesce(p_limit, 12), 1), 60); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  select * into v from public.products where id = p_product;
  if not found then return; end if;
  if p_scope = 'store_similar' then
    return query select p.* from public.products p join public.stores s on s.id = p.store_id
      where p.store_id = v.store_id and p.id <> v.id and p.status = 'published' and s.status = 'verified'
      order by (p.category_id is not distinct from v.category_id) desc, p.sold_count desc, p.rating desc, p.created_at desc, p.id
      limit v_lim offset v_off;
  elsif p_scope = 'store_best' then
    return query select p.* from public.products p join public.stores s on s.id = p.store_id
      where p.store_id = v.store_id and p.id <> v.id and p.status = 'published' and s.status = 'verified'
      order by p.sold_count desc, p.view_count desc, p.rating desc, p.created_at desc, p.id
      limit v_lim offset v_off;
  elsif p_scope = 'store_featured' then
    return query select p.* from public.products p join public.stores s on s.id = p.store_id
      where p.store_id = v.store_id and p.id <> v.id and p.status = 'published' and s.status = 'verified'
      order by p.featured desc, p.sold_count desc, p.created_at desc, p.id
      limit v_lim offset v_off;
  elsif p_scope = 'also_liked' then
    return query
      with buyers as (
        select distinct o.buyer_id from public.order_items i join public.orders o on o.id = i.order_id
         where i.product_id = v.id and o.status in ('paid','preparing','shipped','delivered','completed')),
      co as (
        select i.product_id, sum(i.quantity) as q from public.order_items i join public.orders o on o.id = i.order_id
         where o.buyer_id in (select buyer_id from buyers) and o.status in ('paid','preparing','shipped','delivered','completed')
           and i.product_id is not null and i.product_id <> v.id
         group by i.product_id)
      select p.* from public.products p
        join public.stores s on s.id = p.store_id
        left join co on co.product_id = p.id
       where p.id <> v.id and p.status = 'published' and s.status = 'verified'
         and (co.product_id is not null or p.category_id is not distinct from v.category_id)
       order by co.q desc nulls last, (p.store_id <> v.store_id) desc, p.sold_count desc, p.rating desc, p.created_at desc, p.id
       limit v_lim offset v_off;
  else
    return query select p.* from public.products p join public.stores s on s.id = p.store_id
      where p.id <> v.id and p.status = 'published' and s.status = 'verified'
      order by (p.category_id is not distinct from v.category_id) desc, p.is_sponsored desc, p.sold_count desc, p.created_at desc, p.id
      limit v_lim offset v_off;
  end if;
end $$;

-- =====================================================================
-- 5. Actions : vue d'un produit, réponse du vendeur à un avis, commande depuis le panier
-- =====================================================================
create or replace function public.track_product_view(p_product uuid, p_device text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_viewer text; v_store uuid; v_prev text; v_rows int;
begin
  v_viewer := coalesce(auth.uid()::text,
                       'd:' || nullif(left(regexp_replace(coalesce(p_device, ''), '[^A-Za-z0-9_-]', '', 'g'), 64), ''));
  if v_viewer is null then return; end if;
  select p.store_id into v_store from public.products p join public.stores s on s.id = p.store_id
   where p.id = p_product and p.status = 'published' and s.status = 'verified';
  if not found then return; end if;
  if auth.uid() is not null and private.is_store_member(v_store) then return; end if;
  insert into public.product_views (product_id, viewer, day) values (p_product, v_viewer, current_date) on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_prev := private.enter_system();
    update public.products set view_count = view_count + 1 where id = p_product;
    perform private.leave_system(v_prev);
  end if;
end $$;

create or replace function public.reply_review(p_review uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reviews%rowtype; v_text text := nullif(left(btrim(coalesce(p_reply, '')), 2000), ''); v_prev text;
begin
  select * into r from public.reviews where id = p_review;
  if not found or auth.uid() is null or not private.is_store_member(r.store_id) then
    raise exception 'Avis introuvable pour votre boutique' using errcode = '42501';
  end if;
  v_prev := private.enter_system();
  update public.reviews set seller_reply = v_text, seller_replied_at = case when v_text is null then null else now() end where id = r.id;
  perform private.leave_system(v_prev);
  if v_text is not null then
    perform private.notify(r.buyer_id, 'review_reply', 'Le vendeur a répondu à votre avis', left(v_text, 140),
                           jsonb_build_object('review_id', r.id, 'product_id', r.product_id));
  end if;
end $$;

-- Commande directe depuis le panier : prix recalculés par la base à partir des paliers ; l'option choisie est reprise
create or replace function public.checkout_store_cart(p_store uuid, p_address jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_order uuid; v_cur text; v_sub numeric(14,2) := 0; v_rate numeric;
  v_price numeric(14,2); v_owner uuid; v_n int := 0; r record;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  select owner_id into v_owner from public.stores where id = p_store and status = 'verified';
  if not found then raise exception 'Boutique indisponible' using errcode = '22023'; end if;
  if private.is_store_member(p_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
  select coalesce((value #>> '{}')::numeric, 0) into v_rate from public.platform_settings where key = 'commission_rate';
  v_rate := coalesce(v_rate, 0);
  for r in select ci.qty, ci.variant_id, pv.name as variant_name, p.id as product_id, p.title, p.moq, p.currency, p.status
             from public.cart_items ci
             join public.products p on p.id = ci.product_id
             left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
            where ci.user_id = v_uid and p.store_id = p_store order by ci.created_at loop
    if r.status <> 'published' then raise exception '« % » n''est plus disponible', r.title using errcode = '22023'; end if;
    if r.variant_id is not null and r.variant_name is null then raise exception 'Option invalide pour « % »', r.title using errcode = '22023'; end if;
    if r.qty < r.moq then raise exception 'Commande minimale pour « % » : %', r.title, r.moq using errcode = '22023'; end if;
    if v_cur is null then v_cur := r.currency;
    elsif v_cur <> r.currency then raise exception 'Produits en devises différentes : commandez-les séparément' using errcode = '22023'; end if;
    v_price := null;
    select unit_price into v_price from public.price_tiers where product_id = r.product_id and min_qty <= r.qty order by min_qty desc limit 1;
    if v_price is null then raise exception 'Prix indisponible pour « % »', r.title using errcode = '22023'; end if;
    if v_order is null then
      insert into public.orders (buyer_id, store_id, currency, subtotal, total, commission_rate, shipping_address)
      values (v_uid, p_store, v_cur, 0, 0, v_rate, coalesce(p_address, '{}'::jsonb)) returning id into v_order;
    end if;
    insert into public.order_items (order_id, product_id, description, quantity, unit_price)
    values (v_order, r.product_id, left(r.title || coalesce(' — ' || r.variant_name, ''), 300), r.qty, v_price);
    v_sub := v_sub + round(r.qty * v_price, 2); v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Votre panier ne contient aucun produit de cette boutique' using errcode = '22023'; end if;
  update public.orders set subtotal = v_sub, total = v_sub, commission_amount = round(v_sub * v_rate, 2) where id = v_order;
  delete from public.cart_items ci using public.products p where ci.product_id = p.id and ci.user_id = v_uid and p.store_id = p_store;
  perform private.notify(v_owner, 'order_created', 'Nouvelle commande', null, jsonb_build_object('order_id', v_order));
  return v_order;
end $$;

-- =====================================================================
-- 6. Réglages affichés sur la fiche produit, fichiers vidéo, droits d'exécution
-- =====================================================================
-- Moyens de paiement réellement en service (à compléter dans la console quand un prestataire est branché)
insert into public.platform_settings (key, value) values
  ('accepted_payment_methods', '["bank_transfer"]'),
  ('order_protection', '{
    "secure_payment": {"title": {"fr": "Paiements sécurisés", "en": "Secure payments", "ln": "Kofuta na libateli", "sw": "Malipo salama"},
      "body": {"fr": "Vous payez Elengi Mall, jamais le vendeur directement. Le montant est bloqué par Elengi Mall et n’est reversé au vendeur qu’après la livraison.",
               "en": "You pay Elengi Mall, never the seller directly. The amount is held by Elengi Mall and only paid out to the seller after delivery.",
               "ln": "Ofutaka Elengi Mall, kofuta moteki mbala moko te. Elengi Mall ebombaka mbongo yango mpe epesaka yango na moteki kaka nsima ya kozwa biloko.",
               "sw": "Unalipa Elengi Mall, kamwe si muuzaji moja kwa moja. Kiasi kinashikiliwa na Elengi Mall na hulipwa kwa muuzaji baada ya kufikishwa tu."}},
    "refund_policy": {"title": {"fr": "Politique de remboursement", "en": "Refund policy", "ln": "Kozongisa mbongo", "sw": "Sera ya kurejesha pesa"},
      "body": {"fr": "Commande non reçue, non conforme ou endommagée : signalez le problème depuis « Mes commandes ». Après examen par l’équipe, vous pouvez être remboursé.",
               "en": "Order not received, not as described or damaged: report the problem from “My orders”. After review by our team, you can be refunded.",
               "ln": "Soki ozwi komandi te, ekokani te to ebebi : yebisa likambo na « Bakomandi na ngai ». Nsima ya botali ya ekipi, bakoki kozongisela yo mbongo.",
               "sw": "Agizo halikufika, haliendani na maelezo au limeharibika: ripoti tatizo kutoka “Maagizo yangu”. Baada ya timu kukagua, unaweza kurejeshewa pesa."}},
    "support": {"title": {"fr": "Service client", "en": "Customer service", "ln": "Lisalisi ya bakiliya", "sw": "Huduma kwa wateja"},
      "body": {"fr": "L’équipe Elengi Mall vous accompagne pour vos commandes, paiements et litiges.",
               "en": "The Elengi Mall team helps you with orders, payments and disputes.",
               "ln": "Ekipi ya Elengi Mall esalisaka yo mpo na bakomandi, kofuta mpe bantembe.",
               "sw": "Timu ya Elengi Mall inakusaidia kwa maagizo, malipo na migogoro."}},
    "data_privacy": {"title": {"fr": "Confidentialité des données", "en": "Data privacy", "ln": "Kobatela ba sango na yo", "sw": "Faragha ya data"},
      "body": {"fr": "Votre numéro et votre e-mail ne sont jamais montrés aux vendeurs : vos échanges restent dans Elengi Mall.",
               "en": "Your phone number and email are never shown to sellers: your conversations stay inside Elengi Mall.",
               "ln": "Nimero na yo mpe e-mail na yo emonisamaka na bateki te : masolo na yo etikalaka na kati ya Elengi Mall.",
               "sw": "Namba yako ya simu na barua pepe hazionyeshwi kwa wauzaji kamwe: mazungumzo yako yanabaki ndani ya Elengi Mall."}}
  }')
on conflict (key) do nothing;

-- Vidéos de présentation des produits (MP4, MOV, WebM ; 50 Mo) ; photos des avis rangées dans avatars/{acheteur}/avis/ (5 Mo)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-media', 'product-media', true, 52428800, array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm']),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

revoke execute on function public.reply_review(uuid, text), public.checkout_store_cart(uuid, jsonb) from public, anon;
grant execute on function public.reply_review(uuid, text), public.checkout_store_cart(uuid, jsonb) to authenticated;
grant execute on function public.product_page(uuid), public.store_profile(uuid),
  public.browse_products(text, uuid, uuid, boolean, uuid, text, int, int), public.related_products(uuid, text, int, int),
  public.list_reviews(uuid, uuid, int, boolean, int, int), public.review_summary(uuid, uuid),
  public.track_product_view(uuid, text) to anon, authenticated;
