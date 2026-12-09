import { Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { fileBase64 } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Empty, Loading, ProductCard, s } from '@/ui';
import { C } from '@/theme';

export default function Search() {
  const params = useLocalSearchParams<{ q?: string; category?: string; label?: string }>();
  const { t, lang, userId } = useApp();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState(params.q ?? '');
  const [rows, setRows] = useState<any[] | null>(null);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const run = useCallback(async (query: string, kind: 'text' | 'voice' | 'image' = 'text') => {
    setRows(null);
    const { data } = await supabase.rpc('search_products', { p_query: query || null, p_category: params.category ?? null, p_limit: 60 })
      .select('*, product_media(path, sort), stores(name, status)');
    setRows(data ?? []);
    if (userId && query) supabase.from('search_history').insert({ user_id: userId, query, kind }).then(() => undefined);
  }, [params.category, userId]);
  useEffect(() => { run(q); }, []);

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

  const cardW = (width - 16 * 2 - 12) / 2;
  return (
    <>
      <Stack.Screen options={{ title: params.label ?? t('home') }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, backgroundColor: C.white, borderRadius: 999, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14 }}>
        <Ionicons name="search" size={20} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => run(q)} returnKeyType="search" autoFocus={!params.category}
          placeholder={listening ? t('listening') : t('search_ph')} placeholderTextColor={listening ? C.brand : C.muted} style={{ flex: 1, paddingVertical: 12, fontSize: 16, color: C.ink }} />
        <Pressable onPress={voice} accessibilityLabel={t('voice_search')} hitSlop={8}><Ionicons name={listening ? 'stop-circle' : 'mic-outline'} size={24} color={C.brand} /></Pressable>
        <Pressable onPress={photo} accessibilityLabel={t('photo_search')} hitSlop={8}><Ionicons name="camera-outline" size={24} color={C.deep} /></Pressable>
      </View>
      {working || rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(p) => p.id} numColumns={2}
          columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
          ListHeaderComponent={<Text style={[s.small, { paddingHorizontal: 16 }]}>{t('results', rows.length)}</Text>}
          ListEmptyComponent={<Empty text={t('no_results')} />}
          renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
      )}
    </>
  );
}
