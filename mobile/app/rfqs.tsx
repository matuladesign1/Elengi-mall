// Mes demandes de devis : chaque demande, le fournisseur qui l'a reçue et son état ; ouverture de la discussion
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, unitLabel, useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, PrimaryButton, sx } from '@/components';
import { RfqSheet } from '@/rfq';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

const TONE: Record<string, string> = { open: C.wait, quoted: C.good, closed: C.muted, cancelled: C.muted };

export default function Rfqs() {
  const { t, lang, userId } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [form, setForm] = useState(false);
  const load = useCallback(() => {
    supabase.from('rfqs').select('id, number, title, quantity, unit, destination, status, created_at, conversation_id, products(title), stores(id, name, logo_path)')
      .eq('buyer_id', userId).order('created_at', { ascending: false }).limit(100).then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!userId) return <SignedOut icon="document-text-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={rows ?? []} keyExtractor={(r) => r.id} contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 100 }}
        ListEmptyComponent={rows === null ? <ListSkeleton n={3} /> : <EmptyState icon="document-text-outline" title={t('no_rfqs')} text={t('no_rfqs_sub')} />}
        renderItem={({ item: r }) => (
          <Pressable onPress={() => r.conversation_id && router.push(`/chat/${r.conversation_id}`)} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={2}>{r.title || r.products?.title || r.number}</Text>
              <Text style={{ fontWeight: '800', fontSize: fs(12.5), color: TONE[r.status] ?? C.muted }}>{t(`rfq_${r.status}`)}</Text>
            </View>
            <Text style={{ color: C.text }}>{r.quantity} {r.unit ? unitLabel(r.unit, lang, r.quantity) : ''} · {r.destination}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Image source={publicUrl('store-assets', r.stores?.logo_path) ?? require('../assets/icon.png')} style={{ width: 22, height: 22, borderRadius: 4 }} contentFit="contain" />
              <Text style={[sx.small, { flex: 1 }]} numberOfLines={1}>{r.stores?.name} · {r.number} · {dateLabel(r.created_at, lang)}</Text>
            </View>
          </Pressable>
        )} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
        <PrimaryButton title={t('rfq_multi_short')} icon="add" onPress={() => setForm(true)} />
      </View>
      <RfqSheet visible={form} onClose={() => { setForm(false); load(); }} />
    </View>
  );
}
