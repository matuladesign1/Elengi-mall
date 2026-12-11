// Recherche : texte, voix (transcription) ou photo ; recherches récentes et tendances ; résultats produits ou
// fournisseurs avec tri et filtres (promos, personnalisation, certifiés, fabricants, stock local ou mondial, minimum).
import { router, useLocalSearchParams } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { fileBase64 } from '@/lib/media';
import { useApp } from '@/lib/app';
import { usePaged, gridCols, gridW, LIST_PERF } from '@/lib/hooks';
import { Chips, EmptyState, GridSkeleton, ListSkeleton, PrimaryButton, SearchBar, TopTabs, sx } from '@/components';
import { CARD_SELECT, MoreFooter, ProductCard, Sheet, StoreCard } from '@/shop';
import { RfqSheet } from '@/rfq';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const GAP = 8;

export default function Search() {
  const params = useLocalSearchParams<{ q?: string; category?: string; label?: string; photo?: string; voice?: string; similar?: string; tab?: string }>();
  const { t, lang, userId, country, requireAuth } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [text, setText] = useState(params.q ?? '');
  const [query, setQuery] = useState(params.q ?? '');
  const [submitted, setSubmitted] = useState(!!(params.q || params.category));
  const [mode, setMode] = useState('products');
  const [sort, setSort] = useState(params.q ? 'relevance' : 'popular');
  const [filter, setFilter] = useState('all');
  const [zone, setZone] = useState(params.tab === 'local' || params.tab === 'global' ? params.tab : 'products');
  const [maxMoq, setMaxMoq] = useState('');
  const [filters, setFilters] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [trending, setTrending] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [rfq, setRfq] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const cols = gridCols(width);
  const cardW = gridW(width, GAP * 2, GAP);

  useEffect(() => {
    if (params.photo === '1') { router.replace('/photo-search'); return; }
    if (params.voice === '1') voice();
    supabase.rpc('trending_searches', { p_limit: 10 }).then(({ data }) => setTrending(Array.isArray(data) ? data : []));
    loadRecent();
  }, []);
  function loadRecent() {
    if (!userId) return;
    supabase.from('search_history').select('query').eq('user_id', userId).order('created_at', { ascending: false }).limit(40)
      .then(({ data }) => setRecent([...new Set((data ?? []).map((x: any) => String(x.query).trim()).filter(Boolean))].slice(0, 12) as string[]));
  }

  const products = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.rpc('feed_products', {
      p_query: query || null, p_category: params.category ?? null, p_filter: filter, p_tab: zone, p_country: country,
      p_sort: query ? sort : sort === 'relevance' ? 'popular' : sort, p_max_moq: Number(maxMoq) > 0 ? Number(maxMoq) : null,
      p_exclude: params.similar ? [params.similar] : null, p_limit: limit, p_offset: offset,
    }).select(CARD_SELECT);
    return data;
  }, [query, sort, filter, zone, maxMoq, params.category], 20, submitted && mode === 'products');

  const stores = usePaged<any>(async (offset, limit) => {
    const { data } = await supabase.rpc('feed_stores', {
      p_type: filter === 'manufacturer' ? 'manufacturer' : null, p_tab: zone === 'products' ? 'all' : zone, p_country: country,
      p_query: query || null, p_category: params.category ?? null, p_limit: limit, p_offset: offset,
    });
    return Array.isArray(data) ? data : [];
  }, [query, filter, zone, params.category], 12, submitted && mode === 'stores');

  function run(q: string, kind: 'text' | 'voice' | 'image' = 'text') {
    const v = q.trim();
    setText(v); setQuery(v); setSubmitted(true);
    setSort(v ? 'relevance' : 'popular');
    if (userId && v) supabase.from('search_history').insert({ user_id: userId, query: v.slice(0, 200), kind }).then(() => loadRecent());
  }
  async function clearRecent() {
    if (!userId) return;
    await supabase.from('search_history').delete().eq('user_id', userId);
    setRecent([]);
  }
  async function voice() {
    if (!requireAuth()) return;
    if (!listening) {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return;
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setListening(true);
      return;
    }
    await recorder.stop();
    setListening(false);
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (!recorder.uri) return;
    setWorking(true);
    const { data, error } = await callFunction<{ text: string }>('ai', { action: 'transcribe', audio_base64: await fileBase64(recorder.uri), mime: 'audio/m4a', lang });
    setWorking(false);
    if (error || !data?.text) return Alert.alert('Elengi Mall', error === 'not_configured' ? t('voice_unavailable') : t('error'));
    run(data.text, 'voice');
  }

  const sorts = [
    ...(query ? [{ key: 'relevance', label: t('sort_relevance') }] : []),
    { key: 'popular', label: t('sort_popular') }, { key: 'price_asc', label: t('sort_price_asc') },
    { key: 'price_desc', label: t('sort_price_desc') }, { key: 'new', label: t('sort_new') }, { key: 'views', label: t('sort_views') },
  ];
  const activeFilters = (filter !== 'all' ? 1 : 0) + (zone !== 'products' ? 1 : 0) + (Number(maxMoq) > 0 ? 1 : 0);

  const head = (
    <View style={{ backgroundColor: C.white, paddingTop: insets.top + 6, paddingBottom: submitted ? 0 : 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityLabel={t('back')} style={{ padding: 4 }}>
          <Ionicons name="chevron-back" size={26} color={C.ink} />
        </Pressable>
        <SearchBar style={{ flex: 1 }} placeholder={params.label && !text ? params.label : t('search_ph')} value={text} onChangeText={setText} onSubmit={() => run(text)}
          autoFocus={!params.q && !params.category && !params.voice} onCamera={() => router.push('/photo-search')} onMic={voice} listening={listening}
          button buttonLabel={t('search')} />
      </View>
      {submitted && (
        <>
          <TopTabs items={[{ key: 'products', label: t('products') }, { key: 'stores', label: t('suppliers') }]} value={mode} onChange={setMode} size={15} style={{ marginTop: 4, paddingHorizontal: 40 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>{mode === 'products' ? <Chips items={sorts} value={sort} onChange={setSort} /> : <View style={{ height: 50 }} />}</View>
            <Pressable onPress={() => setFilters(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderLeftWidth: 1, borderLeftColor: C.line }} accessibilityRole="button">
              <Ionicons name="options-outline" size={18} color={activeFilters ? C.brand : C.ink} />
              <Text style={{ fontWeight: '700', color: activeFilters ? C.brand : C.ink }}>{t('filters')}{activeFilters ? ` (${activeFilters})` : ''}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );

  if (!submitted) {
    return (
      <View style={{ flex: 1, backgroundColor: C.white }}>
        {head}
        {working ? <ListSkeleton n={3} /> : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 22 }} keyboardShouldPersistTaps="handled">
            {listening && <Text style={{ color: C.brand, fontWeight: '700', textAlign: 'center' }}>● {t('listening')}</Text>}
            {recent.length > 0 && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={[sx.h2, { flex: 1 }]}>{t('recent_searches')}</Text>
                  <Pressable onPress={clearRecent} hitSlop={8} accessibilityLabel={t('clear')}><Ionicons name="trash-outline" size={20} color={C.muted} /></Pressable>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {recent.map((q) => (
                    <Pressable key={q} onPress={() => run(q)} style={{ backgroundColor: C.paper, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 7 }}>
                      <Text style={{ color: C.text }} numberOfLines={1}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {trending.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text style={sx.h2}>{t('trending')}</Text>
                {trending.map((q, i) => (
                  <Pressable key={q} onPress={() => run(q)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
                    <Text style={{ width: 22, fontWeight: '800', color: i < 3 ? C.brand : C.muted }}>{i + 1}</Text>
                    <Text style={{ flex: 1, fontSize: fs(15.5), color: C.ink }} numberOfLines={1}>{q}</Text>
                    <Ionicons name="trending-up" size={18} color={i < 3 ? C.brand : C.faint} />
                  </Pressable>
                ))}
              </View>
            )}
            <Pressable onPress={() => router.push('/photo-search')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.mist, borderRadius: R.md, padding: 14 }}>
              <Ionicons name="camera" size={26} color={C.brand} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{t('photo_search')}</Text>
                <Text style={sx.small}>{t('photo_search_sub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          </ScrollView>
        )}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      {head}
      {mode === 'products' ? (
        <FlatList data={products.rows ?? []} keyExtractor={(p) => p.id} key={`grid-${cols}`} numColumns={cols} {...LIST_PERF}
          columnWrapperStyle={{ gap: GAP, paddingHorizontal: GAP }} contentContainerStyle={{ gap: GAP, paddingVertical: GAP }}
          onEndReached={products.more} onEndReachedThreshold={0.7} keyboardShouldPersistTaps="handled"
          ListEmptyComponent={products.rows === null ? <GridSkeleton width={cardW} /> : (
            <EmptyState icon="search-outline" title={t('no_results')} text={t('no_results_rfq')} action={t('rfq_multi_short')} onAction={() => (requireAuth() ? setRfq(true) : undefined)} />
          )}
          ListFooterComponent={products.rows?.length ? <MoreFooter loading={products.loading} end={products.end} text={t('end_list')} /> : null}
          renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
      ) : (
        <FlatList key="stores" data={stores.rows ?? []} keyExtractor={(s) => s.id} onEndReached={stores.more} onEndReachedThreshold={0.6}
          ListEmptyComponent={stores.rows === null ? <ListSkeleton /> : <EmptyState icon="business-outline" title={t('no_suppliers')} />}
          ListFooterComponent={stores.rows?.length ? <MoreFooter loading={stores.loading} end={stores.end} text={t('end_list')} /> : null}
          renderItem={({ item }) => <StoreCard s={item} />} />
      )}
      <Sheet visible={filters} onClose={() => setFilters(false)} title={t('filters')}
        footer={<View style={{ flexDirection: 'row', gap: 10 }}>
          <PrimaryButton title={t('reset')} tone="outline" style={{ flex: 1 }} onPress={() => { setFilter('all'); setZone('products'); setMaxMoq(''); setFilters(false); }} />
          <PrimaryButton title={t('apply')} style={{ flex: 1 }} onPress={() => setFilters(false)} />
        </View>}>
        <Text style={sx.label}>{t('show')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[['all', 'all'], ['deals', 'deals'], ['custom', 'customization'], ['certified', 'certified'], ['manufacturer', 'makers'], ['new', 'sort_new']].map(([k, label]) => (
            <Pressable key={k} onPress={() => setFilter(k)} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: filter === k ? C.brand : C.line, backgroundColor: filter === k ? C.blush : C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
              <Text style={{ color: filter === k ? C.brand : C.text, fontWeight: '700' }}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={sx.label}>{t('supplier_location')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[['products', 'everywhere'], ['local', 'local_stock'], ['global', 'international']].map(([k, label]) => (
            <Pressable key={k} onPress={() => setZone(k)} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: zone === k ? C.brand : C.line, backgroundColor: zone === k ? C.blush : C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
              <Text style={{ color: zone === k ? C.brand : C.text, fontWeight: '700' }}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={sx.label}>{t('max_moq')}</Text>
        <TextInput value={maxMoq} onChangeText={(v) => setMaxMoq(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="100" placeholderTextColor={C.muted} style={sx.input} />
      </Sheet>
      <RfqSheet visible={rfq} onClose={() => setRfq(false)} prefill={{ title: query }} />
    </View>
  );
}

