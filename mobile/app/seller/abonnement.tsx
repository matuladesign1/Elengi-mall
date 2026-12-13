// Espace vendeur · Mon abonnement (migration 0024) : formule en cours, limites, choix d'une formule payante, factures.
// Rien n'est prélevé : choisir une formule crée une facture, et la formule s'active quand le paiement est constaté.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { supabase, WEB_URL } from '@/lib/supabase';
import { FadeIn, ListSkeleton, PressScale } from '@/components';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';

const pct = (r: any) => (r == null ? '—' : `${Math.round(Number(r) * 100000) / 1000} %`);
const day = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');
const INV: Record<string, { fr: string; en: string; color: string }> = {
  open: { fr: 'À payer', en: 'To pay', color: C.brand },
  paid: { fr: 'Payée', en: 'Paid', color: C.good },
  void: { fr: 'Annulée', en: 'Cancelled', color: C.muted },
  expired: { fr: 'Expirée', en: 'Expired', color: C.muted },
};

export default function SellerSubscription() {
  const L = useL();
  const money = useMoney();
  const { store } = useMyStore();
  const [d, setD] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const r = await supabase.rpc('seller_subscription', { p_store: store.id });
    setErr(r.error?.message ?? null);
    setD(r.data ?? {});
  }, [store?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const call = async (fn: string, args: any, ok: string) => {
    setBusy(true);
    const r = await supabase.rpc(fn, args);
    setBusy(false);
    if (r.error) { Alert.alert(L('Impossible', 'Not possible'), r.error.message); return; }
    Alert.alert(ok);
    load();
  };
  const choose = (p: any, period: 'month' | 'year') => {
    const price = period === 'year' ? p.price_year : p.price_month;
    Alert.alert(
      L(`Passer en ${p.name?.fr}`, `Switch to ${p.name?.en ?? p.name?.fr}`),
      L(`Une facture de ${money(price, p.currency)} sera créée. Rien n’est prélevé : la formule s’active quand votre paiement est reçu.`,
        `An invoice of ${money(price, p.currency)} will be created. Nothing is charged: the plan starts once your payment is received.`),
      [{ text: L('Non', 'No'), style: 'cancel' },
       { text: L('Créer la facture', 'Create invoice'), onPress: () => call('subscribe_plan', { p_store: store!.id, p_plan: p.key, p_period: period }, L('Facture créée', 'Invoice created')) }]);
  };

  if (!d) return <ListSkeleton />;
  const plans: any[] = d.plans ?? [];
  const current = plans.find((p) => p.key === d.plan_key);
  const sub = d.subscription;
  const open = d.open_invoice;
  const owner = !!d.is_owner;
  const lim = current?.limits ?? {};

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      {err ? <Text style={{ color: C.danger }}>{err}</Text> : null}
      <Panel title={L(`Formule ${current?.name?.fr ?? d.plan_key ?? ''}`, `${current?.name?.en ?? d.plan_key ?? ''} plan`)}>
        <Text style={textMuted}>
          {sub ? (sub.cancel_at_period_end
            ? L(`Active jusqu’au ${day(sub.current_period_end)}, puis retour en Free`, `Active until ${day(sub.current_period_end)}, then back to Free`)
            : L(`Payée jusqu’au ${day(sub.current_period_end)}`, `Paid until ${day(sub.current_period_end)}`))
            : d.plan_key === 'free' ? L('Gratuite, sans engagement', 'Free, no commitment') : L('Attribuée par l’équipe Elengi Mall', 'Set by the Elengi Mall team')}
        </Text>
        <Text style={textMuted}>{L('Commission', 'Commission')} : <Text style={{ fontWeight: '800', color: C.ink }}>{pct(current?.commission)}</Text></Text>
        <Text style={textMuted}>{L('Produits', 'Products')} : {d.usage?.products ?? 0}{lim.max_products != null ? ` / ${lim.max_products}` : ''}  ·  {L('Équipe', 'Team')} : {d.usage?.team ?? 0}{lim.max_team != null ? ` / ${lim.max_team}` : ''}</Text>
        {owner && sub ? (
          <PressScale disabled={busy} onPress={() => sub.cancel_at_period_end
            ? call('resume_subscription', { p_store: store!.id }, L('Abonnement repris', 'Subscription resumed'))
            : Alert.alert(L('Ne pas renouveler ?', 'Stop renewal?'), L('La formule reste active jusqu’à la fin de la période payée.', 'The plan stays active until the end of the paid period.'),
                [{ text: L('Non', 'No'), style: 'cancel' }, { text: L('Ne pas renouveler', 'Stop renewal'), style: 'destructive', onPress: () => call('cancel_subscription', { p_store: store!.id }, L('Abonnement annulé', 'Subscription cancelled')) }])}
            style={{ marginTop: 8, borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingVertical: 9, alignItems: 'center' }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{sub.cancel_at_period_end ? L('Reprendre l’abonnement', 'Resume subscription') : L('Ne pas renouveler', 'Stop renewal')}</Text>
          </PressScale>
        ) : null}
      </Panel>

      {open ? (
        <FadeIn style={[{ backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 8 }, shadow]}>
          <Text style={{ fontWeight: '900', fontSize: fs(15), color: C.ink }}>{L('Facture à payer', 'Invoice to pay')} · {open.number}</Text>
          <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink }}>{money(open.amount, open.currency)}</Text>
          <Text style={textMuted}>{L(`À payer avant le ${day(open.due_at)}, avec ${open.number} en motif. La formule s’active dès que le paiement est reçu.`,
            `Pay before ${day(open.due_at)} with ${open.number} as reference. The plan starts once payment is received.`)}</Text>
          <PressScale onPress={() => Linking.openURL(`${WEB_URL}/vendeur/abonnement/facture/${open.id}`)} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ color: C.white, fontWeight: '800' }}>{L('Voir la facture et les coordonnées', 'See invoice and payment details')}</Text>
          </PressScale>
        </FadeIn>
      ) : null}

      {plans.map((p) => {
        const paid = Number(p.price_month) > 0 || Number(p.price_year ?? 0) > 0;
        const isCurrent = p.key === d.plan_key;
        return (
          <Panel key={p.key} title={`${L(p.name?.fr, p.name?.en ?? p.name?.fr)}${isCurrent ? L(' · votre formule', ' · your plan') : ''}`}>
            <Text style={{ fontWeight: '800', color: C.ink }}>
              {paid ? `${money(p.price_month, p.currency)} / ${L('mois', 'month')}${p.price_year ? `  ·  ${money(p.price_year, p.currency)} / ${L('an', 'year')}` : ''}` : L('Gratuit', 'Free')}
            </Text>
            <Text style={textMuted}>{L('Commission', 'Commission')} {pct(p.commission)} · {p.limits?.max_products != null ? L(`${p.limits.max_products} produits`, `${p.limits.max_products} products`) : L('produits sans limite', 'unlimited products')}</Text>
            {owner && paid ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {Number(p.price_month) > 0 ? (
                  <PressScale disabled={busy} onPress={() => choose(p, 'month')} style={{ flex: 1, backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 9, alignItems: 'center' }}>
                    <Text style={{ color: C.white, fontWeight: '800' }}>{L('Au mois', 'Monthly')}</Text>
                  </PressScale>) : null}
                {Number(p.price_year ?? 0) > 0 ? (
                  <PressScale disabled={busy} onPress={() => choose(p, 'year')} style={{ flex: 1, borderWidth: 1, borderColor: C.brand, borderRadius: R.pill, paddingVertical: 9, alignItems: 'center' }}>
                    <Text style={{ color: C.brand, fontWeight: '800' }}>{L('À l’année', 'Yearly')}</Text>
                  </PressScale>) : null}
              </View>
            ) : null}
          </Panel>
        );
      })}
      {!owner ? <Text style={textMuted}>{L('Seul le propriétaire de la boutique peut changer de formule.', 'Only the store owner can change the plan.')}</Text> : null}

      <Panel title={L('Factures', 'Invoices')}>
        {!(d.invoices ?? []).length ? <Text style={textMuted}>{L('Aucune facture.', 'No invoices.')}</Text> : d.invoices.map((i: any, k: number) => (
          <PressScale key={i.id} onPress={() => Linking.openURL(`${WEB_URL}/vendeur/abonnement/facture/${i.id}`)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: k ? 1 : 0, borderTopColor: C.line, gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>{i.number}</Text>
              <Text style={[textMuted, { fontSize: fs(12) }]}>{i.period_start ? `${day(i.period_start)} → ${day(i.period_end)}` : day(i.created_at)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{money(i.amount, i.currency)}</Text>
              <Text style={{ fontSize: fs(12), fontWeight: '700', color: INV[i.status]?.color ?? C.muted }}>{INV[i.status] ? L(INV[i.status].fr, INV[i.status].en) : i.status}</Text>
            </View>
          </PressScale>
        ))}
      </Panel>
    </ScrollView>
  );
}
