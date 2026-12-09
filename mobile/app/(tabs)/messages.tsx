import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { Button, Empty, Loading, s } from '@/ui';
import { C } from '@/theme';

const KIND_KEY: Record<string, string> = { voice: 'voice', image: 'photo', document: 'photo', product: 'chat', call: 'call_voice', rfq: 'rfq', quote: 'quote' };

export default function Messages() {
  const { t, userId, session } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from('conversations').select('*, stores(id, name, logo_path)').order('last_message_at', { ascending: false }).limit(100);
    setRows(data ?? []);
    const buyers = [...new Set((data ?? []).filter((c) => c.buyer_id !== userId).map((c) => c.buyer_id))];
    if (buyers.length) {
      const { data: p } = await supabase.from('profiles').select('id, full_name').in('id', buyers);
      setNames(Object.fromEntries((p ?? []).map((x) => [x.id, x.full_name || '—'])));
    }
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (!userId) return;
    const ch = supabase.channel('conversations-list').on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);

  if (!session) return <View style={{ padding: 24, gap: 12 }}><Text style={s.h2}>{t('guest_title')}</Text><Text style={{ color: C.muted }}>{t('guest_sub')}</Text><Button title={t('sign_in')} onPress={() => router.push('/login')} /></View>;
  if (!rows) return <Loading />;
  return (
    <FlatList data={rows} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingVertical: 8 }}
      ListEmptyComponent={<Empty text={t('no_conversations')} />}
      ListFooterComponent={rows.length ? <Text style={[s.small, { padding: 16, textAlign: 'center' }]}>{t('safety')}</Text> : null}
      renderItem={({ item: c }) => {
        const asBuyer = c.buyer_id === userId;
        const unread = asBuyer ? c.buyer_unread : c.store_unread;
        const title = asBuyer ? c.stores?.name : `${names[c.buyer_id] ?? '…'} · ${c.stores?.name}`;
        const preview = c.last_message_preview ?? (c.last_message_kind ? t(KIND_KEY[c.last_message_kind] ?? 'messages') : '');
        return (
          <Pressable onPress={() => router.push(`/chat/${c.id}`)} style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line, alignItems: 'center' }}>
            <Image source={publicUrl('store-assets', c.stores?.logo_path) ?? require('../../assets/icon.png')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.paper }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: unread ? '800' : '600', color: C.ink, fontSize: 15 }} numberOfLines={1}>{title}</Text>
              <Text style={{ color: unread ? C.text : C.muted }} numberOfLines={1}>{preview}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Text style={s.small}>{new Date(c.last_message_at).toLocaleDateString()}</Text>
              {unread > 0 && <Text style={{ backgroundColor: C.brand, color: C.white, fontWeight: '800', fontSize: 12, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' }}>{unread}</Text>}
            </View>
          </Pressable>
        );
      }} />
  );
}
