import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { Empty, Loading, ProductCard, s } from '@/ui';
import { C } from '@/theme';

export default function Home() {
  const { t, lang } = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [cats, setCats] = useState<any[]>([]);
  const [products, setProducts] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([
      supabase.from('categories').select('id, name').is('parent_id', null).eq('is_active', true).order('sort'),
      supabase.rpc('search_products', { p_limit: 40 }).select('*, product_media(path, sort), stores(name, status)'),
    ]);
    setCats(c.data ?? []);
    setProducts(p.data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const cardW = (width - 16 * 2 - 12) / 2;
  return (
    <FlatList
      data={products ?? []}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
      contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View>
          <View style={{ backgroundColor: C.brand, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image source={require('../../assets/icon.png')} style={{ width: 34, height: 34, borderRadius: 8 }} />
              <Text style={{ color: C.white, fontSize: 21, fontWeight: '800', letterSpacing: 0.3 }}>Elengi Mall</Text>
            </View>
            <Pressable onPress={() => router.push('/search')} accessibilityRole="search"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12 }}>
              <Ionicons name="search" size={20} color={C.muted} />
              <Text style={{ color: C.muted, flex: 1, fontSize: 15 }} numberOfLines={1}>{t('search_ph')}</Text>
              <Ionicons name="mic-outline" size={20} color={C.deep} />
              <Ionicons name="camera-outline" size={20} color={C.deep} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 16 }}>
            {cats.map((c) => (
              <Pressable key={c.id} onPress={() => router.push({ pathname: '/search', params: { category: c.id, label: pick(c.name, lang) } })}
                style={{ backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
                <Text style={{ color: C.text, fontWeight: '600' }}>{pick(c.name, lang)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={[s.h2, { paddingHorizontal: 16 }]}>{t('for_you')}</Text>
        </View>
      }
      ListEmptyComponent={products === null ? <Loading /> : <Empty text={t('no_results')} />}
      renderItem={({ item }) => <ProductCard p={item} width={cardW} />}
    />
  );
}
