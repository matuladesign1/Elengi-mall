// Préparation d'une commande pour un client de la discussion : articles (catalogue ou hors catalogue) au prix du vendeur,
// retrait à un bureau et/ou livraison au prix calculé par le vendeur, délai d'expédition, puis envoi sous forme de carte
// « Commande » dans la discussion. Le prix client (prix vendeur + commission) est calculé par le serveur.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Card, Checkbox, ListSkeleton, PrimaryButton, SignedOut, Stepper, sx, toast } from '@/components';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

type Item = { key: number; product_id?: string; title?: string; image?: string | null; description: string; quantity: number; price: string };
const PRICE = /^\d{1,10}([.,]\d{1,2})?$/;
let seq = 0;

function Input({ label, value, onChange, keyboard, multiline, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; keyboard?: any; multiline?: boolean; placeholder?: string;
}) {
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 120 }}>
      <Text style={sx.small}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType={keyboard} multiline={multiline} placeholder={placeholder} placeholderTextColor={C.faint}
        style={{ minHeight: multiline ? 76 : 44, borderRadius: R.sm, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: multiline ? 10 : 0,
          fontSize: fs(15.5), color: C.ink, backgroundColor: C.white, textAlignVertical: multiline ? 'top' : 'center' }} />
    </View>
  );
}

