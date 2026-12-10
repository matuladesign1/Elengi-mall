// Mes commandes par étape : à payer, à expédier, à recevoir, avis à laisser, remboursements et litiges, payées (factures)
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, useApp } from '@/lib/app';
import { SignedOut, Chips, EmptyState, ListSkeleton, PrimaryButton, sx } from '@/components';
import { firstImage } from '@/shop';
import { DisputeSheet, ORDER_SELECT, StatusPill } from '@/orders';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

const TABS = ['all', 'pending_payment', 'to_ship', 'to_receive', 'to_review', 'refunds', 'paid'] as const;

function matches(o: any, tab: string) {
  const openDispute = (o.disputes ?? []).some((d: any) => ['open', 'under_review'].includes(d.status));
  switch (tab) {
    case 'pending_payment': return o.status === 'pending_payment';
    case 'to_ship': return ['paid', 'preparing'].includes(o.status);
    case 'to_receive': return o.status === 'shipped';
    case 'to_review': return ['delivered', 'completed'].includes(o.status) && !(o.reviews ?? []).length;
    case 'refunds': return ['refunded', 'disputed'].includes(o.status) || openDispute;
    case 'paid': return !!o.paid_at;
    default: return true;
  }
}

export default function Orders() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { t, lang, money, userId, refreshCounts } = useApp();
  const [tab, setTab] = useState<string>(params.tab && (TABS as readonly string[]).includes(params.tab) ? params.tab : 'all');
  const [rows, setRows] = useState<any[] | null>(null);
  const [dispute, setDispute] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase.from('orders').select(ORDER_SELECT).eq('buyer_id', userId).order('created_at', { ascending: false }).limit(200);
    setRows(data ?? []);
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setStatus(id: string, status: string) {
    const { error } = await supabase.rpc('update_order_status', { p_order: id, p_status: status, p_note: null });
    if (error) Alert.alert('Elengi Mall', error.message); else { load(); refreshCounts(); }
  }
  const confirmCancel = (o: any) => Alert.alert(t('cancel_order'), t('cancel_order_q', o.number), [{ text: t('back'), style: 'cancel' }, { text: t('cancel_order'), style: 'destructive', onPress: () => setStatus(o.id, 'cancelled') }]);
  const confirmReceived = (o: any) => Alert.alert(t('received'), t('received_q'), [{ text: t('back'), style: 'cancel' }, { text: t('received'), onPress: () => setStatus(o.id, 'delivered') }]);
  const list = (rows ?? []).filter((o) => matches(o, tab));

  if (!userId) return <SignedOut icon="receipt-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: C.white }}>
        <Chips value={tab} onChange={setTab} items={TABS.map((k) => ({ key: k, label: t(k === 'all' ? 'all' : k === 'pending_payment' ? 'to_pay' : k === 'paid' ? 'invoices' : k) }))} />
      </View>
      <FlatList data={list} keyExtractor={(o) => o.id} contentContainerStyle={{ padding: 8, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}
        ListEmptyComponent={rows === null ? <ListSkeleton n={4} /> : <EmptyState icon="receipt-outline" title={t('no_orders')} action={t('explore_products')} onAction={() => router.push('/')} />}
        renderItem={({ item: o }) => {
          const openDispute = (o.disputes ?? []).some((x: any) => ['open', 'under_review'].includes(x.status));
          const delivered = ['delivered', 'completed'].includes(o.status);
          const items: any[] = o.order_items ?? [];
          return (
            <Pressable onPress={() => router.push(`/order/${o.id}`)} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, fontWeight: '800', color: C.ink }} numberOfLines={1}>{o.stores?.name}</Text>
                <StatusPill s={o.status} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {items.slice(0, 6).map((i) => (
                  <View key={i.id} style={{ width: 68, gap: 2 }}>
                    <Image source={publicUrl('product-media', firstImage(i.products))} style={{ width: 68, height: 68, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
                    <Text style={sx.small}>× {i.quantity}</Text>
                  </View>
                ))}
                {items.length === 1 && <Text style={{ flex: 1, color: C.text, maxWidth: 220 }} numberOfLines={3}>{items[0].description}</Text>}
              </ScrollView>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[sx.small, { flex: 1 }]}>{o.number} · {dateLabel(o.created_at, lang)}</Text>
                <Text style={{ fontWeight: '800', fontSize: fs(16), color: C.ink }}>{money(o.total, o.currency)}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                {o.status === 'pending_payment' && <>
                  <PrimaryButton title={t('cancel')} tone="outline" style={{ height: 38 }} onPress={() => confirmCancel(o)} />
                  <PrimaryButton title={t('pay_now')} style={{ height: 38 }} onPress={() => router.push({ pathname: '/pay', params: { ids: o.id } })} />
                </>}
                {o.status === 'shipped' && <PrimaryButton title={t('received')} style={{ height: 38 }} onPress={() => confirmReceived(o)} />}
                {delivered && !(o.reviews ?? []).length && <PrimaryButton title={t('write_review')} icon="star-outline" style={{ height: 38 }} onPress={() => router.push(`/review/${o.id}`)} />}
                {!openDispute && ['paid', 'preparing', 'shipped', 'delivered', 'completed'].includes(o.status) &&
                  <PrimaryButton title={t('report_problem')} tone="outline" style={{ height: 38 }} onPress={() => setDispute(o)} />}
              </View>
              {openDispute && <Text style={{ color: C.wait, fontWeight: '600' }}>{t('dispute_open')}</Text>}
            </Pressable>
          );
        }} />
      {dispute && <DisputeSheet order={dispute} onClose={() => setDispute(null)} onDone={() => { setDispute(null); load(); }} />}
    </View>
  );
}
