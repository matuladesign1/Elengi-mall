-- Candidatures vendeur (envoyées depuis l'application, examinées dans la console) et parrainage.
create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text,
  phone_country text not null default '+243' check (char_length(phone_country) <= 6),
  phone text not null check (char_length(phone) between 5 and 20),
  company_name text not null check (char_length(company_name) between 2 and 120),
  business_type text check (business_type is null or business_type in ('retailer','wholesaler','manufacturer','distributor','importer','artisan','company')),
  city text check (city is null or char_length(city) <= 80),
  country_code text default 'CD' check (country_code is null or char_length(country_code) <= 3),
  products text check (products is null or char_length(products) <= 600),
  status text not null default 'pending' check (status in ('pending','contacted','approved','rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 600),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  store_id uuid references public.stores(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists seller_applications_one_open on public.seller_applications(user_id) where status in ('pending','contacted');
create index if not exists seller_applications_status on public.seller_applications(status, created_at desc);
alter table public.seller_applications enable row level security;
create policy sa_insert_own on public.seller_applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and reviewed_by is null and store_id is null and admin_note is null);
create policy sa_select on public.seller_applications for select to authenticated
  using (user_id = (select auth.uid()) or private.has_permission('sellers.read') or private.has_permission('sellers.verify'));
create policy sa_update_staff on public.seller_applications for update to authenticated
  using (private.has_permission('sellers.verify')) with check (private.has_permission('sellers.verify'));

create or replace function private.seller_application_events() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    select up.email into new.email from public.user_private up where up.user_id = new.user_id;
    return new;
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.reviewed_by := coalesce(auth.uid(), new.reviewed_by);
    new.reviewed_at := now();
    insert into public.notifications (user_id, kind, title, body, data)
    values (new.user_id, 'seller_application',
      case new.status when 'approved' then 'Votre boutique Elengi Mall est ouverte' when 'contacted' then 'Votre candidature vendeur est en cours'
        when 'rejected' then 'Votre candidature vendeur' else 'Candidature vendeur' end,
      case new.status when 'approved' then 'Bienvenue parmi les vendeurs. Ouvrez l''espace vendeur pour ajouter vos produits.'
        when 'contacted' then 'Notre équipe va vous contacter pour compléter quelques informations.'
        when 'rejected' then coalesce(nullif(new.admin_note, ''), 'Votre candidature n''a pas été retenue pour le moment.') else '' end,
      jsonb_build_object('application_id', new.id, 'status', new.status, 'store_id', new.store_id));
  end if;
  return new;
end $$;
create trigger seller_applications_before before insert or update on public.seller_applications
  for each row execute function private.seller_application_events();

create or replace function private.seller_application_notify_staff() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  insert into public.notifications (user_id, kind, title, body, data)
  select distinct ur.user_id, 'staff_seller_application', 'Nouvelle candidature vendeur', new.company_name || ' · ' || new.full_name, jsonb_build_object('application_id', new.id)
  from public.user_roles ur
  where ur.role_key in ('owner','super_admin')
     or exists (select 1 from public.role_permissions rp where rp.role_key = ur.role_key and rp.permission_key = 'sellers.verify');
  return null;
end $$;
create trigger seller_applications_after_insert after insert on public.seller_applications
  for each row execute function private.seller_application_notify_staff();

-- Parrainage : un code par compte, un parrain par compte
create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{6,10}$'),
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
create policy rc_select_own on public.referral_codes for select to authenticated using (user_id = (select auth.uid()));
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_id uuid not null unique references auth.users(id) on delete cascade,
  code text not null,
  created_at timestamptz not null default now(),
  check (referrer_id <> referred_id)
);
create index if not exists referrals_referrer on public.referrals(referrer_id, created_at desc);
alter table public.referrals enable row level security;
create policy ref_select on public.referrals for select to authenticated
  using (referrer_id = (select auth.uid()) or referred_id = (select auth.uid()) or private.has_permission('users.read'));
create or replace function private.new_referral_code() returns text
language plpgsql set search_path to '' as $$
declare v text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  loop
    v := 'EM';
    for i in 1..6 loop v := v || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.referral_codes where code = v);
  end loop;
  return v;
end $$;

create or replace function public.my_referral() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_code text; v_count int; v_recent jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select code into v_code from public.referral_codes where user_id = v_uid;
  if v_code is null then
    v_code := private.new_referral_code();
    insert into public.referral_codes(user_id, code) values (v_uid, v_code) on conflict (user_id) do nothing;
    select code into v_code from public.referral_codes where user_id = v_uid;
  end if;
  select count(*) into v_count from public.referrals where referrer_id = v_uid;
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) into v_recent from (
    select jsonb_build_object('name', coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'Membre'), 'created_at', r.created_at,
      'is_seller', exists (select 1 from public.store_members sm where sm.user_id = r.referred_id)) x
    from public.referrals r left join public.profiles p on p.id = r.referred_id
    where r.referrer_id = v_uid order by r.created_at desc limit 20) s;
  return jsonb_build_object('code', v_code, 'count', v_count, 'recent', v_recent,
    'referred_by', exists (select 1 from public.referrals where referred_id = v_uid));
end $$;
revoke all on function public.my_referral() from public, anon;
grant execute on function public.my_referral() to authenticated;

create or replace function public.claim_referral(p_code text) returns text
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_ref uuid; v_created timestamptz;
begin
  if v_uid is null then return 'not_authenticated'; end if;
  select user_id into v_ref from public.referral_codes where code = upper(trim(p_code));
  if v_ref is null then return 'invalid'; end if;
  if v_ref = v_uid then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = v_uid) then return 'already'; end if;
  select created_at into v_created from auth.users where id = v_uid;
  if v_created < now() - interval '30 days' then return 'too_late'; end if;
  insert into public.referrals(referrer_id, referred_id, code) values (v_ref, v_uid, upper(trim(p_code)));
  insert into public.notifications (user_id, kind, title, body, data)
  values (v_ref, 'referral', 'Nouveau filleul', 'Une personne a rejoint Elengi Mall avec votre code.', '{}'::jsonb);
  return 'ok';
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- Code de parrainage passé à l'inscription (metadata « ref »)
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare v_lang text := coalesce(new.raw_user_meta_data->>'lang', 'fr'); v_code text := upper(trim(coalesce(new.raw_user_meta_data->>'ref', ''))); v_ref uuid;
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
  if v_code <> '' then
    begin
      select user_id into v_ref from public.referral_codes where code = v_code;
      if v_ref is not null and v_ref <> new.id then
        insert into public.referrals(referrer_id, referred_id, code) values (v_ref, new.id, v_code) on conflict do nothing;
        insert into public.notifications (user_id, kind, title, body, data)
        values (v_ref, 'referral', 'Nouveau filleul', 'Une personne a rejoint Elengi Mall avec votre code.', '{}'::jsonb);
      end if;
    exception when others then null;
    end;
  end if;
  return new;
end $function$;
