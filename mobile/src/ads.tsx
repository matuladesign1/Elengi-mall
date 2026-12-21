// Elengi Ads côté acheteur : annonces servies par la base (ads_serve), toujours avec la mention « Sponsorisé ».
// Un affichage n'est compté que lorsque l'annonce est vraiment à l'écran (ads_seen) ; un toucher passe par ads_click
// avant d'ouvrir le produit, la boutique ou la discussion.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { unitLabel, useApp } from '@/lib/app';
import { FadeIn, PressScale, tap, toast } from '@/components';
import { SectionHead, compactCount, st } from '@/shop';
import { C, R, fs, lh } from '@/theme';
import { Text } from '@/text';

export type Ad = {
  token: string; campaign_id: string; placement: string; format: string; goal?: string | null; counted?: boolean;
  store?: { id: string; name: string; logo_path?: string | null; city?: string | null; rating?: number; rating_count?: number } | null;
  product?: { id: string; title: string; price_min: number | null; price_max: number | null; currency: string; unit: string; moq: number; image?: string | null; sold_count?: number; rating?: number; rating_count?: number } | null;
  banner?: { title: string; image_path: string } | null;
};
type Opts = { category?: string | null; query?: string | null; product?: string | null; limit?: number; enabled?: boolean; refresh?: number };

export function useAds(placement: string, opts: Opts = {}) {
  const { deviceId, country, profile } = useApp();
  const [ads, setAds] = useState<Ad[]>([]);
  const enabled = opts.enabled !== false;
  const city = profile?.city ?? null;
  useEffect(() => {
    if (!enabled) { setAds([]); return; }
    let live = true;
    const base = { p_placement: placement, p_category: opts.category ?? null, p_query: opts.query || null, p_device: deviceId || null };
    (async () => {
      let { data, error } = await supabase.rpc('ads_serve', { ...base, p_limit: opts.limit ?? null, p_country: country || null, p_city: city, p_product: opts.product ?? null, p_defer: true });
      let counted = false;
      // base pas encore à jour : ancien appel, compté par le serveur au moment où il sert l'annonce
      if (error?.code === 'PGRST202') { ({ data } = await supabase.rpc('ads_serve', base)); counted = true; }
      if (live) setAds(Array.isArray(data) ? data.map((a: Ad) => ({ ...a, counted })) : []);
    })();
    return () => { live = false; };
  }, [placement, opts.category, opts.query, opts.product, opts.limit, opts.refresh, enabled, deviceId, country, city]);
  return ads;
}

// Signale l'annonce une seule fois, quand au moins la moitié de sa surface est visible
export function useSeen(ad: Ad | undefined) {
  const { deviceId } = useApp();
  const { width, height } = useWindowDimensions();
  const ref = useRef<any>(null);
  const done = useRef<string | null>(null);
  useFocusEffect(useCallback(() => {
    const token = ad?.token;
    if (!token || ad?.counted || done.current === token) return undefined;
    let n = 0;
    const stop = () => clearInterval(id);
    const check = () => {
      if (++n > 300) { stop(); return; }
      ref.current?.measureInWindow?.((x: number, y: number, w: number, h: number) => {
        if (done.current === token || !(h > 0 && w > 0)) return;
        const cx = x + w / 2, cy = y + h / 2;
        if (cx < 0 || cx > width || cy < 70 || cy > height - 50) return;
        done.current = token; stop();
        supabase.rpc('ads_seen', { p_tokens: [token], p_device: deviceId || null }).then(() => undefined);
      });
    };
    const id = setInterval(check, 700);
    return stop;
  }, [ad?.token, ad?.counted, width, height, deviceId]));
  return ref;
}

export function useAdOpen() {
  const { deviceId, userId } = useApp();
  const click = (ad: Ad) => supabase.rpc('ads_click', { p_token: ad.token, p_device: deviceId || null }).then(() => undefined);
  const open = (ad: Ad) => {
    click(ad);
    if (ad.product?.id) router.push(`/product/${ad.product.id}`);
    else if (ad.store?.id) router.push(`/store/${ad.store.id}`);
  };
  // Bouton de l'annonce : « Écrire » ouvre la discussion avec la boutique, les autres ouvrent la fiche
  const act = async (ad: Ad) => {
    if (ad.goal !== 'messages' || !userId || !ad.store?.id) { open(ad); return; }
    tap(); click(ad);
    const { data, error } = await supabase.rpc('start_conversation', { p_store: ad.store.id, p_product: ad.product?.id ?? null });
    if (error || !data) { if (error) toast(error.message, 'error'); return; }
    router.push(`/chat/${data}`);
  };
  return { open, act };
}

