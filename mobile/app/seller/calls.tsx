// Espace vendeur · Appels : historique des appels vocaux et vidéo avec les clients ; rappeler en un geste.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Avatar, Chips, EmptyState, FadeIn, ListSkeleton, PressScale } from '@/components';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { ago, textMuted, useL, useMyStore } from '@/seller/kit';

const dur = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);

export default function SellerCalls() {
  const { lang, userId } = useApp();
  const L = useL();
  const { store } = useMyStore();
  const [rows, setRows] = useState<any[] | null>(null);
  const [people, setPeople] = useState<Record<string, any>>({});
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    let r = supabase.from('calls').select('id, kind, status, caller_id, started_at, duration_seconds, conversation_id, conversations!inner(store_id, buyer_id)')
      .eq('conversations.store_id', store.id).order('started_at', { ascending: false }).limit(150);
    if (filter === 'missed') r = r.in('status', ['missed', 'declined']);
    const { data } = await r;
    setRows(data ?? []);
    const ids = [...new Set((data ?? []).map((c: any) => c.conversations?.buyer_id).filter(Boolean))];
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name').in('id', ids);
      setPeople(Object.fromEntries((ps ?? []).map((p: any) => [p.id, p])));
    }
  }, [store?.id, filter]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const item = ({ item: c, index }: any) => {
    const b = people[c.conversations?.buyer_id];
    const mine = c.caller_id === userId;
    const missed = ['missed', 'declined', 'failed'].includes(c.status);
    const icon = missed ? 'call-outline' : mine ? 'arrow-up-outline' : 'arrow-down-outline';
    const color = missed ? C.danger : mine ? C.blue : C.good;
    const label = missed ? (mine ? L('Sans réponse', 'No answer') : L('Appel manqué', 'Missed call')) : mine ? L('Appel sortant', 'Outgoing call') : L('Appel reçu', 'Incoming call');
    return (
      <FadeIn delay={Math.min(index, 10) * 30}>
        <PressScale onPress={() => router.push(`/chat/${c.conversation_id}`)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line }}>
          <Avatar name={b?.full_name} size={46} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '800', color: missed ? C.danger : C.ink, fontSize: fs(15) }} numberOfLines={1}>{b?.full_name || L('Client', 'Customer')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name={icon as any} size={13} color={color} />
              <Text style={textMuted}>{label} · {c.kind === 'video' ? L('vidéo', 'video') : L('vocal', 'voice')}{c.duration_seconds ? ` · ${dur(c.duration_seconds)}` : ''}</Text>
            </View>
            <Text style={[textMuted, { fontSize: fs(12) }]}>{ago(c.started_at, lang)}</Text>
          </View>
          <PressScale onPress={() => router.push(`/call/${c.conversation_id}?kind=${c.kind}&name=${encodeURIComponent(b?.full_name ?? '')}`)} label={L('Rappeler', 'Call back')}
            style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.goodBg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={c.kind === 'video' ? 'videocam' : 'call'} size={19} color={C.good} />
          </PressScale>
        </PressScale>
      </FadeIn>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.white }}>
      <Chips value={filter} onChange={setFilter} items={[{ key: 'all', label: L('Tous', 'All') }, { key: 'missed', label: L('Manqués', 'Missed'), icon: 'call-outline' }]} />
      {rows === null ? <ListSkeleton n={6} /> : (
        <FlatList data={rows} keyExtractor={(c) => c.id} renderItem={item} contentContainerStyle={{ paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListEmptyComponent={<EmptyState icon="call-outline" title={L('Aucun appel', 'No calls')} text={L('Les appels vocaux et vidéo avec vos clients apparaissent ici.', 'Voice and video calls with your customers show up here.')} />} />
      )}
    </View>
  );
}
