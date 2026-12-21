// Espace vendeur · Tableau de bord : activité réelle de la boutique (fonction seller_overview),
// recalculée à chaque ouverture et en direct quand une commande ou un message arrive.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Share, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { Avatar, EmptyState, FadeIn, PressScale, Skeleton, tap } from '@/components';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { Bars, CountUp, Delta, ORDER, Panel, STORE, Spark, StatusPill, ago, setMode, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { byWeek, isWeekly, sellerInsights, shareText } from '@/insights';

const PERIODS = [7, 30, 90, 365];

// Points à retenir (mêmes calculs que l'espace vendeur du site) : icône, couleur et écran de l'application
const ICON: Record<string, any> = { wallet: 'wallet-outline', clock: 'time-outline', eye: 'eye-outline', star: 'star-outline', layers: 'layers-outline', check: 'checkmark-circle-outline', alert: 'warning-outline' };
const TONES: Record<string, [string, string]> = { good: [C.goodBg, C.good], warn: [C.waitBg, C.wait], bad: ['#FDE3E6', C.danger], info: ['#F1ECEE', C.muted] };
const SCREEN: Record<string, string> = { '/vendeur/commandes': '/seller/orders', '/vendeur/demandes': '/seller/more', '/vendeur/messages': '/seller/messages', '/vendeur/produits': '/seller/products', '/vendeur/reversements': '/seller/revenus' };
const screenOf = (href: string) => SCREEN[href] ?? href.replace('/vendeur/produits/', '/seller/product/');

