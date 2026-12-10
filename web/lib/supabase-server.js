import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function serverClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* le proxy s'en charge */ }
      },
    },
  });
}

// Session, rôles et permissions de l'utilisateur connecté (lues avec ses propres droits : RLS)
export async function getSession() {
  const supabase = await serverClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, roles: [], staff: false, can: () => false };
  const [{ data: ur }, { data: profile }] = await Promise.all([
    supabase.from('user_roles').select('role_key, roles(is_staff)').eq('user_id', user.id),
    supabase.from('profiles').select('full_name, status').eq('id', user.id).maybeSingle(),
  ]);
  const roles = (ur ?? []).map((r) => r.role_key);
  const { data: rp } = roles.length
    ? await supabase.from('role_permissions').select('permission_key').in('role_key', roles)
    : { data: [] };
  const perms = new Set((rp ?? []).map((r) => r.permission_key));
  const active = profile?.status === 'active';
  const superAdmin = roles.includes('super_admin') || roles.includes('owner'); // comme private.has_permission (0016)
  return {
    supabase, user, profile, roles,
    staff: active && (ur ?? []).some((r) => r.roles?.is_staff),
    can: (p) => active && (superAdmin || perms.has(p)),
  };
}

// Page de la console réservée à une permission ; sinon retour au tableau de bord
export async function staffPage(perm) {
  const { redirect } = await import('next/navigation');
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/admin');
  if (!s.can(perm)) redirect(`/admin?err=${encodeURIComponent('Votre rôle ne donne pas accès à cette page.')}`);
  return s;
}

// Boutique de l'utilisateur connecté (propriétaire ou membre)
export async function myStore(s) {
  const { data } = await s.supabase.from('store_members').select('role, stores(*)').eq('user_id', s.user.id).limit(1).maybeSingle();
  return data?.stores ?? null;
}
