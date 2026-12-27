// Accueil : onglets Mode IA, Produits, Fabricants et Mondial ; recherche (texte, photo, voix), raccourcis réels de
// l'acheteur, filtres et produits en défilement sans fin. Tout vient de la base : rien n'est inventé.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, FlatList, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { usePaged, gridCols, gridW, LIST_PERF } from '@/lib/hooks';
import { Chips, EmptyState, GridSkeleton, ListSkeleton, PressScale, SearchBar, TopTabs } from '@/components';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARD_SELECT, MoreFooter, ProductCard, StoreCard } from '@/shop';
import { AiSourcing } from '@/ai-sourcing';
import { FeaturedStores, FeedAd, SponsoredStrip } from '@/ads';
import { BannerCarouselCard, LiveFeedCard, StoreAdCard, mixFeed, useHomeFeedAds } from '@/feed-ads';
import { RfqSheet } from '@/rfq';
import { FeedCard, Masonry } from '@/feed-card';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

type Top = 'ai' | 'products' | 'makers' | 'global';
const GAP = 8;

function QuickActions({ onRfq, onCustom }: { onRfq: () => void; onCustom: () => void }) {
  const { t } = useApp();
  const items: [string, string, string, () => void][] = [
    ['grid-outline', 'qa_categories', '#FFF0E6', () => router.push('/categories')],
    ['document-text-outline', 'qa_rfq', '#EEF3FF', onRfq],
    ['color-palette-outline', 'qa_custom', '#F2ECFF', onCustom],
    ['pricetags-outline', 'qa_coupons', '#FFEDF2', () => router.push('/coupons')],
  ];
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.white, marginHorizontal: GAP, marginTop: GAP, borderRadius: R.md, paddingVertical: 12 }}>
      {items.map(([icon, key, bg, fn]) => (
        <PressScale key={key} onPress={fn} haptic style={{ flex: 1, alignItems: 'center', gap: 6 }} label={t(key)}>
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon as any} size={23} color={C.ink} />
          </View>
          <Text style={{ fontSize: fs(11.8), color: C.text, textAlign: 'center', fontWeight: '600' }} numberOfLines={2}>{t(key)}</Text>
        </PressScale>
      ))}
    </View>
  );
}

// Raccourcis calculés par la base : dernier produit vu, dernier produit commandé, une catégorie à explorer
function Shortcuts({ data }: { data: any }) {
  const { t, lang, range } = useApp();
  const items: { key: string; label: string; p: any; onPress: () => void }[] = [];
  if (data?.history) items.push({ key: 'h', label: t('recently_viewed'), p: data.history, onPress: () => router.push('/history') });
  if (data?.reorder) items.push({ key: 'r', label: t('order_again'), p: data.reorder, onPress: () => router.push(`/product/${data.reorder.id}`) });
  if (data?.explore?.product) items.push({
    key: 'e', label: t('explore_cat', pick(data.explore.category?.name, lang)), p: data.explore.product,
    onPress: () => router.push({ pathname: '/search', params: { category: data.explore.category.id, label: pick(data.explore.category.name, lang) } }),
  });
  if (!items.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP, paddingHorizontal: GAP, paddingTop: GAP }}>
      {items.map((x) => (
        <PressScale key={x.key} onPress={x.onPress} style={{ width: 168, backgroundColor: C.white, borderRadius: R.md, padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Image source={publicUrl('product-media', x.p.image)} style={{ width: 54, height: 54, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: fs(13), fontWeight: '800', color: C.ink }} numberOfLines={2}>{x.label}</Text>
            <Text style={{ fontSize: fs(12.5), color: C.muted }} numberOfLines={1}>{range(x.p.price_min, x.p.price_max, x.p.currency)}</Text>
          </View>
        </PressScale>
      ))}
    </ScrollView>
  );
}