export const ctaKey = (goal?: string | null, store = false) => (goal === 'messages' ? 'ad_cta_message' : goal === 'orders' ? 'ad_cta_order' : store ? 'ad_cta_store' : 'ad_cta_visit');

export function AdLabel({ style }: { style?: any }) {
  const { t } = useApp();
  return <Text style={[{ fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden', alignSelf: 'flex-start' }, style]}>{t('sponsored')}</Text>;
}

export function AdButton({ goal, store, onPress, compact }: { goal?: string | null; store?: boolean; onPress: () => void; compact?: boolean }) {
  const { t } = useApp();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={4}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: C.blush, borderRadius: 8, paddingVertical: compact ? 6 : 8, paddingHorizontal: 8, opacity: pressed ? 0.7 : 1 })}>
      {goal === 'messages' ? <Ionicons name="chatbubble-ellipses-outline" size={14} color={C.brand} /> : null}
      <Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(compact ? 12.5 : 13.5) }} numberOfLines={1}>{t(ctaKey(goal, store))}</Text>
    </Pressable>
  );
}

// Annonce parmi les produits du fil d'accueil : même carte que les autres, avec sa mention, la boutique et un bouton
export function FeedAd({ ad, width }: { ad: Ad; width: number }) {
  const { t, lang, range, dataSaver } = useApp();
  const { open, act } = useAdOpen();
  const seen = useSeen(ad);
  const p = ad.product;
  if (!p) return null;
  return (
    <View ref={seen} collapsable={false} style={{ width }}>
      <FadeIn>
        <PressScale onPress={() => open(ad)} scale={0.97} style={[st.card, { width }]} label={`${t('sponsored')} · ${p.title}`}>
          <View>
            <Image source={publicUrl('product-media', p.image)} style={{ width: '100%', aspectRatio: 1, backgroundColor: C.paper }} contentFit="cover" transition={dataSaver ? 0 : 160} recyclingKey={ad.token} cachePolicy="memory-disk" />
            <AdLabel style={{ position: 'absolute', left: 6, top: 6 }} />
          </View>
          <View style={{ padding: 8, gap: 3 }}>
            <Text numberOfLines={2} style={st.cardTitle}>{p.title}</Text>
            <Text style={st.cardPrice} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
            <Text style={st.small} numberOfLines={1}>{t('min_order', `${p.moq} ${unitLabel(p.unit, lang, p.moq)}`)}</Text>
            {Number(p.sold_count) > 0 ? <Text style={st.small} numberOfLines={1}>{t('sold_n', compactCount(Number(p.sold_count), lang))}</Text> : null}
            <Text style={st.small} numberOfLines={1}>{ad.store?.name}{Number(ad.store?.rating_count) > 0 ? ` · ★ ${Number(ad.store?.rating).toFixed(1)}` : ''}</Text>
            <View style={{ marginTop: 4 }}><AdButton goal={ad.goal} onPress={() => act(ad)} /></View>
          </View>
        </PressScale>
      </FadeIn>
    </View>
  );
}

// Place les annonces dans la grille : après 2 produits, puis à intervalles réguliers. Le même produit n'apparaît pas deux fois.
const SLOTS = [2, 9, 18, 29];
export function useFeed(rows: any[] | null, ads: Ad[]) {
  return useMemo(() => {
    const list = (rows ?? []) as any[];
    const items = ads.filter((a) => a.product);
    if (!list.length || !items.length) return list;
    const ids = new Set(items.map((a) => a.product!.id));
    const out: any[] = list.filter((p) => !ids.has(p.id));
    items.forEach((ad, i) => { const at = SLOTS[i] ?? SLOTS[SLOTS.length - 1] + 11 * (i - SLOTS.length + 1); if (at <= out.length) out.splice(at, 0, { id: `ad-${ad.token}`, ad }); else if (i === 0) out.push({ id: `ad-${ad.token}`, ad }); });
    return out;
  }, [rows, ads]);
}

