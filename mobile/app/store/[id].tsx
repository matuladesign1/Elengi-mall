import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Text, View, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Empty, Loading, Pill, ProductCard, s } from '@/ui';
import { C } from '@/theme';

export default function Store() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useApp();
  const { width } = useWindowDimensions();
  const [store, setStore] = useState<any>(null);
  const [products, setProducts] = useState<any[] | null>(null);
  useEffect(() => {
    supabase.from('stores').select('*').eq('id', id).maybeSingle().then(({ data }) => setStore(data));
    supabase.from('products').select('*, product_media(path, sort), stores(name, status)').eq('store_id', id).eq('status', 'published').order('sold_count', { ascending: false })
      .then(({ data }) => setProducts(data ?? []));
  }, [id]);
  if (!store) return <Loading />;
  const cardW = (width - 16 * 2 - 12) / 2;
  return (
    <>
      <Stack.Screen options={{ title: store.name }} />
      <FlatList data={products ?? []} keyExtractor={(p) => p.id} numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
        ListHeaderComponent={
          <View style={[s.section, { margin: 16, marginBottom: 4 }]}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Image source={publicUrl('store-assets', store.logo_path) ?? require('../../assets/icon.png')} style={{ width: 56, height: 56, borderRadius: 28 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.h2}>{store.name}</Text>
                <Text style={s.small}>{store.city}{store.rating_count ? ` · ★ ${Number(store.rating).toFixed(1)} (${store.rating_count})` : ''}</Text>
                {store.status === 'verified' && <Pill text={t('verified')} tone="good" />}
              </View>
            </View>
            {store.description ? <Text style={{ color: C.text, lineHeight: 20 }}>{store.description}</Text> : null}
            <Text style={s.h2}>{t('supplier_products')}</Text>
          </View>
        }
        ListEmptyComponent={products === null ? <Loading /> : <Empty text={t('no_results')} />}
        renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
    </>
  );
}
