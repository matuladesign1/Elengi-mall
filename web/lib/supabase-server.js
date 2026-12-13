import { cache } from 'react';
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

// Session, rôles et permissions de l'utilisateur connecté (lues avec ses propres droits : RLS).
// cache() : la mise en page et la page d'une même requête partagent une seule lecture.
export const getSession = cache(async () => {
  const supabase = await serverClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, roles: [], staff: false, can: () => false };
  let profile; let roles; let perms; let isStaff;
  // Un seul appel (fonction my_access, migration 0019) ; à défaut, lecture table par table
  const { data: acc, error } = await supabase.rpc('my_access');
  if (!error && acc) {
    profile = acc.profile; roles = acc.roles ?? []; perms = new Set(acc.perms ?? []); isStaff = !!acc.staff;
  } else {
    const [{ data: ur }, { data: p }] = await Promise.all([
      supabase.from('user_roles').select('role_key, roles(is_staff)').eq('user_id', user.id),
      supabase.from('profiles').select('full_name, status').eq('id', user.id).maybeSingle(),
    ]);
    profile = p; roles = (ur ?? []).map((r) => r.role_key); isStaff = (ur ?? []).some((r) => r.roles?.is_staff);
    const { data: rp } = roles.length ? await supabase.from('role_permissions').select('permission_key').in('role_key', roles) : { data: [] };
    perms = new Set((rp ?? []).map((r) => r.permission_key));
  }
  const active = profile?.status === 'active';
  const superAdmin = roles.includes('super_admin') || roles.includes('owner'); // comme private.has_permission (0016)
  return {
    supabase, user, profile, roles,
    staff: active && isStaff,
    can: (p) => active && (superAdmin || perms.has(p)),
  };
});

// Page de la console réservée à une permission (ou à l'une d'une liste) ; sinon retour au tableau de bord
export async function staffPage(perm) {
  const { redirect } = await import('next/navigation');
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/admin');
  if (!(Array.isArray(perm) ? perm.some((p) => s.can(p)) : s.can(perm))) redirect(`/admin?err=${encodeURIComponent('Votre rôle ne donne pas accès à cette page.')}`);
  return s;
}

// Boutique de l'utilisateur connecté (propriétaire ou membre), lue une fois par requête
export const myStore = cache(async (s) => {
  const { data } = await s.supabase.from('store_members').select('role, stores(*)').eq('user_id', s.user.id).limit(1).maybeSingle();
  return data?.stores ?? null;
});
