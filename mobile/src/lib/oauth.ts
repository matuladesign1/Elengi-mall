// Connexion avec Google ou Facebook (Supabase OAuth).
// Le navigateur s'ouvre sur la page du fournisseur, puis revient dans l'application (elengimall://auth)
// ou sur la version web (…/auth) avec la session dans l'adresse ; handleAuthUrl l'enregistre.
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { supabase, SUPABASE_URL } from './supabase';

export type Provider = 'google' | 'facebook';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_s20kpivHWotgMlLreZ13KA_ATsU6835';

// Fournisseurs activés dans Supabase (Authentication → Sign In / Providers)
export async function enabledProviders(): Promise<Record<string, boolean>> {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: KEY } });
    const j = await r.json();
    return j?.external ?? {};
  } catch { return {}; }
}

export const authRedirect = () => (Platform.OS === 'web' ? `${(globalThis as any).location?.origin ?? ''}/auth` : Linking.createURL('auth'));

/** Ouvre la page de connexion du fournisseur. Renvoie 'not_enabled' tant que le fournisseur n'est pas activé. */
export async function signInWith(provider: Provider): Promise<'opened' | 'not_enabled' | string> {
  const on = await enabledProviders();
  if (!on[provider]) return 'not_enabled';
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: authRedirect(), skipBrowserRedirect: true, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined } });
  if (error || !data?.url) return error?.message ?? 'error';
  if (Platform.OS === 'web') (globalThis as any).location.assign(data.url);
  else await Linking.openURL(data.url);
  return 'opened';
}

/** Enregistre la session contenue dans une adresse de retour ; true si une session a été ouverte. */
export async function handleAuthUrl(url?: string | null): Promise<boolean | string> {
  if (!url || !/access_token=|[?&]code=|error_description=/.test(url)) return false;
  const params = new URLSearchParams((url.split('#')[1] ?? '') + '&' + (url.split('?')[1]?.split('#')[0] ?? ''));
  const err = params.get('error_description');
  if (err) return err.replace(/\+/g, ' ');
  const at = params.get('access_token'), rt = params.get('refresh_token');
  if (at && rt) { const { error } = await supabase.auth.setSession({ access_token: at, refresh_token: rt }); return error ? error.message : true; }
  const code = params.get('code');
  if (code) { const { error } = await supabase.auth.exchangeCodeForSession(code); return error ? error.message : true; }
  return false;
}
