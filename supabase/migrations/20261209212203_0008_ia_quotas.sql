-- Elengi Mall · 0008 · IA : quotas d'utilisation par compte et réponse de l'assistant des boutiques sans doublon.

-- Chaque appel payé à un prestataire d'IA est compté ici par le service (jamais par l'application).
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (char_length(action) between 1 and 40),
  units int not null default 1 check (units between 1 and 100),
  created_at timestamptz not null default now());
create index ai_usage_user_idx on public.ai_usage (user_id, action, created_at desc);
create index ai_usage_created_idx on public.ai_usage (created_at desc);
alter table public.ai_usage enable row level security;
create policy ai_usage_read on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('settings.manage')));
revoke insert, update, delete, truncate on public.ai_usage from anon, authenticated;

-- Réponse de l'assistant : écrite seulement si le dernier message est toujours celui de l'acheteur
-- auquel elle répond (ni le vendeur ni un autre appel n'a répondu entre-temps) et si la boutique l'a activé.
create or replace function public.post_ai_reply(p_conv uuid, p_after uuid, p_body text, p_lang text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_last uuid; v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Réservé au service de l''assistant' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 then return null; end if;
  perform 1 from public.conversations c join public.stores s on s.id = c.store_id
   where c.id = p_conv and s.ai_assistant and s.status = 'verified'
   for update of c;
  if not found then return null; end if;
  select m.id into v_last from public.messages m
   where m.conversation_id = p_conv order by m.created_at desc, m.id desc limit 1;
  if v_last is distinct from p_after then return null; end if;
  insert into public.messages (conversation_id, sender_id, kind, body, lang, ai_generated)
  values (p_conv, null, 'text', left(btrim(p_body), 2000),
          (select l.code from public.languages l where l.code = p_lang), true)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.post_ai_reply(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.post_ai_reply(uuid, uuid, text, text) to service_role;