// Grande bannière (accueil ou catégorie)
export function AdBanner({ placement, category }: { placement: 'home_banner' | 'category_banner'; category?: string | null }) {
  const ads = useAds(placement, { category, enabled: placement === 'home_banner' || !!category });
  const { open } = useAdOpen();
  const ad = ads[0];
  const seen = useSeen(ad);
  if (!ad?.banner?.image_path) return null;
  return (
    <View ref={seen} collapsable={false}>
      <PressScale onPress={() => open(ad)} style={{ marginHorizontal: 8, marginTop: 8, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.white }} label={ad.banner.title}>
        <Image source={publicUrl('store-assets', ad.banner.image_path)} style={{ width: '100%', aspectRatio: 3 }} contentFit="cover" transition={150} />
        <AdLabel style={{ position: 'absolute', left: 8, top: 8 }} />
        <View style={{ paddingHorizontal: 10, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ flex: 1, fontWeight: '800', color: C.ink }} numberOfLines={1}>{ad.banner.title}</Text>
          <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{ad.store?.name}</Text>
        </View>
      </PressScale>
    </View>
  );
}

function StripCard({ ad }: { ad: Ad }) {
  const { range } = useApp();
  const { open, act } = useAdOpen();
  const seen = useSeen(ad);
  const p = ad.product!;
  return (
    <View ref={seen} collapsable={false} style={{ width: 148 }}>
      <PressScale onPress={() => open(ad)} style={{ gap: 4 }} label={p.title}>
        <View>
          <Image source={publicUrl('product-media', p.image)} style={{ width: 148, height: 148, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" transition={150} />
          <AdLabel style={{ position: 'absolute', left: 6, top: 6 }} />
        </View>
        <Text style={{ fontSize: fs(13), lineHeight: lh(17), color: C.ink }} numberOfLines={2}>{p.title}</Text>
        <Text style={{ fontSize: fs(14.5), fontWeight: '800', color: C.ink }} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
        <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{ad.store?.name}</Text>
      </PressScale>
      {ad.goal ? <View style={{ marginTop: 6 }}><AdButton goal={ad.goal} onPress={() => act(ad)} compact /></View> : null}
    </View>
  );
}

// Bande de produits sponsorisés (accueil, promotions, recherche, catégorie, fiche produit)
export function SponsoredStrip({ placement, category, query, product, title, style }: { placement: string; category?: string | null; query?: string | null; product?: string | null; title?: string; style?: StyleProp<ViewStyle> }) {
  const { t } = useApp();
  const ads = useAds(placement, { category, query, product, enabled: (placement !== 'search' || !!query) && (placement !== 'product_page' || !!product) });
  const items = ads.filter((a) => a.product);
  if (!items.length) return null;
  return (
    <View style={[{ backgroundColor: C.white, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 10, gap: 8 }, style]}>
      <SectionHead title={title ?? t('sponsored_products')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {items.map((a) => <StripCard key={a.token} ad={a} />)}
      </ScrollView>
    </View>
  );
}

function StoreAd({ ad }: { ad: Ad }) {
  const { open, act } = useAdOpen();
  const seen = useSeen(ad);
  return (
    <View ref={seen} collapsable={false} style={{ width: 158, borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 10, gap: 8 }}>
      <PressScale onPress={() => open(ad)} style={{ gap: 6, alignItems: 'center' }} label={ad.store?.name}>
        <Image source={publicUrl('store-assets', ad.store?.logo_path) ?? require('../assets/icon.png')} style={{ width: 54, height: 54, borderRadius: 10, backgroundColor: C.paper }} contentFit="contain" />
        <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center' }} numberOfLines={2}>{ad.store?.name}</Text>
        <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{[ad.store?.city, Number(ad.store?.rating_count) > 0 ? `★ ${Number(ad.store?.rating).toFixed(1)}` : null].filter(Boolean).join(' · ')}</Text>
        <AdLabel style={{ alignSelf: 'center' }} />
      </PressScale>
      {ad.goal ? <AdButton goal={ad.goal} store onPress={() => act(ad)} compact /> : null}
    </View>
  );
}

// Boutiques à la une (accueil) et boutiques sponsorisées (onglet Fournisseurs)
export function FeaturedStores({ placement = 'home_store' }: { placement?: 'home_store' | 'stores' }) {
  const { t } = useApp();
  const ads = useAds(placement);
  if (!ads.length) return null;
  return (
    <View style={{ backgroundColor: C.white, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 10, gap: 8 }}>
      <SectionHead title={t('featured_stores')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {ads.map((a) => <StoreAd key={a.token} ad={a} />)}
      </ScrollView>
    </View>
  );
}
