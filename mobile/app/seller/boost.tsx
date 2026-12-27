// Espace vendeur · Booster un produit ou la boutique, sur une seule page :
// aperçu, objectif, audience, durée et budget avec résultats estimés, paiement, puis « Booster maintenant ».
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { useDebounced } from '@/lib/hooks';
import { Chips, EmptyState, FadeIn, ListSkeleton, PressScale, SearchBar, Stepper, toast } from '@/components';
import { Sheet } from '@/shop';
import { Button } from '@/ui';
import { C, R, float, fs, lh } from '@/theme';
import { Text } from '@/text';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { AdPreview, AudienceSheet, BudgetSlider, Choice, GOALS, PayNotice, PaySheet, audienceText, dayLabel, goalOf, useAdPay, useCount, type Audience } from '@/seller/boost';

export default function BoostScreen() {
  const params = useLocalSearchParams<{ product?: string; store?: string }>();
  const L = useL();
  const money = useMoney();
  const count = useCount();
  const { lang } = useApp();
  const insets = useSafeAreaInsets();
  const { store, loading } = useMyStore();
  const productId = typeof params.product === 'string' ? params.product : null;
  const forStore = params.store === '1';
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [goal, setGoal] = useState('auto');
  const [aud, setAud] = useState<Audience>({ type: 'auto' });
  const [daily, setDaily] = useState(2);
  const [days, setDays] = useState(5);
  const [kind, setKind] = useState<'feed' | 'search'>('feed');
  const [sheet, setSheet] = useState<null | 'goal' | 'aud' | 'pay' | 'help'>(null);
  const [est, setEst] = useState<any>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [missing, setMissing] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; status: string } | null>(null);
  const filled = useRef(false);

  const load = useCallback(async () => {
    if (!store || (!productId && !forStore)) return;
    const { data, error } = await supabase.rpc('boost_start', { p_store: store.id, p_product: productId });
    if (error) { setErr(error.code === 'PGRST202' ? L('Le Boost arrive bientôt sur votre compte.', 'Boost is coming soon to your account.') : error.message); return; }
    setErr(null); setD(data);
    if (!filled.current) {
      filled.current = true;
      const last = data?.last, cfg = data?.cfg ?? {};
      const min = Number(cfg.min_daily) || 1, max = Number(cfg.max_daily) || 500, maxDays = Number(cfg.max_days) || 30;
      if (last?.goal) setGoal(last.goal);
      if (last?.audience?.type) setAud(last.audience);
      setDaily(Math.min(max, Math.max(min, Number(last?.daily) || 2)));
      setDays(Math.min(maxDays, Math.max(1, Number(last?.days) || 5)));
      if (last?.id) setDraft(last.id);
    }
  }, [store?.id, productId, forStore, L]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { if (filled.current && !done) load(); }, [load, done]));

  // Résultats estimés : recalculés par la base à chaque changement
  const wait = useDebounced(JSON.stringify({ goal, aud, daily, days }), 350);
  useEffect(() => {
    if (!store || !d) return;
    let live = true;
    supabase.rpc('boost_estimate', { p_store: store.id, p_goal: goal, p_audience: aud, p_daily: daily, p_days: days }).then(({ data }) => { if (live) setEst(data ?? null); });
    return () => { live = false; };
  }, [wait, store?.id, !!d]);

  const pay = useAdPay(store?.id, async () => {
    // Le serveur lance le boost dès que le paiement est constaté : on relit son état
    if (!draft) return;
    const { data } = await supabase.from('ad_campaigns').select('status').eq('id', draft).maybeSingle();
    if (data && data.status !== 'draft') setDone({ id: draft, status: data.status }); else launch();
  });

  async function launch() {
    if (!store || busy) return;
    setBusy(true); pay.clear();
    const { data, error } = await supabase.rpc('boost_launch', { p_store: store.id, p_product: productId, p_goal: goal, p_audience: aud, p_daily: daily, p_days: days, p_id: draft });
    setBusy(false);
    if (error) {
      if (error.hint && /^[0-9a-f-]{36}$/.test(error.hint)) { toast(L('Un boost est déjà en cours pour ce produit.', 'A boost is already running for this product.'), 'info'); router.replace(`/seller/ads/${error.hint}`); return; }
      toast(error.message, 'error'); return;
    }
    if (data?.id) setDraft(data.id);
    if (data?.status === 'active' || data?.status === 'pending') { setDone({ id: data.id, status: data.status }); return; }
    const m = Number(data?.missing) || 0;
    setMissing(m);
    if (m > 0 && !d?.is_owner) { toast(L(`Il manque ${money(m)} de crédit : demandez au propriétaire de la boutique de recharger.`, `${money(m)} of credit is missing: ask the store owner to top up.`), 'info'); return; }
    if (m > 0) setSheet('pay');
  }

  if (!loading && !store) return <EmptyState icon="storefront-outline" title={L('Ouvrez votre boutique', 'Open your store')} action={L('Devenir vendeur', 'Become a seller')} onAction={() => router.replace('/seller/apply')} />;
  if (!productId && !forStore) return <Chooser storeId={store?.id} />;
  if (err) return <EmptyState icon="trending-up" title={err} action={L('Retour', 'Back')} onAction={() => router.back()} />;
  if (!d || !store) return <ListSkeleton n={5} />;

  const p = d.product, cfg = d.cfg ?? {};
  const min = Number(cfg.min_daily) || 1, max = Number(cfg.max_daily) || 500, maxDays = Number(cfg.max_days) || 30;
  const total = Math.round(daily * days * 100) / 100;
  const avail = Math.max(0, Number(d.available) || 0);
  const due = Math.max(0, Math.round((total - avail) * 100) / 100);
  const g = goalOf(goal);
  const end = new Date(Date.now() + days * 864e5);
  const price = goal === 'awareness' ? Number(cfg.cpm) : Number(cfg.cpc);

  if (done) {
    const live = done.status === 'active';
    return (
      <View style={{ flex: 1, backgroundColor: C.paper, justifyContent: 'center', padding: 24, gap: 14, alignItems: 'center' }}>
        <FadeIn style={{ alignItems: 'center', gap: 12 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: live ? C.goodBg : C.waitBg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={live ? 'checkmark' : 'time-outline'} size={46} color={live ? C.good : C.wait} /></View>
          <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink, textAlign: 'center' }}>{live ? L('Votre boost est lancé', 'Your boost is live') : L('Votre boost est en vérification', 'Your boost is in review')}</Text>
          <Text style={[textMuted, { textAlign: 'center', maxWidth: 320 }]}>{live
            ? L(`Il est montré aux clients jusqu’au ${dayLabel(end, lang, true)}. Vous pouvez le mettre en pause ou l’arrêter à tout moment ; ce qui n’est pas dépensé revient à votre crédit.`, `It is shown to buyers until ${dayLabel(end, lang, true)}. You can pause or stop it anytime; what is not spent returns to your credit.`)
            : L('L’équipe Elengi Mall le regarde avant de le montrer. Les jours payés ne commencent qu’à ce moment-là, et vous serez prévenu.', 'The Elengi Mall team looks at it before showing it. Paid days only start then, and you will be notified.')}</Text>
        </FadeIn>
        <Button title={L('Voir les résultats', 'See results')} onPress={() => router.replace(`/seller/ads/${done.id}`)} style={{ alignSelf: 'stretch' }} />
        <Button title={L('Terminer', 'Done')} kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/seller'))} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  const blocked = !d.verified ? L('Votre boutique doit être vérifiée avant de faire un boost.', 'Your store must be verified before boosting.')
    : cfg.enabled === false ? L('Le Boost est momentanément fermé par l’équipe.', 'Boost is temporarily closed by the team.')
      : !d.can_manage ? L('Seuls le propriétaire et les gérants de la boutique peuvent booster.', 'Only the store owner and managers can boost.')
        : !forStore && !p ? L('Ce produit n’est pas dans votre boutique.', 'This product is not in your store.')
          : !forStore && p.status !== 'published' ? L('Ce produit n’est pas encore en ligne. Il pourra être boosté dès que l’équipe l’aura accepté.', 'This product is not live yet. You can boost it once the team approves it.') : null;
  if (blocked) return <EmptyState icon="trending-up" title={blocked} action={p && p.status !== 'published' ? L('Ouvrir la fiche', 'Open the product') : L('Retour', 'Back')} onAction={() => (p && p.status !== 'published' ? router.replace(`/seller/product/${p.id}`) : router.back())} />;
  if (d.current) return <EmptyState icon="trending-up" title={L('Un boost est déjà en cours', 'A boost is already running')} text={L('Ajoutez-lui des jours ou du budget depuis sa page de résultats.', 'Add days or budget from its results page.')} action={L('Voir ce boost', 'See this boost')} onAction={() => router.replace(`/seller/ads/${d.current.id}`)} />;

  const range2 = (a: any, b: any) => { const x = Math.round(Number(a) || 0), y = Math.round(Number(b) || 0); return x >= y ? count(y) : `${count(x)} – ${count(y)}`; };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 150 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <Panel>
          <Head title={L('Aperçu de l’annonce', 'Ad preview')} />
          {p ? <Chips value={kind} onChange={(k) => setKind(k as any)} items={[{ key: 'feed', label: L('Fil d’accueil', 'Home feed') }, { key: 'search', label: L('Recherche', 'Search') }]} style={{ marginHorizontal: -12 }} /> : null}
          <AdPreview store={d.store} product={p} goal={goal} kind={kind} />
        </Panel>

        <Panel>
          <Head title={L('Objectif', 'Goal')} action={L('Modifier', 'Change')} onPress={() => setSheet('goal')} />
          <Pressable onPress={() => setSheet('goal')} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }} accessibilityRole="button">
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={g.icon as any} size={21} color={C.brand} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{L(g.fr, g.en)}</Text>
              <Text style={textMuted}>{L(g.subFr, g.subEn)}</Text>
            </View>
          </Pressable>
        </Panel>

        <Panel>
          <Head title={L('À qui la montrer', 'Who will see it')} />
          <Choice selected={aud.type === 'auto'} icon="sparkles-outline" badge={L('Recommandé', 'Recommended')} title={L('Audience Elengi', 'Elengi audience')}
            sub={L('Elengi Mall trouve les clients qui s’intéressent à ce type de produit.', 'Elengi Mall finds buyers interested in this kind of product.')} onPress={() => setAud({ type: 'auto' })} />
          <Choice selected={aud.type === 'warm'} icon="heart-outline" title={L('Ceux qui connaissent votre boutique', 'People who know your store')}
            sub={L(`Abonnés, visiteurs, clients et discussions · ${count(d.people?.warm)} personne${Number(d.people?.warm) > 1 ? 's' : ''}`, `Followers, visitors, customers and chats · ${count(d.people?.warm)} people`)} onPress={() => setAud({ type: 'warm' })} />
          <Choice selected={aud.type === 'custom'} icon="options-outline" title={L('Audience personnalisée', 'Custom audience')}
            sub={aud.type === 'custom' ? audienceText(aud, d, L, lang) : L('Choisissez les pays, les villes et les centres d’intérêt.', 'Choose countries, cities and interests.')} onPress={() => setSheet('aud')} />
        </Panel>

        <Panel>
          <Head title={L('Durée et budget', 'Duration and budget')} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(15) }}>{L(`${days} jour${days > 1 ? 's' : ''}`, `${days} day${days > 1 ? 's' : ''}`)}</Text>
              <Text style={textMuted}>{L(`Se termine le ${dayLabel(end, lang, true)}`, `Ends ${dayLabel(end, lang, true)}`)}</Text>
            </View>
            <Stepper value={days} min={1} max={maxDays} onChange={setDays} />
          </View>
          <Chips value={String(days)} onChange={(k) => setDays(Number(k))} items={[1, 3, 7, 15, 30].filter((n) => n <= maxDays).map((n) => ({ key: String(n), label: L(`${n} jour${n > 1 ? 's' : ''}`, `${n} day${n > 1 ? 's' : ''}`) }))} style={{ marginHorizontal: -12 }} />
          <View style={{ height: 1, backgroundColor: C.line }} />
          <View style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: fs(34), fontWeight: '900', color: C.ink }}>{money(daily)}</Text>
            <Text style={textMuted}>{L('par jour', 'per day')}</Text>
          </View>
          <BudgetSlider value={daily} onChange={setDaily} min={min} max={max} label={L('Budget par jour', 'Daily budget')} />
          <View style={{ backgroundColor: C.paper, borderRadius: R.md, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14) }}>{L(`Résultats estimés pour ${days} jour${days > 1 ? 's' : ''}`, `Estimated results over ${days} day${days > 1 ? 's' : ''}`)}</Text>
            {!est ? <ActivityIndicator color={C.brand} /> : est.invalid ? <Text style={textMuted}>{est.invalid}</Text> : (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Est label={L('Personnes atteintes', 'People reached')} value={range2(est.reach_low, est.reach_high)} />
                  <Est label={goal === 'awareness' ? L('Affichages', 'Views') : L('Visites', 'Visits')} value={goal === 'awareness' ? range2(est.views_low, est.views_high) : range2(est.clicks_low, est.clicks_high)} />
                </View>
                <Text style={{ fontSize: fs(12.5), color: C.muted, lineHeight: lh(17) }}>{L(
                  `Calculé sur ${count(est.people)} visiteur${Number(est.people) > 1 ? 's' : ''} actif${Number(est.people) > 1 ? 's' : ''} ces 28 derniers jours dans cette audience. ${est.small ? 'Elle est encore petite : tout le budget ne sera peut-être pas dépensé, et le reste reviendra à votre crédit.' : 'Ce n’est pas une promesse : le résultat dépend aussi de votre photo et de votre prix.'}`,
                  `Based on ${count(est.people)} active visitors over the last 28 days in this audience. ${est.small ? 'It is still small: the whole budget may not be spent, and the rest returns to your credit.' : 'This is not a promise: results also depend on your photo and price.'}`)}</Text>
              </>
            )}
          </View>
        </Panel>

        <Panel>
          <Head title={L('Paiement', 'Payment')} action={L('Comment ça marche ?', 'How it works')} onPress={() => setSheet('help')} />
          <Line k={L(`Budget (${money(daily)} × ${days} jour${days > 1 ? 's' : ''})`, `Budget (${money(daily)} × ${days} day${days > 1 ? 's' : ''})`)} v={money(total)} />
          <Line k={L('Votre crédit Elengi Ads', 'Your Elengi Ads credit')} v={`− ${money(Math.min(avail, total))}`} muted />
          <View style={{ height: 1, backgroundColor: C.line }} />
          <Line k={L('À payer maintenant', 'To pay now')} v={money(due)} strong />
          <Text style={{ fontSize: fs(12.5), color: C.muted, lineHeight: lh(17) }}>{goal === 'awareness'
            ? L(`Vous payez ${money(price)} pour 1 000 affichages réels. Ce qui n’est pas dépensé revient à votre crédit.`, `You pay ${money(price)} per 1,000 real views. What is not spent returns to your credit.`)
            : L(`Vous payez ${money(price)} par visite réelle, jamais les affichages. Ce qui n’est pas dépensé revient à votre crédit.`, `You pay ${money(price)} per real visit, never for views. What is not spent returns to your credit.`)}</Text>
          <PayNotice pay={pay} />
        </Panel>
      </ScrollView>

      <View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.white, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 8, borderTopLeftRadius: 18, borderTopRightRadius: 18 }, float]}>
        <Button title={`${L('Booster maintenant', 'Boost now')} · ${money(total)}`} icon="trending-up" busy={busy || pay.busy} onPress={launch} />
        <Text style={{ fontSize: fs(11.5), color: C.muted, textAlign: 'center' }}>{L('L’annonce porte la mention « Sponsorisé ». Vous pouvez l’arrêter quand vous voulez.', 'The ad is marked “Sponsored”. You can stop it whenever you want.')}</Text>
      </View>

      <Sheet visible={sheet === 'goal'} onClose={() => setSheet(null)} title={L('Que voulez-vous obtenir ?', 'What do you want to get?')}>
        {GOALS.filter((x) => p || !['orders'].includes(x.key)).map((x) => (
          <Choice key={x.key} selected={goal === x.key} icon={x.icon} title={L(x.fr, x.en)} sub={L(x.subFr, x.subEn)} badge={x.key === 'auto' ? L('Recommandé', 'Recommended') : undefined} onPress={() => { setGoal(x.key); setSheet(null); }} />
        ))}
      </Sheet>
      <AudienceSheet visible={sheet === 'aud'} onClose={() => setSheet(null)} value={aud} onChange={setAud} data={d} />
      <PaySheet visible={sheet === 'pay'} onClose={() => setSheet(null)} amount={missing} min={Number(d.min_topup) || 1}
        reason={L(`Il manque ${money(missing)} sur votre crédit. Dès le paiement confirmé, le boost part tout seul.`, `${money(missing)} is missing from your credit. Once paid, the boost starts by itself.`)}
        onPay={(x) => pay.pay({ ...x, campaign: draft })} />
      <Sheet visible={sheet === 'help'} onClose={() => setSheet(null)} title={L('Comment marche un boost', 'How a boost works')}>
        {[
          ['eye-outline', L('Où il apparaît', 'Where it appears'), L('Dans le fil d’accueil, la recherche, les catégories et les fiches de produits du même genre. Elengi Mall choisit l’endroit qui marche le mieux.', 'In the home feed, search, categories and pages of similar products. Elengi Mall picks what works best.')],
          ['cash-outline', L('Ce que vous payez', 'What you pay'), L('Une visite compte une fois par personne et par 24 heures. Les visites de votre équipe ne comptent jamais. Le budget choisi n’est jamais dépassé.', 'A visit counts once per person per 24 hours. Your team’s visits never count. The chosen budget is never exceeded.')],
          ['calendar-outline', L('Le rythme', 'The pace'), L('Le budget du jour est étalé sur la journée pour toucher des clients le matin comme le soir.', 'The daily budget is spread over the day to reach buyers morning and evening.')],
          ['shield-checkmark-outline', L('Les règles', 'The rules'), L('Le produit doit être en ligne et conforme. L’équipe peut vérifier ou arrêter une annonce trompeuse ou signalée ; le reste du budget revient alors à votre crédit.', 'The product must be live and compliant. The team can review or stop a misleading or reported ad; the rest of the budget then returns to your credit.')],
        ].map(([icon, title, text]) => (
          <View key={title} style={{ flexDirection: 'row', gap: 12 }}>
            <Ionicons name={icon as any} size={22} color={C.brand} />
            <View style={{ flex: 1, gap: 2 }}><Text style={{ fontWeight: '800', color: C.ink }}>{title}</Text><Text style={textMuted}>{text}</Text></View>
          </View>
        ))}
      </Sheet>
    </View>
  );
}

