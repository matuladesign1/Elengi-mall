// Paiements : chaque paiement enregistré par Elengi Mall pour mes commandes, avec son état réel
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { dateLabel, useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, sx } from '@/components';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

const TONE: Record<string, string> = { confirmed: C.good, pending: C.wait, failed: C.danger, cancelled: C.muted, refunded: C.blue, disputed: C.danger };

export default function Payments() {
  const { t, lang, money, userId, settings } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const load = useCallback(() => {
    supabase.from('payments').select('id, amount, currency, method, status, created_at, confirmed_at, order_id, orders(number, stores(name))')
      .eq('payer_id', userId).order('created_at', { ascending: false }).limit(100).then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const methods: string[] = Array.isArray(settings?.accepted_payment_methods) ? settings.accepted_payment_methods : [];
  if (!userId) return <SignedOut icon="card-outline" />;
  return (
    <FlatList data={rows ?? []} keyExtractor={(p) => p.id} contentContainerStyle={{ padding: 12, gap: 10 }}
      ListHeaderComponent={
        <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 6 }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('payments_accepted')}</Text>
          {methods.map((m) => (
            <View key={m} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="business-outline" size={18} color={C.good} />
              <Text style={{ color: C.text }}>{t(`pm_${m}`)}</Text>
            </View>
          ))}
          <Text style={sx.small}>{t('payments_note')}</Text>
        </View>
      }
      ListEmptyComponent={rows === null ? <ListSkeleton n={3} /> : <EmptyState icon="wallet-outline" title={t('no_payments')} text={t('no_payments_sub')} />}
      renderItem={({ item: p }) => (
        <Pressable onPress={() => router.push(`/order/${p.order_id}`)} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ flex: 1, fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{money(p.amount, p.currency)}</Text>
            <Text style={{ fontWeight: '800', color: TONE[p.status] ?? C.muted }}>{t(`pay_${p.status}`)}</Text>
          </View>
          <Text style={{ color: C.text }}>{p.orders?.number} · {p.orders?.stores?.name}</Text>
          <Text style={sx.small}>{t(`pm_${p.method}`)} · {dateLabel(p.confirmed_at ?? p.created_at, lang, true)}</Text>
        </Pressable>
      )} />
  );
}
