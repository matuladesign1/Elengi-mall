// Favoris : produits enregistrés, retrait d'un appui long
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, FlatList, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { usePaged, gridCols, gridW, LIST_PERF } from '@/lib/hooks';
import { SignedOut, EmptyState, GridSkeleton } from '@/components';
import { CARD_SELECT, MoreFooter, ProductCard } from '@/shop';

export default function Favorites() {
  const { t, userId } = useApp();
  const { width } = useWindowDimensions();
  const cols = gridCols(width);
  const cardW = gridW(width, 16, 8);
  const list = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.from('favorites').select(`created_at, products(${CARD_SELECT})`).eq('user_id', userId)
      .order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    return (data ?? []).map((f: any) => f.products).filter(Boolean);
  }, [userId], 20, !!userId);
  useFocusEffect(useCallback(() => { if (list.rows) list.refresh(); }, []));

  function remove(p: any) {
    Alert.alert(t('remove_favorite'), p.title, [{ text: t('cancel'), style: 'cancel' }, { text: t('remove'), style: 'destructive', onPress: async () => {
      await supabase.from('favorites').delete().eq('user_id', userId).eq('product_id', p.id);
      list.setRows((r) => (r ?? []).filter((x) => x.id !== p.id));
    } }]);
  }
  if (!userId) return <SignedOut icon="heart-outline" />;
  return (
    <FlatList data={list.rows ?? []} keyExtractor={(p) => p.id} key={`grid-${cols}`} numColumns={cols} {...LIST_PERF} columnWrapperStyle={{ gap: 8, paddingHorizontal: 8 }}
      contentContainerStyle={{ gap: 8, paddingVertical: 8 }} onEndReached={list.more} onEndReachedThreshold={0.7}
      ListEmptyComponent={list.rows === null ? <GridSkeleton width={cardW} n={4} /> : <EmptyState icon="heart-outline" title={t('no_favorites')} text={t('no_favorites_sub')} action={t('explore_products')} onAction={() => router.push('/')} />}
      ListFooterComponent={list.rows?.length ? <MoreFooter loading={list.loading} end={list.end} text={t('end_list')} /> : null}
      renderItem={({ item }) => <ProductCard p={item} width={cardW} onLongPress={() => remove(item)} />} />
  );
}