function Kpi({ icon, label, value, prev, series, color, onPress, format }: { icon: any; label: string; value: number; prev: number; series?: number[]; color: string; onPress?: () => void; format: (v: number) => string }) {
  return (
    <PressScale onPress={onPress} scale={0.97} style={[{ flexBasis: '48%', flexGrow: 1, backgroundColor: C.white, borderRadius: R.lg, padding: 12, gap: 6, borderWidth: 1, borderColor: '#F0E9EC' }, shadow]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: `${color}18`, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={18} color={color} /></View>
        <Delta cur={value} prev={prev} />
      </View>
      <CountUp value={value} format={format} style={{ fontSize: fs(22), fontWeight: '900', color: C.ink }} />
      <Text style={{ fontSize: fs(12.5), color: C.muted, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
      {series ? <Spark data={series} color={color} /> : null}
    </PressScale>
  );
}

function Action({ icon, label, color, onPress, badge }: { icon: any; label: string; color: string; onPress: () => void; badge?: number }) {
  return (
    <PressScale onPress={() => { tap(); onPress(); }} style={{ width: '25%', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
      <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: `${color}16`, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={24} color={color} />
        {badge ? <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: C.white, fontSize: fs(10.5), fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text></View> : null}
      </View>
      <Text style={{ fontSize: fs(12), color: C.text, fontWeight: '600', textAlign: 'center' }} numberOfLines={2}>{label}</Text>
    </PressScale>
  );
}

export default function SellerDashboard() {
  const { profile, lang, userId } = useApp();
  const L = useL();
  const money = useMoney();
  const insets = useSafeAreaInsets();
  const { store, loading: storeLoading, reload } = useMyStore();
  const [days, setDays] = useState(30);
  const [o, setO] = useState<any>(null);
  const [err, setErr] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const { data, error } = await supabase.rpc('seller_overview', { p_store: store.id, p_days: days });
    setErr(!!error); if (data) setO(data);
  }, [store?.id, days]);
  useEffect(() => { setMode('seller'); }, []);
  useEffect(() => { setO(null); load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (!store) return;
    const ch = supabase.channel(`seller-dash-${store.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${store.id}` }, () => load())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations', filter: `store_id=eq.${store.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [store?.id, load]);

  const refresh = async () => { setRefreshing(true); await Promise.all([reload(), load()]); setRefreshing(false); };
  const first = (profile?.full_name || '').split(' ')[0];

  if (!userId) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: C.paper }}><EmptyState icon="person-circle-outline" title={L('Connectez-vous', 'Sign in')} text={L('Connectez-vous avec votre compte vendeur pour gérer votre boutique.', 'Sign in with your seller account to manage your store.')} action={L('Se connecter', 'Sign in')} onAction={() => router.push('/login')} /></View>;
  if (!storeLoading && !store) {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
        <EmptyState icon="storefront-outline" title={L('Ouvrez votre boutique', 'Open your store')}
          text={L('Vendez aux particuliers et aux entreprises de RD Congo : commandes, messagerie, appels et paiement sécurisé, au même endroit.', 'Sell to people and businesses in DR Congo: orders, chat, calls and secure payment in one place.')}
          action={L('Devenir vendeur', 'Become a seller')} onAction={() => router.push('/seller/apply')} />
        <PressScale onPress={() => { setMode('buyer'); router.replace('/'); }} style={{ alignSelf: 'center', padding: 12 }}>
          <Text style={{ color: C.muted, fontWeight: '700' }}>{L('Revenir à l’espace acheteur', 'Back to the buyer space')}</Text>
        </PressScale>
      </View>
    );
  }

  const k = o?.kpis;
  const pend = o?.pending ?? {};
  const st = o?.store ?? store;
  const verified = (st?.status ?? store?.status) === 'verified';
  const todo = [
    { key: 'to_prepare', icon: 'cube-outline', text: L('Commandes payées à préparer', 'Paid orders to prepare'), go: '/seller/orders' },
    { key: 'to_ship', icon: 'airplane-outline', text: L('Commandes à expédier', 'Orders to ship'), go: '/seller/orders' },
    { key: 'unread_messages', icon: 'chatbubble-ellipses-outline', text: L('Messages non lus', 'Unread messages'), go: '/seller/messages' },
    { key: 'open_rfqs', icon: 'document-text-outline', text: L('Demandes de devis à traiter', 'Quote requests to answer'), go: 'web:/vendeur/demandes' },
    { key: 'products_rejected', icon: 'alert-circle-outline', text: L('Produits refusés à corriger', 'Rejected products to fix'), go: '/seller/products' },
  ].map((x) => ({ ...x, n: Number(pend[x.key]) || 0 })).filter((x) => x.n > 0);
  const pay = o?.payouts ?? {};
  const en = lang === 'en' ? 'en' : 'fr';
  const key = k ? sellerInsights(o, { lang: en, days }) : null;
  const points = (key?.items ?? []).filter((x: any) => x.key !== 'todo'); // les actions sont détaillées dans « À traiter maintenant »
  const daily = o?.sales_daily ?? [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 30 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.white} />}>
      <LinearGradient colors={['#2A0A14', '#A10230', '#D5053F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ paddingTop: insets.top + 10, paddingHorizontal: 16, paddingBottom: 64, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar uri={store?.logo_path ? publicUrl('store-assets', store.logo_path) : undefined} name={store?.name} size={46} square />
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: fs(12.5), fontWeight: '700', letterSpacing: 0.6 }}>{L('ESPACE VENDEUR', 'SELLER CENTER')}</Text>
            <Text style={{ color: C.white, fontSize: fs(19), fontWeight: '900' }} numberOfLines={1}>{store?.name ?? ' '}</Text>
          </View>
          <PressScale onPress={() => { setMode('buyer'); router.replace('/'); }} label={L('Espace acheteur', 'Buyer space')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 7 }}>
            <Ionicons name="swap-horizontal" size={15} color={C.white} />
            <Text style={{ color: C.white, fontSize: fs(12.5), fontWeight: '800' }}>{L('Acheteur', 'Buyer')}</Text>
          </PressScale>
        </View>
        <Text style={{ color: C.white, fontSize: fs(15), marginTop: 14, fontWeight: '600' }}>{first ? L(`Bonjour, ${first}`, `Hello, ${first}`) : L('Bonjour', 'Hello')} 👋</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {PERIODS.map((d) => {
            const on = d === days;
            return (
              <PressScale key={d} onPress={() => { tap(); setDays(d); }} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.pill, backgroundColor: on ? C.white : 'rgba(255,255,255,0.14)' }}>
                <Text style={{ color: on ? C.deep : C.white, fontWeight: '800', fontSize: fs(12.5) }}>{d === 365 ? L('12 mois', '12 mo') : L(`${d} jours`, `${d} days`)}</Text>
              </PressScale>
            );
          })}
        </View>
      </LinearGradient>

      {/* Ventes payées : la carte chevauche l'en-tête */}
      <FadeIn style={[{ marginHorizontal: 14, marginTop: -48, backgroundColor: C.white, borderRadius: R.xl, padding: 16, gap: 10 }, shadow, { shadowOpacity: 0.14 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: fs(13), color: C.muted, fontWeight: '700' }}>{L('Ventes payées', 'Paid sales')}</Text>
            {k ? <CountUp value={Number(k.revenue.value) || 0} format={(v) => money(v, 'USD')} style={{ fontSize: fs(30), fontWeight: '900', color: C.ink }} /> : <Skeleton w={150} h={32} />}
            {k ? <Text style={textMuted}>{L('Net après commission', 'Net after fees')} {money(k.revenue.net, 'USD')}</Text> : null}
          </View>
          {k ? <Delta cur={Number(k.revenue.value) || 0} prev={Number(k.revenue.prev) || 0} /> : null}
        </View>
        {o ? <Bars points={isWeekly(daily.length) ? byWeek(daily) : daily} height={110} /> : <Skeleton h={110} />}
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: C.brand }} /><Text style={textMuted}>{L('Période en cours', 'This period')}</Text></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: '#F4D6DF' }} /><Text style={textMuted}>{L('Période précédente', 'Previous period')}</Text></View>
        </View>
        {key ? <Text style={{ fontSize: fs(14), lineHeight: lh(19), color: C.text }}>{key.notes.sales}</Text> : null}
      </FadeIn>

      {key ? (
        <FadeIn delay={40}>
          <Panel title={L('Ce qu’il faut retenir', 'What to remember')} action={L('Partager', 'Share')}
            onAction={() => { Share.share({ message: shareText({ name: store?.name ?? 'Elengi Mall', days, lang: en, items: key.items }) }).catch(() => undefined); }}>
            {points.map((x: any, i: number) => (
              <PressScale key={x.key} onPress={() => router.push(screenOf(x.href) as any)} scale={0.98}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingTop: i ? 12 : 0 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: TONES[x.tone][0], alignItems: 'center', justifyContent: 'center' }}><Ionicons name={ICON[x.icon] ?? 'information-circle-outline'} size={19} color={TONES[x.tone][1]} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: fs(15), lineHeight: lh(20), color: C.ink, fontWeight: '700' }}>{x.title}</Text>
                  <Text style={textMuted}>{x.text}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.faint} />
              </PressScale>
            ))}
          </Panel>
        </FadeIn>
      ) : null}

      {!verified && store ? (
        <FadeIn delay={60} style={{ marginHorizontal: 14, marginTop: 12, flexDirection: 'row', gap: 10, backgroundColor: C.waitBg, borderRadius: R.md, padding: 12 }}>
          <Ionicons name="shield-half-outline" size={22} color={C.wait} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontWeight: '800', color: C.wait }}>{L('Boutique', 'Store')} : {STORE[store.status] ? L(STORE[store.status].fr, STORE[store.status].en) : store.status}</Text>
            <Text style={{ color: C.wait, fontSize: fs(13), lineHeight: lh(18) }}>{store.status_note || L('Vos produits deviennent visibles après la vérification de la boutique par l’équipe Elengi Mall.', 'Your products go live once Elengi Mall has verified your store.')}</Text>
          </View>
        </FadeIn>
      ) : null}

      <FadeIn delay={90} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginHorizontal: 14, marginTop: 12 }}>
        {k ? (
          <>
            <Kpi icon="receipt-outline" label={L('Commandes', 'Orders')} value={Number(k.orders.value) || 0} prev={Number(k.orders.prev) || 0} series={k.orders.series} color={C.blue} format={(v) => String(v)} onPress={() => router.push('/seller/orders')} />
            <Kpi icon="people-outline" label={L('Acheteurs', 'Buyers')} value={Number(k.buyers.value) || 0} prev={Number(k.buyers.prev) || 0} color={C.good} format={(v) => String(v)} onPress={() => router.push('/seller/clients')} />
            <Kpi icon="eye-outline" label={L('Visites des fiches', 'Product views')} value={Number(k.views.value) || 0} prev={Number(k.views.prev) || 0} series={k.views.series} color={C.ai} format={(v) => String(v)} onPress={() => router.push('/seller/products')} />
            <Kpi icon="chatbubbles-outline" label={L('Nouvelles conversations', 'New chats')} value={Number(k.conversations.value) || 0} prev={Number(k.conversations.prev) || 0} series={k.conversations.series} color={C.star} format={(v) => String(v)} onPress={() => router.push('/seller/messages')} />
          </>
        ) : [0, 1, 2, 3].map((i) => <Skeleton key={i} h={120} r={18} style={{ flexBasis: '48%', flexGrow: 1 }} />)}
      </FadeIn>

      <FadeIn delay={140}>
        <Panel title={L('Raccourcis', 'Shortcuts')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            <Action icon="add-circle-outline" label={L('Ajouter un produit', 'Add product')} color={C.brand} onPress={() => router.push('/seller/product/new')} />
            <Action icon="receipt-outline" label={L('Commandes', 'Orders')} color={C.blue} badge={(Number(pend.to_prepare) || 0) + (Number(pend.to_ship) || 0)} onPress={() => router.push('/seller/orders')} />
            <Action icon="chatbubbles-outline" label={L('Messages', 'Messages')} color={C.star} badge={Number(pend.unread_messages) || 0} onPress={() => router.push('/seller/messages')} />
            <Action icon="call-outline" label={L('Appels', 'Calls')} color={C.good} onPress={() => router.push('/seller/calls')} />
            <Action icon="people-outline" label={L('Clients', 'Customers')} color={C.ai} onPress={() => router.push('/seller/clients')} />
            <Action icon="cube-outline" label={L('Produits', 'Products')} color={C.deep} onPress={() => router.push('/seller/products')} />
            <Action icon="wallet-outline" label={L('Reversements', 'Payouts')} color={C.good} onPress={() => router.push('/seller/more')} />
            <Action icon="storefront-outline" label={L('Ma boutique', 'My store')} color={C.text} onPress={() => store && router.push(`/store/${store.id}`)} />
          </View>
        </Panel>
      </FadeIn>

      <FadeIn delay={180}>
        <Panel title={L('À traiter maintenant', 'To do now')}>
          {!o ? <Skeleton h={60} /> : todo.length === 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="checkmark-circle" size={24} color={C.good} />
              <Text style={[textMuted, { flex: 1 }]}>{L('Rien n’attend d’action. Les nouvelles commandes et messages apparaîtront ici.', 'Nothing needs you. New orders and messages will show up here.')}</Text>
            </View>
          ) : todo.map((x, i) => (
            <PressScale key={x.key} onPress={() => (x.go.startsWith('web:') ? router.push('/seller/more') : router.push(x.go as any))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingTop: i ? 10 : 6 }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={x.icon as any} size={19} color={C.brand} /></View>
              <Text style={{ flex: 1, fontSize: fs(14.5), color: C.ink, fontWeight: '600' }}>{x.text}</Text>
              <Text style={{ fontSize: fs(15), fontWeight: '900', color: C.brand }}>{x.n}</Text>
              <Ionicons name="chevron-forward" size={16} color={C.faint} />
            </PressScale>
          ))}
        </Panel>
      </FadeIn>

      <FadeIn delay={220}>
        <Panel title={L('Reversements', 'Payouts')}>
          {[
            { label: L('En séquestre', 'In escrow'), sub: L('Jusqu’à la livraison', 'Until delivery'), v: pay.held?.usd, color: C.star },
            { label: L('Libérables', 'Releasable'), sub: L('Livrées, en cours de versement', 'Delivered, being paid out'), v: pay.releasable?.usd, color: C.brand },
            { label: L('Versés', 'Paid out'), sub: L('Sur la période', 'This period'), v: pay.released?.usd, color: C.good },
          ].map((p, i, arr) => {
            const max = Math.max(1, ...arr.map((a) => Number(a.v) || 0));
            return (
              <View key={p.label} style={{ gap: 5 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View><Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14) }}>{p.label}</Text><Text style={textMuted}>{p.sub}</Text></View>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(15) }}>{money(p.v, 'USD')}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: C.paper, overflow: 'hidden' }}><View style={{ width: `${((Number(p.v) || 0) / max) * 100}%`, height: '100%', backgroundColor: p.color }} /></View>
              </View>
            );
          })}
        </Panel>
      </FadeIn>

      <FadeIn delay={260}>
        <Panel title={L('Produits les plus vendus', 'Best sellers')} action={L('Produits', 'Products')} onAction={() => router.push('/seller/products')}>
          {(o?.top_products ?? []).length === 0 ? <Text style={textMuted}>{L('Le classement apparaîtra après vos premières ventes payées.', 'The ranking appears after your first paid sales.')}</Text>
            : o.top_products.map((p: any) => (
              <PressScale key={p.id} onPress={() => router.push(`/seller/product/${p.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {p.image ? <Image source={publicUrl('product-media', p.image)} style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
                  : <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="cube-outline" size={20} color={C.brand} /></View>}
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{p.title}</Text><Text style={textMuted}>{L(`${p.sold} vendus`, `${p.sold} sold`)}</Text></View>
                <Text style={{ fontWeight: '800', color: C.ink }}>{p.revenue == null ? '—' : money(p.revenue, 'USD', true)}</Text>
              </PressScale>
            ))}
        </Panel>
      </FadeIn>

      <FadeIn delay={300}>
        <Panel title={L('Dernières commandes', 'Latest orders')} action={L('Toutes', 'All')} onAction={() => router.push('/seller/orders')}>
          {(o?.recent_orders ?? []).length === 0 ? <Text style={textMuted}>{L('Aucune commande pour l’instant. Une commande arrive quand un acheteur commande depuis son panier ou accepte votre devis.', 'No orders yet. An order arrives when a buyer checks out or accepts your quote.')}</Text>
            : o.recent_orders.map((r: any) => (
              <PressScale key={r.id} onPress={() => router.push('/seller/orders')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>N° {r.number}</Text>
                  <StatusPill map={ORDER} value={r.status} />
                </View>
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Text style={{ fontWeight: '900', color: C.ink }}>{money(r.total, r.currency)}</Text>
                  <Text style={textMuted}>{ago(r.created_at, lang)}</Text>
                </View>
              </PressScale>
            ))}
        </Panel>
      </FadeIn>

      {err && !o ? <Text style={[textMuted, { textAlign: 'center', padding: 16 }]}>{L('Statistiques indisponibles pour le moment. Tirez vers le bas pour réessayer.', 'Stats unavailable right now. Pull down to retry.')}</Text> : null}
      {o?.store ? (
        <Text style={[textMuted, { textAlign: 'center', marginTop: 14, paddingHorizontal: 20 }]}>
          {Number(o.store.rating_count) > 0 ? `★ ${Number(o.store.rating).toFixed(1)} (${o.store.rating_count}) · ` : ''}{L(`${o.store.followers ?? 0} abonnés · ${o.store.buyers ?? 0} acheteurs depuis l’ouverture`, `${o.store.followers ?? 0} followers · ${o.store.buyers ?? 0} buyers since opening`)}
        </Text>
      ) : null}
    </ScrollView>
  );
}
