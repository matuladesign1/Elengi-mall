// Espace vendeur · Clients : acheteurs de la boutique (commandes payées, montant, dernière commande)
// et personnes qui vous ont écrit ; écrire ou appeler en un geste.
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { Avatar, Chips, EmptyState, FadeIn, ListSkeleton, PressScale, SearchBar, toast } from '@/components';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { ago, openChat, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';

const PAID = ['paid', 'preparing', 'shipped', 'delivered', 'completed'];

export default function SellerClients() {
  const { lang } = useApp();
  const L = useL();
  const money = useMoney();
  const { store } = useMyStore();
  const [list, setList] = useState<any[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const [{ data: orders }, { data: convs }] = await Promise.all([
      supabase.from('orders').select('buyer_id, total, currency, status, created_at').eq('store_id', store.id).order('created_at', { ascending: false }).limit(1000),
      supabase.from('conversations').select('id, buyer_id, last_message_at').eq('store_id', store.id).limit(1000),
    ]);
    const m = new Map<string, any>();
    const get = (id: string) => { if (!m.has(id)) m.set(id, { id, orders: 0, spent: {} as Record<string, number>, last: null as string | null, chats: 0 }); return m.get(id); };
    for (const o of orders ?? []) {
      const c = get(o.buyer_id);
      if (PAID.includes(o.status)) { c.orders += 1; c.spent[o.currency] = (c.spent[o.currency] ?? 0) + Number(o.total); }
      if (!c.last || o.created_at > c.last) c.last = o.created_at;
    }
    for (const v of convs ?? []) { const c = get(v.buyer_id); c.chats += 1; if (v.last_message_at && (!c.last || v.last_message_at > c.last)) c.last = v.last_message_at; }
    const ids = [...m.keys()];
    const { data: ps } = ids.length ? await supabase.from('profiles').select('id, full_name, avatar_path, city, country_code').in('id', ids) : { data: [] as any[] };
    for (const p of ps ?? []) Object.assign(m.get(p.id), { profile: p });
    setList([...m.values()].sort((a, b) => (b.orders - a.orders) || String(b.last).localeCompare(String(a.last))));
  }, [store?.id]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (list ?? []).filter((c) => (filter === 'buyers' ? c.orders > 0 : filter === 'repeat' ? c.orders > 1 : filter === 'prospects' ? c.orders === 0 : true))
    .filter((c) => !q.trim() || (c.profile?.full_name ?? '').toLowerCase().includes(q.trim().toLowerCase())), [list, filter, q]);
  const buyers = (list ?? []).filter((c) => c.orders > 0).length;
  const repeat = (list ?? []).filter((c) => c.orders > 1).length;

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      {list ? (
        <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 14, marginTop: 12 }}>
          {[[L('Clients', 'Customers'), list.length], [L('Acheteurs', 'Buyers'), buyers], [L('Fidèles', 'Repeat'), repeat]].map(([k, v]) => (
            <View key={String(k)} style={[{ flex: 1, backgroundColor: C.white, borderRadius: R.md, padding: 12 }, shadow]}>
              <Text style={{ fontSize: fs(22), fontWeight: '900', color: C.ink }}>{v}</Text>
              <Text style={textMuted}>{k}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <SearchBar placeholder={L('Rechercher un client', 'Search a customer')} value={q} onChangeText={setQ} style={{ marginHorizontal: 14, marginTop: 10 }} />
      <Chips value={filter} onChange={setFilter} items={[
        { key: 'all', label: L('Tous', 'All') }, { key: 'buyers', label: L('Acheteurs', 'Buyers') }, { key: 'repeat', label: L('Fidèles', 'Repeat') }, { key: 'prospects', label: L('Prospects', 'Leads') },
      ]} />
      {list === null ? <ListSkeleton n={6} /> : (
        <FlatList data={shown} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListEmptyComponent={<EmptyState icon="people-outline" title={L('Aucun client pour l’instant', 'No customers yet')} text={L('Vos acheteurs et les personnes qui vous écrivent apparaîtront ici.', 'Your buyers and people who message you will appear here.')} />}
          renderItem={({ item: c, index }) => (
            <FadeIn delay={Math.min(index, 10) * 30}>
              <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderRadius: R.lg, padding: 12, marginHorizontal: 14, marginTop: 8 }, shadow]}>
                <Avatar uri={c.profile?.avatar_path ? publicUrl('avatars', c.profile.avatar_path) : undefined} name={c.profile?.full_name} size={46} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{c.profile?.full_name || L('Client', 'Customer')}</Text>
                  <Text style={textMuted} numberOfLines={1}>
                    {c.orders ? L(`${c.orders} commande${c.orders > 1 ? 's' : ''}`, `${c.orders} order${c.orders > 1 ? 's' : ''}`) : L('Prospect', 'Lead')}
                    {Object.entries(c.spent).length ? ` · ${Object.entries(c.spent).map(([cur, v]) => money(v as number, cur, true)).join(' + ')}` : ''}
                    {c.profile?.city ? ` · ${c.profile.city}` : ''}
                  </Text>
                  {c.last ? <Text style={[textMuted, { fontSize: fs(12) }]}>{L('Dernière activité', 'Last activity')} {ago(c.last, lang)}</Text> : null}
                </View>
                <PressScale onPress={async () => { if (!(await openChat(store!.id, c.id))) toast(L('Aucune conversation avec ce client pour l’instant.', 'No chat with this customer yet.'), 'info'); }}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }} label={L('Écrire', 'Message')}>
                  <Ionicons name="chatbubble-ellipses-outline" size={19} color={C.brand} />
                </PressScale>
              </View>
            </FadeIn>
          )} />
      )}
    </View>
  );
}
