// Espace vendeur · Elengi Live Studio : live en cours ou en préparation, lives programmés, historique et statistiques
// (spectateurs, abonnés gagnés, likes, commentaires, cadeaux, gains, commandes, conversion). Tout vient de live_studio.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, useApp } from '@/lib/app';
import { EmptyState, ListSkeleton, PressScale } from '@/components';
import { Button } from '@/ui';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { LiveBadge } from '@/feed-card';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

const ST: Record<string, [string, string]> = {
  draft: ['En préparation', 'Draft'], scheduled: ['Programmé', 'Scheduled'], live: ['En direct', 'Live'], paused: ['En pause', 'Paused'],
  ended: ['Terminé', 'Ended'], cancelled: ['Annulé', 'Cancelled'], banned: ['Arrêté par la modération', 'Stopped by moderation'],
};

export default function SellerLiveStudio() {
  const L = useL();
  const money = useMoney();
  const { lang } = useApp();
  const { store, loading: storeLoading } = useMyStore();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    if (!store) return;
    const { data, error } = await supabase.rpc('live_studio', { p_store: store.id });
    setErr(error?.message ?? null); setD(data ?? null);
  }, [store?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const tt = d?.totals ?? {};
  const cur = d?.current;
  const kpi: [string, string][] = [
    [L('Lives', 'Lives'), String(tt.lives ?? 0)], [L('Spectateurs', 'Viewers'), String(tt.viewers ?? 0)], [L('Abonnés gagnés', 'New followers'), String(tt.followers ?? 0)],
    [L('Likes', 'Likes'), String(tt.likes ?? 0)], [L('Commentaires', 'Comments'), String(tt.comments ?? 0)], [L('Cadeaux', 'Gifts'), String(tt.gifts ?? 0)],
    [L('Gains nets', 'Net earnings'), money(tt.revenue_usd, 'USD')], [L('Commandes', 'Orders'), String(tt.orders ?? 0)],
    [L('Conversion', 'Conversion'), tt.conversion_pct != null ? `${tt.conversion_pct} %` : '—'],
  ];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}>
      {err ? <Text style={{ color: C.danger, margin: 14 }}>{err}</Text> : null}
      {!d && !err && !storeLoading && !store ? <Text style={{ color: C.muted, margin: 14 }}>{L('Aucune boutique n’est liée à ce compte.', 'No store is linked to this account.')}</Text> : null}
      {!d && !err && (storeLoading || store) ? <ListSkeleton n={4} /> : null}
      {d ? (
        <>
          {d.ban ? (
            <Panel style={{ backgroundColor: '#FDE3E6' }}>
              <Text style={{ color: C.danger, fontWeight: '800' }}>{L('Elengi Live est suspendu pour votre boutique', 'Elengi Live is suspended for your store')}</Text>
              <Text style={textMuted}>{d.ban.reason}{d.ban.until ? ` · ${L('jusqu’au', 'until')} ${dateLabel(d.ban.until, lang, true)}` : ''}</Text>
            </Panel>
          ) : null}
          {d.enabled === false ? <Panel><Text style={textMuted}>{L('Elengi Live est momentanément fermé par l’équipe Elengi Mall.', 'Elengi Live is temporarily closed by the Elengi Mall team.')}</Text></Panel> : null}
          {cur ? (
            <Panel title={['live', 'paused'].includes(cur.status) ? L('Live en cours', 'Live now') : L('Live en préparation', 'Live in preparation')}>
              <PressScale onPress={() => router.push(`/seller/live/${cur.id}`)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Image source={publicUrl('live-media', cur.cover_path) ?? publicUrl('product-media', cur.products?.[0]?.image)} style={{ width: 64, height: 86, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
                <View style={{ flex: 1, gap: 4 }}>
                  {['live', 'paused'].includes(cur.status) ? <LiveBadge viewers={cur.viewers_now} /> : <Text style={{ color: C.wait, fontWeight: '800', fontSize: fs(12.5) }}>{L(...ST[cur.status])}{cur.scheduled_at ? ` · ${dateLabel(cur.scheduled_at, lang, true)}` : ''}</Text>}
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={2}>{cur.title}</Text>
                  <Text style={textMuted}>{L(`${cur.product_count} produit(s)`, `${cur.product_count} product(s)`)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </PressScale>
              <Button title={['live', 'paused'].includes(cur.status) ? L('Reprendre le studio', 'Back to the studio') : L('Ouvrir le studio', 'Open the studio')} icon="radio-outline" onPress={() => router.push(`/seller/live/${cur.id}`)} />
            </Panel>
          ) : null}
          <Panel>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16.5) }}>{L('Présentez vos produits en direct', 'Show your products live')}</Text>
            <Text style={textMuted}>{L('Depuis ce téléphone, une tablette, un ordinateur (navigateur) ou un appareil photo professionnel relié à un ordinateur (OBS, RTMP, WHIP). Les clients achètent sans quitter le live et peuvent vous envoyer des cadeaux.', 'From this phone, a tablet, a computer (browser) or a professional camera connected to a computer (OBS, RTMP, WHIP). Customers buy without leaving the live and can send you gifts.')}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title={L('Préparer un live', 'Prepare a live')} icon="add-circle-outline" onPress={() => router.push('/seller/live/new')} style={{ flex: 1 }} />
              <Button kind="ghost" title={L('Mes revenus', 'My earnings')} onPress={() => router.push('/seller/live/revenus')} style={{ flex: 1 }} />
            </View>
          </Panel>
          <Panel title={L('Statistiques', 'Statistics')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {kpi.map(([k, v]) => (
                <View key={k} style={{ width: '31.5%', backgroundColor: C.paper, borderRadius: R.sm, padding: 10, gap: 2 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{v}</Text>
                  <Text style={{ color: C.muted, fontSize: fs(11.5) }} numberOfLines={1}>{k}</Text>
                </View>
              ))}
            </View>
          </Panel>
          {(d.upcoming ?? []).filter((u: any) => u.id !== cur?.id).length ? (
            <Panel title={L('Programmés', 'Scheduled')}>
              {d.upcoming.filter((u: any) => u.id !== cur?.id).map((u: any) => (
                <PressScale key={u.id} onPress={() => router.push(`/seller/live/${u.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="calendar-outline" size={20} color={C.brand} />
                  <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{u.title}</Text><Text style={textMuted}>{dateLabel(u.scheduled_at, lang, true)}</Text></View>
                  <Ionicons name="chevron-forward" size={16} color={C.muted} />
                </PressScale>
              ))}
            </Panel>
          ) : null}
          <Panel title={L('Historique', 'History')}>
            {(d.history ?? []).length ? d.history.map((h: any) => (
              <PressScale key={h.id} onPress={() => router.push(`/seller/live/${h.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{h.title}</Text>
                  <Text style={textMuted}>{L(...(ST[h.status] ?? ST.ended))} · {dateLabel(h.started_at ?? h.ended_at, lang, true)} · {h.unique_viewers} {L('spectateurs', 'viewers')} · {money(h.gifts_net_usd, 'USD')} · {h.orders} {L('commandes', 'orders')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.muted} />
              </PressScale>
            )) : <EmptyState icon="radio-outline" title={L('Aucun live pour l’instant', 'No live yet')} />}
          </Panel>
        </>
      ) : null}
    </ScrollView>
  );
}
