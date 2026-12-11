// Catégories : rail à gauche (Pour vous, Offres spéciales, catégories principales), sous-catégories à droite
// avec la photo du produit le plus vendu de chacune et le nombre réel de produits.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { EmptyState, PressScale, SearchBar, Skeleton, tap } from '@/components';
import { CARD_SELECT, ProductCard } from '@/shop';
import { C, R, fs, lh, barStyle } from '@/theme';
import { Text } from '@/text';

const RAIL = 92, ITEM = 66;

function Tile({ c, size }: { c: any; size: number }) {
  const { lang, t } = useApp();
  const name = pick(c.name, lang);
  return (
    <PressScale onPress={() => router.push({ pathname: '/search', params: { category: c.id, label: name } })} label={name}
      style={{ width: size, alignItems: 'center', gap: 6, marginBottom: 14 }}>
      <View style={{ width: size - 14, height: size - 14, borderRadius: (size - 14) / 2, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {c.image_path ? <Image source={publicUrl('product-media', c.image_path)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
          : <MaterialCommunityIcons name={(c.icon || 'shape-outline') as any} size={(size - 14) * 0.45} color={C.deep} />}
      </View>
      <Text style={{ fontSize: fs(12.5), color: C.ink, textAlign: 'center', lineHeight: lh(16) }} numberOfLines={2}>{name}</Text>
      {c.product_count > 0 && <Text style={{ fontSize: fs(11), color: C.muted }}>{t('products_n', c.product_count)}</Text>}
    </PressScale>
  );
}

export default function Categories() {
  const { t, lang, country, countryName } = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [roots, setRoots] = useState<any[] | null>(null);
  const [sel, setSel] = useState('for_you');
  const [tiles, setTiles] = useState<Record<string, any[]>>({});
  const [deals, setDeals] = useState<any[] | null>(null);
  const bar = useRef(new Animated.Value(0)).current;

  useFocusEffect(useCallback(() => { setStatusBarStyle(barStyle()); }, []));
  useEffect(() => {
    supabase.rpc('category_tiles').then(({ data }) => setRoots(Array.isArray(data) ? data : []));
    supabase.rpc('recommended_categories', { p_limit: 30 }).then(({ data }) => setTiles((x) => ({ ...x, for_you: Array.isArray(data) ? data : [] })));
  }, []);
  useEffect(() => {
    if (sel === 'deals') {
      if (deals === null) supabase.rpc('feed_products', { p_filter: 'deals', p_country: country, p_limit: 30 }).select(CARD_SELECT).then(({ data }) => setDeals(data ?? []));
      return;
    }
    if (sel !== 'for_you' && !tiles[sel]) supabase.rpc('category_tiles', { p_parent: sel }).then(({ data }) => setTiles((x) => ({ ...x, [sel]: Array.isArray(data) ? data : [] })));
  }, [sel]);

  const rail = [
    { key: 'for_you', label: t('for_you_short'), icon: 'heart-outline' },
    { key: 'deals', label: t('special_offers'), icon: 'pricetag-outline' },
    ...(roots ?? []).map((r) => ({ key: r.id, label: pick(r.name, lang), mci: r.icon })),
  ];
  useEffect(() => {
    const i = Math.max(0, rail.findIndex((r) => r.key === sel));
    Animated.spring(bar, { toValue: i * ITEM, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
  }, [sel, roots]);

  const panelW = width - RAIL;
  const tileSize = (panelW - 24) / 3;
  const root = roots?.find((r) => r.id === sel);
  const list = tiles[sel];

  return (
    <View style={{ flex: 1, backgroundColor: C.card }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <SearchBar placeholder={t('search_ph')} onPress={() => router.push('/search')} onCamera={() => router.push('/photo-search')} />
      </View>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: RAIL, backgroundColor: C.paper }}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height: ITEM, backgroundColor: C.card, transform: [{ translateY: bar }] }}>
              <View style={{ position: 'absolute', left: 0, top: 18, bottom: 18, width: 3.5, borderRadius: 2, backgroundColor: C.brand }} />
            </Animated.View>
            {rail.map((r: any) => {
              const on = r.key === sel;
              return (
                <Pressable key={r.key} onPress={() => { if (!on) tap(); setSel(r.key); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
                  style={{ height: ITEM, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, gap: 3 }}>
                  {r.mci ? <MaterialCommunityIcons name={r.mci} size={20} color={on ? C.brand : C.muted} /> : <Ionicons name={r.icon} size={19} color={on ? C.brand : C.muted} />}
                  <Text style={{ fontSize: fs(11.5), textAlign: 'center', color: on ? C.ink : C.text, fontWeight: on ? '800' : '500', lineHeight: lh(14) }} numberOfLines={2}>{r.label}</Text>
                </Pressable>
              );
            })}
            {roots === null && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} w={70} h={36} style={{ margin: 11 }} />)}
          </ScrollView>
        </View>
        <View style={{ flex: 1 }}>
          {sel === 'deals' ? (
            <FlatList data={deals ?? []} keyExtractor={(p) => p.id} numColumns={2} columnWrapperStyle={{ gap: 8, paddingHorizontal: 8 }}
              contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
              ListHeaderComponent={<Text style={{ fontSize: fs(15.5), fontWeight: '800', color: C.ink, paddingHorizontal: 10, paddingTop: 4 }}>{t('special_offers')}</Text>}
              ListEmptyComponent={deals === null ? <Skeleton w={panelW - 24} h={200} style={{ margin: 12 }} /> : <EmptyState icon="pricetag-outline" title={t('no_deals')} text={t('no_deals_sub')} />}
              renderItem={({ item }) => <ProductCard p={item} width={(panelW - 24) / 2} />} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 24 }}>
              {root && (
                <PressScale onPress={() => router.push({ pathname: '/search', params: { category: root.id, label: pick(root.name, lang), tab: 'local' } })}
                  style={{ borderRadius: R.md, backgroundColor: C.blush, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="location" size={22} color={C.brand} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: fs(15), fontWeight: '800', color: C.ink }}>{t('local_stock')}</Text>
                    <Text style={{ fontSize: fs(12.5), color: C.text }} numberOfLines={2}>{t('local_stock_sub', countryName(country))}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.deep} />
                </PressScale>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <Text style={{ fontSize: fs(15.5), fontWeight: '800', color: C.ink, flex: 1 }} numberOfLines={1}>{root ? pick(root.name, lang) : t('for_you_cats')}</Text>
                {root && (
                  <Pressable onPress={() => router.push({ pathname: '/search', params: { category: root.id, label: pick(root.name, lang) } })} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: fs(13), color: C.muted }}>{t('see_all')}</Text>
                    <Ionicons name="chevron-forward" size={15} color={C.muted} />
                  </Pressable>
                )}
              </View>
              {!list ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {Array.from({ length: 9 }).map((_, i) => <View key={i} style={{ width: tileSize, alignItems: 'center', marginBottom: 14, gap: 6 }}><Skeleton w={tileSize - 14} h={tileSize - 14} r={tileSize} /><Skeleton w={tileSize - 24} h={10} /></View>)}
                </View>
              ) : list.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{list.map((c) => <Tile key={c.id} c={c} size={tileSize} />)}</View>
              ) : <EmptyState icon="grid-outline" title={t('no_subcategories')} />}
            </ScrollView>
          )}
        </View>
      </View>
    </View>
  );
}
