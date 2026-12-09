// Mes commandes : suivi, réception, avis après livraison, signalement d'un problème (litige examiné par l'équipe)
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button, Empty, Loading, Pill, s } from '@/ui';
import { Sheet } from '@/shop';
import { C } from '@/theme';

const REASONS = ['not_received', 'not_as_described', 'damaged', 'late', 'other'] as const;

function DisputeSheet({ order, onClose, onDone }: { order: any; onClose: () => void; onDone: () => void }) {
  const { t, userId } = useApp();
  const [reason, setReason] = useState<(typeof REASONS)[number]>('not_received');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    const { error } = await supabase.from('disputes').insert({ order_id: order.id, opened_by: userId, reason, description: text.trim() || null });
    setBusy(false);
    if (error) return Alert.alert('Elengi Mall', error.message);
    Alert.alert('Elengi Mall', t('dispute_sent'));
    onDone();
  }
  return (
    <Sheet visible onClose={onClose} title={t('report_problem')} footer={<Button title={t('send')} busy={busy} onPress={send} />}>
      <Text style={s.small}>{order.number} · {order.stores?.name}</Text>
      {REASONS.map((r) => (
        <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ selected: reason === r }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
          <Ionicons name={reason === r ? 'radio-button-on' : 'radio-button-off'} size={22} color={reason === r ? C.brand : C.muted} />
          <Text style={{ fontSize: 15.5, color: C.text }}>{t(`dr_${r}`)}</Text>
        </Pressable>
      ))}
      <TextInput value={text} onChangeText={setText} multiline maxLength={2000} placeholder={t('dispute_details')} placeholderTextColor={C.muted}
        style={{ minHeight: 90, textAlignVertical: 'top', borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: 15, color: C.ink }} />
    </Sheet>
  );
}

export default function Orders() {
  const { t, price, userId } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [dispute, setDispute] = useState<any>(null);
  const load = useCallback(() => {
    supabase.from('orders').select('*, order_items(description, quantity), stores(name), disputes(id, status), reviews(id)')
      .eq('buyer_id', userId).order('created_at', { ascending: false })
      .then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setStatus(id: string, status: string) {
    const { error } = await supabase.rpc('update_order_status', { p_order: id, p_status: status, p_note: null });
    if (error) Alert.alert('Elengi Mall', error.message); else load();
  }
  if (!rows) return <Loading />;
  return (
    <>
      <FlatList data={rows} keyExtractor={(o) => o.id} contentContainerStyle={{ padding: 16, gap: 12 }}
        ListHeaderComponent={<Stack.Screen options={{ title: t('my_orders') }} />}
        ListEmptyComponent={<Empty text={t('no_orders')} />}
        renderItem={({ item: o }) => {
          const openDispute = (o.disputes ?? []).some((x: any) => ['open', 'under_review'].includes(x.status));
          const delivered = ['delivered', 'completed'].includes(o.status);
          return (
            <View style={s.section}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontWeight: '800' }}>{o.number}</Text>
                <Pill text={t(`orders_status_${o.status}`)} tone={['delivered', 'completed', 'paid'].includes(o.status) ? 'good' : ['cancelled', 'refunded', 'disputed'].includes(o.status) ? 'neutral' : 'wait'} />
              </View>
              <Text style={{ fontWeight: '600' }}>{o.stores?.name}</Text>
              <Text style={s.small}>{(o.order_items ?? []).map((i: any) => `${i.quantity} × ${i.description}`).join(' · ')}</Text>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>{t('total')} : {price(o.total, o.currency)}</Text>
              {o.status === 'pending_payment' && (
                <>
                  <Text style={s.small}>{t('pay_notice')}</Text>
                  <Button kind="ghost" title={t('cancel')} onPress={() => setStatus(o.id, 'cancelled')} />
                </>
              )}
              {o.status === 'shipped' && <Button title={t('received')} onPress={() => setStatus(o.id, 'delivered')} />}
              {delivered && (o.reviews ?? []).length === 0 && <Button icon="star-outline" title={t('write_review')} onPress={() => router.push(`/review/${o.id}`)} />}
              {delivered && (o.reviews ?? []).length > 0 && (
                <Pressable onPress={() => router.push(`/review/${o.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="checkmark-circle" size={18} color={C.good} />
                  <Text style={{ color: C.good, fontWeight: '700' }}>{t('review_done')}</Text>
                </Pressable>
              )}
              {openDispute ? (
                <Text style={{ color: C.wait, fontWeight: '600' }}>{t('dispute_open')}</Text>
              ) : ['paid', 'preparing', 'shipped', 'delivered', 'completed'].includes(o.status) && (
                <Button kind="ghost" icon="alert-circle-outline" title={t('report_problem')} onPress={() => setDispute(o)} />
              )}
            </View>
          );
        }} />
      {dispute && <DisputeSheet order={dispute} onClose={() => setDispute(null)} onDone={() => { setDispute(null); load(); }} />}
    </>
  );
}
