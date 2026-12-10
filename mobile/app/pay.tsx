// Paiement des commandes : montant, référence à indiquer et coordonnées du virement publiées par Elengi Mall.
// Aucun paiement n'est simulé : la commande passe « payée » seulement quand l'équipe a confirmé la réception des fonds.
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { SignedOut, Card, FadeIn, ListSkeleton, PrimaryButton, sx, toast } from '@/components';
import { StatusPill } from '@/orders';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

const BANK_FIELDS = ['beneficiary', 'bank', 'account', 'iban', 'swift', 'branch', 'currency'];

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useApp();
  return (
    <Pressable onPress={async () => { await Clipboard.setStringAsync(value); toast(t('copied')); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
      <Text style={{ width: 110, color: C.muted, fontSize: fs(13.5) }}>{label}</Text>
      <Text style={{ flex: 1, color: C.ink, fontWeight: '700', fontSize: fs(15) }} selectable>{value}</Text>
      <Ionicons name="copy-outline" size={17} color={C.muted} />
    </Pressable>
  );
}

export default function Pay() {
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const { t, userId, lang, money } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const list = String(ids ?? '').split(',').filter(Boolean);

  const load = () => Promise.all(list.map((id) => supabase.rpc('payment_instructions', { p_order: id }).then(({ data }) => data)))
    .then((r) => setRows(r.filter(Boolean)));
  useEffect(() => {
    load();
    const ch = supabase.channel(`pay-${list.join('-').slice(0, 60)}`);
    list.forEach((id) => ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () => load()));
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [ids]);

  if (!userId) return <SignedOut icon="card-outline" />;
  if (!rows) return <ListSkeleton n={4} />;
  const bank = rows.find((r) => r.bank)?.bank ?? null;
  const email = rows.find((r) => typeof r.support_email === 'string')?.support_email ?? null;
  const pending = rows.filter((r) => r.order.status === 'pending_payment');
  const totals: Record<string, number> = {};
  for (const r of pending) totals[r.order.currency] = (totals[r.order.currency] ?? 0) + Number(r.order.total);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <FadeIn>
        <View style={{ backgroundColor: C.white, padding: 18, gap: 8, alignItems: 'center' }}>
          <Ionicons name={pending.length ? 'time-outline' : 'checkmark-circle'} size={46} color={pending.length ? C.wait : C.good} />
          <Text style={[sx.h1, { textAlign: 'center' }]}>{pending.length ? t('order_registered') : t('payment_confirmed')}</Text>
          <Text style={[sx.body, { textAlign: 'center' }]}>{pending.length ? t('order_registered_sub') : t('payment_confirmed_sub')}</Text>
          {Object.entries(totals).map(([cur, v]) => <Text key={cur} style={{ fontSize: fs(26), fontWeight: '800', color: C.ink }}>{money(v, cur)}</Text>)}
        </View>
      </FadeIn>

      {rows.map((r) => (
        <Card key={r.order.id} title={r.store?.name ?? r.order.number} onAction={() => router.push(`/order/${r.order.id}`)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{r.order.number}</Text>
            <StatusPill s={r.order.status} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: C.text }}>{t('amount_to_pay')}</Text>
            <Text style={{ fontWeight: '800', color: C.ink }}>{money(r.order.total, r.order.currency)}</Text>
          </View>
          {r.order.status === 'pending_payment' && <CopyRow label={t('payment_reference')} value={r.order.number} />}
        </Card>
      ))}

      {pending.length > 0 && (
        <Card title={t('pm_bank_transfer')}>
          {bank ? (
            <>
              {BANK_FIELDS.filter((k) => bank[k]).map((k) => <CopyRow key={k} label={t(`bank_${k}`)} value={String(bank[k])} />)}
              {bank.note ? <Text style={sx.body}>{typeof bank.note === 'object' ? pick(bank.note, lang) : String(bank.note)}</Text> : null}
              <View style={{ backgroundColor: C.waitBg, borderRadius: R.sm, padding: 10 }}>
                <Text style={{ color: C.wait, fontSize: fs(13.5) }}>{t('transfer_reference_note')}</Text>
              </View>
            </>
          ) : (
            <View style={{ gap: 8 }}>
              <Text style={sx.body}>{t('bank_details_pending')}</Text>
              {email ? <Text style={sx.small}>{t('support_contact', email)}</Text> : null}
            </View>
          )}
          <Text style={sx.small}>{t('payment_confirm_note')}</Text>
        </Card>
      )}

      <View style={{ padding: 12, gap: 10 }}>
        <PrimaryButton title={t('my_orders')} icon="receipt-outline" onPress={() => router.replace('/orders')} />
        <PrimaryButton title={t('contact_support')} icon="headset-outline" tone="outline" onPress={() => router.push('/support')} />
      </View>
    </ScrollView>
  );
}
