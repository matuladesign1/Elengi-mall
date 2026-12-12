// Espace vendeur · Messages : conversations des clients avec la boutique, non lus en premier, en direct.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { Avatar, Chips, EmptyState, FadeIn, ListSkeleton, PressScale, SearchBar } from '@/components';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { ago, textMuted, useL, useMyStore } from '@/seller/kit';

const KIND: Record<string, [string, string]> = {
  image: ['📷 Photo', '📷 Photo'], voice: ['🎤 Message vocal', '🎤 Voice message'], audio: ['🎤 Message vocal', '🎤 Voice message'], video: ['🎬 Vidéo', '🎬 Video'],
  product: ['🛍 Produit', '🛍 Product'], quote: ['📄 Devis', '📄 Quote'], call: ['📞 Appel', '📞 Call'], file: ['📎 Fichier', '📎 File'],
};

export default function SellerMessages() {
  const { lang } = useApp();
  const L = useL();
  const insets = useSafeAreaInsets();
  const { store } = useMyStore();
  const [rows, setRows] = useState<any[] | null>(null);
  const [people, setPeople] = useState<Record<string, any>>({});
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    let r = supabase.from('conversations').select('id, buyer_id, last_message_at, last_message_preview, last_message_kind, store_unread, products(title)')
      .eq('store_id', store.id).eq('store_archived', false).order('last_message_at', { ascending: false, nullsFirst: false }).limit(200);
    if (filter === 'unread') r = r.gt('store_unread', 0);
    const { data } = await r;
    setRows(data ?? []);
    const ids = [...new Set((data ?? []).map((c: any) => c.buyer_id))];
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name, avatar_path, city, country_code').in('id', ids);
      setPeople(Object.fromEntries((ps ?? []).map((p: any) => [p.id, p])));
    }
  }, [store?.id, filter]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (!store) return;
    const ch = supabase.channel(`seller-msg-${store.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `store_id=eq.${store.id}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [store?.id, load]);

  const shown = (rows ?? []).filter((c) => !q.trim() || (people[c.buyer_id]?.full_name ?? '').toLowerCase().includes(q.trim().toLowerCase()) || (c.last_message_preview ?? '').toLowerCase().includes(q.trim().toLowerCase()));
  const item = ({ item: c, index }: any) => {
    const b = people[c.buyer_id];
    const unread = Number(c.store_unread) || 0;
    const preview = KIND[c.last_message_kind] && !c.last_message_preview ? L(...KIND[c.last_message_kind]) : (c.last_message_preview || (KIND[c.last_message_kind] ? L(...KIND[c.last_message_kind]) : ''));
    return (
      <FadeIn delay={Math.min(index, 10) * 30}>
        <PressScale onPress={() => router.push(`/chat/${c.id}`)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: unread ? C.mist : C.white, borderBottomWidth: 1, borderBottomColor: C.line }}>
          <Avatar uri={b?.avatar_path ? publicUrl('avatars', b.avatar_path) : undefined} name={b?.full_name} size={50} />
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ flex: 1, fontWeight: unread ? '900' : '700', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{b?.full_name || L('Client', 'Customer')}</Text>
              <Text style={[textMuted, { fontSize: fs(12) }]}>{ago(c.last_message_at, lang)}</Text>
            </View>
            {c.products?.title ? <Text style={{ fontSize: fs(12), color: C.blue }} numberOfLines={1}>{c.products.title}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: unread ? C.ink : C.muted, fontSize: fs(13.5), fontWeight: unread ? '700' : '400' }} numberOfLines={1}>{preview}</Text>
              {unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: fs(11) }}>{unread}</Text></View> : null}
            </View>
          </View>
        </PressScale>
      </FadeIn>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.white, paddingTop: insets.top }}>
      <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink, paddingHorizontal: 16, paddingTop: 8 }}>{L('Messages clients', 'Customer messages')}</Text>
      <SearchBar placeholder={L('Rechercher un client ou un message', 'Search a customer or message')} value={q} onChangeText={setQ} style={{ marginHorizontal: 14, marginTop: 8 }} />
      <Chips value={filter} onChange={setFilter} items={[{ key: 'all', label: L('Toutes', 'All') }, { key: 'unread', label: L('Non lues', 'Unread') }]} />
      {rows === null ? <ListSkeleton n={6} /> : (
        <FlatList data={shown} keyExtractor={(c) => c.id} renderItem={item} contentContainerStyle={{ paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title={L('Aucune conversation', 'No conversations')} text={L('Les questions des acheteurs sur vos produits arrivent ici. Répondez vite : la rapidité de réponse s’affiche sur votre boutique.', 'Buyer questions about your products land here. Reply fast: response speed shows on your store.')} />} />
      )}
    </View>
  );
}
