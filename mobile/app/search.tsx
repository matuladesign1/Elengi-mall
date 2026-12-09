// Recherche par texte, voix ou photo ; résultats en défilement sans fin, avec tri
import { Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { fileBase64 } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Empty, Loading, ProductCard } from '@/ui';
import { CARD_SELECT, MoreFooter, dedupe } from '@/shop';
import { C } from '@/theme';

const PAGE = 20;
const SORTS = ['relevance', 'popular', 'price_asc', 'new'] as const;

export default function Search() {
  const params = useLocalSearchParams<{ q?: string; category?: string; label?: string; photo?: string; voice?: string }>();
  const { t, lang, userId } = useApp();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState(params.q ?? '');
  const [sort, setSort] = useState<(typeof SORTS)[number]>(params.q ? 'relevance' : 'popular');
  const [rows, setRows] = useState<any[] | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const feed = useRef({ query: params.q ?? '', sort: 'popular' as string, offset: 0, loading: false, end: false, run: 0 });

  const page = useCallback(async (reset = false) => {
    const f = feed.current;
    if (!reset && (f.loading || f.end)) return;
    const run = reset ? ++f.run : f.run;
    f.loading = true; setBusy(true);
    const offset = reset ? 0 : f.offset;
    const { data, error } = await supabase.rpc('browse_products', {
      p_query: f.query || null, p_category: params.category ?? null, p_sort: f.query ? f.sort : f.sort === 'relevance' ? 'popular' : f.sort,
      p_limit: PAGE, p_offset: offset,
    }).select(CARD_SELECT);
    if (run !== f.run) return;
    const got = data ?? [];
    f.offset = offset + got.length; f.end = !error && got.length < PAGE; f.loading = false;
    setEnd(f.end); setBusy(false);
    setRows((r) => dedupe([...(reset || !r ? [] : r), ...got]));
  }, [params.category]);

  const run = useCallback((query: string, kind: 'text' | 'voice' | 'image' = 'text', nextSort?: string) => {
    feed.current.query = query.trim();
    if (nextSort) feed.current.sort = nextSort;
    else if (query.trim()) { feed.current.sort = 'relevance'; setSort('relevance'); }
    setRows(null); setEnd(false);
    page(true);
    if (userId && query.trim()) supabase.from('search_history').insert({ user_id: userId, query: query.trim(), kind }).then(() => undefined);
  }, [page, userId]);

  const unavailable = (e?: string) => Alert.alert('Elengi Mall', e === 'not_configured' ? t('service_soon') : t('error'));

  async function voice() {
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
    if (error || !data?.text) return unavailable(error);
    setQ(data.text); run(data.text, 'voice');
  }

  async function photo() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: true });
    const a = res.assets?.[0];
    if (res.canceled || !a?.base64) return;
    setWorking(true);
    const { data, error } = await callFunction<{ query: string; label?: string }>('ai', { action: 'image_search', image_base64: a.base64, media_type: a.mimeType ?? 'image/jpeg', lang });
    setWorking(false);
    if (error || !data?.query) return unavailable(error);
    setQ(data.query); run(data.query, 'image');
  }

  useEffect(() => {
    feed.current.sort = params.q ? 'relevance' : 'popular';
    run(params.q ?? '', 'text', feed.current.sort);
    if (params.photo === '1') photo();
    else if (params.voice === '1') voice();
  }, []);

  const cardW = (width - 12 * 2 - 10) / 2;
  return (
    <>
      <Stack.Screen options={{ title: params.label ?? t('home') }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, marginBottom: 6, backgroundColor: C.white, borderRadius: 999, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14 }}>
        <Ionicons name="search" size={20} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => run(q)} returnKeyType="search" autoFocus={!params.category && !params.photo && !params.voice && !params.q}
          placeholder={listening ? t('listening') : t('search_ph')} placeholderTextColor={listening ? C.brand : C.muted} style={{ flex: 1, paddingVertical: 12, fontSize: 16, color: C.ink }} />
        <Pressable onPress={voice} accessibilityLabel={t('voice_search')} hitSlop={8}><Ionicons name={listening ? 'stop-circle' : 'mic-outline'} size={24} color={C.brand} /></Pressable>
        <Pressable onPress={photo} accessibilityLabel={t('photo_search')} hitSlop={8}><Ionicons name="camera-outline" size={24} color={C.deep} /></Pressable>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}>
          {SORTS.filter((k) => k !== 'relevance' || feed.current.query).map((k) => (
            <Pressable key={k} onPress={() => { setSort(k); run(feed.current.query, 'text', k); }} accessibilityRole="button" accessibilityState={{ selected: sort === k }}
              style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: sort === k ? C.ink : C.line, backgroundColor: sort === k ? C.ink : C.white }}>
              <Text style={{ color: sort === k ? C.white : C.text, fontWeight: '600' }}>{t(`sort_${k}`)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {working || rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(p) => p.id} numColumns={2}
          columnWrapperStyle={{ gap: 10, paddingHorizontal: 12 }} contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
          onEndReached={() => page()} onEndReachedThreshold={0.8}
          ListEmptyComponent={<Empty text={t('no_results')} />}
          ListFooterComponent={rows.length ? <MoreFooter loading={busy} end={end} text={t('end_list')} /> : null}
          renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
      )}
    </>
  );
}
