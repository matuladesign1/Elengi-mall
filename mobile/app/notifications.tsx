// Notifications : suivi des commandes à part, le reste ensuite ; tout marquer comme lu ; ouverture de l'élément concerné
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { chatTime, useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, TopTabs, sx } from '@/components';
import { C, fs } from '@/theme';
import { Text } from '@/text';

const group = (k: string) => (/^(order|shipment|dispute|refund)/.test(k) ? 'orders' : /^(quote|rfq)/.test(k) ? 'quotes' : /^review/.test(k) ? 'reviews' : /^support/.test(k) ? 'support' : /^payment/.test(k) ? 'orders' : /^search/.test(k) ? 'search' : /^security/.test(k) ? 'security' : /^(seller_application|referral)/.test(k) ? 'seller' : 'other');
const ICON: Record<string, any> = { orders: 'receipt-outline', quotes: 'document-text-outline', reviews: 'star-outline', support: 'headset-outline', search: 'search-outline', security: 'shield-checkmark-outline', seller: 'storefront-outline', other: 'notifications-outline' };

export default function Notifications() {
  const params = useLocalSearchParams<{ group?: string }>();
  const { t, lang, userId, refreshCounts } = useApp();
  const [tab, setTab] = useState(params.group === 'orders' ? 'orders' : 'all');
  const [rows, setRows] = useState<any[] | null>(null);
  const load = useCallback(() => {
    supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(150).then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const list = (rows ?? []).filter((n) => tab === 'all' || (tab === 'orders' ? group(n.kind) === 'orders' : group(n.kind) !== 'orders'));
  async function readAll() {
    const ids = list.filter((n) => !n.read_at).map((n) => n.id);
    if (!ids.length) return;
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
    load(); refreshCounts();
  }
  async function open(n: any) {
    if (!n.read_at) { supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id).then(() => refreshCounts()); }
    const d = n.data ?? {};
    if (d.order_id) router.push(`/order/${d.order_id}`);
    else if (d.conversation_id) router.push(`/chat/${d.conversation_id}`);
    else if (d.ticket_id) router.push(`/support/${d.ticket_id}`);
    else if (d.campaign_id) router.push(`/seller/ads/${d.campaign_id}`);
    else if (/^ad_/.test(n.kind)) router.push('/seller/ads');
    else if (d.product_id) router.push(`/product/${d.product_id}`);
    else if (n.kind === 'seller_application') router.push(d.status === 'approved' ? '/seller' : '/seller/apply');
    else if (n.kind === 'referral') router.push('/referral');
    else if (typeof d.url === 'string' && d.url.startsWith('/')) router.push(d.url as any);
    else load();
  }
  if (!userId) return <SignedOut icon="notifications-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerRight: () => <Pressable onPress={readAll} hitSlop={8}><Text style={{ color: C.ink, fontWeight: '700' }}>{t('read_all')}</Text></Pressable> }} />
      <View style={{ backgroundColor: C.white }}>
        <TopTabs items={[{ key: 'all', label: t('all') }, { key: 'orders', label: t('orders_updates') }, { key: 'other', label: t('other_updates') }]} value={tab} onChange={setTab} size={15} />
      </View>
      <FlatList data={list} keyExtractor={(n) => n.id} contentContainerStyle={{ paddingVertical: 8 }}
        ListEmptyComponent={rows === null ? <ListSkeleton /> : <EmptyState icon="notifications-outline" title={t('no_notifications')} />}
        renderItem={({ item: n }) => (
          <Pressable onPress={() => open(n)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: pressed ? C.paper : n.read_at ? C.white : C.mist, borderBottomWidth: 1, borderBottomColor: C.line }]}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={ICON[group(n.kind)]} size={21} color={C.brand} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ flex: 1, fontWeight: n.read_at ? '600' : '800', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{n.title}</Text>
                <Text style={sx.small}>{chatTime(n.created_at, lang, t('yesterday'))}</Text>
              </View>
              {n.body ? <Text style={{ color: C.text, fontSize: fs(14) }} numberOfLines={2}>{n.body}</Text> : null}
            </View>
            {!n.read_at && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.brand, marginTop: 6 }} />}
          </Pressable>
        )} />
    </View>
  );
}
