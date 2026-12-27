// Publicités dans le fil de l'accueil (version 6.1), entre les produits, comme dans la grille des marketplaces :
// - grande carte en carrousel : bannières sponsorisées des boutiques (image ou vidéo, titre, description, bouton),
//   puis annonces Elengi Mall choisies dans la console, puis repères calculés sur les vraies données (promotions en cours,
//   vendeurs en direct, « annoncez ici » pour les vendeurs) ;
// - boutique sponsorisée ; live (sponsorisé ou en direct) ; produits sponsorisés (cartes déjà existantes).
// Toute annonce payée porte « Sponsorisé » et le nom de la boutique ; une annonce Elengi Mall porte « Elengi Mall ».
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Linking, Platform, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { PressScale } from '@/components';
import { type Ad, AdLabel, useAdOpen, useAds, useSeen } from '@/ads';
import { LiveBadge } from '@/feed-card';
import { liveCover } from '@/live/cards';
import { BLUE, compactCount, flag, yearsShort } from '@/shop';
import { C, R, fs, lh } from '@/theme';
import { Text } from '@/text';

export type Slide = {
  key: string; kind: 'ad' | 'house' | 'auto' | 'showcase' | 'product' | 'live'; badge?: string | null; live?: any; title: string; subtitle?: string | null; cta: string; bg: string;
  image?: string | null; images?: (string | null)[]; video?: string | null; by?: string | null; ad?: Ad; onPress: () => void;
};

// Place de la grande carte dans la grille : tirée au hasard à chaque ouverture de l'application
// (en haut à gauche ou à droite, plus bas à gauche ou à droite), puis gardée tant que l'application reste ouverte.
export const CAROUSEL_SLOT = [0, 1, 1, 4, 5, 8, 9][Math.floor(Math.random() * 7)];

const PALETTE = ['#5B2BC2', '#1B5FD9', '#B0033A', '#0D6B43', '#A04A00'];

