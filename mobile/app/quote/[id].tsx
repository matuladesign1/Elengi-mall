import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button, Field, Loading, Pill, s } from '@/ui';
import { C } from '@/theme';
import { Text } from '@/text';

export default function Quote() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, price, userId } = useApp();
  const [q, setQ] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => supabase.from('quotes').select('*, quote_items(*), stores(name)').eq('id', id).maybeSingle().then(({ data }) => setQ(data));
  useEffect(() => { load(); }, [id]);
  if (!q) return <Loading />;

  async function respond(action: 'accept' | 'decline' | 'change') {
    if (action !== 'accept' && !note.trim()) return Alert.alert('Elengi Mall', t('why'));
    setBusy(action);
    const { error } = await supabase.rpc('respond_quote', { p_quote: q.id, p_action: action, p_note: note.trim() || null });
    setBusy(null);
    if (error) return Alert.alert('Elengi Mall', error.message);
    if (action === 'accept') { Alert.alert('Elengi Mall', t('quote_accepted')); router.replace('/orders'); } else load();
  }
  const row = (label: string, value: string, strong = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: strong ? C.ink : C.muted, fontWeight: strong ? '800' : '400' }}>{label}</Text>
      <Text style={{ color: C.ink, fontWeight: strong ? '800' : '600' }}>{value}</Text>
    </View>
  );
  const open = q.status === 'sent' && q.buyer_id === userId;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: `${t('quote')} ${q.number}` }} />
      <View style={s.section}>
        <Text style={s.h2}>{q.stores?.name}</Text>
        <Pill text={t(`quote_status_${q.status}`)} tone={q.status === 'accepted' ? 'good' : q.status === 'sent' ? 'wait' : 'neutral'} />
        {(q.quote_items ?? []).map((i: any) => (
          <View key={i.id} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
            <Text style={{ fontWeight: '600', color: C.ink }}>{i.description}</Text>
            <Text style={s.small}>{i.quantity} × {price(i.unit_price, q.currency)} = {price(i.line_total, q.currency)}</Text>
          </View>
        ))}
      </View>
      <View style={s.section}>
        {row(t('subtotal'), price(q.subtotal, q.currency))}
        {Number(q.discount_amount) > 0 && row(t('discount'), `− ${price(q.discount_amount, q.currency)}`)}
        {row(t('shipping'), price(q.shipping_fee, q.currency))}
        {row(t('tax'), price(q.tax_amount, q.currency))}
        {row(t('total'), price(q.total, q.currency), true)}
        <Text style={s.small}>{t('valid_until', new Date(q.valid_until).toLocaleDateString())}</Text>
        {q.delivery_min_days != null && <Text style={s.small}>{t('delivery_in', q.delivery_min_days, q.delivery_max_days ?? q.delivery_min_days)}</Text>}
        {q.incoterm ? <Text style={{ color: C.text }}>{q.incoterm}</Text> : null}
        {q.terms ? <Text style={{ color: C.text }}>{q.terms}</Text> : null}
        {q.refund_terms ? <Text style={{ color: C.text }}>{q.refund_terms}</Text> : null}
      </View>
      {open && (
        <View style={{ gap: 10 }}>
          <Button title={t('accept')} busy={busy === 'accept'} onPress={() => respond('accept')} />
          <Field label={t('why')} value={note} onChangeText={setNote} multiline />
          <Button kind="ghost" title={t('ask_change')} busy={busy === 'change'} onPress={() => respond('change')} />
          <Button kind="danger" title={t('decline')} busy={busy === 'decline'} onPress={() => respond('decline')} />
        </View>
      )}
    </ScrollView>
  );
}
