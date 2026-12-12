// Espace vendeur de l'application : éléments communs (boutique du compte, libellés, chiffres animés, graphiques).
// Toutes les données viennent de la base (fonction seller_overview, tables commandes, produits, conversations) :
// rien n'est simulé.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { PressScale } from '@/components';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';

export type Store = { id: string; name: string; status: string; status_note?: string | null; logo_path?: string | null; city?: string | null; seller_type?: string | null; calls_enabled?: boolean; rating?: number; rating_count?: number; followers_count?: number };

// Textes de l'espace vendeur : français, anglais ; le lingala et le swahili reprennent le français
export function useL() {
  const { lang } = useApp();
  return useCallback((fr: string, en: string) => (lang === 'en' ? en : fr), [lang]);
}

// Boutique du compte : celle qu'il possède, sinon celle dont il est membre
export function useMyStore() {
  const { userId } = useApp();
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!userId) { setStore(null); setLoading(false); return; }
    const cols = 'id, name, status, status_note, logo_path, city, seller_type, calls_enabled, rating, rating_count, followers_count';
    let { data } = await supabase.from('stores').select(cols).eq('owner_id', userId).order('created_at').limit(1).maybeSingle();
    if (!data) {
      const { data: m } = await supabase.from('store_members').select(`stores(${cols})`).eq('user_id', userId).limit(1).maybeSingle();
      data = (m as any)?.stores ?? null;
    }
    setStore(data as Store | null); setLoading(false);
  }, [userId]);
  useEffect(() => { load(); }, [load]);
  return { store, loading, reload: load };
}

// Mode choisi au dernier usage : l'application rouvre l'espace vendeur pour un vendeur
export const MODE_KEY = 'app_mode';
export const setMode = (m: 'seller' | 'buyer') => AsyncStorage.setItem(MODE_KEY, m).catch(() => undefined);
export async function ownsStore(userId?: string) {
  if (!userId) return false;
  const { count } = await supabase.from('store_members').select('store_id', { count: 'exact', head: true }).eq('user_id', userId);
  return (count ?? 0) > 0;
}

export const ORDER: Record<string, { fr: string; en: string; tone: 'good' | 'wait' | 'neutral' | 'bad' | 'info' }> = {
  pending_payment: { fr: 'Paiement attendu', en: 'Awaiting payment', tone: 'neutral' },
  paid: { fr: 'Payée · à préparer', en: 'Paid · to prepare', tone: 'wait' },
  preparing: { fr: 'En préparation', en: 'Preparing', tone: 'info' },
  shipped: { fr: 'Expédiée', en: 'Shipped', tone: 'info' },
  delivered: { fr: 'Livrée', en: 'Delivered', tone: 'good' },
  completed: { fr: 'Terminée', en: 'Completed', tone: 'good' },
  cancelled: { fr: 'Annulée', en: 'Cancelled', tone: 'neutral' },
  refunded: { fr: 'Remboursée', en: 'Refunded', tone: 'neutral' },
  disputed: { fr: 'Litige', en: 'Dispute', tone: 'bad' },
};
export const PRODUCT: Record<string, { fr: string; en: string; tone: 'good' | 'wait' | 'neutral' | 'bad' | 'info' }> = {
  draft: { fr: 'Brouillon', en: 'Draft', tone: 'neutral' },
  pending_review: { fr: 'En vérification', en: 'In review', tone: 'wait' },
  published: { fr: 'En ligne', en: 'Live', tone: 'good' },
  rejected: { fr: 'Refusé', en: 'Rejected', tone: 'bad' },
  archived: { fr: 'Archivé', en: 'Archived', tone: 'neutral' },
};
export const STORE: Record<string, { fr: string; en: string }> = {
  draft: { fr: 'Brouillon', en: 'Draft' }, pending: { fr: 'En attente de vérification', en: 'Awaiting verification' },
  in_review: { fr: 'En revérification', en: 'Under review' }, verified: { fr: 'Vérifiée', en: 'Verified' },
  rejected: { fr: 'Refusée', en: 'Rejected' }, suspended: { fr: 'Suspendue', en: 'Suspended' },
};
const TONE = {
  good: [C.goodBg, C.good], wait: [C.waitBg, C.wait], neutral: ['#ECEDEF', '#4A4F57'], bad: ['#FDE3E6', C.danger], info: [C.blueBg, C.blue],
} as const;

export function StatusPill({ map, value }: { map: typeof ORDER; value: string }) {
  const L = useL();
  const m = map[value];
  const [bg, fg] = TONE[m?.tone ?? 'neutral'];
  return <Text style={{ alignSelf: 'flex-start', backgroundColor: bg, color: fg, fontSize: fs(12), fontWeight: '800', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3, overflow: 'hidden' }}>{m ? L(m.fr, m.en) : value}</Text>;
}

