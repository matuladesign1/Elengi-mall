import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { supabase } from '@/lib/supabase';
import { unitLabel, useApp } from '@/lib/app';
import { Button, Field, Loading, s } from '@/ui';
import { C } from '@/theme';

export default function Rfq() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const { t, lang, profile } = useApp();
  const [p, setP] = useState<any>(null);
  const [qty, setQty] = useState('');
  const [city, setCity] = useState(profile?.city ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('products').select('id, title, moq, unit, store_id').eq('id', productId).maybeSingle().then(({ data }) => { setP(data); if (data) setQty(String(data.moq)); });
  }, [productId]);
  if (!p) return <Loading />;

  async function send() {
    setBusy(true);
    const { data: rfqId, error } = await supabase.rpc('create_rfq', { p_store: p.store_id, p_product: p.id, p_quantity: Number(qty), p_destination: city, p_note: note || null });
    if (error) { setBusy(false); return Alert.alert('Elengi Mall', error.message); }
    const { data } = await supabase.from('rfqs').select('conversation_id').eq('id', rfqId).single();
    setBusy(false);
    router.replace(`/chat/${data?.conversation_id}`);
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('request_quote') }} />
      <Text style={s.h2}>{p.title}</Text>
      <Text style={{ color: C.muted }}>{t('moq', p.moq, unitLabel(p.unit, lang))}</Text>
      <Field label={`${t('quantity')} (${unitLabel(p.unit, lang)})`} value={qty} onChangeText={setQty} keyboardType="number-pad" />
      <Field label={t('destination')} value={city} onChangeText={setCity} placeholder="Kinshasa, Lubumbashi, Goma…" />
      <Field label={t('note')} value={note} onChangeText={setNote} multiline />
      <Text style={s.small}>{t('safety')}</Text>
      <Button title={t('send_request')} busy={busy} disabled={!Number(qty) || !city.trim()} onPress={send} />
    </ScrollView>
  );
}
