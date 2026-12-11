// Détail d'une commande : état, suivi du colis étape par étape, adresse, articles, montants, paiements, actions et facture
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, useApp } from '@/lib/app';
import { SignedOut, Card, ListSkeleton, PrimaryButton, sx, toast } from '@/components';
import { firstImage } from '@/shop';
import { DisputeSheet, ORDER_SELECT, StatusPill, shareInvoice } from '@/orders';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { PayLogo, hasPayLogo } from '@/paylogo';

const STEPS = ['pending_payment', 'paid', 'shipped', 'delivered'] as const;

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, userId, lang, money, profile, session, requireAuth, refreshCounts } = useApp();
  const [o, setO] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [ship, setShip] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [dispute, setDispute] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('orders').select(ORDER_SELECT).eq('id', id).maybeSingle();
    setO(data);
    const { data: s } = await supabase.from('shipments').select('id, carrier, tracking_number, status, eta, shipment_events(id, status, note, location, created_at)').eq('order_id', id).maybeSingle();
    setShip(s); setEvents([...(s?.shipment_events ?? [])].sort((a: any, b: any) => b.created_at.localeCompare(a.created_at)));
    const { data: p } = await supabase.from('payments').select('id, amount, currency, method, status, created_at, confirmed_at').eq('order_id', id).order('created_at', { ascending: false });
    setPayments(p ?? []);
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    const ch = supabase.channel(`order-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  if (!userId) return <SignedOut icon="receipt-outline" />;
  if (!o) return <ListSkeleton n={5} />;
  const a = o.shipping_address ?? {};
  const reached = STEPS.indexOf(o.status === 'preparing' ? 'paid' : o.status === 'completed' ? 'delivered' : o.status);
  const delivered = ['delivered', 'completed'].includes(o.status);
  const openDispute = (o.disputes ?? []).some((x: any) => ['open', 'under_review'].includes(x.status));

  async function setStatus(status: string) {
    setBusy(status);
    const { error } = await supabase.rpc('update_order_status', { p_order: o.id, p_status: status, p_note: null });
    setBusy(null);
    if (error) return Alert.alert('Elengi Mall', error.message);
    load(); refreshCounts();
  }
  async function contact() {
    if (!requireAuth()) return;
    const { data, error } = await supabase.rpc('start_conversation', { p_store: o.store_id, p_product: o.order_items?.[0]?.product_id ?? null });
    if (error) return toast(error.message, 'error');
    router.push(`/chat/${data}`);
  }
  async function invoice() {
    setBusy('invoice');
    try { await shareInvoice(o, t, money, { name: profile?.full_name, email: session?.user.email }); } catch { toast(t('error'), 'error'); }
    setBusy(null);
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={{ backgroundColor: C.white, padding: 16, gap: 8 }}>
        <StatusPill s={o.status} />
        <Pressable onPress={async () => { await Clipboard.setStringAsync(o.number); toast(t('copied')); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: fs(18), fontWeight: '800', color: C.ink }}>{o.number}</Text>
          <Ionicons name="copy-outline" size={16} color={C.muted} />
        </Pressable>
        <Text style={sx.small}>{t('ordered_on', dateLabel(o.created_at, lang, true))}</Text>
        {!['cancelled', 'refunded'].includes(o.status) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
            {STEPS.map((s, i) => (
              <View key={s} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : i <= reached ? C.brand : C.line }} />
                  <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: i <= reached ? C.brand : C.line, alignItems: 'center', justifyContent: 'center' }}>
                    {i <= reached && <Ionicons name="checkmark" size={12} color={C.white} />}
                  </View>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === STEPS.length - 1 ? 'transparent' : i < reached ? C.brand : C.line }} />
                </View>
                <Text style={{ fontSize: fs(11), color: i <= reached ? C.ink : C.muted, textAlign: 'center' }} numberOfLines={2}>{t(`step_${s}`)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {o.status === 'pending_payment' && (
        <Card title={t('awaiting_payment')}>
          <Text style={sx.body}>{t('pay_notice')}</Text>
          <PrimaryButton title={t('pay_now')} icon="card-outline" onPress={() => router.push({ pathname: '/pay', params: { ids: o.id } })} />
        </Card>
      )}

      {(ship || events.length > 0) && (
        <Card title={t('tracking')}>
          {ship?.carrier || ship?.tracking_number ? <Text style={sx.small}>{[ship.carrier, ship.tracking_number].filter(Boolean).join(' · ')}</Text> : null}
          {ship?.eta ? <Text style={sx.small}>{t('eta', dateLabel(ship.eta, lang))}</Text> : null}
          {events.map((e, i) => (
            <View key={e.id} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ alignItems: 'center', width: 16 }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i === 0 ? C.good : C.line, marginTop: 3 }} />
                {i < events.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: C.line }} />}
              </View>
              <View style={{ flex: 1, paddingBottom: 12, gap: 2 }}>
                <Text style={{ fontWeight: '800', color: i === 0 ? C.good : C.ink }}>{t(`ship_${e.status}`)}</Text>
                {e.location || e.note ? <Text style={{ color: C.text }}>{[e.location, e.note].filter(Boolean).join(' · ')}</Text> : null}
                <Text style={sx.small}>{dateLabel(e.created_at, lang, true)}</Text>
              </View>
            </View>
          ))}
        </Card>
      )}

      <Card title={t('delivery_address')}>
        <Text style={{ fontWeight: '800', color: C.ink }}>{a.full_name} · {a.phone}</Text>
        <Text style={{ color: C.text }}>{[a.street, a.commune, a.city, a.country_code].filter(Boolean).join(', ')}</Text>
        {a.details ? <Text style={sx.small}>{a.details}</Text> : null}
      </Card>

      <Card title={o.stores?.name} onAction={() => router.push(`/store/${o.store_id}`)}>
        {(o.order_items ?? []).map((i: any) => (
          <Pressable key={i.id} onPress={() => i.product_id && router.push(`/product/${i.product_id}`)} style={{ flexDirection: 'row', gap: 10 }}>
            <Image source={publicUrl('product-media', firstImage(i.products))} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: C.ink }} numberOfLines={2}>{i.description}</Text>
              <Text style={sx.small}>{money(i.unit_price, o.currency)} × {i.quantity}</Text>
            </View>
            <Text style={{ fontWeight: '800', color: C.ink }}>{money(i.line_total, o.currency)}</Text>
          </Pressable>
        ))}
        <View style={{ height: 1, backgroundColor: C.line }} />
        {[[t('subtotal'), o.subtotal], ...(Number(o.discount_amount) > 0 ? [[`${t('discount')}${o.coupons?.code ? ` (${o.coupons.code})` : ''}`, -Number(o.discount_amount)]] : []),
          ...(Number(o.shipping_fee) > 0 ? [[t('shipping'), o.shipping_fee]] : []), ...(Number(o.tax_amount) > 0 ? [[t('tax'), o.tax_amount]] : [])].map(([k, v]: any) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: C.text }}>{k}</Text><Text style={{ color: Number(v) < 0 ? C.good : C.text }}>{money(Number(v), o.currency)}</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('total')}</Text>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{money(o.total, o.currency)}</Text>
        </View>
      </Card>

      {payments.length > 0 && (
        <Card title={t('payments')}>
          {payments.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                {hasPayLogo(p.method) ? <PayLogo id={p.method} h={15} /> : <Text style={{ color: C.text }}>{t(`pm_${p.method}`)}</Text>}
                <Text style={{ color: C.text }}>{dateLabel(p.confirmed_at ?? p.created_at, lang)}</Text>
              </View>
              <Text style={{ fontWeight: '700', color: p.status === 'confirmed' ? C.good : C.wait }}>{money(p.amount, p.currency)} · {t(`pay_${p.status}`)}</Text>
            </View>
          ))}
        </Card>
      )}

      <View style={{ padding: 12, gap: 10 }}>
        {o.status === 'shipped' && <PrimaryButton title={t('received')} busy={busy === 'delivered'} onPress={() => Alert.alert(t('received'), t('received_q'), [{ text: t('back'), style: 'cancel' }, { text: t('received'), onPress: () => setStatus('delivered') }])} />}
        {delivered && !(o.reviews ?? []).length && <PrimaryButton title={t('write_review')} icon="star-outline" onPress={() => router.push(`/review/${o.id}`)} />}
        {o.paid_at && <PrimaryButton title={t('download_invoice')} icon="document-text-outline" tone="outline" busy={busy === 'invoice'} onPress={invoice} />}
        <PrimaryButton title={t('contact_seller')} icon="chatbubble-ellipses-outline" tone="outline" onPress={contact} />
        {!openDispute && ['paid', 'preparing', 'shipped', 'delivered', 'completed'].includes(o.status) && <PrimaryButton title={t('report_problem')} tone="outline" icon="alert-circle-outline" onPress={() => setDispute(true)} />}
        {openDispute && <Text style={{ color: C.wait, fontWeight: '700', textAlign: 'center' }}>{t('dispute_open')}</Text>}
        {o.status === 'pending_payment' && <PrimaryButton title={t('cancel_order')} tone="outline" busy={busy === 'cancelled'} onPress={() => Alert.alert(t('cancel_order'), t('cancel_order_q', o.number), [{ text: t('back'), style: 'cancel' }, { text: t('cancel_order'), style: 'destructive', onPress: () => setStatus('cancelled') }])} />}
      </View>
      {dispute && <DisputeSheet order={o} onClose={() => setDispute(false)} onDone={() => { setDispute(false); load(); }} />}
    </ScrollView>
  );
}
