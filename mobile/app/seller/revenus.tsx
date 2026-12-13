// Espace vendeur · Mes revenus : portefeuille de la boutique calculé par la base sur le grand livre (migration 0023) :
// disponible, en attente (avant livraison), bloqué (litige), revenus nets après commission, retraits, et chaque mouvement.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { supabase, WEB_URL } from '@/lib/supabase';
import { EmptyState, FadeIn, ListSkeleton, PressScale } from '@/components';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { Panel, ago, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { useApp } from '@/lib/app';

const KIND: Record<string, { fr: string; en: string }> = {
  order_payment: { fr: 'Commande payée', en: 'Order paid' },
  payout_releasable: { fr: 'Livrée : disponible', en: 'Delivered: available' },
  payout_paid: { fr: 'Versement reçu', en: 'Payout received' },
  payout_cancelled: { fr: 'Versement annulé', en: 'Payout cancelled' },
  dispute_block: { fr: 'Litige : bloqué', en: 'Dispute: on hold' },
  dispute_unblock: { fr: 'Fin de litige', en: 'Dispute closed' },
  refund: { fr: 'Remboursement', en: 'Refund' },
  subscription: { fr: 'Abonnement', en: 'Subscription' },
  ads: { fr: 'Elengi Ads', en: 'Elengi Ads' },
};
const ACC: Record<string, { fr: string; en: string }> = {
  seller_available: { fr: 'Disponible', en: 'Available' },
  seller_pending: { fr: 'En attente', en: 'Pending' },
  seller_blocked: { fr: 'Bloqué', en: 'On hold' },
};
const pct = (r: any) => (r == null ? '—' : `${Math.round(Number(r) * 100000) / 1000} %`);

export default function SellerRevenue() {
  const L = useL();
  const money = useMoney();
  const { lang } = useApp();
  const { store } = useMyStore();
  const [wallet, setWallet] = useState<any | null>(null);
  const [rates, setRates] = useState<any | null>(null);
  const [hist, setHist] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const [w, r, h] = await Promise.all([
      supabase.rpc('seller_wallet', { p_store: store.id }),
      supabase.rpc('store_commission_rates', { p_store: store.id }),
      supabase.rpc('seller_wallet_history', { p_store: store.id, p_limit: 60 }),
    ]);
    setErr(w.error?.message ?? h.error?.message ?? null);
    setWallet(w.data ?? null); setRates(r.data ?? null); setHist(h.data ?? []);
  }, [store?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!hist) return <ListSkeleton />;
  const curs: any[] = wallet?.currencies ?? [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      {err ? <Text style={{ color: C.danger }}>{err}</Text> : null}
      <Panel title={L(`Formule ${wallet?.plan?.name?.fr ?? ''}`, `${wallet?.plan?.name?.en ?? ''} plan`)}>
        <Text style={textMuted}>{L('Commission standard', 'Standard commission')} : <Text style={{ fontWeight: '800', color: C.ink }}>{pct(rates?.standard?.rate)}</Text>
          {'  ·  '}B2B : <Text style={{ fontWeight: '800', color: C.ink }}>{pct(rates?.b2b?.rate)}</Text></Text>
        {(rates?.special ?? []).map((r: any, i: number) => (
          <Text key={i} style={textMuted}>{pct(r.rate)} · {r.product ?? r.category?.fr ?? L('Votre boutique', 'Your store')}{r.is_promo ? L(' · promotion', ' · promotion') : ''}</Text>
        ))}
        <Text style={[textMuted, { marginTop: 4 }]}>{L('Le taux est figé au paiement de chaque commande.', 'The rate is locked when each order is paid.')}</Text>
      </Panel>

      {!curs.length ? <EmptyState icon="wallet-outline" title={L('Aucun revenu pour l’instant', 'No earnings yet')} text={L('Votre première commande payée apparaîtra ici.', 'Your first paid order will show here.')} /> : null}
      {curs.map((w) => (
        <FadeIn key={w.currency} style={[{ backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 10 }, shadow]}>
          <Text style={{ fontWeight: '900', fontSize: fs(15), color: C.ink }}>Seller Wallet · {w.currency}</Text>
          <View>
            <Text style={textMuted}>{L('Disponible au retrait', 'Available to withdraw')}</Text>
            <Text style={{ fontSize: fs(28), fontWeight: '900', color: Number(w.available) < 0 ? C.danger : C.ink }}>{money(w.available, w.currency)}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[[L('En attente', 'Pending'), w.pending], [L('Bloqué', 'On hold'), w.blocked], [L('Revenus nets', 'Net earnings'), w.earned],
              [L('Commission', 'Commission'), w.commission], [L('Retraits', 'Withdrawn'), w.withdrawn], [L('Remboursé', 'Refunded'), w.refunded]].map(([k, v]: any) => (
              <View key={k} style={{ backgroundColor: C.paper, borderRadius: R.md, padding: 10, minWidth: '30%', flexGrow: 1 }}>
                <Text style={[textMuted, { fontSize: fs(12) }]}>{k}</Text>
                <Text style={{ fontWeight: '800', color: C.ink }}>{money(v, w.currency)}</Text>
              </View>
            ))}
          </View>
          <PressScale onPress={() => Linking.openURL(`${WEB_URL}/vendeur/reversements`)} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ color: C.white, fontWeight: '800' }}>{L('Retirer mon argent', 'Withdraw my money')}</Text>
          </PressScale>
        </FadeIn>
      ))}

      <Panel title={L('Historique', 'History')}>
        {!hist.length ? <Text style={textMuted}>{L('Aucun mouvement.', 'No movements.')}</Text> : hist.map((h, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>{KIND[h.kind] ? L(KIND[h.kind].fr, KIND[h.kind].en) : h.kind}{h.order_number ? ` · ${h.order_number}` : ''}</Text>
              <Text style={[textMuted, { fontSize: fs(12) }]}>{ACC[h.account] ? L(ACC[h.account].fr, ACC[h.account].en) : h.account} · {ago(h.at, lang)}</Text>
            </View>
            <Text style={{ fontWeight: '800', color: Number(h.amount) < 0 ? C.danger : C.good }}>{Number(h.amount) > 0 ? '+' : ''}{money(h.amount, h.currency)}</Text>
          </View>
        ))}
      </Panel>
    </ScrollView>
  );
}
