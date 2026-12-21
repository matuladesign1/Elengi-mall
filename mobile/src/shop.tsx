// Éléments communs de la vitrine : cartes produit, étoiles, badge « Vérifié », feuilles du bas, avis, indicateurs fournisseur.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, type ReactNode, memo } from 'react';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { C, fs, lh, sz } from './theme';
import { pick, unitLabel, useApp } from './lib/app';
import { publicUrl } from './lib/media';
import { Text } from './text';
import { FadeIn, PressScale } from './components';

// Bleu réservé à la vérification : l'œil l'associe aux fournisseurs contrôlés par l'équipe
export const BLUE = '#1B5FD9';
export const BLUE_BG = '#EAF1FF';
export const STAR = '#F08C1A';

// Colonnes demandées pour chaque carte produit (photos, boutique, certification vérifiée)
export const CARD_SELECT = '*, product_media(path, sort, kind), stores(id, name, status, city, country_code, created_at, seller_type, buyers_count, repeat_buyers), certifications(id)';

export const flag = (cc?: string | null) =>
  cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';

export const firstImage = (p: any) =>
  [...(p?.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0]?.path;

// 1 234 → « 1 000+ » ; 57 → « 50+ » : un ordre de grandeur, pas un chiffre exact
export function compactCount(n: number, lang: string) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  const f = (x: number) => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(x);
  if (v >= 1000) return `${f(Math.floor(v / 1000) * 1000)}+`;
  if (v >= 100) return `${f(Math.floor(v / 100) * 100)}+`;
  if (v >= 50) return '50+';
  return f(v);
}

