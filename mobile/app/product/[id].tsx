import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { unitLabel, useApp } from '@/lib/app';
import { Button, Loading, Pill, s } from '@/ui';
import { C } from '@/theme';

export default function Product() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, price, userId, requireAuth } = useApp();
  const { width } = useWindowDimensions();
  const [p, setP] = useState<any>(null);
  const [qty, setQty] = useState(1);
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('products').select('*, product_media(path, sort), price_tiers(min_qty, unit_price), stores(id, name, city, status, rating, rating_count, logo_path)')
      .eq('id', id).maybeSingle().then(({ data }) => { setP(data); if (data) setQty(data.moq); });
    if (userId) supabase.from('favorites').select('product_id').eq('product_id', id).maybeSingle().then(({ data }) => setFav(!!data));
  }, [id, userId]);
  if (!p) return <Loading />;

  const media = [...(p.product_media ?? [])].sort((a, b) => a.sort - b.sort);
  const tiers = [...(p.price_tiers ?? [])].sort((a, b) => a.min_qty - b.min_qty);
  const unit = unitLabel(p.unit, lang);

  async function toggleFav() {
    if (!requireAuth()) return;
    if (fav) await supabase.from('favorites').delete().eq('product_id', p.id);
    else await supabase.from('favorites').insert({ user_id: userId, product_id: p.id });
    setFav(!fav);
  }
  async function chat() {
    if (!requireAuth()) return;
    setBusy('chat');
    const { data, error } = await supabase.rpc('start_conversation', { p_store: p.stores.id, p_product: p.id });
    setBusy(null);
    if (error) return Alert.alert('Elengi Mall', error.message);
    router.push(`/chat/${data}`);
  }
  async function addToCart() {
    if (!requireAuth()) return;
    setBusy('cart');
    const { error } = await supabase.from('cart_items').upsert({ user_id: userId, product_id: p.id, variant_id: null, qty }, { onConflict: 'user_id,product_id,variant_id' });
    setBusy(null);
    Alert.alert('Elengi Mall', error ? error.message : t('added'));
  }

  return (
    <>
      <Stack.Screen options={{ title: '', headerRight: () => (
        <Pressable onPress={toggleFav} hitSlop={10} accessibilityLabel="favori"><Ionicons name={fav ? 'heart' : 'heart-outline'} size={24} color="#fff" /></Pressable>
      ) }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {(media.length ? media : [{ path: null }]).map((m: any, i: number) => (
            <Image key={i} source={publicUrl('product-media', m.path)} style={{ width, height: width, backgroundColor: C.paper }} contentFit="cover" />
          ))}
        </ScrollView>
        <View style={{ padding: 16, gap: 14 }}>
          <Text style={s.h1}>{p.title}</Text>
          <View style={s.section}>
            <Text style={s.h2}>{t('prices')}</Text>
            {tiers.map((x) => (
              <View key={x.min_qty} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: C.muted }}>{t('from_qty', `${x.min_qty} ${unit}`)}</Text>
                <Text style={{ fontWeight: '800', color: C.brand }}>{price(x.unit_price, p.currency)}</Text>
              </View>
            ))}
            <Text style={s.small}>{t('moq', p.moq, unit)}{p.lead_min_days != null ? ` · ${t('lead', p.lead_min_days, p.lead_max_days ?? p.lead_min_days)}` : ''}</Text>
          </View>
          <Pressable onPress={() => router.push(`/store/${p.stores.id}`)} style={[s.section, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <Image source={publicUrl('store-assets', p.stores.logo_path) ?? require('../../assets/icon.png')} style={{ width: 44, height: 44, borderRadius: 22 }} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>{p.stores.name}</Text>
              <Text style={s.small}>{p.stores.city}{p.stores.rating_count ? ` · ★ ${Number(p.stores.rating).toFixed(1)} (${p.stores.rating_count})` : ''}</Text>
              {p.stores.status === 'verified' && <Pill text={t('verified')} tone="good" />}
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
          {(p.attributes ?? []).length > 0 && (
            <View style={s.section}>
              <Text style={s.h2}>{t('specs')}</Text>
              {p.attributes.map((a: any) => <Text key={a.k} style={{ color: C.text }}><Text style={{ color: C.muted }}>{a.k} : </Text>{a.v}</Text>)}
            </View>
          )}
          {p.description ? <View style={s.section}><Text style={s.h2}>{t('description')}</Text><Text style={{ color: C.text, lineHeight: 21 }}>{p.description}</Text></View> : null}
          {p.shipping_terms ? <View style={s.section}><Text style={s.h2}>{t('shipping')}</Text><Text>{p.shipping_terms}</Text></View> : null}
          {p.return_policy ? <View style={s.section}><Text style={s.h2}>{t('returns')}</Text><Text>{p.return_policy}</Text></View> : null}
          <View style={[s.section, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
            <Text style={s.h2}>{t('quantity')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => setQty(Math.max(p.moq, qty - 1))}><Ionicons name="remove-circle-outline" size={30} color={C.deep} /></Pressable>
              <Text style={{ fontSize: 18, fontWeight: '800', minWidth: 48, textAlign: 'center' }}>{qty}</Text>
              <Pressable onPress={() => setQty(qty + 1)}><Ionicons name="add-circle-outline" size={30} color={C.deep} /></Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 28, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
        <Button kind="ghost" icon="chatbubble-ellipses-outline" title={t('chat')} busy={busy === 'chat'} onPress={chat} style={{ flex: 1, paddingHorizontal: 8 }} />
        <Button kind="ghost" title={t('request_quote')} onPress={() => requireAuth() && router.push(`/rfq/${p.id}`)} style={{ flex: 1.2, paddingHorizontal: 8 }} />
        <Button icon="cart-outline" title={t('add_cart')} busy={busy === 'cart'} onPress={addToCart} style={{ flex: 1.3, paddingHorizontal: 8 }} />
      </View>
    </>
  );
}
