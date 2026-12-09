import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { unitLabel, useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { Button, Empty, Loading, s } from '@/ui';
import { C } from '@/theme';

const tierPrice = (tiers: any[], qty: number) =>
  [...(tiers ?? [])].sort((a, b) => b.min_qty - a.min_qty).find((x) => x.min_qty <= qty)?.unit_price ?? null;

export default function Cart() {
  const { t, lang, price, session } = useApp();
  const [items, setItems] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from('cart_items')
      .select('id, qty, product_variants(name), products(id, title, currency, moq, unit, store_id, stores(id, name), price_tiers(min_qty, unit_price), product_media(path, sort, kind))')
      .order('created_at');
    setItems(data ?? []);
  }, [session]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!session) return <View style={{ padding: 24, gap: 12 }}><Text style={s.h2}>{t('guest_title')}</Text><Text style={{ color: C.muted }}>{t('guest_sub')}</Text><Button title={t('sign_in')} onPress={() => router.push('/login')} /></View>;
  if (!items) return <Loading />;
  if (!items.length) return <Empty text={t('cart_empty')} />;

  const groups = Object.values(items.reduce((acc: any, it: any) => {
    const st = it.products.stores; (acc[st.id] ??= { store: st, rows: [] }).rows.push(it); return acc;
  }, {})) as { store: any; rows: any[] }[];

  async function setQty(id: string, qty: number) {
    if (qty < 1) await supabase.from('cart_items').delete().eq('id', id);
    else await supabase.from('cart_items').update({ qty, updated_at: new Date().toISOString() }).eq('id', id);
    load();
  }
  async function order(storeId: string) {
    setBusy(storeId);
    const { error } = await supabase.rpc('checkout_store_cart', { p_store: storeId, p_address: {} });
    setBusy(null);
    if (error) { Alert.alert('Elengi Mall', error.message); return; }
    Alert.alert('Elengi Mall', t('order_created'));
    router.push('/orders');
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      {groups.map(({ store, rows }) => {
        const cur = rows[0].products.currency;
        const total = rows.reduce((sum, r) => sum + (tierPrice(r.products.price_tiers, r.qty) ?? 0) * r.qty, 0);
        return (
          <View key={store.id} style={s.section}>
            <Text style={s.h2}>{store.name}</Text>
            {rows.map((r) => {
              const p = r.products; const img = [...(p.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a, b) => a.sort - b.sort)[0];
              const unit = tierPrice(p.price_tiers, r.qty);
              return (
                <View key={r.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Image source={publicUrl('product-media', img?.path)} style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: C.paper }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Pressable onPress={() => router.push(`/product/${p.id}`)}><Text numberOfLines={2} style={{ fontWeight: '600', color: C.ink }}>{p.title}</Text></Pressable>
                    {r.product_variants?.name ? <Text style={s.small}>{t('options')} : {r.product_variants.name}</Text> : null}
                    <Text style={s.small}>{unit == null ? '—' : `${price(unit, p.currency)} / ${unitLabel(p.unit, lang)}`}</Text>
                    {r.qty < p.moq && <Text style={{ color: '#A3101C', fontSize: 12.5 }}>{t('moq', p.moq, unitLabel(p.unit, lang, p.moq))}</Text>}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Pressable onPress={() => setQty(r.id, r.qty - 1)} accessibilityLabel="-"><Ionicons name="remove-circle-outline" size={26} color={C.deep} /></Pressable>
                    <Text style={{ minWidth: 34, textAlign: 'center', fontWeight: '700' }}>{r.qty}</Text>
                    <Pressable onPress={() => setQty(r.id, r.qty + 1)} accessibilityLabel="+"><Ionicons name="add-circle-outline" size={26} color={C.deep} /></Pressable>
                  </View>
                </View>
              );
            })}
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16 }}>{t('total')} : {price(total, cur)}</Text>
            <Text style={s.small}>{t('price_check')}</Text>
            <Button title={t('order_now')} busy={busy === store.id} onPress={() => order(store.id)} />
          </View>
        );
      })}
    </ScrollView>
  );
}
