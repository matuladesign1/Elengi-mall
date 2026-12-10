-- Elengi Mall · 0016 · Hiérarchie de l'équipe, anti-auto-attribution et double validation des versements
-- 1. Chaque rôle a un niveau (rank) : 0 propriétaire, 10 super admin, 20 admin global, 30 admin pays,
--    40 admin de département, 50 responsable de département, 60 employé et rôles métier, 70 agent
--    d'assistance, 100 rôles clients. On ne peut attribuer ou retirer que des rôles de niveau inférieur
--    au sien, à une personne de niveau inférieur, et jamais à soi-même.
-- 2. Un versement à un vendeur dont le montant atteint le seuil (réglage payout_dual_approval_usd,
--    1 000 USD par défaut) n'est libéré qu'après la validation d'une seconde personne.

-- ---------- 1. Hiérarchie ----------
alter table public.roles add column if not exists rank int not null default 100;
comment on column public.roles.rank is 'Niveau hiérarchique : plus petit = plus de pouvoir. On ne gère que les rôles et les personnes de niveau inférieur au sien.';

insert into public.roles (key, name, is_staff, sort, rank) values
  ('owner', '{"fr": "Propriétaire", "en": "Owner"}', true, 0, 0),
  ('country_admin', '{"fr": "Administrateur pays", "en": "Country administrator"}', true, 3, 30),
  ('department_admin', '{"fr": "Administrateur de département", "en": "Department administrator"}', true, 4, 40),
  ('department_manager', '{"fr": "Responsable de département", "en": "Department manager"}', true, 5, 50),
  ('staff', '{"fr": "Employé", "en": "Staff member"}', true, 6, 60)
on conflict (key) do nothing;

update public.roles r set rank = v.rank, sort = v.sort
from (values ('owner', 0, 0), ('super_admin', 10, 1), ('admin', 20, 2), ('country_admin', 30, 3), ('department_admin', 40, 4),
             ('department_manager', 50, 5), ('staff', 60, 6), ('moderator', 60, 7), ('finance', 60, 8), ('logistics', 60, 9),
             ('support', 70, 10), ('courier', 100, 11), ('seller', 100, 12), ('buyer', 100, 13)) as v(key, rank, sort)
where r.key = v.key;

insert into public.role_permissions (role_key, permission_key)
select v.role_key, v.permission_key from (values
  ('country_admin', 'dashboard.read'), ('country_admin', 'users.read'), ('country_admin', 'users.manage'), ('country_admin', 'roles.manage'),
  ('country_admin', 'sellers.read'), ('country_admin', 'sellers.verify'), ('country_admin', 'catalog.moderate'), ('country_admin', 'orders.read'),
  ('country_admin', 'orders.manage'), ('country_admin', 'payments.read'), ('country_admin', 'disputes.manage'), ('country_admin', 'support.manage'),
  ('country_admin', 'messages.moderate'), ('country_admin', 'marketing.manage'), ('country_admin', 'quotes.read'), ('country_admin', 'audit.read'),
  ('department_admin', 'dashboard.read'), ('department_admin', 'users.read'), ('department_admin', 'roles.manage'), ('department_admin', 'orders.read'),
  ('department_admin', 'quotes.read'), ('department_admin', 'support.manage'), ('department_admin', 'audit.read'),
  ('department_manager', 'dashboard.read'), ('department_manager', 'users.read'), ('department_manager', 'orders.read'),
  ('department_manager', 'quotes.read'), ('department_manager', 'support.manage'),
  ('staff', 'dashboard.read'), ('staff', 'orders.read'), ('staff', 'quotes.read')
) as v(role_key, permission_key)
where exists (select 1 from public.permissions p where p.key = v.permission_key)
on conflict do nothing;

-- Le propriétaire a tous les droits, comme le super administrateur
create or replace function private.has_permission(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.status = 'active'
    where ur.user_id = auth.uid()
      and (ur.role_key in ('owner', 'super_admin')
           or exists (select 1 from public.role_permissions rp where rp.role_key = ur.role_key and rp.permission_key = p_perm)));
$$;