export default function Home() {
  const { t, userId, country, countryName, requireAuth, dataSaver } = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [top, setTop] = useState<Top>('products');
  const [chip, setChip] = useState('all');
  const [makerZone, setMakerZone] = useState('all');
  const [allSellers, setAllSellers] = useState(false);
  const [hints, setHints] = useState<string[]>([]);
  const [shortcuts, setShortcuts] = useState<any>(null);
  const [rfq, setRfq] = useState(false);
  const cols = gridCols(width);
  const cardW = gridW(width, GAP * 2, GAP);
  const pageSize = dataSaver ? 10 : 20;

  useFocusEffect(useCallback(() => {
    setStatusBarStyle('dark');
    return undefined;
  }, []));
  useEffect(() => {
    supabase.rpc('trending_searches', { p_limit: 8 }).then(({ data }) => setHints(Array.isArray(data) && data.length ? data.map((q: string) => `${q}`) : []));
  }, []);
  useEffect(() => {
    if (!userId) { setShortcuts(null); return; }
    supabase.rpc('home_shortcuts').then(({ data }) => setShortcuts(data ?? null));
  }, [userId]);

  // Vitrine : filtres calculés par la base (feed_cards) ; « Personnalisation » et « Mondial » gardent le fil d'avant
  const legacy = top === 'global' || chip === 'custom';
  const products = usePaged<any>(async (offset, limit) => {
    if (legacy) {
      const tab = top === 'global' ? 'global' : 'products';
      const filter = top === 'global' ? 'all' : 'custom';
      const { data } = await supabase.rpc('feed_products', { p_tab: tab, p_filter: filter, p_country: country, p_sort: 'popular', p_limit: limit, p_offset: offset }).select(CARD_SELECT);
      return (data ?? []).map((x: any) => ({ ...x, _legacy: true }));
    }
    const mode = chip === 'sale' ? 'promotions' : chip;
    const { data, error } = await supabase.rpc('feed_cards', { p_mode: mode, p_country: country, p_limit: limit, p_offset: offset });
    // Serveur pas encore à la version 6 : le fil d'avant reste affiché (seulement pour « Tous » et « Près de moi »)
    if (error && ['all', 'local'].includes(chip)) {
      const { data: old } = await supabase.rpc('feed_products', { p_tab: chip === 'local' ? 'local' : 'products', p_filter: 'all', p_country: country, p_sort: userId ? 'for_you' : 'popular', p_limit: limit, p_offset: offset }).select(CARD_SELECT);
      return (old ?? []).map((x: any) => ({ ...x, _legacy: true }));
    }
    return Array.isArray(data) ? data : [];
  }, [top, chip, country, userId], pageSize, top === 'products' || top === 'global', true);

  // Ouverture rapide : la dernière vitrine reçue s'affiche tout de suite, puis la base la remplace
  const cacheKey = `feed_cache_v1:${top}:${chip}:${country}`;
  const cachedFor = useRef('');
  useEffect(() => {
    if (top === 'ai' || top === 'makers') return;
    cachedFor.current = '';
    AsyncStorage.getItem(cacheKey).then((v) => {
      if (!v) return;
      try { const rows = JSON.parse(v); if (Array.isArray(rows) && rows.length) products.setRows((cur) => (cur && cur.length ? cur : rows)); } catch { /* cache illisible */ }
    }).catch(() => undefined);
  }, [cacheKey]);
  useEffect(() => {
    const rows = products.rows;
    if (!rows?.length || products.loading || cachedFor.current === cacheKey) return;
    cachedFor.current = cacheKey;
    AsyncStorage.setItem(cacheKey, JSON.stringify(rows.slice(0, 20))).catch(() => undefined);
  }, [products.rows, products.loading, cacheKey]);

  // Publicités du fil : carrousel de bannières, live, boutique et produits sponsorisés au milieu des produits
  const [adTurn, setAdTurn] = useState(0);
  const withAds = top === 'products' && !['custom', 'live', 'sponsored'].includes(chip);
  // Les publicités se chargent après les produits, pour ne pas ralentir l'affichage de la vitrine
  const feedAds = useHomeFeedAds({ enabled: withAds && products.rows !== null, refresh: adTurn, setChip, rows: products.rows });
  const feed = useMemo(() => mixFeed(products.rows, feedAds, withAds), [products.rows, feedAds, withAds]);

  const makers = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.rpc('feed_stores', { p_type: allSellers ? null : 'manufacturer', p_tab: makerZone, p_country: country, p_limit: limit, p_offset: offset });
    return Array.isArray(data) ? data : [];
  }, [makerZone, allSellers, country], 12, top === 'makers');

  async function chatWith(storeId: string) {
    if (!requireAuth()) return;
    const { data, error } = await supabase.rpc('start_conversation', { p_store: storeId, p_product: null });
    if (error) return Alert.alert('Elengi Mall', error.message);
    router.push(`/chat/${data}`);
  }

  const tabs = [
    { key: 'ai', label: t('ai_mode'), icon: 'sparkles' },
    { key: 'products', label: t('products') },
    { key: 'makers', label: t('makers') },
    { key: 'global', label: t('worldwide') },
  ];
  const chips = [
    { key: 'all', label: t('all'), icon: 'heart', iconColor: '#FF6A00' }, { key: 'sale', label: t('fc_sale'), icon: 'pricetag', iconColor: '#E5254B' },
    { key: 'best_offers', label: t('fc_best_offers'), icon: 'ribbon', iconColor: '#FF6A00' },
    { key: 'best_sellers', label: t('fc_best_sellers'), icon: 'flame', iconColor: '#E5254B' }, { key: 'new', label: t('fc_new'), icon: 'sparkles', iconColor: '#1B5FD9' },
    { key: 'popular', label: t('fc_popular'), icon: 'trending-up', iconColor: '#5B2BC2' },
    { key: 'live', label: t('fc_live'), icon: 'radio', iconColor: '#E5254B' }, { key: 'verified', label: t('fc_verified'), icon: 'shield-checkmark', iconColor: '#1B5FD9' },
    { key: 'fast_shipping', label: t('fc_fast'), icon: 'flash', iconColor: '#0D6B43' }, { key: 'sponsored', label: t('fc_sponsored'), icon: 'megaphone-outline' },
    { key: 'local', label: t('local_stock'), icon: 'location-outline' }, { key: 'custom', label: t('customization'), icon: 'color-palette-outline' },
  ];

  // En-tête blanc comme sur la maquette : onglets, recherche (photo, voix, bouton) puis filtres toujours visibles
  const header = (
    <View style={{ backgroundColor: C.white, paddingTop: insets.top + 6, borderBottomWidth: top === 'products' ? 0 : 1, borderBottomColor: C.line }}>
      <View style={{ paddingHorizontal: 12, gap: 10, paddingBottom: top === 'products' ? 0 : 12 }}>
        <TopTabs items={tabs} value={top} onChange={(k) => setTop(k as Top)} tone="dark" size={16.5} />
        {top !== 'ai' && (
          <SearchBar placeholder={t('search_ph')} hints={hints.length ? hints : undefined} onPress={() => router.push('/search')}
            onCamera={() => router.push('/photo-search')} onMic={() => router.push({ pathname: '/search', params: { voice: '1' } })}
            button style={{ height: 50, borderWidth: 2 }} />
        )}
      </View>
      {top === 'products' ? <Chips soft items={chips} value={chip} onChange={setChip} style={{ marginTop: 4 }} /> : null}
    </View>
  );

  if (top === 'ai') {
    return <View style={{ flex: 1, backgroundColor: C.paper }}>{header}<AiSourcing /></View>;
  }

  if (top === 'makers') {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper }}>
        {header}
        <FlatList key="makers" data={makers.rows ?? []} keyExtractor={(s) => s.id} onEndReached={makers.more} onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={makers.refreshing} onRefresh={makers.refresh} colors={[C.brand]} />}
          ListHeaderComponent={<View><FeaturedStores placement="stores" /><Chips value={makerZone} onChange={setMakerZone} items={[
            { key: 'all', label: allSellers ? t('all_suppliers') : t('all_makers') },
            { key: 'local', label: t('near_you', countryName(country)), icon: 'location-outline' },
            { key: 'global', label: t('international'), icon: 'earth-outline' },
          ]} /></View>}
          ListEmptyComponent={makers.rows === null ? <ListSkeleton n={5} /> : (
            <EmptyState icon="business-outline" title={allSellers ? t('no_suppliers') : t('no_makers')} text={allSellers ? undefined : t('no_makers_sub')}
              action={allSellers ? undefined : t('see_all_suppliers')} onAction={() => setAllSellers(true)} />
          )}
          ListFooterComponent={makers.rows?.length ? <MoreFooter loading={makers.loading} end={makers.end} text={t('end_list')} /> : null}
          renderItem={({ item }) => <StoreCard s={item} onChat={() => chatWith(item.id)} />} />
      </View>
    );
  }

  const isGlobal = top === 'global';
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      {header}
      <Masonry items={feed} cols={cols} width={cardW} gap={GAP} onEnd={products.more}
        refreshControl={<RefreshControl refreshing={products.refreshing} onRefresh={async () => {
          if (userId) supabase.rpc('home_shortcuts').then(({ data }) => setShortcuts(data ?? null));
          setAdTurn((n) => n + 1);
          await products.refresh();
        }} colors={[C.brand]} />}
        header={isGlobal ? (
          <View style={{ margin: GAP, marginBottom: 0, backgroundColor: C.white, borderRadius: R.md, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.blueBg, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="earth" size={24} color={C.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: fs(16), fontWeight: '800', color: C.ink }}>{t('global_title')}</Text>
              <Text style={{ fontSize: fs(13), color: C.muted }}>{t('global_sub', countryName(country))}</Text>
            </View>
          </View>
        ) : (
          <View>
            {chip === 'all' ? <QuickActions onRfq={() => (requireAuth() ? setRfq(true) : undefined)} onCustom={() => setChip('custom')} /> : null}
            {chip === 'all' && userId ? <Shortcuts data={shortcuts} /> : null}
            {chip === 'sale' ? <SponsoredStrip placement="promotions" title={t('special_offers')} /> : null}
            {chip === 'verified' ? <FeaturedStores /> : null}
          </View>
        )}
        empty={products.rows === null ? <View style={{ padding: GAP }}><GridSkeleton width={cardW} /></View> : (
          <EmptyState icon={isGlobal ? 'earth-outline' : chip === 'live' ? 'radio-outline' : 'cube-outline'} title={t('no_results')}
            text={isGlobal ? t('global_empty') : chip === 'sale' ? t('fc_empty_sale') : chip === 'live' ? t('fc_empty_live') : t('feed_empty')} />
        )}
        footer={products.rows?.length ? <MoreFooter loading={products.loading} end={products.end} text={t('end_list')} /> : null}
        renderItem={(item) => (item.carousel ? <BannerCarouselCard slides={item.carousel} width={cardW} />
          : item.live ? <LiveFeedCard l={item.live} width={cardW} />
          : item.storeAd ? <StoreAdCard ad={item.storeAd} width={cardW} />
          : item.ad ? <FeedAd ad={item.ad} width={cardW} /> : item._legacy ? <ProductCard p={item} width={cardW} /> : <FeedCard p={item} width={cardW} />)} />
      <RfqSheet visible={rfq} onClose={() => setRfq(false)} />
    </View>
  );
}