export function dedupe<T extends { id: string }>(rows: T[]) {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessibilityLabel={`${Number(value).toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={value >= i ? 'star' : value >= i - 0.5 ? 'star-half' : 'star-outline'} size={size} color={STAR} />
      ))}
    </View>
  );
}

export function VerifiedBadge({ label, style }: { label: string; style?: ViewStyle }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: BLUE_BG, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }, style]}>
      <Ionicons name="shield-checkmark" size={13} color={BLUE} />
      <Text style={{ color: BLUE, fontWeight: '800', fontSize: fs(12.5), fontStyle: 'italic' }}>{label}</Text>
    </View>
  );
}

export function Tag({ text, tone = 'blue', icon }: { text: string; tone?: 'blue' | 'outline' | 'amber' | 'green'; icon?: any }) {
  const st = tone === 'blue' ? { bg: BLUE_BG, fg: BLUE, bd: BLUE_BG } : tone === 'amber' ? { bg: '#FFF4E5', fg: '#9A4B00', bd: '#FFF4E5' }
    : tone === 'green' ? { bg: C.goodBg, fg: C.good, bd: C.goodBg } : { bg: C.white, fg: C.text, bd: '#D8D2D5' };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: st.bg, borderWidth: 1, borderColor: st.bd, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}>
      {icon && <Ionicons name={icon} size={14} color={st.fg} />}
      <Text style={{ color: st.fg, fontSize: fs(13), fontWeight: '600' }} numberOfLines={1}>{text}</Text>
    </View>
  );
}

export function SectionHead({ title, onPress, right }: { title: string; onPress?: () => void; right?: ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <Text style={st.head}>{title}</Text>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={sz(18)} color={C.text} /> : null)}
    </Pressable>
  );
}

// Années de présence sur Elengi Mall : « Nouveau », « 1 an », « 3 ans »
export function yearsShort(joined: string | null | undefined, t: (k: string, ...a: (string | number)[]) => string) {
  if (!joined) return '';
  const y = Math.floor((Date.now() - new Date(joined).getTime()) / (365.25 * 86400000));
  return y < 1 ? t('new_short') : t('yrs_n', y);
}
export const repeatRate = (s: any) => (s && Number(s.buyers_count) >= 5 ? Number(s.repeat_buyers) / Number(s.buyers_count) : null);
export const pctLabel = (v: number, lang: string) => `${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 0 }).format(v * 100)} %`;

export function similarSearch(p: any, label: string) {
  router.push({ pathname: '/search', params: { q: String(p.title ?? '').split(/\s+/).slice(0, 3).join(' '), category: p.category_id ?? undefined, similar: p.id, label } });
}

// Carte de la grille (accueil, recherche, boutique) : photo, titre, prix, minimum de commande, ventes, fournisseur
// memo : une carte déjà affichée ne se redessine pas quand la liste reçoit une nouvelle page
export const ProductCard = memo(function ProductCard({ p, width, onLongPress }: { p: any; width: number; onLongPress?: () => void }) {
  const { t, lang, range, dataSaver } = useApp();
  const certified = (p.certifications ?? []).length > 0;
  const s = p.stores;
  const rr = repeatRate(s);
  return (
    <FadeIn>
    <PressScale onPress={() => router.push(`/product/${p.id}`)} onLongPress={onLongPress} scale={0.97} style={[st.card, { width }]} label={p.title}>
      <View>
        <Image source={publicUrl('product-media', firstImage(p))} style={{ width: '100%', aspectRatio: 1, backgroundColor: C.paper }} contentFit="cover"
          transition={dataSaver ? 0 : 160} priority={dataSaver ? 'low' : 'normal'} recyclingKey={p.id} cachePolicy="memory-disk" />
        <Pressable onPress={() => similarSearch(p, t('visual_search'))} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('visual_search')}
          style={{ position: 'absolute', right: 6, bottom: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="scan-outline" size={17} color={C.ink} />
        </Pressable>
        {p.is_sponsored ? <Text style={st.sponsored}>{t('sponsored')}</Text> : null}
      </View>
      <View style={{ padding: 8, gap: 3 }}>
        <Text numberOfLines={2} style={st.cardTitle}>{p.title}</Text>
        <Text style={st.cardPrice} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
        <Text style={st.small} numberOfLines={1}>{t('min_order', `${p.moq} ${unitLabel(p.unit, lang, p.moq)}`)}</Text>
        {p.sold_count > 0 && <Text style={st.small} numberOfLines={1}>{t('sold_n', compactCount(p.sold_count, lang))}</Text>}
        {s?.name ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
            {s.status === 'verified' && <Ionicons name="shield-checkmark" size={12} color={BLUE} />}
            {s.status === 'verified' && <Text style={st.verified}>{t('verified_short')}</Text>}
            <Text style={[st.small, { flexShrink: 1 }]} numberOfLines={1}>
              {[yearsShort(s.created_at, t), s.country_code].filter(Boolean).join(' · ')} {flag(s.country_code)}
            </Text>
          </View>
        ) : null}
        {rr != null && <Text style={st.small} numberOfLines={1}>{t('repeat_rate', pctLabel(rr, lang))}</Text>}
        {certified && <View style={{ alignSelf: 'flex-start', marginTop: 2 }}><Tag text={t('certified')} tone="green" icon="ribbon-outline" /></View>}
      </View>
    </PressScale>
    </FadeIn>
  );
});

// Carte fournisseur de l'onglet « Fabricants » : identité, indicateurs réels et trois produits phares
export function StoreCard({ s, onChat }: { s: any; onChat?: () => void }) {
  const { t, lang, range, countryName } = useApp();
  const products: any[] = s.products ?? [];
  return (
    <Pressable onPress={() => router.push(`/store/${s.id}`)} style={({ pressed }) => [{ backgroundColor: C.white, borderRadius: 12, padding: 12, gap: 10, marginHorizontal: 8, marginTop: 8, opacity: pressed ? 0.94 : 1 }]}
      accessibilityRole="button" accessibilityLabel={s.name}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Image source={publicUrl('store-assets', s.logo_path) ?? require('../assets/icon.png')} style={{ width: 46, height: 46, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }} contentFit="contain" />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: fs(15.5), fontWeight: '800', color: C.ink }} numberOfLines={1}>{s.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            {s.verified && <><Ionicons name="shield-checkmark" size={12} color={BLUE} /><Text style={st.verified}>{t('verified_short')}</Text></>}
            <Text style={st.small} numberOfLines={1}>{[t(`st_${s.seller_type}`), yearsShort(s.joined_at, t), countryName(s.country_code)].filter(Boolean).join(' · ')} {flag(s.country_code)}</Text>
          </View>
          <Text style={st.small} numberOfLines={1}>
            {[s.rating_count > 0 ? `★ ${Number(s.rating).toFixed(1)} (${s.rating_count})` : null, t('products_n', s.product_count ?? 0),
              s.repeat_rate != null ? t('repeat_rate', pctLabel(Number(s.repeat_rate), lang)) : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {onChat && (
          <Pressable onPress={onChat} hitSlop={6} accessibilityRole="button" style={{ borderWidth: 1.2, borderColor: C.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(13.5) }}>{t('chat_short')}</Text>
          </Pressable>
        )}
      </View>
      {products.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {products.slice(0, 3).map((p) => (
            <Pressable key={p.id} onPress={() => router.push(`/product/${p.id}`)} style={{ flex: 1, gap: 4 }}>
              <Image source={publicUrl('product-media', p.image)} style={{ width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" transition={140} />
              <Text style={{ fontSize: fs(13.5), fontWeight: '800', color: C.ink }} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
              <Text style={st.small} numberOfLines={1}>{t('min_short', `${p.moq} ${unitLabel(p.unit, lang, p.moq)}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Pressable>
  );
}