-- Niveau le plus élevé (plus petit nombre) d'une personne ; 1000 sans rôle actif
create or replace function private.user_rank(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(min(r.rank), 1000) from public.user_roles ur
  join public.roles r on r.key = ur.role_key
  join public.profiles p on p.id = ur.user_id and p.status = 'active'
  where ur.user_id = p_user;
$$;
create or replace function private.my_rank() returns int
language sql stable security definer set search_path = '' as $$ select private.user_rank(auth.uid()); $$;
create or replace function private.role_rank(p_role text) returns int
language sql stable security definer set search_path = '' as $$ select coalesce((select rank from public.roles where key = p_role), 1000); $$;

drop policy if exists user_roles_insert on public.user_roles;
create policy user_roles_insert on public.user_roles for insert to authenticated with check (
  (select private.has_permission('roles.manage'))
  and user_id <> (select auth.uid())
  and private.role_rank(role_key) > (select private.my_rank())
  and private.user_rank(user_id) > (select private.my_rank()));

drop policy if exists user_roles_delete on public.user_roles;
create policy user_roles_delete on public.user_roles for delete to authenticated using (
  (select private.has_permission('roles.manage'))
  and user_id <> (select auth.uid())
  and private.role_rank(role_key) > (select private.my_rank())
  and private.user_rank(user_id) > (select private.my_rank()));

-- Suspension : seulement une personne de niveau inférieur au sien
create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('users.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if p_status not in ('active','suspended') then raise exception 'Statut invalide' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'Vous ne pouvez pas changer votre propre statut' using errcode = '22023'; end if;
  if private.user_rank(p_user) <= private.my_rank() then
    raise exception 'Vous ne pouvez pas changer le statut d''une personne de niveau égal ou supérieur au vôtre' using errcode = '42501';
  end if;
  update public.profiles set status = p_status where id = p_user;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'user.' || p_status, 'profiles', p_user::text, jsonb_build_object('reason', p_reason));
end $$;

-- Les comptes propriétaires de la plateforme (liste d'amorçage) reçoivent le rôle Propriétaire
insert into public.user_roles (user_id, role_key)
select u.id, 'owner' from auth.users u join private.bootstrap_admins b on lower(b.email) = lower(u.email)
where u.email_confirmed_at is not null
on conflict do nothing;

-- ---------- 2. Double validation des versements aux vendeurs ----------
insert into public.platform_settings (key, value) values ('payout_dual_approval_usd', '1000') on conflict (key) do nothing;

create table if not exists public.payout_releases (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.payouts(id) on delete cascade,
  reference text not null check (char_length(reference) between 4 and 120),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (char_length(note) <= 500)
);
create unique index if not exists payout_releases_one_pending on public.payout_releases (payout_id) where status = 'pending';
create index if not exists payout_releases_payout on public.payout_releases (payout_id);
alter table public.payout_releases enable row level security;
drop policy if exists payout_releases_read on public.payout_releases;
create policy payout_releases_read on public.payout_releases for select to authenticated using ((select private.has_permission('payments.read')));
revoke insert, update, delete, truncate on public.payout_releases from anon, authenticated;
drop trigger if exists payout_releases_audit on public.payout_releases;
create trigger payout_releases_audit after insert or update on public.payout_releases for each row execute function private.audit();

create or replace function private.payout_dual_limit() returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end from public.platform_settings where key = 'payout_dual_approval_usd'), 1000);
$$;

-- Garde : un versement au-dessus du seuil ne passe à « versé » qu'avec une validation par une seconde personne
create or replace function private.guard_payout_release() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'released' and old.status is distinct from 'released'
     and private.to_usd(new.amount, new.currency) >= private.payout_dual_limit()
     and not exists (select 1 from public.payout_releases r where r.payout_id = new.id and r.status = 'approved'
                     and r.decided_by is not null and r.decided_by <> r.requested_by) then
    raise exception 'Double validation requise : ce versement doit être validé par une seconde personne (Finances → Validation des retraits)' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists payouts_guard_release on public.payouts;
create trigger payouts_guard_release before update of status on public.payouts for each row execute function private.guard_payout_release();

-- Demande de libération : immédiate sous le seuil, sinon en attente d'une seconde validation
create or replace function public.payout_release_request(p_payout uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare po public.payouts; ref text := nullif(trim(coalesce(p_reference, '')), ''); v_id uuid;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du virement effectué' using errcode = '22023'; end if;
  select * into po from public.payouts where id = p_payout for update;
  if not found then raise exception 'Versement introuvable' using errcode = '22023'; end if;
  if po.status <> 'releasable' then raise exception 'Ce versement n''est pas libérable' using errcode = '22023'; end if;
  if exists (select 1 from public.payout_releases where payout_id = p_payout and status = 'pending') then
    raise exception 'Une demande est déjà en attente de validation pour ce versement' using errcode = '22023';
  end if;
  if private.to_usd(po.amount, po.currency) < private.payout_dual_limit() then
    insert into public.payout_releases (payout_id, reference, requested_by, decided_by, decided_at, status)
    values (p_payout, ref, auth.uid(), auth.uid(), now(), 'approved') returning id into v_id;
    update public.payouts set status = 'released', released_at = now(), provider_ref = ref where id = p_payout;
    return jsonb_build_object('id', v_id, 'released', true);
  end if;
  insert into public.payout_releases (payout_id, reference, requested_by) values (p_payout, ref, auth.uid()) returning id into v_id;
  return jsonb_build_object('id', v_id, 'released', false);
end $$;

-- Décision de la seconde personne
create or replace function public.payout_release_decide(p_request uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.payout_releases;
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  select * into r from public.payout_releases where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'Demande introuvable ou déjà traitée' using errcode = '22023'; end if;
  if r.requested_by = auth.uid() then raise exception 'La seconde validation doit venir d''une autre personne que celle qui a demandé le versement' using errcode = '42501'; end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'Indiquez la raison du refus' using errcode = '22023'; end if;
  update public.payout_releases set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
    note = nullif(trim(coalesce(p_note, '')), '') where id = p_request;
  if p_approve then
    update public.payouts set status = 'released', released_at = now(), provider_ref = r.reference where id = r.payout_id and status = 'releasable';
    if not found then raise exception 'Ce versement n''est plus libérable' using errcode = '22023'; end if;
  end if;
  return jsonb_build_object('approved', p_approve);
end $$;

revoke execute on function public.payout_release_request(uuid, text), public.payout_release_decide(uuid, boolean, text) from public, anon;
grant execute on function public.payout_release_request(uuid, text), public.payout_release_decide(uuid, boolean, text) to authenticated;
