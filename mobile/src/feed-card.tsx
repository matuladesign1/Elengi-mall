// Carte de la vitrine (version 6) : photo, badges calculés par la base (promo, live, top ventes, nouveauté…),
// prix avec ancien prix barré pendant une promotion, minimum de commande, ventes, réachat et fournisseur.
// Un badge n'apparaît que si la base l'a donné : aucun badge décoratif. Un produit boosté porte toujours « Sponsorisé ».
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect, useRef, type ReactElement } from 'react';
import { Animated, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, fs, sz } from './theme';
import { unitLabel, useApp } from './lib/app';
import { publicUrl } from './lib/media';
import { Text } from './text';
import { FadeIn, PressScale } from './components';
import { BLUE, compactCount, flag, st, yearsShort } from './shop';

const ORDER = ['top_sales', 'best_offer', 'price_drop', 'popular', 'new', 'fast_shipping'];
const TONE: Record<string, [string, string]> = {
  top_sales: ['#FFF1E0', '#A04A00'], best_offer: ['#FFE8EE', '#B0033A'], price_drop: ['#E6F6EC', '#0D6B43'],
  popular: ['#F2ECFF', '#5B2BC2'], new: ['#EAF1FF', '#1B5FD9'], fast_shipping: ['#E2F3E9', '#0D6B43'],
};

export function LiveDot({ size = 7 }: { size?: number }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.25, duration: 650, useNativeDriver: true }),
      Animated.timing(a, { toValue: 1, duration: 650, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.white, opacity: a }} />;
}

export function LiveBadge({ viewers, style }: { viewers?: number | null; style?: any }) {
  const { t, lang } = useApp();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E5254B', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }, style]}>
      <LiveDot />
      <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(10.5), letterSpacing: 0.4 }}>{t('bd_live')}</Text>
      {viewers != null && viewers > 0 ? <Text style={{ color: C.white, fontWeight: '700', fontSize: fs(10.5) }}> {compactCount(viewers, lang)}</Text> : null}
    </View>
  );
}

export function SmallBadge({ k }: { k: string }) {
  const { t } = useApp();
  const [bg, fg] = TONE[k] ?? ['#F2F2F3', C.text];
  return <Text style={{ fontSize: fs(10.5), fontWeight: '800', color: fg, backgroundColor: bg, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }} numberOfLines={1}>{t(`bd_${k}`)}</Text>;
}

// Une ligne d'information sous la carte, choisie parmi les faits réels : prix le plus bas depuis N jours, réachat, avis
function insight(p: any, t: (k: string, ...a: any[]) => string, lang: string) {
  if (Number(p.lowest_days) >= 30) return { icon: 'trending-down', color: '#E5254B', text: t('fa_lowest', Number(p.lowest_days)), strip: false };
  if (Number(p.rating_count) >= 10) return { icon: 'sparkles', color: '#FF5A00', text: t('fa_reviews', compactCount(Number(p.rating_count), lang)), strip: true };
  if (p.repurchase_rate != null) return { icon: 'checkmark', color: C.ink, text: t('bd_repurchase', `${Math.round(Number(p.repurchase_rate) * 100)} %`), strip: false };
  return null;
}

