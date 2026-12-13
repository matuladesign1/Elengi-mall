// Rafraîchit la session Supabase à chaque requête et protège les espaces privés.
// Visiteur sans cookie de session : aucun appel réseau (pages publiques plus rapides).
import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

const PRIVATE = ['/admin', '/vendeur', '/livreur'];

export async function proxy(request) {
  const path = request.nextUrl.pathname;
  const isPrivate = PRIVATE.some((p) => path === p || path.startsWith(`${p}/`));
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  if (!hasSession) return isPrivate ? toLogin(request, path) : NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && isPrivate) return toLogin(request, path);
  return response;
}

function toLogin(request, path) {
  const url = request.nextUrl.clone();
  url.pathname = '/connexion';
  url.search = `?suite=${encodeURIComponent(path)}`;
  return NextResponse.redirect(url);
}

// Fichiers statiques et page de retour de paiement (ouverte par le prestataire) : sans passage par le proxy
export const config = { matcher: ['/((?!_next/static|_next/image|icon.png|favicon.ico|paiement/retour).*)'] };
