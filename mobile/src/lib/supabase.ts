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
export async function callFunction<T = any>(name: string, body: object): Promise<{ data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return { data };
  const res: Response | undefined = (error as any).context;
  let payload: any = null;
  try { payload = res ? await res.json() : null; } catch { /* réponse non JSON */ }
  if (res?.status === 503) return { error: 'not_configured' };
  return { error: payload?.error ?? error.message };
}