export const FeedCard = memo(function FeedCard({ p, width }: { p: any; width: number }) {
  const { t, lang, range, dataSaver } = useApp();
  const badges: string[] = Array.isArray(p.badges) ? p.badges : [];
  const s = p.store ?? {};
  const live = badges.includes('live') && p.live_stream_id;
  const sale = badges.includes('sale') && Number(p.discount_pct) > 0;
  const small = ORDER.filter((k) => badges.includes(k)).slice(0, 2);
  const certs: string[] = Array.isArray(p.certs) ? p.certs.slice(0, 2) : [];
  const info = insight(p, t, lang);
  const similar = () => router.push({ pathname: '/search', params: { q: String(p.title || '').split(/\s+/).slice(0, 3).join(' '), category: p.category_id ?? undefined, label: t('visual_search') } });
  return (
    <FadeIn>
      <PressScale onPress={() => router.push(`/product/${p.id}`)} scale={0.97} style={[st.card, { width }]} label={p.title}>
        <View>
          <Image source={publicUrl('product-media', p.image)} style={{ width: '100%', aspectRatio: 1, backgroundColor: C.paper }} contentFit="cover"
            transition={dataSaver ? 0 : 160} priority={dataSaver ? 'low' : 'normal'} recyclingKey={p.id} cachePolicy="memory-disk" />
          <View style={{ position: 'absolute', left: 6, top: 6, gap: 4, alignItems: 'flex-start' }}>
            {live ? (
              <Pressable onPress={() => router.push(`/live/${p.live_stream_id}`)} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('pp_watch_live')}>
                <LiveBadge />
              </Pressable>
            ) : null}
          </View>
          {p.sponsored ? <Text style={{ position: 'absolute', right: 6, top: 6, fontSize: fs(10), color: C.white, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>{t('sponsored')}</Text> : null}
          {sale ? (
            <View style={{ position: 'absolute', left: 0, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E5254B', paddingLeft: 7, paddingRight: 8, paddingVertical: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6 }}>
              <Ionicons name="pricetag" size={11} color={C.white} />
              <Text style={{ fontSize: fs(11.5), fontWeight: '900', color: C.white }}>{t('bd_sale')} -{Math.round(Number(p.discount_pct))} %</Text>
            </View>
          ) : null}
          <Pressable onPress={similar} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('visual_search')}
            style={{ position: 'absolute', right: 6, bottom: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="scan-outline" size={16} color={C.ink} />
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 8, paddingTop: 7, paddingBottom: info?.strip ? 0 : 8, gap: 3 }}>
          {certs.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {certs.map((c) => (
                <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#EAF2FF', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, maxWidth: '100%' }}>
                  <Ionicons name="ribbon" size={11} color="#0D6B43" />
                  <Text style={{ fontSize: fs(11), fontWeight: '700', color: C.ink }} numberOfLines={1}>{t('fa_certified', c)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text numberOfLines={1} style={st.cardTitle}>{p.title}</Text>
          {small.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{small.map((k) => <SmallBadge key={k} k={k} />)}</View> : null}
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' }}>
            <Text style={[st.cardPrice, { fontSize: fs(17) }, sale ? { color: C.brand } : null]} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
            <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{t('fa_moq', p.moq)}</Text>
          </View>
          {sale && p.old_price_min ? <Text style={{ fontSize: fs(11.5), color: C.muted, textDecorationLine: 'line-through' }} numberOfLines={1}>{range(p.old_price_min, p.old_price_max, p.currency)}</Text> : null}
          {s.name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {s.verified ? <Text style={{ color: BLUE, fontWeight: '900', fontStyle: 'italic', fontSize: fs(13) }}>Verified</Text> : null}
              <Text style={[st.small, { flexShrink: 1 }]} numberOfLines={1}>{[yearsShort(s.created_at, t), s.country_code].filter(Boolean).join(' · ')} {flag(s.country_code)}</Text>
            </View>
          ) : null}
          {Number(p.sold_count) > 0 ? <Text style={st.small} numberOfLines={1}>{t('sold_n', compactCount(Number(p.sold_count), lang))}</Text> : null}
          {info && !info.strip ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Ionicons name={info.icon as any} size={12} color={info.color} />
              <Text style={{ fontSize: fs(12), color: info.color, flexShrink: 1 }} numberOfLines={1}>{info.text}</Text>
            </View>
          ) : null}
        </View>
        {info?.strip ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF1E8', paddingHorizontal: 8, paddingVertical: 6, marginTop: 6 }}>
            <Ionicons name="sparkles" size={12} color="#FF5A00" />
            <Text style={{ flex: 1, fontSize: fs(12), fontWeight: '700', color: '#FF5A00' }} numberOfLines={1}>{info.text}</Text>
            <Ionicons name="chevron-forward" size={13} color="#FF5A00" />
          </View>
        ) : null}
      </PressScale>
    </FadeIn>
  );
});

// Hauteur estimée d'une carte, pour placer chaque carte dans la colonne la plus courte (grille en quinconce)
function estimate(p: any, width: number) {
  if (p.carousel) return Math.round(width * 1.62);
  if (p.live) return Math.round(width * 4.4 / 3);
  if (p.storeAd) return width + 190;
  if (p.ad) return width + 150;
  const b: string[] = Array.isArray(p.badges) ? p.badges : [];
  let h = width + 72;
  if (b.some((k) => ORDER.includes(k))) h += 18;
  if (Array.isArray(p.certs) && p.certs.length) h += 18;
  if (b.includes('sale')) h += 16;
  if (Number(p.sold_count) > 0) h += 16;
  if (Number(p.lowest_days) >= 30 || Number(p.rating_count) >= 10 || p.repurchase_rate != null) h += 22;
  if (p.store?.name) h += 18;
  return h;
}

// Grille en quinconce (deux colonnes ou plus) : chaque carte garde sa propre hauteur, sans trous sous les cartes courtes
export function Masonry({ items, cols, width, gap, header, empty, footer, renderItem, onEnd, refreshControl }: {
  items: any[]; cols: number; width: number; gap: number; header?: ReactElement | null; empty?: ReactElement | null; footer?: ReactElement | null;
  renderItem: (item: any) => ReactElement | null; onEnd?: () => void; refreshControl?: ReactElement<any>;
}) {
  const columns: any[][] = Array.from({ length: cols }, () => []);
  const heights = new Array(cols).fill(0);
  for (const it of items) {
    let i = 0;
    for (let c = 1; c < cols; c += 1) if (heights[c] < heights[i]) i = c;
    columns[i].push(it); heights[i] += estimate(it, width) + gap;
  }
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (onEnd && contentOffset.y + layoutMeasurement.height >= contentSize.height - 900) onEnd();
  };
  return (
    <ScrollView onScroll={onScroll} scrollEventThrottle={64} refreshControl={refreshControl as any} contentContainerStyle={{ paddingBottom: 16 }}>
      {header}
      {items.length ? (
        <View style={{ flexDirection: 'row', gap, paddingHorizontal: gap, paddingTop: gap }}>
          {columns.map((col, c) => (
            <View key={c} style={{ width, gap }}>{col.map((it) => <View key={it.id}>{renderItem(it)}</View>)}</View>
          ))}
        </View>
      ) : empty}
      {footer}
    </ScrollView>
  );
}
