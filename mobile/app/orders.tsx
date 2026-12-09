import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button, Empty, Loading, Pill, s } from '@/ui';

export default function Orders() {
  const { t, price, userId } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const load = useCallback(() => {
    supabase.from('orders').select('*, order_items(description, quantity), stores(name)').eq('buyer_id', userId).order('created_at', { ascending: false })
      .then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setStatus(id: string, status: string) {
    const { error } = await supabase.rpc('update_order_status', { p_order: id, p_status: status, p_note: null });
    if (error) Alert.alert('Elengi Mall', error.message); else load();
  }
  if (!rows) return <Loading />;
  return (
    <FlatList data={rows} keyExtractor={(o) => o.id} contentContainerStyle={{ padding: 16, gap: 12 }}
      ListHeaderComponent={<Stack.Screen options={{ title: t('my_orders') }} />}
      ListEmptyComponent={<Empty text={t('no_orders')} />}
      renderItem={({ item: o }) => (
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
        </View>
      )} />
  );
}
