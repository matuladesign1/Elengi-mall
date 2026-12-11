// Tous les avis d'un produit ou d'une boutique : résumé, filtres (photos, étoiles), défilement sans fin
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Empty, Loading } from '@/ui';
import { MoreFooter, ReviewItem, STAR, Stars, satisfaction } from '@/shop';
import { C, fs } from '@/theme';
import { Text } from '@/text';

const PAGE = 20;

export default function Reviews() {
  const { id, type } = useLocalSearchParams<{ id: string; type?: string }>();
  const forStore = type === 'store';
  const { t } = useApp();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [sum, setSum] = useState<any>(null);
  const [rows, setRows] = useState<any[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'photos' | number>('all');
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<{ paths: string[]; index: number } | null>(null);
  const feed = useRef({ offset: 0, loading: false, end: false, run: 0 });

  useEffect(() => {
    supabase.rpc('review_summary', forStore ? { p_store: id } : { p_product: id }).then(({ data }) => setSum(data));
  }, [id, forStore]);

  const page = useCallback(async (reset = false) => {
    const f = feed.current;
    if (!reset && (f.loading || f.end)) return;
    const run = reset ? ++f.run : f.run;
    f.loading = true; setBusy(true);
    const offset = reset ? 0 : f.offset;
    const { data, error } = await supabase.rpc('list_reviews', {
      ...(forStore ? { p_store: id } : { p_product: id }),
      p_rating: typeof filter === 'number' ? filter : null, p_with_photos: filter === 'photos', p_limit: PAGE, p_offset: offset,
    });
    if (run !== f.run) return;
    const got = data ?? [];
    f.offset = offset + got.length; f.end = !error && got.length < PAGE; f.loading = false;
    setEnd(f.end); setBusy(false);
    setRows((r) => [...(reset || !r ? [] : r), ...got]);
  }, [id, forStore, filter]);
  useEffect(() => { setRows(null); page(true); }, [filter]);

  const dist = sum?.dist ?? {};
  const max = Math.max(1, ...[1, 2, 3, 4, 5].map((n) => Number(dist[n] ?? 0)));
  const chips: { key: 'all' | 'photos' | number; label: string }[] = [
    { key: 'all', label: t('all') }, { key: 'photos', label: `${t('with_photos')} (${sum?.with_photos ?? 0})` },
    ...[5, 4, 3, 2, 1].map((n) => ({ key: n, label: `${n} ★ (${dist[n] ?? 0})` })),
  ];

  return (
    <>
      <Stack.Screen options={{ title: forStore ? t('store_reviews') : t('reviews_title') }} />
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingBottom: 32 + insets.bottom }}
        onEndReached={() => page()}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={
          <View style={{ backgroundColor: C.white, padding: 16, gap: 12 }}>
            {sum && sum.count > 0 ? (
              <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
                <View style={{ alignItems: 'center', gap: 4 }}>
                  <Text style={{ fontSize: fs(40), fontWeight: '800', color: C.ink }}>{Number(sum.avg).toFixed(1)}</Text>
                  <Stars value={Number(sum.avg)} size={16} />
                  <Text style={{ color: C.muted, fontSize: fs(13) }}>{t('reviews_n', sum.count)}</Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t(satisfaction(Number(sum.avg)))}</Text>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ width: 12, color: C.muted, fontSize: fs(12.5) }}>{n}</Text>
                      <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: '#EEE' }}>
                        <View style={{ width: `${(Number(dist[n] ?? 0) / max) * 100}%`, height: 6, borderRadius: 3, backgroundColor: STAR }} />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="shield-checkmark" size={18} color={C.good} />
              <Text style={{ color: C.good }}>{t('all_verified')}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {chips.map((c) => (
                <Pressable key={String(c.key)} onPress={() => setFilter(c.key)}
                  style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: filter === c.key ? C.ink : '#EEEEF0' }}>
                  <Text style={{ color: filter === c.key ? C.white : C.ink, fontWeight: '600' }}>{c.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={rows === null ? <Loading /> : <Empty text={t('no_reviews')} />}
        ListFooterComponent={rows?.length ? <MoreFooter loading={busy} end={end} text={t('end_list')} /> : null}
        renderItem={({ item }) => (
          <View style={{ backgroundColor: C.white, paddingHorizontal: 16 }}>
            <ReviewItem r={item} onPhoto={(paths, index) => setViewer({ paths, index })} />
          </View>
        )}
      />
      <Modal visible={!!viewer} animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {viewer && (
            <ScrollView horizontal pagingEnabled contentOffset={{ x: viewer.index * width, y: 0 }}>
              {viewer.paths.map((p) => <Image key={p} source={publicUrl('avatars', p)} style={{ width, height }} contentFit="contain" />)}
            </ScrollView>
          )}
          <Pressable onPress={() => setViewer(null)} accessibilityLabel={t('close')}
            style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={C.white} />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}
