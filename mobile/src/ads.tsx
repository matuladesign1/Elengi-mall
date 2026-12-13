// Elengi Ads côté acheteur : emplacements sponsorisés servis par la base (ads_serve, migration 0025).
// Chaque annonce porte la mention « Sponsorisé ». L'affichage est compté par le serveur quand il sert l'annonce ;
// un toucher passe par ads_click (avec le jeton de cet affichage) avant d'ouvrir le produit ou la boutique.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { PressScale } from '@/components';
import { SectionHead } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

export function useAds(placement: string, opts: { category?: string | null; query?: string | null; enabled?: boolean } = {}) {
  const { deviceId } = useApp();
  const [ads, setAds] = useState<any[]>([]);
  const enabled = opts.enabled !== false;
  useEffect(() => {
    if (!enabled) { setAds([]); return; }
    let live = true;
    supabase.rpc('ads_serve', { p_placement: placement, p_category: opts.category ?? null, p_query: opts.query || null, p_device: deviceId || null })
      .then(({ data }) => { if (live) setAds(Array.isArray(data) ? data : []); });
    return () => { live = false; };
  }, [placement, opts.category, opts.query, enabled, deviceId]);
  return ads;
}

export function useAdOpen() {
  const { deviceId } = useApp();
  return (ad: any) => {
    supabase.rpc('ads_click', { p_token: ad.token, p_device: deviceId || null }).then(() => undefined);
    if (ad.product?.id) router.push(`/product/${ad.product.id}`);
    else if (ad.store?.id) router.push(`/store/${ad.store.id}`);
  };
}

function Label() {
  const { t } = useApp();
  return <Text style={{ fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>{t('sponsored')}</Text>;
}

// Grande bannière (accueil ou catégorie)
export function AdBanner({ placement, category }: { placement: 'home_banner' | 'category_banner'; category?: string | null }) {
  const ads = useAds(placement, { category, enabled: placement === 'home_banner' || !!category });
  const open = useAdOpen();
  const ad = ads[0];
  if (!ad?.banner?.image_path) return null;
  return (
    <PressScale onPress={() => open(ad)} style={{ marginHorizontal: 8, marginTop: 8, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.white }} label={ad.banner.title}>
      <Image source={publicUrl('store-assets', ad.banner.image_path)} style={{ width: '100%', aspectRatio: 3 }} contentFit="cover" transition={150} />
      <View style={{ position: 'absolute', left: 8, top: 8 }}><Label /></View>
      <View style={{ paddingHorizontal: 10, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ flex: 1, fontWeight: '800', color: C.ink }} numberOfLines={1}>{ad.banner.title}</Text>
        <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{ad.store?.name}</Text>
      </View>
    </PressScale>
  );
}

// Bande de produits sponsorisés (accueil, promotions, recherche, catégorie)
export function SponsoredStrip({ placement, category, query, title }: { placement: string; category?: string | null; query?: string | null; title?: string }) {
  const { t, range } = useApp();
  const ads = useAds(placement, { category, query, enabled: placement !== 'search' || !!query });
  const open = useAdOpen();
  const items = ads.filter((a) => a.product);
  if (!items.length) return null;
  return (
    <View style={{ backgroundColor: C.white, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 10, gap: 8 }}>
      <SectionHead title={title ?? t('sponsored_products')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {items.map((a) => (
          <PressScale key={a.token} onPress={() => open(a)} style={{ width: 140, gap: 4 }} label={a.product.title}>
            <View>
              <Image source={publicUrl('product-media', a.product.image)} style={{ width: 140, height: 140, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" transition={150} />
              <View style={{ position: 'absolute', left: 6, top: 6 }}><Label /></View>
            </View>
            <Text style={{ fontSize: fs(13), color: C.ink }} numberOfLines={2}>{a.product.title}</Text>
            <Text style={{ fontSize: fs(14.5), fontWeight: '800', color: C.ink }} numberOfLines={1}>{range(a.product.price_min, a.product.price_max, a.product.currency)}</Text>
            <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{a.store?.name}</Text>
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
}

// Boutiques à la une (accueil)
export function FeaturedStores() {
  const { t } = useApp();
  const ads = useAds('home_store');
  const open = useAdOpen();
  if (!ads.length) return null;
  return (
    <View style={{ backgroundColor: C.white, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 10, gap: 8 }}>
      <SectionHead title={t('featured_stores')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {ads.map((a) => (
          <PressScale key={a.token} onPress={() => open(a)} style={{ width: 150, borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 10, gap: 6, alignItems: 'center' }} label={a.store?.name}>
            <Image source={publicUrl('store-assets', a.store?.logo_path) ?? require('../assets/icon.png')} style={{ width: 54, height: 54, borderRadius: 10, backgroundColor: C.paper }} contentFit="contain" />
            <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center' }} numberOfLines={2}>{a.store?.name}</Text>
            <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{a.store?.city}</Text>
            <Label />
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
}
