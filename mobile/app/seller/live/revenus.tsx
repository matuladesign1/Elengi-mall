// Espace vendeur · Mes revenus Elengi Live : gains des cadeaux (aujourd'hui, semaine, mois, total), commission d'Elengi
// Mall, en attente pendant la période fixée par l'administration, disponible, retraits vers un compte de versement validé.
// Calculés par la base (live_earnings) ; une demande de retrait est vérifiée puis versée par l'équipe finance.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { dateLabel, pick, useApp } from '@/lib/app';
import { ListSkeleton, toast } from '@/components';
import { Button } from '@/ui';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const WST: Record<string, [string, string]> = {
  requested: ['Demandé', 'Requested'], approved: ['Validé', 'Approved'], paid: ['Versé', 'Paid'], rejected: ['Refusé', 'Rejected'], cancelled: ['Annulé', 'Cancelled'],
};
const OPS: Record<string, string> = { mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney' };

export default function LiveEarnings() {
  const L = useL();
  const money = useMoney();
  const { lang } = useApp();
  const { store } = useMyStore();
  const [e, setE] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    if (!store) return;
    const { data, error } = await supabase.rpc('live_earnings', { p_store: store.id });
    setErr(error?.message ?? null); setE(data ?? null);
    if (data?.accounts?.length && !account) setAccount((data.accounts.find((a: any) => a.ready) ?? data.accounts[0]).id);
  }, [store?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function withdraw() {
    if (!store || !account) return;
    const n = Number(amount.replace(',', '.'));
    if (!(n > 0)) return toast(L('Indiquez un montant.', 'Enter an amount.'), 'error');
    setBusy(true);
    const { error } = await supabase.rpc('live_withdraw_request', { p_store: store.id, p_amount: n, p_account: account });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    setAmount('');
    toast(L('Demande envoyée : l’équipe finance la vérifie avant le versement.', 'Request sent: the finance team checks it before paying.'));
    load();
  }
  function cancel(id: string) {
    Alert.alert(L('Annuler cette demande ?', 'Cancel this request?'), '', [{ text: L('Non', 'No'), style: 'cancel' }, {
      text: L('Annuler la demande', 'Cancel the request'), style: 'destructive', onPress: async () => {
        const { error } = await supabase.rpc('live_withdraw_cancel', { p_id: id });
        if (error) toast(error.message, 'error');
        load();
      },
    }]);
  }

  if (!e) return <View style={{ flex: 1, backgroundColor: C.paper }}>{err ? <Text style={{ color: C.danger, margin: 16 }}>{err}</Text> : <ListSkeleton n={4} />}</View>;
  const cells: [string, string][] = [
    [L('Aujourd’hui', 'Today'), money(e.today, 'USD')], [L('Cette semaine', 'This week'), money(e.week, 'USD')], [L('Ce mois', 'This month'), money(e.month, 'USD')],
    [L('Total net', 'Net total'), money(e.total, 'USD')], [L('Pièces reçues', 'Coins received'), String(e.coins ?? 0)], [L('Commission', 'Commission'), `${money(e.commission_usd, 'USD')} (${e.commission_pct} %)`],
  ];
  const ready = (e.accounts ?? []).filter((a: any) => a.ready);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}>
      <Panel>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, backgroundColor: C.goodBg, borderRadius: R.md, padding: 12 }}>
            <Text style={{ color: C.good, fontSize: fs(12.5) }}>{L('Disponible', 'Available')}</Text>
            <Text style={{ color: C.good, fontWeight: '900', fontSize: fs(22) }}>{money(e.available, 'USD')}</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: C.waitBg, borderRadius: R.md, padding: 12 }}>
            <Text style={{ color: C.wait, fontSize: fs(12.5) }}>{L('En attente', 'Pending')}</Text>
            <Text style={{ color: C.wait, fontWeight: '900', fontSize: fs(22) }}>{money(e.pending, 'USD')}</Text>
          </View>
        </View>
        <Text style={textMuted}>{L(`Les gains d’un cadeau deviennent disponibles ${e.hold_days} jours après sa réception.`, `Gift earnings become available ${e.hold_days} days after they are received.`)}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {cells.map(([k, x]) => (
            <View key={k} style={{ width: '48.5%', backgroundColor: C.paper, borderRadius: R.sm, padding: 10 }}>
              <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>{x}</Text><Text style={{ color: C.muted, fontSize: fs(11.5) }}>{k}</Text>
            </View>
          ))}
        </View>
      </Panel>

      <Panel title={L('Retirer mes gains', 'Withdraw my earnings')}>
        {!ready.length ? (
          <>
            <Text style={textMuted}>{(e.accounts ?? []).length ? L('Votre compte de versement sera utilisable après le délai de sécurité.', 'Your payout account will be usable after the security delay.') : L('Ajoutez d’abord un compte de versement (mobile money ou banque) dans Reversements et retraits.', 'First add a payout account (mobile money or bank) in Payouts and withdrawals.')}</Text>
            <Button kind="ghost" title={L('Mes revenus de la boutique', 'Store earnings')} onPress={() => router.push('/seller/revenus')} />
          </>
        ) : (
          <>
            {ready.map((a: any) => (
              <Pressable key={a.id} onPress={() => setAccount(a.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name={account === a.id ? 'radio-button-on' : 'radio-button-off'} size={22} color={account === a.id ? C.brand : C.muted} />
                <Text style={{ flex: 1, color: C.ink }}>{a.kind === 'bank' ? `${a.bank_name ?? L('Banque', 'Bank')}` : OPS[a.operator] ?? a.operator} · {a.holder} · •••• {a.last4}</Text>
              </Pressable>
            ))}
            <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={L(`Montant en $US (minimum ${e.min_withdrawal})`, `Amount in US$ (minimum ${e.min_withdrawal})`)} placeholderTextColor={C.muted}
              style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, height: 44, color: C.ink }} />
            <Button title={L('Demander le retrait', 'Request the withdrawal')} busy={busy} disabled={!account || Number(e.available) <= 0} onPress={withdraw} />
          </>
        )}
      </Panel>

      {(e.withdrawals ?? []).length ? (
        <Panel title={L('Mes retraits', 'My withdrawals')}>
          {e.withdrawals.map((w: any) => (
            <View key={w.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{money(w.amount, 'USD')} · {L(...(WST[w.status] ?? WST.requested))}</Text>
                <Text style={textMuted}>{dateLabel(w.created_at, lang, true)}{w.reference ? ` · ${L('réf.', 'ref.')} ${w.reference}` : ''}{w.reason ? ` · ${w.reason}` : ''}</Text>
              </View>
              {w.status === 'requested' ? <Pressable onPress={() => cancel(w.id)} hitSlop={8}><Text style={{ color: C.danger, fontWeight: '700' }}>{L('Annuler', 'Cancel')}</Text></Pressable> : null}
            </View>
          ))}
        </Panel>
      ) : null}

      <Panel title={L('Derniers cadeaux reçus', 'Latest gifts received')}>
        {(e.recent ?? []).length ? e.recent.map((g: any) => (
          <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ fontSize: 24 }}>{g.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.ink, fontWeight: '700' }} numberOfLines={1}>{pick(g.name, lang)} × {g.qty} · {g.sender ?? '—'}</Text>
              <Text style={textMuted}>{dateLabel(g.created_at, lang, true)} · {g.status === 'pending' ? L(`disponible le ${dateLabel(g.available_at, lang)}`, `available on ${dateLabel(g.available_at, lang)}`) : g.status === 'available' ? L('disponible', 'available') : L('annulé', 'reversed')}</Text>
            </View>
            <Text style={{ fontWeight: '900', color: C.good }}>{money(g.net_usd, 'USD')}</Text>
          </View>
        )) : <Text style={textMuted}>{L('Aucun cadeau reçu pour l’instant.', 'No gift received yet.')}</Text>}
      </Panel>
    </ScrollView>
  );
}