export function useMoney() {
  const { lang } = useApp();
  return useCallback((v: number | null | undefined, cur = 'USD', short = false) => {
    const n = Number(v) || 0;
    try {
      return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { style: 'currency', currency: cur || 'USD', notation: short && n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n);
    } catch { return `${n.toFixed(2)} ${cur}`; }
  }, [lang]);
}

export function ago(iso: string | null | undefined, lang: string) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  const en = lang === 'en';
  if (s < 60) return en ? 'just now' : 'à l’instant';
  if (s < 3600) return en ? `${Math.floor(s / 60)} min ago` : `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return en ? `${Math.floor(s / 3600)} h ago` : `il y a ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return en ? `${Math.floor(s / 86400)} d ago` : `il y a ${Math.floor(s / 86400)} j`;
  return new Date(iso).toLocaleDateString(en ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Nombre qui monte jusqu'à sa valeur (tableau de bord)
export function CountUp({ value, format, style }: { value: number; format: (v: number) => string; style?: any }) {
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    a.setValue(0);
    const id = a.addListener(({ value: v }) => setShown(v));
    Animated.timing(a, { toValue: value, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [value]);
  return <Text style={style}>{format(value % 1 === 0 ? Math.round(shown) : shown)}</Text>;
}

// Variation par rapport à la période précédente
export function Delta({ cur, prev }: { cur: number; prev: number }) {
  const L = useL();
  if (!prev && !cur) return <Text style={{ fontSize: fs(11.5), color: C.faint }}>—</Text>;
  if (!prev) return <Text style={{ fontSize: fs(11.5), color: C.good, fontWeight: '700' }}>{L('nouveau', 'new')}</Text>;
  const p = Math.round(((cur - prev) / prev) * 100);
  const up = p >= 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <Ionicons name={up ? 'trending-up' : 'trending-down'} size={13} color={up ? C.good : C.danger} />
      <Text style={{ fontSize: fs(11.5), color: up ? C.good : C.danger, fontWeight: '800' }}>{up ? '+' : ''}{p} %</Text>
    </View>
  );
}

// Barres verticales animées (ventes par jour) ; la période précédente en fond, plus pâle
export function Bars({ points, height = 130, color = C.brand }: { points: { cur: number; prev: number }[]; height?: number; color?: string }) {
  const max = Math.max(1, ...points.map((p) => Math.max(Number(p.cur) || 0, Number(p.prev) || 0)));
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => { grow.setValue(0); Animated.timing(grow, { toValue: 1, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [points.length, max]);
  const gap = points.length > 40 ? 1 : 3;
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap }}>
      {points.map((p, i) => (
        <View key={i} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${((Number(p.prev) || 0) / max) * 100}%`, backgroundColor: '#F4D6DF', borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
          <Animated.View style={{ height: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.max(((Number(p.cur) || 0) / max) * 100, Number(p.cur) > 0 ? 3 : 0)}%`] }), backgroundColor: color, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
        </View>
      ))}
    </View>
  );
}

// Petite courbe en barres (cartes d'indicateurs)
export function Spark({ data, color = C.brand }: { data: number[]; color?: string }) {
  const d = (data ?? []).slice(-14);
  const max = Math.max(1, ...d.map((v) => Number(v) || 0));
  return (
    <View style={{ height: 26, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {d.map((v, i) => <View key={i} style={{ flex: 1, height: `${Math.max(6, ((Number(v) || 0) / max) * 100)}%`, backgroundColor: Number(v) > 0 ? color : '#EFE6EA', borderRadius: 2, opacity: 0.4 + (i / Math.max(d.length, 1)) * 0.6 }} />)}
    </View>
  );
}

export function Panel({ title, action, onAction, children, style }: { title?: string; action?: string; onAction?: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 12, marginHorizontal: 14, marginTop: 12, borderWidth: 1, borderColor: '#F0E9EC' }, shadow, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: fs(16.5), fontWeight: '800', color: C.ink }}>{title}</Text>
          {action && onAction ? (
            <PressScale onPress={onAction} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Text style={{ fontSize: fs(13.5), color: C.brand, fontWeight: '700' }}>{action}</Text>
              <Ionicons name="chevron-forward" size={15} color={C.brand} />
            </PressScale>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export const textMuted = { fontSize: fs(13), color: C.muted, lineHeight: lh(18) };

// Conversation avec un client (la plus récente) ; renvoie false s'il n'y en a pas encore
export async function openChat(storeId: string, buyerId: string) {
  const { data } = await supabase.from('conversations').select('id').eq('store_id', storeId).eq('buyer_id', buyerId).order('last_message_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (data) router.push(`/chat/${data.id}`);
  return !!data;
}

