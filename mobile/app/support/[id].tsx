// Discussion avec l'équipe Elengi Mall (assistance), en direct
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { dateLabel, useApp } from '@/lib/app';
import { SignedOut, ListSkeleton, sx, toast } from '@/components';
import { C, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, userId, refreshCounts } = useApp();
  const insets = useSafeAreaInsets();
  const [ticket, setTicket] = useState<any>(null);
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from('support_tickets').select('*').eq('id', id).maybeSingle().then(({ data }) => setTicket(data));
    supabase.from('support_messages').select('*').eq('ticket_id', id).order('created_at').then(({ data }) => setMsgs(data ?? []));
    const ch = supabase.channel(`ticket-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${id}` }, (p: any) => {
        setMsgs((m) => [...(m ?? []).filter((x) => x.id !== p.new.id), p.new]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'support_tickets', filter: `id=eq.${id}` }, (p: any) => setTicket(p.new))
      .subscribe();
    refreshCounts();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  async function send() {
    const body = text.trim(); if (!body) return;
    setBusy(true); setText('');
    const { data, error } = await supabase.from('support_messages').insert({ ticket_id: id, sender_id: userId, body }).select().single();
    setBusy(false);
    if (error) { setText(body); return toast(error.message, 'error'); }
    setMsgs((m) => [...(m ?? []).filter((x) => x.id !== data.id), data]);
  }
  if (!userId) return <SignedOut icon="headset-outline" />;
  if (!ticket || !msgs) return <ListSkeleton n={4} />;
  const all = [{ id: 'first', sender_id: ticket.user_id, body: ticket.body, created_at: ticket.created_at }, ...msgs];
  const closed = ticket.status === 'closed';
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: ticket.subject }} />
      <FlatList data={all} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 12, gap: 8 }}
        ListHeaderComponent={<Text style={[sx.small, { textAlign: 'center', marginBottom: 6 }]}>{t(`ticket_${ticket.status}`)} · {dateLabel(ticket.created_at, lang)}</Text>}
        renderItem={({ item: m }) => {
          const mine = m.sender_id === userId;
          return (
            <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', gap: 2 }}>
              {!mine && <Text style={{ fontSize: fs(12), fontWeight: '800', color: C.brand }}>{t('elengi_team')}</Text>}
              <View style={{ backgroundColor: mine ? C.brand : C.white, borderRadius: 14, padding: 11 }}>
                <Text style={{ color: mine ? C.white : C.text, fontSize: fs(15), lineHeight: lh(21) }}>{m.body}</Text>
              </View>
              <Text style={[sx.small, { alignSelf: mine ? 'flex-end' : 'flex-start' }]}>{dateLabel(m.created_at, lang, true)}</Text>
            </View>
          );
        }} />
      {closed ? <Text style={[sx.small, { textAlign: 'center', padding: 16, paddingBottom: insets.bottom + 16 }]}>{t('ticket_closed_note')}</Text> : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, paddingBottom: insets.bottom + 10, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
          <TextInput value={text} onChangeText={setText} placeholder={t('type_message')} placeholderTextColor={C.muted} multiline maxLength={4000}
            style={{ flex: 1, maxHeight: 120, borderRadius: 20, backgroundColor: C.paper, paddingHorizontal: 14, paddingVertical: 10, fontSize: fs(15.5), color: C.ink }} />
          <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityLabel={t('send')} style={{ backgroundColor: C.brand, borderRadius: 22, padding: 11, opacity: text.trim() ? 1 : 0.5 }}>
            <Ionicons name="send" size={19} color={C.white} />
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
