import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { getLocales } from 'expo-localization';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { callFunction, supabase } from './supabase';
import { translate, type Lang } from './i18n';

type Rate = { base: string; quote: string; rate: number };
export type Counts = { messages: number; orders: number; notifications: number; cart: number; support: number };
export type AiStatus = { translate: boolean; transcribe: boolean; vision: boolean; sourcing: boolean; assistant: boolean };
export type Country = { code: string; name: Record<string, string>; currency: string | null; phone_prefix: string | null; enabled: boolean };
type Ctx = {
  ready: boolean; session: Session | null; userId?: string; profile: any;
  lang: Lang; setLang: (l: Lang) => void; currency: string; setCurrency: (c: string) => void;
  t: (key: string, ...a: (string | number)[]) => string;
  price: (amount: number | null | undefined, cur: string) => string;
  money: (amount: number | null | undefined, cur: string) => string;
  range: (min: number | null | undefined, max: number | null | undefined, cur: string) => string;
  country: string; setCountry: (c: string) => void; deviceId: string;
  requireAuth: () => boolean; reloadProfile: () => void;
  counts: Counts; refreshCounts: () => void;
  ai: AiStatus | null; dataSaver: boolean; setDataSaver: (v: boolean) => void;
  settings: any; countries: Country[]; countryName: (code?: string | null) => string; build: number;
};
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext<Ctx>(AppCtx);

const ZERO: Counts = { messages: 0, orders: 0, notifications: 0, cart: 0, support: 0 };
export const BUILD = Number((Constants.expoConfig as any)?.extra?.buildNumber ?? 0) || 0;

