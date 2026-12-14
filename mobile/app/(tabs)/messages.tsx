// Messages : raccourcis (commandes, notifications, assistance), recherche, filtres (non lus, commandé, étiquettes, archives)
// et conversations avec l'interlocuteur, le produit discuté et les réponses de l'assistant IA signalées.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { chatTime, useApp } from '@/lib/app';
import { useDebounced } from '@/lib/hooks';
import { Avatar, Badge, Chips, EmptyState, ListSkeleton, PressScale, PrimaryButton, sx } from '@/components';
import { ActionSheet, Sheet } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const KIND_KEY: Record<string, string> = { voice: 'voice', image: 'photo', document: 'photo', product: 'chat', call: 'call_voice', rfq: 'rfq', quote: 'quote', payment_link: 'pl_order' };

export default function Messages() {
  const { t, lang, userId, counts, refreshCounts } = useApp();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<any[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [label, setLabel] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const query = useDebounced(q, 350);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState<any>(null);
  const [labelFor, setLabelFor] = useState<any>(null);
  const [newLabel, setNewLabel] = useState('');
  const [pickLabel, setPickLabel] = useState(false);
  const timer = useRef<any>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.rpc('my_conversations', { p_filter: filter, p_label: label, p_query: query || null, p_limit: 100 });
    setRows(Array.isArray(data) ? data : []);
    const { data: l } = await supabase.from('conversation_tags').select('label').eq('user_id', userId);
    setLabels(([...new Set((l ?? []).map((x: any) => String(x.label)))] as string[]).sort());
  }, [userId, filter, label, query]);
  useEffect(() => { setRows(null); load(); }, [load]);
  useFocusEffect(useCallback(() => { setStatusBarStyle('dark'); load(); refreshCounts(); }, [load]));
  useEffect(() => {
    if (!userId) return;
    const ch = supabase.channel('conversations-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);

  if (!userId) {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
        <Text style={[sx.h1, { padding: 16 }]}>{t('messages')}</Text>
        <EmptyState icon="chatbubbles-outline" title={t('guest_title')} text={t('guest_sub')} action={t('sign_in')} onAction={() => router.push('/login')} />
      </View>
    );
  }

  async function archive(c: any, value: boolean) {
    const col = c.role === 'buyer' ? 'buyer_archived' : 'store_archived';
    const { error } = await supabase.from('conversations').update({ [col]: value }).eq('id', c.id);
    if (error) Alert.alert('Elengi Mall', error.message); else load();
  }
  async function markRead(c: any) { await supabase.rpc('mark_conversation_read', { p_conv: c.id }); load(); refreshCounts(); }
  async function addLabel(c: any, name: string) {
    const v = name.trim(); if (!v) return;
    const { error } = await supabase.from('conversation_tags').insert({ user_id: userId, conversation_id: c.id, label: v.slice(0, 30) });
    if (error && error.code !== '23505') Alert.alert('Elengi Mall', error.message);
    setLabelFor(null); setNewLabel(''); load();
  }
  async function removeLabel(c: any, name: string) {
    await supabase.from('conversation_tags').delete().eq('user_id', userId).eq('conversation_id', c.id).eq('label', name); load();
  }

  const shortcuts: [string, string, number, () => void, string][] = [
    ['receipt-outline', 'orders_updates', counts.orders, () => router.push({ pathname: '/notifications', params: { group: 'orders' } }), '#FFF0E6'],
    ['notifications-outline', 'notifications', counts.notifications, () => router.push('/notifications'), '#EEF3FF'],
    ['headset-outline', 'support', counts.support, () => router.push('/support'), '#E9F7EF'],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ backgroundColor: C.white, paddingTop: insets.top + 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 }}>
          <Text style={[sx.h1, { flex: 1 }]}>{t('messages')}</Text>
          <Pressable onPress={() => router.push('/settings/notifications')} hitSlop={8} accessibilityLabel={t('notification_settings')}>
            <Ionicons name="settings-outline" size={23} color={C.ink} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 10 }}>
          {shortcuts.map(([icon, key, n, fn, bg]) => (
            <PressScale key={key} onPress={fn} haptic style={{ flex: 1, alignItems: 'center', gap: 6 }} label={t(key)}>
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={icon as any} size={24} color={C.ink} />
                <Badge n={n} style={{ top: -3, right: -5 }} />
              </View>
              <Text style={{ fontSize: fs(12.5), color: C.text, fontWeight: '600' }} numberOfLines={1}>{t(key)}</Text>
            </PressScale>
          ))}
        </View>
        <View style={{ marginHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.paper, borderRadius: R.pill, paddingHorizontal: 14, height: 40 }}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('search_messages')} placeholderTextColor={C.muted} style={{ flex: 1, fontSize: fs(15), color: C.ink, paddingVertical: 0 }} returnKeyType="search" />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={8}><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
        </View>
        <Chips value={filter} onChange={(k) => { if (k === 'label') setPickLabel(true); else { setLabel(null); setFilter(k); } }} items={[
          { key: 'all', label: t('all') }, { key: 'unread', label: t('unread') }, { key: 'ordered', label: t('ordered') },
          { key: 'label', label: label ? `# ${label}` : t('my_labels'), icon: 'pricetag-outline' }, { key: 'archived', label: t('archived'), icon: 'archive-outline' },
        ]} />
      </View>
      <FlatList data={rows ?? []} keyExtractor={(c) => c.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}
        ListEmptyComponent={rows === null ? <ListSkeleton /> : (
          <EmptyState icon="chatbubbles-outline" title={query ? t('no_results') : t('no_conversations')} text={query ? undefined : t('no_conversations_sub')}
            action={query ? undefined : t('explore_products')} onAction={() => router.push('/')} />
        )}
        ListFooterComponent={rows?.length ? <Text style={[sx.small, { padding: 16, textAlign: 'center' }]}>{t('safety')}</Text> : null}
        renderItem={({ item: c }) => {
          const preview = c.preview ?? (c.kind ? t(KIND_KEY[c.kind] ?? 'messages') : '');
          return (
            <Pressable onPress={() => router.push(`/chat/${c.id}`)} onLongPress={() => setMenu(c)} delayLongPress={300}
              style={({ pressed }) => [{ flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: pressed ? C.paper : C.white, alignItems: 'center' }]}>
              <Avatar uri={publicUrl(c.avatar_bucket ?? 'store-assets', c.avatar)} name={c.title} size={52} verified={c.role === 'buyer' && c.verified} />
              <View style={{ flex: 1, gap: 3, borderBottomWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontWeight: c.unread ? '800' : '700', color: C.ink, fontSize: fs(15.5), flexShrink: 1 }} numberOfLines={1}>{c.title}</Text>
                  {c.role === 'seller' && <Text style={{ fontSize: fs(10.5), color: C.blue, backgroundColor: C.blueBg, borderRadius: 4, paddingHorizontal: 5, overflow: 'hidden' }}>{t('client')}</Text>}
                  <Text style={[sx.small, { marginLeft: 'auto' }]}>{chatTime(c.last_message_at, lang, t('yesterday'))}</Text>
                </View>
                {c.subtitle ? <Text style={sx.small} numberOfLines={1}>{c.subtitle}</Text> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {c.last_ai && <Ionicons name="sparkles" size={13} color={C.ai} />}
                  <Text style={{ flex: 1, color: c.unread ? C.text : C.muted, fontSize: fs(14), fontWeight: c.unread ? '600' : '400' }} numberOfLines={1}>{preview}</Text>
                  {c.unread > 0 && <Text style={{ backgroundColor: C.brand, color: C.white, fontWeight: '800', fontSize: fs(11.5), borderRadius: 999, minWidth: 20, textAlign: 'center', paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' }}>{c.unread > 99 ? '99+' : c.unread}</Text>}
                </View>
                {(c.labels ?? []).length > 0 && (
                  <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
                    {c.labels.map((l: string) => <Text key={l} style={{ fontSize: fs(11), color: C.deep, backgroundColor: C.blush, borderRadius: 4, paddingHorizontal: 5, overflow: 'hidden' }}># {l}</Text>)}
                  </View>
                )}
              </View>
              {c.product?.image && <Image source={publicUrl('product-media', c.product.image)} style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: C.paper }} contentFit="cover" />}
            </Pressable>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: C.line, marginLeft: 78 }} />} />

      <ActionSheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.title ?? ''} actions={menu ? [
        ...(menu.unread > 0 ? [{ label: t('mark_read'), icon: 'checkmark-done-outline', onPress: () => markRead(menu) }] : []),
        { label: t('add_label'), icon: 'pricetag-outline', onPress: () => setLabelFor(menu) },
        ...(menu.labels ?? []).map((l: string) => ({ label: t('remove_label', l), icon: 'close-circle-outline', onPress: () => removeLabel(menu, l) })),
        menu.archived ? { label: t('unarchive'), icon: 'arrow-undo-outline', onPress: () => archive(menu, false) } : { label: t('archive'), icon: 'archive-outline', onPress: () => archive(menu, true) },
      ] : []} />

      <Sheet visible={!!labelFor} onClose={() => setLabelFor(null)} title={t('add_label')}
        footer={<PrimaryButton title={t('save')} disabled={!newLabel.trim()} onPress={() => addLabel(labelFor, newLabel)} />}>
        {labels.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {labels.map((l) => (
              <Pressable key={l} onPress={() => addLabel(labelFor, l)} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 7 }}>
                <Text style={{ color: C.text, fontWeight: '600' }}># {l}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <TextInput value={newLabel} onChangeText={setNewLabel} maxLength={30} placeholder={t('label_ph')} placeholderTextColor={C.muted} style={sx.input} />
      </Sheet>

      <Sheet visible={pickLabel} onClose={() => setPickLabel(false)} title={t('my_labels')}>
        {labels.length === 0 ? <Text style={sx.small}>{t('no_labels')}</Text> : labels.map((l) => (
          <Pressable key={l} onPress={() => { setLabel(l); setFilter('label'); setPickLabel(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
            <Ionicons name="pricetag-outline" size={20} color={C.deep} />
            <Text style={{ fontSize: fs(16), color: C.ink, flex: 1 }}>{l}</Text>
            {label === l && <Ionicons name="checkmark" size={20} color={C.brand} />}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}
