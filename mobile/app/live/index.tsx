// Elengi Live · accueil : lives en direct, les plus suivis, boutiques suivies, pour vous, sponsorisés, avec promotions,
// bientôt en direct et replays, avec la recherche (titre, boutique, produit). Les données viennent de live_explore.
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { useDebounced, usePaged } from '@/lib/hooks';
import { Chips, EmptyState, GradientHeader, GridSkeleton } from '@/components';
import { MoreFooter } from '@/shop';
import { LiveTile } from '@/live/cards';
import { C, fs, sz } from '@/theme';
import { Text, TextInput } from '@/text';

const SECTIONS = ['live', 'popular', 'following', 'recommended', 'promotions', 'sponsored', 'scheduled', 'replays'] as const;
const GAP = 8;

export default function LiveHome() {
  const { t, userId } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const tileW = Math.floor((width - GAP * (cols + 1)) / cols);
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('live');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 450);
  const list = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.rpc('live_explore', { p_section: section, p_query: query || null, p_limit: limit, p_offset: offset });
    return Array.isArray(data) ? data : [];
  }, [section, query, userId], 20);
  const sections = SECTIONS.filter((k) => k !== 'following' || userId).map((k) => ({ key: k, label: t(`lv_s_${k}`) }));

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <Stack.Screen options={{ headerShown: false }} />
      <GradientHeader style={{ paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('back')}>
            <Ionicons name="chevron-back" size={sz(24)} color={C.white} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(20) }}>{t('lv_title')}</Text>
            <Text style={{ color: '#ffffffcc', fontSize: fs(12.5) }} numberOfLines={1}>{t('lv_sub')}</Text>
          </View>
          {userId ? (
            <Pressable onPress={() => router.push('/coins')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('co_title')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
              <Ionicons name="logo-bitcoin" size={sz(15)} color="#FFD34D" />
              <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }}>{t('co_title')}</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.white, borderRadius: 999, paddingHorizontal: 12, height: sz(38) }}>
          <Ionicons name="search" size={sz(17)} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('lv_search_ph')} placeholderTextColor={C.muted} returnKeyType="search"
            style={{ flex: 1, fontSize: fs(14.5), color: C.ink, paddingVertical: 0 }} />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel={t('close')}><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
        </View>
      </GradientHeader>
      <FlatList data={list.rows ?? []} key={`lv-${cols}`} numColumns={cols} keyExtractor={(l) => l.id}
        columnWrapperStyle={{ gap: GAP, paddingHorizontal: GAP }} contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + 16 }}
        onEndReached={list.more} onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} colors={[C.brand]} />}
        ListHeaderComponent={<Chips items={sections} value={section} onChange={(k) => setSection(k as any)} />}
        ListEmptyComponent={list.rows === null ? <View style={{ padding: GAP }}><GridSkeleton width={tileW} /></View>
          : <EmptyState icon="radio-outline" title={t('lv_empty')} text={section === 'live' ? t('lv_sub') : undefined} />}
        ListFooterComponent={list.rows?.length ? <MoreFooter loading={list.loading} end={list.end} text={t('end_list')} /> : null}
        renderItem={({ item }) => <LiveTile l={item} width={tileW} />} />
    </View>
  );
}
