-- Elengi Mall · 0011 · Erreurs de l'application mobile
-- L'application enregistre ses erreurs ici au lieu de se fermer ; l'équipe les lit dans la console
-- (Journal des erreurs) pour corriger la cause. Personne ne peut les modifier ni les effacer depuis l'application.

create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  message text not null check (char_length(message) between 1 and 500),
  stack text check (char_length(stack) <= 4000),
  screen text check (char_length(screen) <= 120),
  source text check (char_length(source) <= 40),
  fatal boolean not null default false,
  platform text check (char_length(platform) <= 12),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now()
);
create index app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;

-- Écriture : toute session de l'application (connectée ou non), toujours au nom de la personne connectée
create policy app_errors_insert on public.app_errors for insert to anon, authenticated
  with check (user_id is not distinct from (select auth.uid()));
-- Lecture : équipe technique et assistance
create policy app_errors_read on public.app_errors for select to authenticated using (
  (select private.has_permission('settings.manage')) or (select private.has_permission('support.manage')));
revoke update, delete, truncate on public.app_errors from anon, authenticated;

-- Garde-fou contre l'envoi en rafale : au plus 30 erreurs par minute pour une même session
create or replace function private.app_errors_throttle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.app_errors e
       where e.created_at > now() - interval '1 minute'
         and e.user_id is not distinct from new.user_id
         and (new.user_id is not null or e.app_version is not distinct from new.app_version)) >= 30 then
    return null; -- ignorée sans erreur
  end if;
  return new;
end $$;
revoke execute on function private.app_errors_throttle() from public, anon, authenticated;
create trigger app_errors_throttle before insert on public.app_errors
  for each row execute function private.app_errors_throttle();
