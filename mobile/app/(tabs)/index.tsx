// Accueil : recherche, catégories et tous les produits en défilement sans fin
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { Empty, Loading, ProductCard, s } from '@/ui';
import { CARD_SELECT, MoreFooter, dedupe } from '@/shop';
import { C } from '@/theme';

const PAGE = 20;

export default function Home() {
  const { t, lang } = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [cats, setCats] = useState<any[]>([]);
  const [rows, setRows] = useState<any[] | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const feed = useRef({ offset: 0, loading: false, end: false });

  const page = useCallback(async (reset = false) => {
    const f = feed.current;
    if (f.loading || (!reset && f.end)) return;
    f.loading = true; setBusy(true);
    const offset = reset ? 0 : f.offset;
    const { data, error } = await supabase.rpc('browse_products', { p_limit: PAGE, p_offset: offset }).select(CARD_SELECT);
    const got = data ?? [];
    f.offset = offset + got.length;
    f.end = !error && got.length < PAGE;
    setEnd(f.end);
    setRows((r) => dedupe([...(reset || !r ? [] : r), ...got]));
    f.loading = false; setBusy(false);
  }, []);

  const load = useCallback(async () => {
    const c = await supabase.from('categories').select('id, name').is('parent_id', null).eq('is_active', true).order('sort');
    setCats(c.data ?? []);
    await page(true);
  }, [page]);
  useEffect(() => { load(); }, [load]);

  const cardW = (width - 12 * 2 - 10) / 2;
  return (
    <FlatList
      data={rows ?? []}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 10, paddingHorizontal: 12 }}
      contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
      onEndReached={() => page()}
      onEndReachedThreshold={0.8}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View>
          <View style={{ backgroundColor: C.brand, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image source={require('../../assets/icon.png')} style={{ width: 34, height: 34, borderRadius: 8 }} />
              <Text style={{ color: C.white, fontSize: 21, fontWeight: '800', letterSpacing: 0.3 }}>Elengi Mall</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 999, paddingLeft: 16, paddingRight: 8 }}>
              <Pressable onPress={() => router.push('/search')} accessibilityRole="search" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }}>
                <Ionicons name="search" size={20} color={C.muted} />
                <Text style={{ color: C.muted, flex: 1, fontSize: 15 }} numberOfLines={1}>{t('search_ph')}</Text>
              </Pressable>
              <Pressable onPress={() => router.push({ pathname: '/search', params: { voice: '1' } })} accessibilityLabel={t('voice_search')} hitSlop={6} style={{ padding: 4 }}>
                <Ionicons name="mic-outline" size={21} color={C.deep} />
              </Pressable>
              <Pressable onPress={() => router.push({ pathname: '/search', params: { photo: '1' } })} accessibilityLabel={t('photo_search')} hitSlop={6} style={{ padding: 4 }}>
                <Ionicons name="camera-outline" size={21} color={C.deep} />
              </Pressable>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 12 }}>
            {cats.map((c) => (
              <Pressable key={c.id} onPress={() => router.push({ pathname: '/search', params: { category: c.id, label: pick(c.name, lang) } })}
                style={{ backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
                <Text style={{ color: C.text, fontWeight: '600' }}>{pick(c.name, lang)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={[s.h2, { paddingHorizontal: 12 }]}>{t('for_you')}</Text>
        </View>
      }
      ListEmptyComponent={rows === null ? <Loading /> : <Empty text={t('no_results')} />}
      ListFooterComponent={rows?.length ? <MoreFooter loading={busy} end={end} text={t('end_list')} /> : null}
      renderItem={({ item }) => <ProductCard p={item} width={cardW} />}
    />
  );
}