// Courte vidéo muette en boucle (bannière vidéo)
function LoopVideo({ uri }: { uri: string }) {
  if (Platform.OS === 'web') {
    return (<video src={uri} muted autoPlay loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />) as any;
  }
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}video{width:100%;height:100%;object-fit:cover}</style></head><body><video src="${encodeURI(uri)}" muted autoplay loop playsinline></video></body></html>`;
  return <WebView source={{ html }} style={{ flex: 1, backgroundColor: 'transparent' }} scrollEnabled={false} pointerEvents="none"
    allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} originWhitelist={['*']} />;
}


// Publicité Elengi Mall animée (quand aucune boutique n'a de bannière payée) : vraies photos de produits d'une catégorie,
// fond qui change de couleur, photo principale qui s'approche, photos secondaires qui flottent, texte qui glisse.
function ShowcaseSlide({ s, width, height, active }: { s: Slide; width: number; height: number; active: boolean }) {
  const seen = useSeen(s.ad);
  const zoom = useRef(new Animated.Value(1)).current;
  const float = useRef(new Animated.Value(0)).current;
  const tint = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loops = [
      Animated.loop(Animated.sequence([Animated.timing(zoom, { toValue: 1.14, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(zoom, { toValue: 1, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true })])),
      Animated.loop(Animated.sequence([Animated.timing(float, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(float, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true })])),
      Animated.loop(Animated.sequence([Animated.timing(tint, { toValue: 1, duration: 3000, useNativeDriver: true }), Animated.timing(tint, { toValue: 0, duration: 3000, useNativeDriver: true })])),
      Animated.loop(Animated.sequence([Animated.delay(900), Animated.timing(shine, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }), Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true })])),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, []);
  useEffect(() => {
    if (!active) { enter.setValue(0); return; }
    Animated.spring(enter, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 9 }).start();
  }, [active]);
  const imgs = (s.images ?? []).filter(Boolean) as string[];
  const up = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  const down = float.interpolate({ inputRange: [0, 1], outputRange: [0, 8] });
  const slideIn = enter.interpolate({ inputRange: [0, 1], outputRange: [28, 0] });
  const sweep = shine.interpolate({ inputRange: [0, 1], outputRange: [-width, width] });
  return (
    <Pressable ref={s.ad ? seen : undefined} collapsable={false} onPress={s.onPress} accessibilityRole="button" accessibilityLabel={s.title} style={{ width, height, overflow: 'hidden' }}>
      <LinearGradient colors={[s.bg, '#1B1240']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 } as any} />
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: tint }}>
        <LinearGradient colors={['#FF6A00', s.bg]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View style={{ paddingHorizontal: 12, paddingTop: 34, gap: 4, opacity: enter, transform: [{ translateY: slideIn }] }}>
        <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(18), lineHeight: lh(22), textAlign: 'center' }} numberOfLines={2}>{s.title}</Text>
        {s.subtitle ? <Text style={{ color: '#FFE3C2', fontWeight: '800', fontSize: fs(13), textAlign: 'center' }} numberOfLines={2}>{s.subtitle}</Text> : null}
      </Animated.View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {imgs[1] ? (
          <Animated.View style={{ position: 'absolute', left: 6, top: 18, width: width * 0.36, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: C.white, transform: [{ translateY: down }, { rotate: '-8deg' }] }}>
            <Image source={imgs[1]} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          </Animated.View>
        ) : null}
        {imgs[2] ? (
          <Animated.View style={{ position: 'absolute', right: 6, bottom: 10, width: width * 0.36, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: C.white, transform: [{ translateY: up }, { rotate: '7deg' }] }}>
            <Image source={imgs[2]} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          </Animated.View>
        ) : null}
        {imgs[0] ? (
          <Animated.View style={{ width: width * 0.62, aspectRatio: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: C.white, transform: [{ scale: zoom }, { translateY: up }],
            shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
            <Image source={imgs[0]} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          </Animated.View>
        ) : null}
      </View>
      <View style={{ alignItems: 'center', paddingBottom: 18 }}>
        <View style={{ backgroundColor: '#FF6A00', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9, minWidth: '78%', alignItems: 'center', overflow: 'hidden' }}>
          <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(14) }} numberOfLines={1}>{s.cta}</Text>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, width: 40, backgroundColor: 'rgba(255,255,255,0.35)', transform: [{ translateX: sweep }, { skewX: '-20deg' }] }} />
        </View>
      </View>
      <Text style={{ position: 'absolute', left: 8, top: 8, fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>{s.badge ?? 'Elengi Mall'}</Text>
    </Pressable>
  );
}

// Live en cours dans le panneau : image du live qui s'approche lentement, pastille EN DIRECT qui bat, spectateurs, bouton
function LiveSlide({ s, width, height, active }: { s: Slide; width: number; height: number; active: boolean }) {
  const { t, lang } = useApp();
  const zoom = useRef(new Animated.Value(1)).current;
  const beat = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loops = [
      Animated.loop(Animated.sequence([Animated.timing(zoom, { toValue: 1.16, duration: 5000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(zoom, { toValue: 1, duration: 5000, easing: Easing.inOut(Easing.quad), useNativeDriver: true })])),
      Animated.loop(Animated.sequence([Animated.timing(beat, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(beat, { toValue: 0, duration: 700, useNativeDriver: true })])),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, []);
  useEffect(() => { if (!active) { enter.setValue(0); return; } Animated.spring(enter, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 8 }).start(); }, [active]);
  const l = s.live ?? {};
  const ring = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
  return (
    <Pressable onPress={s.onPress} accessibilityRole="button" accessibilityLabel={s.title} style={{ width, height, overflow: 'hidden', backgroundColor: '#140b10' }}>
      {s.image ? <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: zoom }] }}><Image source={s.image} style={{ width: '100%', height: '100%' }} contentFit="cover" /></Animated.View> : null}
      <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.75)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#E5254B', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}>
        <View style={{ width: 8, height: 8 }}>
          <Animated.View style={{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff', opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: ring }] }} />
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' }} />
        </View>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: fs(11.5) }}>LIVE</Text>
        {Number(l.viewers_now) > 0 ? <Text style={{ color: '#fff', fontWeight: '700', fontSize: fs(11) }}>· {compactCount(Number(l.viewers_now), lang)}</Text> : null}
      </View>
      {s.badge ? <Text style={{ position: 'absolute', right: 8, top: 10, fontSize: fs(10.5), color: '#fff', backgroundColor: 'rgba(0,0,0,0.4)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>{s.badge}</Text> : null}
      <Animated.View style={{ position: 'absolute', left: 12, right: 12, bottom: 16, gap: 6, opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
        {s.by ? <Text style={{ color: '#FFD0DA', fontWeight: '800', fontSize: fs(12.5) }} numberOfLines={1}>{s.by}</Text> : null}
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: fs(16.5), lineHeight: lh(20) }} numberOfLines={3}>{s.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#E5254B', borderRadius: 999, paddingVertical: 9, marginTop: 4 }}>
          <Ionicons name="play" size={14} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: fs(14) }}>{s.cta || t('fa_watch')}</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

function SlideView({ s, width, height, active }: { s: Slide; width: number; height: number; active: boolean }) {
  if (s.kind === 'showcase' || s.kind === 'product') return <ShowcaseSlide s={s} width={width} height={height} active={active} />;
  if (s.kind === 'live') return <LiveSlide s={s} width={width} height={height} active={active} />;
  return <PlainSlide s={s} width={width} height={height} />;
}

function PlainSlide({ s, width, height }: { s: Slide; width: number; height: number }) {
  const { t } = useApp();
  const seen = useSeen(s.ad);
  const media = s.video ? <LoopVideo uri={s.video} /> : s.image ? <Image source={s.image} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null;
  return (
    <View ref={s.ad ? seen : undefined} collapsable={false} style={{ width, height }}>
      <Pressable onPress={s.onPress} accessibilityRole="button" accessibilityLabel={s.title} style={{ flex: 1 }}>
        <LinearGradient colors={[s.bg, '#F4EEFF']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 12, paddingTop: 32, gap: 4 }}>
            <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(16.5), lineHeight: lh(21), textAlign: 'center' }} numberOfLines={3}>{s.title}</Text>
            {s.subtitle ? <Text style={{ color: 'rgba(255,255,255,0.92)', fontSize: fs(12.5), textAlign: 'center', lineHeight: lh(16) }} numberOfLines={2}>{s.subtitle}</Text> : null}
          </View>
          <View style={{ flex: 1, marginTop: 10, marginHorizontal: 10, borderRadius: 12, overflow: 'hidden' }}>{media}</View>
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <View style={{ backgroundColor: s.bg, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9, minWidth: '78%', alignItems: 'center' }}>
              <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(14) }} numberOfLines={1}>{s.cta}</Text>
            </View>
          </View>
        </LinearGradient>
      </Pressable>
      <View style={{ position: 'absolute', left: 8, top: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' }} pointerEvents="none">
        {s.kind === 'ad' ? <AdLabel /> : <Text style={{ fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>Elengi Mall</Text>}
        {s.by ? <Text style={{ fontSize: fs(10.5), color: C.white, maxWidth: '60%' }} numberOfLines={1}>{s.by}</Text> : null}
      </View>
      {s.kind === 'ad' ? <Text style={{ position: 'absolute', right: 8, bottom: 52, fontSize: fs(10), color: 'rgba(255,255,255,0.8)' }} pointerEvents="none">{t('ad_mark')}</Text> : null}
    </View>
  );
}

// Grande carte en carrousel : défile toute seule, points de position en bas
export function BannerCarouselCard({ slides, width }: { slides: Slide[]; width: number }) {
  const height = Math.round(width * 1.62);
  const ref = useRef<any>(null);
  const [i, setI] = useState(0);
  const touch = useRef(0);
  useEffect(() => {
    if (slides.length < 2) return undefined;
    const h = setInterval(() => {
      if (Date.now() - touch.current < 6000) return;
      setI((cur) => { const n = (cur + 1) % slides.length; ref.current?.scrollTo({ x: n * width, animated: true }); return n; });
    }, 4500);
    return () => clearInterval(h);
  }, [slides.length, width]);
  if (!slides.length) return null;
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setI(Math.round(e.nativeEvent.contentOffset.x / width));
  return (
    <View style={{ width, height, borderRadius: 14, overflow: 'hidden', backgroundColor: '#EEE8FB' }}>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd}
        onScrollBeginDrag={() => { touch.current = Date.now(); }}>
        {slides.map((s, k) => <SlideView key={s.key} s={s} width={width} height={height} active={k === i} />)}
      </ScrollView>
      {slides.length > 1 ? (
        <View style={{ position: 'absolute', bottom: 4, alignSelf: 'center', flexDirection: 'row', gap: 4 }} pointerEvents="none">
          {slides.map((s, k) => <View key={s.key} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: k === i ? '#FF6A00' : 'rgba(255,255,255,0.95)' }} />)}
        </View>
      ) : null}
    </View>
  );
}

// Boutique sponsorisée (carte de la grille)
export function StoreAdCard({ ad, width }: { ad: Ad; width: number }) {
  const { t } = useApp();
  const { open } = useAdOpen();
  const seen = useSeen(ad);
  const s: any = ad.store ?? {};
  const img = publicUrl('store-assets', s.banner_path || s.logo_path);
  return (
    <View ref={seen} collapsable={false} style={{ width }}>
      <PressScale onPress={() => open(ad)} scale={0.97} label={`${t('sponsored')} · ${s.name}`}
        style={{ width, borderRadius: 14, overflow: 'hidden', backgroundColor: '#E6F1FF', padding: 10, gap: 8 }}>
        <View style={{ borderRadius: 10, overflow: 'hidden', backgroundColor: C.white }}>
          {img ? <Image source={img} style={{ width: '100%', aspectRatio: 1 }} contentFit={s.banner_path ? 'cover' : 'contain'} transition={150} />
            : <View style={{ width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="storefront-outline" size={40} color={C.muted} /></View>}
          <AdLabel style={{ position: 'absolute', left: 6, top: 6 }} />
        </View>
        <Text style={{ fontSize: fs(16), fontWeight: '900', color: C.ink }} numberOfLines={2}>{s.name}</Text>
        {s.description ? <Text style={{ fontSize: fs(12.5), color: C.text, lineHeight: lh(16) }} numberOfLines={2}>{s.description}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          <Ionicons name="shield-checkmark" size={12} color={BLUE} />
          <Text style={{ color: BLUE, fontWeight: '900', fontStyle: 'italic', fontSize: fs(12.5) }}>Verified</Text>
          <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{[yearsShort(s.created_at, t), s.country_code].filter(Boolean).join(' · ')} {flag(s.country_code)}</Text>
        </View>
        {Number(s.rating_count) > 0 || Number(s.followers) > 0 ? (
          <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>
            {[Number(s.rating_count) > 0 ? `★ ${Number(s.rating).toFixed(1)} (${s.rating_count})` : null, Number(s.followers) > 0 ? t('fa_followers', compactCount(Number(s.followers), 'fr')) : null].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        <Pressable onPress={() => open(ad)} accessibilityRole="button"
          style={({ pressed }) => ({ borderWidth: 1.4, borderColor: C.ink, borderRadius: 999, paddingVertical: 8, alignItems: 'center', opacity: pressed ? 0.7 : 1, backgroundColor: C.white })}>
          <Text style={{ fontWeight: '800', fontSize: fs(13.5), color: C.ink }}>{t('fa_discover')}</Text>
        </Pressable>
      </PressScale>
    </View>
  );
}

// Live dans la grille (sponsorisé ou en direct)
export function LiveFeedCard({ l, width }: { l: any; width: number }) {
  const { t } = useApp();
  const img = liveCover(l);
  const prods: any[] = Array.isArray(l.products) ? l.products : [];
  return (
    <PressScale onPress={() => router.push(`/live/${l.id}`)} scale={0.97} label={l.title}
      style={{ width, borderRadius: 14, overflow: 'hidden', backgroundColor: '#1b1719' }}>
      <View style={{ width, aspectRatio: 3 / 4.4 }}>
        {img ? <Image source={img} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
        <View style={{ position: 'absolute', left: 6, top: 6, right: 6, flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
          <LiveBadge viewers={l.viewers_now} />
          {l.sponsored ? <AdLabel /> : null}
        </View>
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.78)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 9, paddingTop: 30, gap: 3 }}>
          <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(14) }} numberOfLines={2}>{l.title}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: fs(12) }} numberOfLines={1}>{l.store?.name}</Text>
          {prods.length ? <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: fs(11.5) }} numberOfLines={1}>{t('fa_live_products', prods.length)}</Text> : null}
          <View style={{ marginTop: 4, backgroundColor: '#E5254B', borderRadius: 999, paddingVertical: 7, alignItems: 'center' }}>
            <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }}>{t('fa_watch')}</Text>
          </View>
        </LinearGradient>
      </View>
    </PressScale>
  );
}

function openLink(kind: string, value: string | null | undefined, setChip: (k: string) => void) {
  const v = value ?? '';
  switch (kind) {
    case 'mode': setChip(v || 'all'); break;
    case 'category': router.push({ pathname: '/search', params: { category: v } }); break;
    case 'store': router.push(`/store/${v}`); break;
    case 'product': router.push(`/product/${v}`); break;
    case 'live': router.push(v ? `/live/${v}` : '/live'); break;
    case 'search': router.push({ pathname: '/search', params: { q: v } }); break;
    case 'url': if (/^https:\/\//.test(v)) Linking.openURL(v).catch(() => undefined); break;
  }
}

// Tout ce que l'accueil place dans la grille, chargé une fois par rafraîchissement
export function useHomeFeedAds({ enabled, refresh, setChip, rows }: { enabled: boolean; refresh: number; setChip: (k: string) => void; rows: any[] | null }) {
  const { t, userId, country, lang, range } = useApp();
  const [cats, setCats] = useState<any[]>([]);
  useEffect(() => { supabase.from('categories').select('id, name, parent_id').eq('is_active', true).then(({ data }) => setCats(data ?? [])); }, []);
  const { open } = useAdOpen();
  const banners = useAds('feed_banner', { limit: 6, enabled, refresh });
  const topBanner = useAds('home_banner', { enabled, refresh });
  const storeAds = useAds('feed_store', { limit: 2, enabled, refresh });
  const homeStores = useAds('home_store', { limit: 2, enabled, refresh });
  const feedProducts = useAds('feed', { limit: 4, enabled, refresh });
  const homeProducts = useAds('home_products', { limit: 4, enabled, refresh });
  const [house, setHouse] = useState<any[]>([]);
  const [lives, setLives] = useState<any[]>([]);
  const [promo, setPromo] = useState<any | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    supabase.rpc('home_banners_active').then(({ data }) => { if (alive) setHouse(Array.isArray(data) ? data : []); });
    Promise.all([
      supabase.rpc('live_explore', { p_section: 'sponsored', p_limit: 2 }),
      supabase.rpc('live_explore', { p_section: 'live', p_limit: 3 }),
    ]).then(([a, b]) => {
      if (!alive) return;
      const seen = new Set<string>(); const out: any[] = [];
      for (const l of [...(Array.isArray(a.data) ? a.data : []), ...(Array.isArray(b.data) ? b.data : [])]) {
        if (!seen.has(l.id) && ['live', 'paused'].includes(l.status)) { seen.add(l.id); out.push(l); }
      }
      setLives(out.slice(0, 4));
    });
    supabase.rpc('feed_cards', { p_mode: 'promotions', p_country: country, p_limit: 12, p_offset: 0 }).then(({ data }) => {
      if (!alive) return;
      const rows = Array.isArray(data) ? data : [];
      setPromo(rows.length ? { n: rows.length, top: rows[0], max: Math.max(...rows.map((r: any) => Number(r.discount_pct) || 0)) } : null);
    });
    return () => { alive = false; };
  }, [enabled, refresh, country]);

  // Les produits sponsorisés passent d'abord dans le panneau (3 au plus), les suivants restent dans la grille
  const allProductAds = useMemo(() => [...feedProducts, ...homeProducts].filter((a, k, arr) => a.product?.id && arr.findIndex((b) => b.product?.id === a.product?.id) === k), [feedProducts, homeProducts]);
  const sponsoredTop = useMemo(() => allProductAds.slice(0, 3), [allProductAds]);
  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = [];
    // 1. Produits sponsorisés en cours : toujours en tête du panneau
    sponsoredTop.forEach((a, k) => {
      const p: any = a.product;
      out.push({ key: `sp-${a.token}`, kind: 'product', ad: a, title: p.title, badge: t('sponsored'),
        subtitle: p.price_min != null ? range(p.price_min, p.price_max, p.currency) : null, cta: t('fa_learn_more'),
        bg: PALETTE[(k + 2) % PALETTE.length], images: [publicUrl('product-media', p.image)], by: a.store?.name, onPress: () => open(a) });
    });
    const paid = [...banners, ...topBanner].filter((a, k, arr) => a.banner?.image_path && arr.findIndex((b) => b.campaign_id === a.campaign_id) === k);
    paid.forEach((a, k) => {
      const b: any = a.banner;
      out.push({ key: `ad-${a.token}`, kind: 'ad', ad: a, title: b.title, subtitle: b.subtitle, cta: b.cta_label || t('fa_learn_more'),
        bg: b.bg_color || PALETTE[k % PALETTE.length], image: publicUrl('store-assets', b.image_path), video: b.video_path ? publicUrl('product-media', b.video_path) : null,
        by: a.store?.name, onPress: () => open(a) });
    });
    // 2. Lives en cours, chacun avec son image
    lives.forEach((l) => out.push({ key: `lv-${l.id}`, kind: 'live', live: l, title: l.title || t('fa_live_title'), by: l.store?.name ?? l.store_name ?? null,
      badge: l.sponsored ? t('sponsored') : null, cta: t('fa_watch'), bg: '#E5254B', image: liveCover(l), onPress: () => router.push(`/live/${l.id}`) }));
    // Aucune publicité payée : publicités animées d'Elengi Mall, une par catégorie qui a vraiment des produits
    if (!paid.length && !sponsoredTop.length && rows?.length && cats.length) {
      const byId = new Map(cats.map((c: any) => [c.id, c]));
      const top = (id: string) => { const c: any = byId.get(id); return c?.parent_id ? byId.get(c.parent_id) ?? c : c; };
      const groups = new Map<string, any[]>();
      for (const p of rows) { if (!p?.image || !p.category_id || p.ad || p.carousel) continue; const c: any = top(p.category_id); if (!c) continue; groups.set(c.id, [...(groups.get(c.id) ?? []), p]); }
      [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5).forEach(([cid, ps], k) => {
        const c: any = byId.get(cid);
        const min = Math.min(...ps.map((p: any) => Number(p.price_min) || Infinity));
        const name = (c?.name?.[lang] || c?.name?.fr || '') as string;
        out.push({ key: `sc-${cid}`, kind: 'showcase', title: name, subtitle: Number.isFinite(min) ? t('fa_from_price', range(min, null, ps[0].currency)) : null,
          cta: t('fa_discover'), bg: PALETTE[k % PALETTE.length], images: ps.slice(0, 3).map((p: any) => publicUrl('product-media', p.image)),
          onPress: () => router.push({ pathname: '/search', params: { category: cid, label: name } }) });
      });
    }
    house.forEach((h, k) => out.push({ key: `h-${h.id}`, kind: 'house', title: h.title, subtitle: h.subtitle, cta: h.cta_label || t('fa_learn_more'),
      bg: h.bg_color || PALETTE[(k + 1) % PALETTE.length], image: publicUrl('store-assets', h.image_path), onPress: () => openLink(h.link_kind, h.link_value, setChip) }));
    if (promo) out.push({ key: 'auto-promo', kind: 'auto', title: t('fa_promo_title'), subtitle: promo.max > 0 ? t('fa_promo_sub', Math.round(promo.max)) : null,
      cta: t('fa_see_promos'), bg: '#B0033A', image: publicUrl('product-media', promo.top?.image), onPress: () => setChip('sale') });
    return out;
  }, [banners, topBanner, house, promo, lives, sponsoredTop, t, rows, cats, lang]);

  const stores = useMemo(() => [...storeAds, ...homeStores].filter((a, k, arr) => a.store?.id && arr.findIndex((b) => b.store?.id === a.store?.id) === k).slice(0, 2), [storeAds, homeStores]);
  const productAds = useMemo(() => allProductAds.slice(sponsoredTop.length, sponsoredTop.length + 5), [allProductAds, sponsoredTop]);
  return { slides, stores, lives, productAds };
}

// Place les cartes publicitaires dans la grille : carrousel en 2e position (en haut à droite), live, boutique et produits
// sponsorisés à intervalles réguliers. Le même produit n'apparaît jamais deux fois.
export function mixFeed(rows: any[] | null, x: { slides: Slide[]; stores: Ad[]; lives: any[]; productAds: Ad[] }, withAds: boolean) {
  const list = (rows ?? []) as any[];
  if (!withAds || !list.length) return list;
  const adIds = new Set(x.productAds.filter((a) => a.product).map((a) => a.product!.id));
  const out: any[] = list.filter((p) => !adIds.has(p.id));
  const put = (at: number, item: any) => { if (at <= out.length) out.splice(at, 0, item); };
  const extras: [number, any][] = [];
  if (x.slides.length) extras.push([Math.min(CAROUSEL_SLOT, out.length), { id: 'feed-carousel', carousel: x.slides }]);
  x.lives.slice(0, 2).forEach((l, k) => extras.push([5 + k * 14, { id: `feed-live-${l.id}`, live: l }]));
  x.stores.forEach((a, k) => extras.push([9 + k * 14, { id: `feed-store-${a.token}`, storeAd: a }]));
  x.productAds.filter((a) => a.product).forEach((a, k) => extras.push([3 + k * 7, { id: `ad-${a.token}`, ad: a }]));
  extras.sort((a, b) => a[0] - b[0]).forEach(([at, item]) => put(at, item));
  return out;
}
