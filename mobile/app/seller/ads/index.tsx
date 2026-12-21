// Espace vendeur · Centre publicitaire : crédit, bilan de la période, produits à booster, publicités et recharges.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Chips, EmptyState, FadeIn, ListSkeleton, PressScale } from '@/components';
import { ActionSheet } from '@/shop';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { Delta, Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { AdRow, BoostButton, DayChart, PayNotice, PaySheet, dayLabel, isLive, useAdPay, useCount } from '@/seller/boost';

const TOPUP: Record<string, [string, string, string]> = { open: ['À payer', 'To pay', C.wait], paid: ['Payée', 'Paid', C.good] };

export default function AdCenter() {
  const L = useL();
  const money = useMoney();
  const count = useCount();
  const { lang } = useApp();
  const { store, loading } = useMyStore();
  const [days, setDays] = useState(28);
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [metric, setMetric] = useState('clicks');
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [topup, setTopup] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const { data, error } = await supabase.rpc('boost_center', { p_store: store.id, p_days: days });
    if (error) { setErr(error.code === 'PGRST202' ? L('Elengi Ads arrive bientôt sur votre compte.', 'Elengi Ads is coming soon to your account.') : error.message); return; }
    setErr(null); setD(data);
  }, [store?.id, days, L]);
  useFocusEffect(useCallback(() => { load(); const id = setInterval(load, 45_000); return () => clearInterval(id); }, [load]));
  useEffect(() => { load(); }, [load]);
  const pay = useAdPay(store?.id, load);

  if (!loading && !store) return <EmptyState icon="storefront-outline" title={L('Ouvrez votre boutique', 'Open your store')} action={L('Devenir vendeur', 'Become a seller')} onAction={() => router.replace('/seller/apply')} />;
  if (err && !d) return <EmptyState icon="megaphone-outline" title={err} action={L('Réessayer', 'Try again')} onAction={load} />;
  if (!d) return <ListSkeleton n={6} />;

  const t = d.totals ?? {};
  const all: any[] = d.campaigns ?? [];
  const list = all.filter((c) => (filter === 'all' ? true : filter === 'live' ? isLive(c.status) : filter === 'todo' ? ['draft', 'rejected'].includes(c.status) : c.status === 'ended'));
  const liveN = all.filter((c) => isLive(c.status)).length, todoN = all.filter((c) => ['draft', 'rejected'].includes(c.status)).length;
  const sugg: any[] = d.suggestions ?? [];
  const ratio = Number(t.impressions) > 0 ? (Number(t.clicks) / Number(t.impressions)) * 100 : 0;
  const reason = (p: any) => (Number(p.views) > 0 ? L(`${p.views} visite${p.views > 1 ? 's' : ''} en 28 jours`, `${p.views} visit${p.views > 1 ? 's' : ''} in 28 days`) : Number(p.sold_count) > 0 ? L(`${p.sold_count} vendus`, `${p.sold_count} sold`) : L('Pas encore découvert', 'Not discovered yet'));
  const metrics = [
    { k: 'reach', label: L('Personnes atteintes', 'People reached'), v: count(t.reach) },
    { k: 'clicks', label: L('Visites', 'Visits'), v: count(t.clicks), cur: t.clicks, prev: t.clicks_prev },
    { k: 'messages', label: L('Messages', 'Messages'), v: count(t.messages) },
    { k: 'orders', label: L('Commandes', 'Orders'), v: count(t.orders), sub: Number(t.revenue) > 0 ? money(t.revenue) : undefined },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} colors={[C.brand]} />}>
      <FadeIn style={[{ marginHorizontal: 14, marginTop: 12, borderRadius: R.xl, overflow: 'hidden' }, shadow]}>
        <LinearGradient colors={['#A10230', '#D5053F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 18, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: fs(13), fontWeight: '700' }}>{L('Crédit disponible', 'Available credit')}</Text>
              <Text style={{ color: C.white, fontSize: fs(32), fontWeight: '900' }}>{money(d.available, d.currency)}</Text>
              {Number(d.reserved) > 0 ? <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: fs(12.5) }}>{L(`${money(d.reserved)} réservés pour vos publicités en cours`, `${money(d.reserved)} reserved for your running ads`)}</Text> : null}
            </View>
            {d.is_owner ? (
              <PressScale onPress={() => setTopup(true)} style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 9 }}>
                <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13.5) }}>{L('Recharger', 'Top up')}</Text>
              </PressScale>
            ) : null}
          </View>
          <PressScale onPress={() => setMenu(true)} haptic disabled={!d.can_manage} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.white, borderRadius: 14, paddingVertical: 13 }}>
            <Ionicons name="add-circle" size={20} color={C.brand} />
            <Text style={{ color: C.brand, fontWeight: '900', fontSize: fs(15.5) }}>{L('Créer une publicité', 'Create an ad')}</Text>
          </PressScale>
        </LinearGradient>
      </FadeIn>
      {!d.verified ? <Panel><Text style={{ color: C.wait, fontWeight: '700' }}>{L('Votre boutique doit être vérifiée pour faire de la publicité.', 'Your store must be verified to advertise.')}</Text></Panel> : null}
      {pay.state ? <View style={{ marginHorizontal: 14, marginTop: 12 }}><PayNotice pay={pay} /></View> : null}
      {!pay.state && d.open_topup ? (
        <Panel>
          <Text style={{ fontWeight: '800', color: C.ink }}>{L(`Recharge ${d.open_topup.number} en attente`, `Top-up ${d.open_topup.number} pending`)} · {money(d.open_topup.amount, d.open_topup.currency)}</Text>
          <Text style={textMuted}>{L('Le crédit est ajouté dès que le paiement est reçu.', 'Credit is added as soon as the payment is received.')}</Text>
          <PressScale onPress={() => Linking.openURL(`${WEB_URL}/vendeur/publicite/recharge/${d.open_topup.id}`)}><Text style={{ color: C.brand, fontWeight: '800' }}>{L('Voir la facture', 'See the invoice')}</Text></PressScale>
        </Panel>
      ) : null}

      <View style={{ marginTop: 6 }}><Chips value={String(days)} onChange={(k) => setDays(Number(k))} items={[7, 28, 90].map((n) => ({ key: String(n), label: L(`${n} jours`, `${n} days`) }))} /></View>
      <Panel title={L('Résultats', 'Results')} style={{ marginTop: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
          {metrics.map((m) => (
            <View key={m.k} style={{ width: '50%', gap: 1 }}>
              <Text style={{ fontSize: fs(22), fontWeight: '900', color: C.ink }}>{m.v}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={textMuted}>{m.label}</Text>{m.prev != null && Number(m.prev) > 0 ? <Delta cur={Number(m.cur)} prev={Number(m.prev)} /> : null}</View>
              {m.sub ? <Text style={{ fontSize: fs(12.5), color: C.good, fontWeight: '700' }}>{m.sub}</Text> : null}
            </View>
          ))}
        </View>
        <Text style={textMuted}>{L(`${money(t.spend)} dépensés`, `${money(t.spend)} spent`)}{Number(t.clicks) > 0 ? L(` · ${money(Number(t.spend) / Number(t.clicks))} par visite`, ` · ${money(Number(t.spend) / Number(t.clicks))} per visit`) : ''}{ratio > 0 ? L(` · ${ratio.toFixed(1).replace('.', ',')} % de ceux qui voient l’annonce l’ouvrent`, ` · ${ratio.toFixed(1)}% of people who see the ad open it`) : ''}</Text>
        {Number(t.impressions) > 0 ? (
          <>
            <Chips value={metric} onChange={setMetric} items={[{ key: 'clicks', label: L('Visites', 'Visits') }, { key: 'impressions', label: L('Affichages', 'Views') }, { key: 'spend', label: L('Dépense', 'Spend') }]} style={{ marginHorizontal: -12 }} />
            <DayChart days={d.daily ?? []} metric={metric} format={(v) => (metric === 'spend' ? money(v) : `${count(v)} ${metric === 'clicks' ? L(v > 1 ? 'visites' : 'visite', v > 1 ? 'visits' : 'visit') : L(v > 1 ? 'affichages' : 'affichage', v > 1 ? 'views' : 'view')}`)} />
          </>
        ) : <Text style={textMuted}>{L('Les résultats apparaissent ici dès votre première publicité.', 'Results show up here after your first ad.')}</Text>}
      </Panel>

      {sugg.length > 0 && d.can_manage && d.verified ? (
        <Panel title={L('Produits à booster', 'Products to boost')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {sugg.map((p) => (
              <View key={p.id} style={{ width: 144, gap: 6 }}>
                <PressScale onPress={() => router.push(`/product/${p.id}`)} label={p.title}>
                  <Image source={p.image ? publicUrl('product-media', p.image) : undefined} style={{ width: 144, height: 144, borderRadius: 12, backgroundColor: C.paper }} contentFit="cover" transition={150} />
                </PressScale>
                <Text style={{ color: C.ink, fontSize: fs(13), lineHeight: lh(17), minHeight: lh(17) * 2 }} numberOfLines={2}>{p.title}</Text>
                <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{reason(p)}</Text>
                <BoostButton small onPress={() => router.push(`/seller/boost?product=${p.id}`)} />
              </View>
            ))}
          </ScrollView>
        </Panel>
      ) : null}

      <Panel title={L('Vos publicités', 'Your ads')}>
        <Chips value={filter} onChange={setFilter} items={[{ key: 'all', label: L('Toutes', 'All') }, { key: 'live', label: `${L('En cours', 'Running')}${liveN ? ` · ${liveN}` : ''}` }, ...(todoN ? [{ key: 'todo', label: `${L('À compléter', 'To finish')} · ${todoN}` }] : []), { key: 'ended', label: L('Terminées', 'Ended') }]} style={{ marginHorizontal: -12 }} />
        {list.length === 0 ? <Text style={textMuted}>{all.length ? L('Aucune publicité dans cette liste.', 'No ads in this list.') : L('Vous n’avez pas encore fait de publicité. Commencez par votre produit le plus visité.', 'You have not advertised yet. Start with your most visited product.')}</Text>
          : <View>{list.map((c, i) => <AdRow key={c.id} c={c} last={i === list.length - 1} />)}</View>}
      </Panel>

      {(d.topups ?? []).length ? (
        <Panel title={L('Recharges', 'Top-ups')}>
          {d.topups.map((x: any, i: number) => (
            <PressScale key={x.id} onPress={() => Linking.openURL(`${WEB_URL}/vendeur/publicite/recharge/${x.id}`)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }}>{x.number}</Text><Text style={textMuted}>{dayLabel(x.paid_at ?? x.created_at, lang, true)}</Text></View>
              <View style={{ alignItems: 'flex-end' }}><Text style={{ fontWeight: '800', color: C.ink }}>{money(x.amount, x.currency)}</Text><Text style={{ fontSize: fs(12), fontWeight: '700', color: TOPUP[x.status]?.[2] ?? C.muted }}>{TOPUP[x.status] ? L(TOPUP[x.status][0], TOPUP[x.status][1]) : x.status}</Text></View>
            </PressScale>
          ))}
        </Panel>
      ) : null}

      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={L('Créer une publicité', 'Create an ad')} actions={[
        { label: L('Booster un produit', 'Boost a product'), icon: 'cube-outline', onPress: () => router.push('/seller/boost') },
        { label: L('Booster ma boutique', 'Boost my store'), icon: 'storefront-outline', onPress: () => router.push('/seller/boost?store=1') },
        { label: L('Bannière ou campagne détaillée (sur navigateur)', 'Banner or detailed campaign (in browser)'), icon: 'desktop-outline', onPress: () => Linking.openURL(`${WEB_URL}/vendeur/publicite?avance=1`) },
      ]} />
      <PaySheet visible={topup} onClose={() => setTopup(false)} amount={0} min={Number(d.min_topup) || 1} onPay={(x) => pay.pay(x)} />
    </ScrollView>
  );
}