const sellerPrice = (p: any, qty: number) => {
  const tiers = [...(p?.price_tiers ?? [])].sort((a: any, b: any) => a.min_qty - b.min_qty);
  const tier = [...tiers].reverse().find((x: any) => x.min_qty <= qty) ?? tiers[0];
  const v = tier ? Number(tier.seller_unit_price ?? tier.unit_price) : null;
  return v == null || !isFinite(v) ? '' : String(v);
};
const cover = (p: any) => [...(p?.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0]?.path ?? null;

export default function NewPaymentLink() {
  const { conv, store } = useLocalSearchParams<{ conv: string; store: string }>();
  const { t, money, userId } = useApp();
  const [products, setProducts] = useState<any[] | null>(null);
  const [offices, setOffices] = useState<any[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [picking, setPicking] = useState(false);
  const [pickup, setPickup] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [delivery, setDelivery] = useState(true);
  const [fee, setFee] = useState('');
  const [shipDays, setShipDays] = useState('3');
  const [method, setMethod] = useState('');
  const [note, setNote] = useState('');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!store) return;
    supabase.from('products').select('id, title, currency, product_media(path, sort, kind), price_tiers(min_qty, unit_price, seller_unit_price)')
      .eq('store_id', store).eq('status', 'published').order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => setProducts(data ?? []));
    supabase.from('store_offices').select('*').eq('store_id', store).eq('is_active', true).order('name')
      .then(({ data }) => { setOffices(data ?? []); setChosen((data ?? []).map((o: any) => o.id)); });
  }, [store]);

  const currency = useMemo(() => {
    const p = items.find((i) => i.product_id);
    return (p && products?.find((x) => x.id === p.product_id)?.currency) || 'USD';
  }, [items, products]);
  const sellerTotal = items.reduce((s, i) => s + (PRICE.test(i.price) ? Number(i.price.replace(',', '.')) * i.quantity : 0), 0);

  if (!userId) return <SignedOut icon="receipt-outline" />;
  if (products === null) return <ListSkeleton n={4} />;

  const set = (k: number, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === k ? { ...x, ...patch } : x)));
  const addProduct = (p: any) => {
    setItems((xs) => [...xs, { key: ++seq, product_id: p.id, title: p.title, image: cover(p), description: p.title, quantity: 1, price: sellerPrice(p, 1) }]);
    setPicking(false);
  };
  const addFree = () => setItems((xs) => [...xs, { key: ++seq, description: '', quantity: 1, price: '' }]);
  const others = (products ?? []).filter((p) => !items.length || !items.some((i) => i.product_id) || p.currency === currency);

  async function send() {
    if (!items.length) return toast(t('pl_add_product'), 'error');
    for (const [n, i] of items.entries()) {
      if (!i.description.trim()) return Alert.alert('Elengi Mall', `${t('pl_desc')} (${n + 1})`);
      if (!PRICE.test(i.price.trim()) || Number(i.price.replace(',', '.')) <= 0) return Alert.alert('Elengi Mall', `${t('pl_your_price')} (${n + 1})`);
    }
    if (!pickup && !delivery) return Alert.alert('Elengi Mall', t('pl_choose_title'));
    if (pickup && !chosen.length) return Alert.alert('Elengi Mall', t('pl_no_office'));
    if (delivery && fee.trim() && !PRICE.test(fee.trim())) return Alert.alert('Elengi Mall', t('pl_fee_label'));
    const sd = shipDays.trim() === '' ? null : Number(shipDays);
    if (sd != null && (!Number.isInteger(sd) || sd < 0 || sd > 120)) return Alert.alert('Elengi Mall', t('pl_ship_days_label'));
    const vd = Number(days);
    if (!Number.isInteger(vd) || vd < 1 || vd > 60) return Alert.alert('Elengi Mall', t('pl_valid_label'));
    setBusy(true);
    const { error } = await supabase.rpc('payment_link_create', {
      p_store: store,
      p_items: items.map((i) => ({ ...(i.product_id ? { product_id: i.product_id } : {}), description: i.description.trim(), quantity: i.quantity, price: i.price.trim().replace(',', '.') })),
      p_delivery_fee: delivery ? Number((fee.trim() || '0').replace(',', '.')) : null,
      p_pickup: pickup, p_offices: pickup ? chosen : [], p_note: note.trim() || null, p_days: vd, p_currency: currency,
      p_ship_days: sd, p_shipping_method: method.trim() || null, p_conversation: conv,
    });
    setBusy(false);
    if (error) return Alert.alert('Elengi Mall', error.message);
    toast(t('pl_sent_ok'));
    router.back();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ padding: 16, gap: 4 }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(18) }}>{t('pl_new')}</Text>
          <Text style={{ color: C.text, fontSize: fs(14.5) }}>{t('pl_new_sub')}</Text>
        </View>

        <Card title={t('pl_products')}>
          {items.map((i, n) => (
            <View key={i.key} style={{ gap: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {i.product_id ? <Image source={i.image ? publicUrl('product-media', i.image) : undefined} style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: C.paper }} />
                  : <View style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="cube-outline" size={22} color={C.muted} /></View>}
                <Text style={{ flex: 1, fontWeight: '700', color: C.ink }} numberOfLines={2}>{i.title ?? `${t('pl_add_free')} ${n + 1}`}</Text>
                <Pressable onPress={() => setItems((xs) => xs.filter((x) => x.key !== i.key))} hitSlop={8}>
                  <Text style={{ color: C.danger, fontWeight: '700' }}>{t('pl_remove')}</Text>
                </Pressable>
              </View>
              <Input label={t('pl_desc')} value={i.description} onChange={(v) => set(i.key, { description: v })} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <View style={{ gap: 4 }}>
                  <Text style={sx.small}>{t('pl_qty')}</Text>
                  <Stepper value={i.quantity} onChange={(q) => {
                    const p = i.product_id ? products.find((x) => x.id === i.product_id) : null;
                    const old = p ? sellerPrice(p, i.quantity) : null;
                    set(i.key, { quantity: q, ...(p && i.price === old ? { price: sellerPrice(p, q) } : {}) });
                  }} />
                </View>
                <Input label={`${t('pl_your_price')} (${currency})`} value={i.price} onChange={(v) => set(i.key, { price: v })} keyboard="decimal-pad" />
              </View>
            </View>
          ))}
          {picking ? (
            <View style={{ gap: 6 }}>
              {others.length ? others.map((p) => (
                <Pressable key={p.id} onPress={() => addProduct(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line }}>
                  <Image source={cover(p) ? publicUrl('product-media', cover(p)) : undefined} style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: C.paper }} />
                  <Text style={{ flex: 1, color: C.ink }} numberOfLines={2}>{p.title}</Text>
                  <Text style={{ color: C.muted }}>{sellerPrice(p, 1) ? money(Number(sellerPrice(p, 1)), p.currency) : ''}</Text>
                </Pressable>
              )) : <Text style={sx.small}>—</Text>}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <PrimaryButton title={t('pl_add_product')} tone="outline" icon="add" onPress={() => setPicking((x) => !x)} style={{ flex: 1 }} />
            <PrimaryButton title={t('pl_add_free')} tone="outline" icon="create-outline" onPress={addFree} style={{ flex: 1 }} />
          </View>
          <Text style={sx.small}>{t('pl_price_hint')}</Text>
          {items.length ? <Text style={{ color: C.ink, fontWeight: '700' }}>{t('pl_items_total')} : {money(sellerTotal, currency)}</Text> : null}
        </Card>

        <Card title={t('pl_shipping')}>
          <Checkbox value={pickup} onChange={setPickup} label={t('pl_offer_pickup')} />
          {pickup ? (offices.length ? offices.map((o) => (
            <Pressable key={o.id} onPress={() => setChosen((c) => (c.includes(o.id) ? c.filter((x) => x !== o.id) : [...c, o.id]))}
              style={{ flexDirection: 'row', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: chosen.includes(o.id) ? C.brand : C.line }}>
              <Ionicons name={chosen.includes(o.id) ? 'checkbox' : 'square-outline'} size={20} color={C.brand} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>{o.name}</Text>
                <Text style={{ color: C.text }}>{[o.street, o.commune, o.city].filter(Boolean).join(', ')}</Text>
              </View>
            </Pressable>
          )) : <Text style={{ color: C.wait }}>{t('pl_no_office')}</Text>) : null}
          <Checkbox value={delivery} onChange={setDelivery} label={t('pl_offer_delivery')} />
          {delivery ? (
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Input label={`${t('pl_fee_label')} (${currency})`} value={fee} onChange={setFee} keyboard="decimal-pad" placeholder="0" />
              <Input label={t('pl_method_label')} value={method} onChange={setMethod} />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Input label={t('pl_ship_days_label')} value={shipDays} onChange={setShipDays} keyboard="number-pad" />
            <Input label={t('pl_valid_label')} value={days} onChange={setDays} keyboard="number-pad" />
          </View>
        </Card>

        <Card>
          <Input label={t('pl_note_label')} value={note} onChange={setNote} multiline />
        </Card>

        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          <PrimaryButton title={t('pl_send')} icon="send" busy={busy} disabled={!items.length} onPress={send} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
