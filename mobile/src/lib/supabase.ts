import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

// Clé publique (publishable) : les droits sont décidés par les règles d'accès de la base.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://xcnbfywbzoxzcohapwnq.supabase.co';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_s20kpivHWotgMlLreZ13KA_ATsU6835';
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'https://elengi-mall-admin.vercel.app';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

// Appel d'une fonction serveur ; renvoie { data } ou { error: code } ('not_configured' si le prestataire manque)
export async function callFunction<T = any>(name: string, body: object, retried = false): Promise<{ data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return { data };
  const res: Response | undefined = (error as any).context;
  let payload: any = null;
  try { payload = res ? await res.json() : null; } catch { /* réponse non JSON */ }
  if (res?.status === 503) return { error: 'not_configured' };
  // Session fermée sur un autre appareil (« se déconnecter partout ») ou expirée : on en redemande une ;
  // si c'est impossible, le téléphone est déconnecté proprement et l'utilisateur se reconnecte.
  if (res?.status === 401 && !retried) {
    const { error: re } = await supabase.auth.refreshSession();
    if (!re) return callFunction<T>(name, body, true);
    await supabase.auth.signOut({ scope: 'local' });
    return { error: 'session_expired' };
  }
  return { error: payload?.error ?? error.message };
}

// Au démarrage et au retour dans l'application : une session fermée ailleurs est renouvelée ou quittée
export async function checkSession(): Promise<'ok' | 'none' | 'expired'> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return 'none';
  const { error } = await supabase.auth.getUser();
  if (!error) return 'ok';
  if (!/session|jwt|token|sub claim/i.test(error.message) && (error as any).status !== 401 && (error as any).status !== 403) return 'ok';
  const { error: re } = await supabase.auth.refreshSession();
  if (!re) return 'ok';
  await supabase.auth.signOut({ scope: 'local' });
  return 'expired';
}