// Carte compacte des bandeaux horizontaux
export function MiniCard({ p, sub, width = 140 }: { p: any; sub?: ReactNode; width?: number }) {
  const { range } = useApp();
  return (
    <Pressable onPress={() => router.push(`/product/${p.id}`)} style={{ width, gap: 4 }} accessibilityRole="button" accessibilityLabel={p.title}>
      <Image source={publicUrl('product-media', firstImage(p))} style={{ width, height: width, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" transition={150} />
      <Text style={{ fontSize: fs(15), fontWeight: '800', color: C.ink }} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
      {sub}
    </Pressable>
  );
}

export function Strip({ title, items, onMore, sub }: { title: string; items: any[]; onMore?: () => void; sub?: (p: any) => ReactNode }) {
  if (!items.length) return null;
  return (
    <View style={st.block}>
      <SectionHead title={title} onPress={onMore} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {items.map((p) => <MiniCard key={p.id} p={p} sub={sub?.(p)} />)}
      </ScrollView>
    </View>
  );
}

// « locked » : la fiche ne se ferme pas (mise à jour obligatoire)
export function Sheet({ visible, onClose, title, children, footer, scroll = true, locked }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; scroll?: boolean; locked?: boolean }) {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(500)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    y.setValue(500); fade.setValue(0);
    Animated.parallel([
      Animated.spring(y, { toValue: 0, useNativeDriver: true, speed: 16, bounciness: 4 }),
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={locked ? () => undefined : onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,0,8,0.45)', opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} disabled={locked} onPress={onClose} accessibilityLabel={t('close')} />
        </Animated.View>
        <Animated.View style={{ backgroundColor: C.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '90%', paddingBottom: insets.bottom + 8, transform: [{ translateY: y }] }}>
          <View style={{ alignItems: 'center', paddingTop: 8 }}><View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: C.line }} /></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <Text style={{ flex: 1, fontSize: fs(17), fontWeight: '800', color: C.ink }}>{title}</Text>
            {!locked && <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('close')}><Ionicons name="close" size={24} color={C.text} /></Pressable>}
          </View>
          {scroll ? <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            : <View style={{ padding: 16, gap: 12, flexShrink: 1 }}>{children}</View>}
          {footer && <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{footer}</View>}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Menu d'actions (appui long sur une conversation, une adresse…)
export function ActionSheet({ visible, title, actions, onClose }: { visible: boolean; title: string; actions: { label: string; icon?: any; danger?: boolean; onPress: () => void }[]; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {actions.map((a) => (
        <Pressable key={a.label} onPress={() => { onClose(); setTimeout(a.onPress, 220); }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
          {a.icon && <Ionicons name={a.icon} size={22} color={a.danger ? '#A3101C' : C.ink} />}
          <Text style={{ fontSize: fs(16), color: a.danger ? '#A3101C' : C.ink }}>{a.label}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

export function ReviewItem({ r, onPhoto }: { r: any; onPhoto?: (paths: string[], i: number) => void }) {
  const { t, lang } = useApp();
  const date = new Date(r.created_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Stars value={r.rating} />
        <Text style={st.small}>· {r.buyer_label} {flag(r.buyer_country)}</Text>
        {r.repeat_buyer && <Text style={st.repeat}>{t('repeat_buyer')}</Text>}
        <Text style={[st.small, { marginLeft: 'auto' }]}>{date}</Text>
      </View>
      {r.product_title && <Text style={st.small} numberOfLines={1}>{r.product_title}</Text>}
      {r.comment ? <Text style={{ color: C.text, fontSize: fs(15), lineHeight: lh(21) }}>{r.comment}</Text> : null}
      {(r.photo_paths ?? []).length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {r.photo_paths.map((path: string, i: number) => (
            <Pressable key={path} onPress={() => onPhoto?.(r.photo_paths, i)}>
              <Image source={publicUrl('avatars', path)} style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
      )}
      {r.seller_reply && (
        <View style={{ backgroundColor: C.paper, borderRadius: 8, padding: 10, gap: 2 }}>
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(13) }}>{t('seller_reply')}</Text>
          <Text style={{ color: C.text, fontSize: fs(14) }}>{r.seller_reply}</Text>
        </View>
      )}
    </View>
  );
}

export const satisfaction = (avg: number) => (avg >= 4.5 ? 'sat_5' : avg >= 3.5 ? 'sat_4' : avg >= 2.5 ? 'sat_3' : 'sat_2');

const revenueBand = (usd: number) => {
  const b: [number, string][] = [[10e3, '< $10K'], [50e3, '$10K – $50K'], [100e3, '$50K – $100K'], [200e3, '$100K – $200K'],
    [500e3, '$200K – $500K'], [1e6, '$500K – $1M'], [Infinity, '> $1M']];
  return b.find(([max]) => usd < max)?.[1] ?? '';
};
const responseBucket = (m: number) => {
  const b: [number, string][] = [[60, '≤ 1 h'], [180, '≤ 3 h'], [360, '≤ 6 h'], [720, '≤ 12 h'], [1440, '≤ 24 h'], [2880, '≤ 48 h']];
  return b.find(([max]) => m <= max)?.[1] ?? '> 48 h';
};
const pct = (v: number, lang: string) => `${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 }).format(v * 100)} %`;

// « Présentation de l'entreprise » : uniquement des indicateurs calculés par la base sur l'activité réelle
export function StoreStats({ stats }: { stats: any }) {
  const { t, lang } = useApp();
  if (!stats) return null;
  const items: { k: string; v: string; good?: boolean }[] = [];
  if (stats.buyers_served > 0) items.push({ k: t('buyers_served'), v: String(stats.buyers_served) });
  if (stats.revenue_usd_12m > 0) items.push({ k: t('revenue_online'), v: revenueBand(Number(stats.revenue_usd_12m)) });
  if (stats.response_minutes != null) items.push({ k: t('response_time'), v: responseBucket(Number(stats.response_minutes)) });
  if (stats.on_time_rate != null) items.push({ k: t('on_time'), v: pct(Number(stats.on_time_rate), lang), good: Number(stats.on_time_rate) >= 0.95 });
  if (stats.avg_ship_days != null) items.push({ k: t('avg_ship'), v: t('days_n', Math.max(1, Math.round(Number(stats.avg_ship_days)))) });
  if (stats.dispute_rate != null) items.push({ k: t('dispute_rate'), v: pct(Number(stats.dispute_rate), lang) });
  if (!items.length) return <Text style={st.small}>{t('stats_pending')}</Text>;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
      {items.map((x) => (
        <View key={x.k} style={{ width: '33.33%', paddingRight: 8, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink }}>{x.v}</Text>
            {x.good && <Text style={st.highPill}>{t('high')}</Text>}
          </View>
          <Text style={st.small}>{x.k}</Text>
        </View>
      ))}
    </View>
  );
}

export function yearsLabel(joined: string | null | undefined, t: (k: string, ...a: (string | number)[]) => string) {
  if (!joined) return '';
  const years = Math.floor((Date.now() - new Date(joined).getTime()) / (365.25 * 86400000));
  return years < 1 ? t('new_on') : years === 1 ? t('one_year_on') : t('years_on', years);
}

export function placeLabel(s: any, lang: string, countries?: Record<string, any>) {
  const country = countries?.[s.country_code] ? pick(countries[s.country_code], lang as any) : s.country_code;
  return [s.city, s.province, country].filter(Boolean).join(', ');
}

export function MoreFooter({ loading, end, text }: { loading: boolean; end: boolean; text: string }) {
  if (loading) return <View style={{ padding: 24 }}><ActivityIndicator color={C.brand} /></View>;
  if (end) return <Text style={{ textAlign: 'center', color: C.muted, padding: 24 }}>{text}</Text>;
  return <View style={{ height: 24 }} />;
}

export const st = StyleSheet.create({
  head: { fontSize: fs(18), fontWeight: '800', color: C.ink, flexShrink: 1 },
  block: { backgroundColor: C.white, paddingHorizontal: 16, paddingVertical: 16, gap: 12, marginTop: 8 },
  card: { backgroundColor: C.white, borderRadius: 14, overflow: 'hidden' },
  cardTitle: { fontSize: fs(13.5), color: C.ink, lineHeight: lh(18), minHeight: 36 },
  cardPrice: { fontSize: fs(16.5), color: C.ink, fontWeight: '800' },
  verified: { color: BLUE, fontWeight: '800', fontSize: fs(12), fontStyle: 'italic' },
  sponsored: { position: 'absolute', left: 6, top: 6, fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  small: { fontSize: fs(12.5), color: C.muted },
  repeat: { fontSize: fs(11.5), color: '#9A4B00', backgroundColor: '#FFF4E5', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  highPill: { fontSize: fs(11), color: C.white, backgroundColor: C.good, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden', fontWeight: '700' },
});
