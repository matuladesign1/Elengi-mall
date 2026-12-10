// Avis après livraison : une note par produit acheté et une note pour le vendeur, avec photos facultatives
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl, uid, uploadFile } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Button, Loading, s } from '@/ui';
import { STAR, firstImage } from '@/shop';
import { C, fs } from '@/theme';
import { Text, TextInput } from '@/text';

type Draft = { rating: number; comment: string; photos: { uri: string; mime: string }[] };
const empty: Draft = { rating: 0, comment: '', photos: [] };

function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n} / 5`}>
          <Ionicons name={value >= n ? 'star' : 'star-outline'} size={34} color={STAR} />
        </Pressable>
      ))}
    </View>
  );
}

export default function WriteReview() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { t, userId } = useApp();
  const [order, setOrder] = useState<any>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: o }, { data: rv }] = await Promise.all([
        supabase.from('orders').select('id, number, status, store_id, stores(name), order_items(product_id, description, products(id, product_media(path, sort, kind)))').eq('id', orderId).maybeSingle(),
        supabase.from('reviews').select('product_id').eq('order_id', orderId),
      ]);
      setOrder(o);
      const d: Record<string, boolean> = {};
      (rv ?? []).forEach((r: any) => { d[r.product_id ?? 'store'] = true; });
      setDone(d);
    })();
  }, [orderId]);

  if (!order) return <Loading />;
  const items = (order.order_items ?? []).filter((i: any, n: number, all: any[]) => i.product_id && all.findIndex((x) => x.product_id === i.product_id) === n);
  const set = (key: string, patch: Partial<Draft>) => setForm((f) => ({ ...f, [key]: { ...(f[key] ?? empty), ...patch } }));

  async function addPhotos(key: string) {
    const cur = form[key]?.photos ?? [];
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, allowsMultipleSelection: true, selectionLimit: Math.max(1, 3 - cur.length) });
    if (res.canceled) return;
    set(key, { photos: [...cur, ...res.assets.map((a) => ({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' }))].slice(0, 3) });
  }

  async function publish() {
    const entries = Object.entries(form).filter(([k, f]) => !done[k] && f.rating > 0);
    if (!entries.length) return Alert.alert('Elengi Mall', t('rate_needed'));
    setBusy(true);
    try {
      for (const [key, f] of entries) {
        const paths: string[] = [];
        for (const ph of f.photos) {
          const ext = ph.mime.includes('png') ? 'png' : ph.mime.includes('webp') ? 'webp' : 'jpg';
          paths.push(await uploadFile('avatars', `${userId}/avis/${uid()}.${ext}`, ph.uri, ext === 'jpg' ? 'image/jpeg' : ph.mime));
        }
        const { error } = await supabase.from('reviews').insert({
          order_id: orderId, product_id: key === 'store' ? null : key, store_id: order.store_id, buyer_id: userId,
          rating: f.rating, comment: f.comment.trim() || null, photo_paths: paths,
        });
        if (error) throw error;
        setDone((d) => ({ ...d, [key]: true }));
      }
      Alert.alert('Elengi Mall', t('review_thanks'), [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e: any) {
      Alert.alert('Elengi Mall', e.message ?? t('error'));
    }
    setBusy(false);
  }

  const card = (key: string, title: string, image?: string, label?: string) => (
    <View key={key} style={[s.section, { gap: 12 }]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {image !== undefined && <Image source={publicUrl('product-media', image)} style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={2}>{title}</Text>
          <Text style={s.small}>{label}</Text>
        </View>
      </View>
      {done[key] ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="checkmark-circle" size={20} color={C.good} />
          <Text style={{ color: C.good, fontWeight: '700' }}>{t('review_done')}</Text>
        </View>
      ) : (
        <>
          <StarPicker value={form[key]?.rating ?? 0} onChange={(n) => set(key, { rating: n })} />
          <TextInput value={form[key]?.comment ?? ''} onChangeText={(v) => set(key, { comment: v })} placeholder={t('review_comment')} placeholderTextColor={C.muted}
            multiline maxLength={2000} style={{ minHeight: 80, textAlignVertical: 'top', borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: fs(15), color: C.ink }} />
          {key !== 'store' && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {(form[key]?.photos ?? []).map((ph, i) => (
                <Pressable key={ph.uri} onPress={() => set(key, { photos: (form[key]?.photos ?? []).filter((_, n) => n !== i) })}>
                  <Image source={ph.uri} style={{ width: 64, height: 64, borderRadius: 8 }} contentFit="cover" />
                  <Ionicons name="close-circle" size={20} color={C.ink} style={{ position: 'absolute', top: -6, right: -6 }} />
                </Pressable>
              ))}
              {(form[key]?.photos ?? []).length < 3 && (
                <Pressable onPress={() => addPhotos(key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: C.muted, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Ionicons name="camera-outline" size={20} color={C.deep} />
                  <Text style={{ color: C.deep, fontWeight: '600' }}>{t('add_photos')}</Text>
                </Pressable>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('write_review') }} />
      <Text style={s.small}>{order.number} · {order.stores?.name}</Text>
      {items.map((i: any) => card(i.product_id, i.description, firstImage(i.products) ?? '', t('review_product')))}
      {card('store', order.stores?.name ?? '', undefined, t('review_store'))}
      <Button title={t('publish_review')} busy={busy} onPress={publish} />
    </ScrollView>
  );
}
