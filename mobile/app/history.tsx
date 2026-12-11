// Historique de consultation (produits encore en vente), du plus récent au plus ancien ; effacement complet
import { Stack, router } from 'expo-router';
import { Alert, FlatList, Pressable, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { usePaged, gridCols, gridW, LIST_PERF } from '@/lib/hooks';
import { SignedOut, EmptyState, GridSkeleton } from '@/components';
import { CARD_SELECT, MoreFooter, ProductCard } from '@/shop';
import { C } from '@/theme';
import { Text } from '@/text';

export default function History() {
  const { t, userId } = useApp();
  const { width } = useWindowDimensions();
  const cols = gridCols(width);
  const cardW = gridW(width, 16, 8);
  const list = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.rpc('my_history', { p_limit: limit, p_offset: offset }).select(CARD_SELECT);
    return data;
  }, [userId], 20, !!userId);
  function clear() {
    Alert.alert(t('clear_history'), t('clear_history_q'), [{ text: t('cancel'), style: 'cancel' }, { text: t('clear'), style: 'destructive', onPress: async () => {
      await supabase.rpc('clear_history'); list.setRows([]);
    } }]);
  }
  if (!userId) return <SignedOut icon="time-outline" />;
  return (
    <>
      <Stack.Screen options={{ headerRight: () => (list.rows?.length ? <Pressable onPress={clear} hitSlop={8}><Text style={{ color: C.ink, fontWeight: '700' }}>{t('clear')}</Text></Pressable> : null) }} />
      <FlatList data={list.rows ?? []} keyExtractor={(p) => p.id} key={`grid-${cols}`} numColumns={cols} {...LIST_PERF} columnWrapperStyle={{ gap: 8, paddingHorizontal: 8 }}
        contentContainerStyle={{ gap: 8, paddingVertical: 8 }} onEndReached={list.more} onEndReachedThreshold={0.7}
        ListEmptyComponent={list.rows === null ? <GridSkeleton width={cardW} n={4} /> : <EmptyState icon="time-outline" title={t('no_history')} action={t('explore_products')} onAction={() => router.push('/')} />}
        ListFooterComponent={list.rows?.length ? <MoreFooter loading={list.loading} end={list.end} text={t('end_list')} /> : null}
        renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
    </>
  );
}
