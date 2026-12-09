import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { translate, type Lang } from './i18n';

type Rate = { base: string; quote: string; rate: number };
type Ctx = {
  ready: boolean; session: Session | null; userId?: string; profile: any;
  lang: Lang; setLang: (l: Lang) => void; currency: string; setCurrency: (c: string) => void;
  t: (key: string, ...a: (string | number)[]) => string;
  price: (amount: number | null | undefined, cur: string) => string;
  money: (amount: number | null | undefined, cur: string) => string;
  range: (min: number | null | undefined, max: number | null | undefined, cur: string) => string;
  country: string; setCountry: (c: string) => void; deviceId: string;
  requireAuth: () => boolean; reloadProfile: () => void;
};
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode ?? 'fr';
  return (['fr', 'en', 'ln', 'sw'].includes(code) ? code : 'fr') as Lang;
}
const fmt = (v: number, cur: string, lang: Lang) => {
  try {
    return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { style: 'currency', currency: cur, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v);
  } catch { return `${v.toFixed(2)} ${cur}`; }
};
// Fourchette compacte : « 4,20-4,80 $US » ou « $4.20-4.80 »
const fmtRange = (min: number, max: number, cur: string, lang: Lang) => {
  if (min === max) return fmt(min, cur, lang);
  try {
    const nf = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { style: 'currency', currency: cur, maximumFractionDigits: max >= 1000 ? 0 : 2 });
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

  useEffect(() => {
    AsyncStorage.multiGet(['lang', 'currency', 'country', 'device']).then((pairs) => {
      const m = Object.fromEntries(pairs);
      if (m.lang) setLangState(m.lang as Lang);
      if (m.currency) setCurrencyState(m.currency);
      if (m.country) setCountryState(m.country);
      // Identifiant anonyme de l'appareil : sert seulement à compter une vue par jour
      if (m.device) setDeviceId(m.device);
      else { const d = newId(); setDeviceId(d); AsyncStorage.setItem('device', d); }
    });
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.from('latest_exchange_rates').select('base, quote, rate').then(({ data }) => setRates((data as Rate[]) ?? []));
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(() => {
    if (!session) { setProfile(null); return; }
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle().then(({ data }) => {
      setProfile(data);
      if (data?.lang) setLangState(data.lang);
      if (data?.currency) setCurrencyState(data.currency);
      if (data?.country_code) AsyncStorage.getItem('country').then((c) => { if (!c) setCountryState(data.country_code); });
    });
  }, [session?.user.id]);
  useEffect(loadProfile, [loadProfile]);

  const value = useMemo<Ctx>(() => {
    const t = (key: string, ...a: (string | number)[]) => translate(lang, key, ...a);
    const rateOf = (from: string, to: string) => {
      const d = rates.find((r) => r.base === from && r.quote === to);
      if (d) return Number(d.rate);
      const inv = rates.find((r) => r.base === to && r.quote === from);
      return inv ? 1 / Number(inv.rate) : null;
    };
    return {
      ready, session, userId: session?.user.id, profile, lang, currency, t, country, deviceId,
      setCountry: (c) => { setCountryState(c); AsyncStorage.setItem('country', c); },
      money: (amount, cur) => (amount == null ? '—' : fmt(Number(amount), cur, lang)),
      range: (min, max, cur) => {
        if (min == null && max == null) return '—';
        const a = Number(min ?? max), b = Number(max ?? min);
        return fmtRange(Math.min(a, b), Math.max(a, b), cur, lang);
      },
      setLang: (l) => {
        setLangState(l); AsyncStorage.setItem('lang', l);
        if (session) supabase.from('profiles').update({ lang: l }).eq('id', session.user.id).then(() => undefined);
      },
      setCurrency: (c) => {
        setCurrencyState(c); AsyncStorage.setItem('currency', c);
        if (session) supabase.from('profiles').update({ currency: c }).eq('id', session.user.id).then(() => undefined);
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
        if (session) return true;
        router.push('/login');
        return false;
      },
      reloadProfile: loadProfile,
    };
  }, [ready, session, profile, lang, currency, country, deviceId, rates, loadProfile]);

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
