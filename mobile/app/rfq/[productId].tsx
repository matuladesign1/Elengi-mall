// Demande de devis : pour un produit, ou adressée à toute la boutique (« Envoyer la demande » depuis la page boutique)
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { supabase } from '@/lib/supabase';
import { unitLabel, useApp } from '@/lib/app';
import { Button, Field, Loading, s } from '@/ui';
import { C } from '@/theme';
import { Text } from '@/text';

export default function Rfq() {
  const { productId, store } = useLocalSearchParams<{ productId: string; store?: string }>();
  const { t, lang, profile } = useApp();
  const forStore = productId === 'boutique';
  const [p, setP] = useState<any>(null);
  const [qty, setQty] = useState('');
  const [city, setCity] = useState(profile?.city ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (forStore) {
      supabase.from('stores').select('id, name').eq('id', store).maybeSingle()
        .then(({ data }) => setP(data ? { id: null, title: data.name, moq: 1, unit: 'piece', store_id: data.id } : null));
    } else {
      supabase.from('products').select('id, title, moq, unit, store_id').eq('id', productId).maybeSingle().then(({ data }) => { setP(data); if (data) setQty(String(data.moq)); });
    }
  }, [productId, store]);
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
      {!forStore && <Text style={{ color: C.muted }}>{t('moq', p.moq, unitLabel(p.unit, lang, p.moq))}</Text>}
      <Field label={forStore ? t('quantity') : `${t('quantity')} (${unitLabel(p.unit, lang, 2)})`} value={qty} onChangeText={setQty} keyboardType="number-pad" />
      <Field label={t('destination')} value={city} onChangeText={setCity} placeholder="Kinshasa, Lubumbashi, Goma…" />
      <Field label={t('note')} value={note} onChangeText={setNote} multiline />
      <Text style={s.small}>{t('safety')}</Text>
      <Button title={t('send_request')} busy={busy} disabled={!Number(qty) || !city.trim() || (forStore && !note.trim())} onPress={send} />
    </ScrollView>
  );
}