function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode ?? 'fr';
  return (['fr', 'en', 'ln', 'sw'].includes(code) ? code : 'fr') as Lang;
}
const locale = (lang: Lang) => (lang === 'en' ? 'en-US' : 'fr-FR');
const fmt = (v: number, cur: string, lang: Lang) => {
  try {
    return new Intl.NumberFormat(locale(lang), { style: 'currency', currency: cur, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v);
  } catch { return `${v.toFixed(2)} ${cur}`; }
};
// Fourchette compacte : « 4,20-4,80 $US » ou « $4.20-4.80 »
const fmtRange = (min: number, max: number, cur: string, lang: Lang) => {
  if (min === max) return fmt(min, cur, lang);
  try {
    const nf = new Intl.NumberFormat(locale(lang), { style: 'currency', currency: cur, maximumFractionDigits: max >= 1000 ? 0 : 2 });
    const parts = nf.formatToParts(max);
    const ci = parts.findIndex((x) => x.type === 'currency');
    const num = (v: number) => nf.formatToParts(v).filter((x) => x.type !== 'currency').map((x) => x.value).join('').trim();
    const sym = parts[ci]?.value ?? cur;
    return ci === 0 ? `${sym}${num(min)}-${num(max)}` : `${num(min)}-${num(max)} ${sym}`;
  } catch { return `${fmt(min, cur, lang)} - ${fmt(max, cur, lang)}`; }
};
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [lang, setLangState] = useState<Lang>(deviceLang());
  const [currency, setCurrencyState] = useState('USD');
  const [country, setCountryState] = useState('CD');
  const [deviceId, setDeviceId] = useState('');
  const [rates, setRates] = useState<Rate[]>([]);
  const [counts, setCounts] = useState<Counts>(ZERO);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [dataSaver, setDataSaverState] = useState(false);
  const [settings, setSettings] = useState<any>({});
  const [countries, setCountries] = useState<Country[]>([]);
  const uid = session?.user.id;

  useEffect(() => {
    AsyncStorage.multiGet(['lang', 'currency', 'country', 'device', 'data_saver']).then((pairs) => {
      const m = Object.fromEntries(pairs);
      if (m.lang) setLangState(m.lang as Lang);
      if (m.currency) setCurrencyState(m.currency);
      if (m.country) setCountryState(m.country);
      if (m.data_saver) setDataSaverState(m.data_saver === '1');
      // Identifiant anonyme de l'appareil : sert seulement à compter une vue par jour
      if (m.device) setDeviceId(m.device);
      else { const d = newId(); setDeviceId(d); AsyncStorage.setItem('device', d); }
    });
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    // Données de référence : la copie du dernier lancement s'affiche tout de suite, puis la version du serveur la remplace
    AsyncStorage.multiGet(['ref_rates', 'ref_settings', 'ref_countries']).then((pairs) => {
      const m = Object.fromEntries(pairs);
      const read = (k: string) => { try { return m[k] ? JSON.parse(m[k] as string) : null; } catch { return null; } };
      const r = read('ref_rates'), s = read('ref_settings'), c = read('ref_countries');
      if (Array.isArray(r)) setRates((cur) => (cur.length ? cur : r));
      if (s && typeof s === 'object') setSettings((cur: any) => (Object.keys(cur ?? {}).length ? cur : s));
      if (Array.isArray(c)) setCountries((cur) => (cur.length ? cur : c));
    }).catch(() => undefined);
    supabase.from('latest_exchange_rates').select('base, quote, rate').then(({ data }) => {
      if (data) { setRates(data as Rate[]); AsyncStorage.setItem('ref_rates', JSON.stringify(data)).catch(() => undefined); }
    });
    supabase.rpc('public_settings').then(({ data }) => {
      if (data) { setSettings(data); AsyncStorage.setItem('ref_settings', JSON.stringify(data)).catch(() => undefined); }
    });
    supabase.from('countries').select('code, name, currency, phone_prefix, enabled').order('code').then(({ data }) => {
      if (data) { setCountries(data as Country[]); AsyncStorage.setItem('ref_countries', JSON.stringify(data)).catch(() => undefined); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(() => {
    if (!uid) { setProfile(null); return; }
    supabase.from('profiles').select('*').eq('id', uid).maybeSingle().then(({ data }) => {
      setProfile(data);
      if (data?.lang && ['fr', 'en', 'ln', 'sw'].includes(data.lang)) setLangState(data.lang);
      if (data?.currency) setCurrencyState(data.currency);
      if (data?.country_code) AsyncStorage.getItem('country').then((c) => { if (!c) setCountryState(data.country_code); });
    });
    supabase.from('user_private').select('data_saver').eq('user_id', uid).maybeSingle().then(({ data }) => {
      if (data && typeof data.data_saver === 'boolean') { setDataSaverState(data.data_saver); AsyncStorage.setItem('data_saver', data.data_saver ? '1' : '0'); }
    });
  }, [uid]);
  useEffect(loadProfile, [loadProfile]);

  // Pastilles : messages non lus, notifications, panier, assistance (tenues par la base)
  const timer = useRef<any>(null);
  const refreshCounts = useCallback(() => {
    if (!uid) { setCounts(ZERO); return; }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      supabase.rpc('unread_counts').then(({ data }) => { if (data) setCounts({ ...ZERO, ...data }); });
    }, 350);
  }, [uid]);
  useEffect(() => {
    refreshCounts();
    if (!uid) { setAi(null); return; }
    callFunction<AiStatus>('ai', { action: 'status' }).then(({ data }) => setAi(data ?? null));
    const ch = supabase.channel(`counts-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, refreshCounts)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, refreshCounts)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${uid}` }, refreshCounts)
      .subscribe();
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') refreshCounts(); });
    return () => { supabase.removeChannel(ch); app.remove(); };
  }, [uid, refreshCounts]);

  const value = useMemo<Ctx>(() => {
    const t = (key: string, ...a: (string | number)[]) => translate(lang, key, ...a);
    const rateOf = (from: string, to: string) => {
      const d = rates.find((r) => r.base === from && r.quote === to);
      if (d) return Number(d.rate);
      const inv = rates.find((r) => r.base === to && r.quote === from);
      return inv ? 1 / Number(inv.rate) : null;
    };
    const names = Object.fromEntries(countries.map((c) => [c.code, c.name]));
    return {
      ready, session, userId: uid, profile, lang, currency, t, country, deviceId, counts, refreshCounts, ai, dataSaver,
      settings, countries, build: BUILD,
      countryName: (code) => (code ? pick(names[code], lang) || code : ''),
      setCountry: (c) => { setCountryState(c); AsyncStorage.setItem('country', c); },
      setDataSaver: (v) => {
        setDataSaverState(v); AsyncStorage.setItem('data_saver', v ? '1' : '0');
        if (uid) supabase.from('user_private').update({ data_saver: v }).eq('user_id', uid).then(() => undefined);
      },
      money: (amount, cur) => (amount == null ? '—' : fmt(Number(amount), cur, lang)),
      range: (min, max, cur) => {
        if (min == null && max == null) return '—';
        const a = Number(min ?? max), b = Number(max ?? min);
        return fmtRange(Math.min(a, b), Math.max(a, b), cur, lang);
      },
      setLang: (l) => {
        setLangState(l); AsyncStorage.setItem('lang', l);
        if (uid) supabase.from('profiles').update({ lang: l }).eq('id', uid).then(() => undefined);
      },
      setCurrency: (c) => {
        setCurrencyState(c); AsyncStorage.setItem('currency', c);
        if (uid) supabase.from('profiles').update({ currency: c }).eq('id', uid).then(() => undefined);
      },
      // Prix dans la devise du vendeur ; conversion indicative si un taux existe (≈)
      price: (amount, cur) => {
        if (amount == null) return '—';
        const v = Number(amount);
        if (cur === currency) return fmt(v, cur, lang);
        const r = rateOf(cur, currency);
        return r ? `${fmt(v, cur, lang)} · ${t('approx', fmt(v * r, currency, lang))}` : fmt(v, cur, lang);
      },
      requireAuth: () => {
        if (uid) return true;
        router.push('/login');
        return false;
      },
      reloadProfile: loadProfile,
    };
  }, [ready, session, uid, profile, lang, currency, country, deviceId, rates, loadProfile, counts, refreshCounts, ai, dataSaver, settings, countries]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export const UNITS: Record<string, [string, string, string, string]> = {
  piece: ['pièce', 'piece', 'eteni', 'kipande'], bag: ['sac', 'bag', 'saki', 'mfuko'], can: ['bidon', 'can', 'bidɔ', 'dumu'],
  box: ['boîte', 'box', 'sanduku', 'sanduku'], carton: ['carton', 'carton', 'katɔ', 'katoni'], kg: ['kg', 'kg', 'kg', 'kg'],
  ton: ['tonne', 'ton', 'tɔ', 'tani'], litre: ['litre', 'litre', 'litre', 'lita'], metre: ['mètre', 'metre', 'mɛtrɛ', 'mita'],
  set: ['lot', 'set', 'lot', 'seti'], pair: ['paire', 'pair', 'pɛrɛ', 'jozi'], pallet: ['palette', 'pallet', 'palɛti', 'paleti'],
};
// Pluriel en français et en anglais (« 10 boîtes », « 10 boxes ») ; lingala et swahili inchangés
export const unitLabel = (unit: string, lang: Lang, qty = 1) => {
  const base = UNITS[unit]?.[['fr', 'en', 'ln', 'sw'].indexOf(lang)] ?? unit;
  if (qty <= 1 || !['fr', 'en'].includes(lang) || base === 'kg' || base.endsWith('s')) return base;
  return lang === 'en' && /(x|ch|sh)$/.test(base) ? `${base}es` : `${base}s`;
};
export const pick = (json: any, lang: Lang) => (json && (json[lang] || json.fr || json.en)) || '';
export const dateLabel = (iso: string | null | undefined, lang: Lang, withTime = false) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
};
// Heure de la conversation : « 14:05 » aujourd'hui, « hier », jour de la semaine, puis la date
export const chatTime = (iso: string | null | undefined, lang: Lang, yesterday: string) => {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return d.toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit' });
  if (diff === 1) return yesterday;
  if (diff < 7) return d.toLocaleDateString(locale(lang), { weekday: 'short' });
  return d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short' });
};
