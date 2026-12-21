// Espace vendeur · Une publicité : résultats en direct, jour par jour, où et à qui elle a été montrée, et ses commandes
// (ajouter du budget, pause, arrêt, booster à nouveau).
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { Chips, EmptyState, FadeIn, ListSkeleton, PressScale, Stepper, toast } from '@/components';
import { Sheet } from '@/shop';
import { Button } from '@/ui';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { BoostButton, BudgetSlider, DELIVERY, DayChart, DeliveryPill, PayNotice, PaySheet, SplitBars, audienceText, dayLabel, endText, goalOf, isLive, mainResult, useAdPay, useCount } from '@/seller/boost';

export default function AdDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const L = useL();
  const money = useMoney();
  const count = useCount();
  const { lang, countries } = useApp();
  const { store } = useMyStore();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [metric, setMetric] = useState('clicks');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [add, setAdd] = useState(3);
  const [daily, setDaily] = useState(2);
  const [need, setNeed] = useState(0);
  const [paySheet, setPaySheet] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ad_campaign_stats', { p_id: id });
    if (error || !data) { setErr(error?.message ?? L('Publicité introuvable.', 'Ad not found.')); return; }
    setErr(null); setD(data);
  }, [id, L]);
  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]));
  const pay = useAdPay(store?.id, () => { extend(); });

  if (err && !d) return <EmptyState icon="megaphone-outline" title={err} action={L('Centre publicitaire', 'Ad center')} onAction={() => router.replace('/seller/ads')} />;
  if (!d) return <ListSkeleton n={6} />;
  const c = d.row ?? { ...d.campaign, title: d.product_title ?? d.campaign?.title, orders: 0, messages: 0, reach: 0 };
  const r = mainResult(c, L);
  const state = c.status === 'active' ? c.delivery : c.status;
  const help = DELIVERY[state];
  const cfg = d.cfg ?? {};
  const ctr = Number(c.impressions) > 0 ? (Number(c.clicks) / Number(c.impressions)) * 100 : null;
  const img = c.image ? publicUrl('product-media', c.image) : c.banner ? publicUrl('store-assets', c.banner) : c.store_logo ? publicUrl('store-assets', c.store_logo) : undefined;
  const perClick = ['cpc', 'cpm'].includes(c.billing);

  async function act(action: 'pause' | 'resume' | 'end') {
    setBusy(action);
    const { error } = await supabase.rpc('ads_campaign_set', { p_id: id, p_action: action });
    setBusy(null);
    if (error) { toast(error.message, 'error'); return; }
    toast(action === 'pause' ? L('En pause. Rien n’est dépensé.', 'Paused. Nothing is spent.') : action === 'resume' ? L('La diffusion reprend.', 'The ad is running again.') : L('Arrêtée. Le reste du budget revient à votre crédit.', 'Stopped. The rest of the budget returns to your credit.'));
    load();
  }
  const stop = () => Alert.alert(L('Arrêter cette publicité ?', 'Stop this ad?'), L(`${money(Math.max(0, Number(c.budget) - Number(c.spent)))} non dépensés reviennent à votre crédit. Une publicité arrêtée ne redémarre pas, mais vous pourrez booster à nouveau.`, `${money(Math.max(0, Number(c.budget) - Number(c.spent)))} unspent returns to your credit. A stopped ad cannot restart, but you can boost again.`),
    [{ text: L('Non', 'No'), style: 'cancel' }, { text: L('Arrêter', 'Stop'), style: 'destructive', onPress: () => act('end') }]);
  async function extend() {
    setBusy('extend');
    const { data, error } = await supabase.rpc('boost_extend', { p_id: id, p_add_days: add, p_daily: daily });
    setBusy(null);
    if (error) { toast(error.message, 'error'); return; }
    const m = Number(data?.missing) || 0;
    if (m > 0) { setNeed(m); setMore(false); setTimeout(() => setPaySheet(true), 260); return; }
    setMore(false); toast(L('Budget mis à jour.', 'Budget updated.')); load();
  }
  async function discard() {
    setBusy('discard');
    const { error } = await supabase.rpc('boost_discard', { p_id: id });
    setBusy(null);
    if (error) { toast(error.message, 'error'); return; }
    toast(L('Publicité supprimée.', 'Ad deleted.')); router.back();
  }
  const again = () => router.push(c.product_id ? `/seller/boost?product=${c.product_id}` : '/seller/boost?store=1');
  const cells = [
    { k: L('Personnes atteintes', 'People reached'), v: count(c.reach) }, { k: L('Affichages', 'Views'), v: count(c.impressions) },
    { k: L('Visites', 'Visits'), v: count(c.clicks) }, { k: L('Taux de visite', 'Visit rate'), v: ctr == null ? '—' : `${ctr.toFixed(1).replace('.', lang === 'en' ? '.' : ',')} %` },
    { k: L('Messages', 'Messages'), v: count(c.messages) }, { k: L('Commandes payées', 'Paid orders'), v: count(c.orders) },
    { k: L('Ventes', 'Sales'), v: money(c.revenue) }, ...(c.kind === 'featured_store' ? [{ k: L('Abonnés gagnés', 'New followers'), v: count(c.follows) }] : [{ k: L('Prix par visite', 'Cost per visit'), v: Number(c.clicks) > 0 ? money(Number(c.spent) / Number(c.clicks)) : '—' }]),
  ];
  const pctSpent = Number(c.budget) > 0 ? Math.min(100, (Number(c.spent) / Number(c.budget)) * 100) : 0;
  // Même calcul que la base (boost_extend) : ce qui est déjà dépensé + les jours restants au nouveau budget
  const left = (Math.max(Date.parse(c.ends_at), Date.now()) - Date.now()) / 864e5 + add;
  const diff = Math.round((Math.ceil(Number(c.spent) * 100) / 100 + daily * left - Number(c.budget)) * 100) / 100;

  return (
    <>
      <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} colors={[C.brand]} />}>
        <FadeIn style={[{ flexDirection: 'row', gap: 12, backgroundColor: C.white, borderRadius: R.lg, padding: 12, marginHorizontal: 14, marginTop: 12, alignItems: 'center' }, shadow]}>
          <Image source={img} style={{ width: 76, height: 76, borderRadius: 12, backgroundColor: C.paper }} contentFit="cover" transition={150} />
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5), lineHeight: lh(20) }} numberOfLines={2}>{c.title}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><DeliveryPill value={state} /><Text style={textMuted}>{c.status === 'active' ? endText(c.ends_at, L, lang) : c.status === 'ended' ? dayLabel(c.ended_at ?? c.ends_at, lang, true) : ''}</Text></View>
          </View>
        </FadeIn>
        {help?.helpFr || c.reject_reason ? (
          <View style={{ marginHorizontal: 14, marginTop: 10, backgroundColor: c.status === 'rejected' || state === 'product_off' ? '#FDE3E6' : C.blueBg, borderRadius: R.md, padding: 12 }}>
            <Text style={{ color: C.text, fontSize: fs(13.5), lineHeight: lh(19) }}>{c.reject_reason ? L(`Message de l’équipe : ${c.reject_reason}`, `Message from the team: ${c.reject_reason}`) : L(help!.helpFr!, help!.helpEn!)}</Text>
          </View>
        ) : null}
        {pay.state ? <View style={{ marginHorizontal: 14, marginTop: 10 }}><PayNotice pay={pay} /></View> : null}

        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <View>
              <Text style={{ fontSize: fs(38), fontWeight: '900', color: C.ink, lineHeight: lh(46) }}>{count(r.value)}</Text>
              <Text style={{ color: C.text, fontSize: fs(14.5), fontWeight: '700' }}>{r.label}</Text>
            </View>
            {r.cost != null ? <Text style={[textMuted, { textAlign: 'right' }]}>{money(r.cost)}{'\n'}{L(`par ${r.one}`, `per ${r.one}`)}</Text> : null}
          </View>
          <View style={{ gap: 6 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.paper, overflow: 'hidden' }}><View style={{ width: `${pctSpent}%`, height: 8, borderRadius: 4, backgroundColor: C.brand }} /></View>
            <Text style={textMuted}>{L(`${money(c.spent)} dépensés sur ${money(c.budget)}`, `${money(c.spent)} spent of ${money(c.budget)}`)}{c.daily_budget && c.status === 'active' ? L(` · ${money(c.spent_today)} aujourd’hui sur ${money(c.daily_budget)}`, ` · ${money(c.spent_today)} today of ${money(c.daily_budget)}`) : ''}</Text>
          </View>
        </Panel>

        {d.can_manage ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginHorizontal: 14, marginTop: 12 }}>
            {c.is_boost && ['active', 'paused'].includes(c.status) ? <View style={{ width: '100%' }}><BoostButton label={L('Ajouter du budget', 'Add budget')} onPress={() => { setAdd(3); setDaily(Number(c.daily_budget) || 2); setMore(true); }} /></View> : null}
            {c.status === 'active' && perClick ? <Small icon="pause" label={L('Pause', 'Pause')} busy={busy === 'pause'} onPress={() => act('pause')} /> : null}
            {c.status === 'paused' ? <Small icon="play" label={L('Reprendre', 'Resume')} busy={busy === 'resume'} onPress={() => act('resume')} /> : null}
            {isLive(c.status) ? <Small icon="stop" label={L('Arrêter', 'Stop')} busy={busy === 'end'} onPress={stop} /> : null}
            {c.is_boost && ['draft', 'rejected'].includes(c.status) ? <><View style={{ flexGrow: 1 }}><BoostButton label={c.status === 'draft' ? L('Terminer et payer', 'Finish and pay') : L('Corriger et renvoyer', 'Fix and resend')} onPress={again} /></View><Small icon="trash-outline" label={L('Supprimer', 'Delete')} busy={busy === 'discard'} onPress={discard} /></> : null}
            {c.status === 'ended' && (c.product_id ? c.product_status === 'published' : c.kind === 'featured_store') ? <View style={{ flexGrow: 1 }}><BoostButton label={L('Booster à nouveau', 'Boost again')} onPress={again} /></View> : null}
          </View>
        ) : null}

        <Panel title={L('Résultats', 'Results')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
            {cells.map((x) => <View key={x.k} style={{ width: '50%' }}><Text style={{ fontSize: fs(19), fontWeight: '900', color: C.ink }}>{x.v}</Text><Text style={textMuted}>{x.k}</Text></View>)}
          </View>
          <Text style={{ fontSize: fs(12), color: C.muted, lineHeight: lh(16) }}>{L('Messages, commandes et ventes : ceux des clients connectés dans les 7 jours après leur visite depuis l’annonce. Mis à jour toutes les 10 minutes.', 'Messages, orders and sales: from signed-in buyers within 7 days of visiting from the ad. Updated every 10 minutes.')}</Text>
        </Panel>

        {(d.days ?? []).length ? (
          <Panel title={L('Jour par jour', 'Day by day')}>
            <Chips value={metric} onChange={setMetric} items={[{ key: 'clicks', label: L('Visites', 'Visits') }, { key: 'impressions', label: L('Affichages', 'Views') }, { key: 'spend', label: L('Dépense', 'Spend') }]} style={{ marginHorizontal: -12 }} />
            <DayChart days={d.days} metric={metric} format={(v) => (metric === 'spend' ? money(v) : `${count(v)} ${metric === 'clicks' ? L(v > 1 ? 'visites' : 'visite', v > 1 ? 'visits' : 'visit') : L(v > 1 ? 'affichages' : 'affichage', v > 1 ? 'views' : 'view')}`)} />
          </Panel>
        ) : null}
        {(d.surfaces ?? []).length ? (
          <Panel title={L('Où elle a été vue', 'Where it was seen')}>
            <SplitBars format={(v) => count(v)} rows={d.surfaces.map((x: any) => ({ label: pick(x.name, lang) || x.key, value: Number(x.impressions) || 0, sub: L(`${x.clicks} visite${x.clicks > 1 ? 's' : ''}`, `${x.clicks} visit${x.clicks > 1 ? 's' : ''}`) }))} />
          </Panel>
        ) : null}
        {(d.cities ?? []).length || (d.countries ?? []).length ? (
          <Panel title={L('Qui l’a vue', 'Who saw it')}>
            <SplitBars format={(v) => count(v)} rows={((d.cities ?? []).length ? d.cities : d.countries).slice(0, 8).map((x: any) => ({ label: pick(x.name, lang) || pick((countries ?? []).find((y: any) => y.code === x.key)?.name, lang) || x.key, value: Number(x.impressions) || 0, sub: L(`${x.clicks} visite${x.clicks > 1 ? 's' : ''}`, `${x.clicks} visit${x.clicks > 1 ? 's' : ''}`) }))} />
          </Panel>
        ) : null}

        <Panel title={L('Réglages', 'Settings')}>
          {[
            c.is_boost ? [L('Objectif', 'Goal'), L(goalOf(c.goal).fr, goalOf(c.goal).en)] : [L('Emplacement', 'Placement'), pick(c.placement_name, lang)],
            c.is_boost ? [L('Audience', 'Audience'), `${(d.audience_names ?? []).length ? d.audience_names.map((x: any) => pick(x, lang)).join(', ') : audienceText(c.audience, null, L, lang)}${d.people ? L(` · ${count(d.people)} personnes actives`, ` · ${count(d.people)} active people`) : ''}`] : null,
            c.daily_budget ? [L('Budget par jour', 'Daily budget'), money(c.daily_budget)] : null,
            [L('Du', 'From'), dayLabel(c.starts_at, lang, true)], [L('Au', 'To'), dayLabel(c.ends_at, lang, true)],
            [L('Prix', 'Price'), c.billing === 'cpm' ? L(`${money(c.bid)} pour 1 000 affichages`, `${money(c.bid)} per 1,000 views`) : c.billing === 'cpc' ? L(`${money(c.bid)} par visite`, `${money(c.bid)} per visit`) : `${money(c.bid)}`],
          ].filter(Boolean).map((x: any, i) => (
            <View key={x[0]} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingTop: i ? 10 : 0 }}>
              <Text style={textMuted}>{x[0]}</Text><Text style={{ flex: 1, textAlign: 'right', color: C.ink, fontWeight: '600', fontSize: fs(14) }}>{x[1]}</Text>
            </View>
          ))}
        </Panel>
        {c.product_id && c.product_status === 'published' ? <PressScale onPress={() => router.push(`/product/${c.product_id}`)} style={{ alignSelf: 'center', padding: 14 }}><Text style={{ color: C.brand, fontWeight: '800' }}>{L('Voir le produit', 'View product')}</Text></PressScale> : null}
      </ScrollView>

      <Sheet visible={more} onClose={() => setMore(false)} title={L('Ajouter du budget', 'Add budget')} footer={<Button title={diff > 0.005 ? L(`Ajouter ${money(diff)}`, `Add ${money(diff)}`) : L('Valider', 'Confirm')} busy={busy === 'extend'} onPress={extend} />}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{L('Jours en plus', 'Extra days')}</Text><Text style={textMuted}>{L(`Nouvelle fin le ${dayLabel(new Date(Date.parse(c.ends_at) + add * 864e5), lang, true)}`, `New end on ${dayLabel(new Date(Date.parse(c.ends_at) + add * 864e5), lang, true)}`)}</Text></View>
          <Stepper value={add} min={0} max={Number(cfg.max_days) || 30} onChange={setAdd} />
        </View>
        <View style={{ height: 1, backgroundColor: C.line }} />
        <View style={{ alignItems: 'center' }}><Text style={{ fontSize: fs(30), fontWeight: '900', color: C.ink }}>{money(daily)}</Text><Text style={textMuted}>{L('par jour', 'per day')}</Text></View>
        <BudgetSlider value={daily} onChange={setDaily} min={Number(cfg.min_daily) || 1} max={Number(cfg.max_daily) || 500} label={L('Budget par jour', 'Daily budget')} />
        <Text style={textMuted}>{diff < -0.005 ? daily >= Number(c.daily_budget) ? L(`Les jours passés ont coûté moins que prévu : rien à payer, et ${money(-diff)} reviennent à votre crédit.`, `Past days cost less than planned: nothing to pay, and ${money(-diff)} return to your credit.`) : L(`${money(-diff)} reviendront à votre crédit.`, `${money(-diff)} will return to your credit.`) : L('Pris sur votre crédit ; s’il en manque, vous payez juste après.', 'Taken from your credit; if some is missing, you pay right after.')}</Text>
      </Sheet>
      <PaySheet visible={paySheet} onClose={() => setPaySheet(false)} amount={need} min={Number(d.min_topup) || 5} reason={L(`Il manque ${money(need)} sur votre crédit pour ce nouveau budget.`, `${money(need)} is missing from your credit for this new budget.`)} onPay={(x) => pay.pay(x)} />
    </>
  );
}

function Small({ icon, label, onPress, busy }: { icon: any; label: string; onPress: () => void; busy?: boolean }) {
  return (
    <PressScale onPress={onPress} disabled={busy} label={label} style={{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 16, paddingVertical: 11, opacity: busy ? 0.5 : 1 }}>
      <Ionicons name={icon} size={17} color={C.ink} />
      <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14) }}>{label}</Text>
    </PressScale>
  );
}
