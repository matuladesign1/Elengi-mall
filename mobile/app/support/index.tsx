// Assistance : demandes adressées à l'équipe Elengi Mall et nouvelle demande (liée à une commande si besoin)
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { chatTime, useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, PrimaryButton, sx, toast } from '@/components';
import { Sheet } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const TOPICS = ['order', 'payment', 'delivery', 'account', 'seller', 'other'];

export default function Support() {
  const { t, lang, userId, settings } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [form, setForm] = useState(false);
  const [topic, setTopic] = useState('order');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  const [order, setOrder] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    supabase.from('support_tickets').select('id, subject, status, created_at, updated_at, order_id').eq('user_id', userId).order('updated_at', { ascending: false })
      .then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function openForm() {
    setForm(true);
    supabase.from('orders').select('id, number, created_at, stores(name)').eq('buyer_id', userId).order('created_at', { ascending: false }).limit(10).then(({ data }) => setOrders(data ?? []));
  }
  async function send() {
    setBusy(true);
    const { data, error } = await supabase.from('support_tickets').insert({
      user_id: userId, subject: `${t(`topic_${topic}`)}${subject.trim() ? ` — ${subject.trim()}` : ''}`.slice(0, 160), body: body.trim(), order_id: order,
    }).select('id').single();
    setBusy(false);
    if (error) return toast(error.message, 'error');
    setForm(false); setSubject(''); setBody(''); setOrder(null);
    toast(t('ticket_sent'));
    router.push(`/support/${data.id}`);
  }
  const email = typeof settings?.support_email === 'string' ? settings.support_email : null;
  if (!userId) return <SignedOut icon="headset-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={rows ?? []} keyExtractor={(x) => x.id} contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 100 }}
        ListHeaderComponent={
          <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="headset" size={28} color={C.brand} />
              <Text style={{ flex: 1, fontSize: fs(16), fontWeight: '800', color: C.ink }}>{t('support_title')}</Text>
            </View>
            <Text style={{ color: C.text, fontSize: fs(14) }}>{t('support_sub')}</Text>
            {email ? <Text style={sx.small}>{t('support_contact', email)}</Text> : null}
          </View>
        }
        ListEmptyComponent={rows === null ? <ListSkeleton n={3} /> : <EmptyState icon="chatbubbles-outline" title={t('no_tickets')} />}
        renderItem={({ item: x }) => (
          <Pressable onPress={() => router.push(`/support/${x.id}`)} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink }} numberOfLines={1}>{x.subject}</Text>
              <Text style={{ fontSize: fs(12), fontWeight: '700', color: x.status === 'pending' ? C.brand : x.status === 'closed' ? C.muted : C.good }}>{t(`ticket_${x.status}`)}</Text>
            </View>
            <Text style={sx.small}>{chatTime(x.updated_at, lang, t('yesterday'))}</Text>
          </Pressable>
        )} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
        <PrimaryButton title={t('new_ticket')} icon="add" onPress={openForm} />
      </View>
      <Sheet visible={form} onClose={() => setForm(false)} title={t('new_ticket')} footer={<PrimaryButton title={t('send')} busy={busy} disabled={body.trim().length < 5} onPress={send} />}>
        <Text style={sx.label}>{t('topic')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TOPICS.map((k) => (
            <Pressable key={k} onPress={() => setTopic(k)} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: topic === k ? C.brand : C.line, backgroundColor: topic === k ? C.blush : C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
              <Text style={{ color: topic === k ? C.brand : C.text, fontWeight: '700' }}>{t(`topic_${k}`)}</Text>
            </Pressable>
          ))}
        </View>
        {orders.length > 0 && (
          <>
            <Text style={sx.label}>{t('related_order')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {orders.map((o) => (
                <Pressable key={o.id} onPress={() => setOrder(order === o.id ? null : o.id)} style={{ borderRadius: R.sm, borderWidth: 1, borderColor: order === o.id ? C.brand : C.line, padding: 8 }}>
                  <Text style={{ fontWeight: '700', color: C.ink }}>{o.number}</Text>
                  <Text style={sx.small}>{o.stores?.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
        <Text style={sx.label}>{t('subject_optional')}</Text>
        <TextInput value={subject} onChangeText={setSubject} maxLength={100} placeholderTextColor={C.muted} style={sx.input} />
        <Text style={sx.label}>{t('message')}</Text>
        <TextInput value={body} onChangeText={setBody} multiline maxLength={4000} placeholder={t('ticket_ph')} placeholderTextColor={C.muted} style={[sx.input, { minHeight: 110, textAlignVertical: 'top' }]} />
      </Sheet>
    </View>
  );
}