function Head({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: fs(16.5), fontWeight: '800', color: C.ink }}>{title}</Text>
      {action ? <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button"><Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(14) }}>{action}</Text></Pressable> : null}
    </View>
  );
}
function Est({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontSize: fs(18), fontWeight: '900', color: C.ink }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={{ fontSize: fs(12.5), color: C.muted }}>{label}</Text>
    </View>
  );
}
function Line({ k, v, strong, muted }: { k: string; v: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ flex: 1, color: strong ? C.ink : C.text, fontWeight: strong ? '800' : '500', fontSize: fs(strong ? 15.5 : 14.5) }}>{k}</Text>
      <Text style={{ color: muted ? C.muted : C.ink, fontWeight: strong ? '900' : '700', fontSize: fs(strong ? 17 : 14.5) }}>{v}</Text>
    </View>
  );
}

// Choix de ce qu'on booste quand la page est ouverte sans produit
function Chooser({ storeId }: { storeId?: string }) {
  const L = useL();
  const money = useMoney();
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const query = useDebounced(q, 300);
  useEffect(() => {
    if (!storeId) return;
    let r = supabase.from('products').select('id, title, price_min, price_max, currency, view_count, sold_count, product_media(path, sort, kind)').eq('store_id', storeId).eq('status', 'published').order('view_count', { ascending: false }).limit(60);
    if (query.trim()) r = r.ilike('title', `%${query.trim()}%`);
    r.then(({ data }) => setRows(data ?? []));
  }, [storeId, query]);
  const open = (path: string) => router.replace(path as any);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Panel title={L('Que voulez-vous booster ?', 'What do you want to boost?')}>
        <PressScale onPress={() => open('/seller/boost?store=1')} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="storefront-outline" size={24} color={C.brand} /></View>
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{L('Ma boutique', 'My store')}</Text><Text style={textMuted}>{L('Gagner des abonnés et des visites', 'Gain followers and visits')}</Text></View>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </PressScale>
      </Panel>
      <Panel title={L('Un produit en ligne', 'A live product')}>
        <SearchBar placeholder={L('Rechercher un produit', 'Search a product')} value={q} onChangeText={setQ} />
        {rows === null ? <ActivityIndicator color={C.brand} /> : rows.length === 0 ? <Text style={textMuted}>{L('Aucun produit en ligne pour l’instant. Un produit peut être boosté dès que l’équipe l’a accepté.', 'No live product yet. A product can be boosted once the team approves it.')}</Text>
          : rows.map((p, i) => {
            const img = [...(p.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0];
            return (
              <PressScale key={p.id} onPress={() => open(`/seller/boost?product=${p.id}`)} scale={0.98} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }]}>
                <Image source={img ? publicUrl('product-media', img.path) : undefined} style={{ width: 52, height: 52, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14.5) }} numberOfLines={1}>{p.title}</Text><Text style={textMuted}>{money(p.price_min, p.currency)} · {p.view_count ?? 0} {L('vues', 'views')}</Text></View>
                <Ionicons name="chevron-forward" size={18} color={C.faint} />
              </PressScale>
            );
          })}
      </Panel>
    </ScrollView>
  );
}
