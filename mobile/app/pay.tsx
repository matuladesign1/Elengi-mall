// Paiement des commandes : carte enregistrée en un geste, nouvelle carte, mobile money ou virement bancaire.
// Aucun paiement n'est simulé : la commande passe « payée » seulement quand le serveur a lu le paiement chez le
// prestataire (Stripe, CinetPay) ou quand l'équipe a confirmé la réception d'un virement.
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { Checkbox, SignedOut, Card, FadeIn, ListSkeleton, PrimaryButton, sx, toast } from '@/components';
import { StatusPill } from '@/orders';
import { brandLabel, cardExpired, cardExpiry, MethodRow, mobileOk, payAmount, SecureNote, usePayConfig, useSavedCards, verifyAttempt } from '@/payments';
import { openSecurePage } from '@/securepay';
import { C, R, fs, sz } from '@/theme';
import { Text } from '@/text';
import { PayLogo, PayLogos } from '@/paylogo';

const BANK_FIELDS = ['beneficiary', 'bank', 'account', 'iban', 'swift', 'branch', 'currency'];
type Notice = { tone: 'wait' | 'bad'; text: string; recheck?: boolean } | null;

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useApp();
  return (
    <Pressable onPress={async () => { await Clipboard.setStringAsync(value); toast(t('copied')); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
      <Text style={{ width: 110, color: C.muted, fontSize: fs(13.5) }}>{label}</Text>
      <Text style={{ flex: 1, color: C.ink, fontWeight: '700', fontSize: fs(15) }} selectable>{value}</Text>
      <Ionicons name="copy-outline" size={sz(17)} color={C.muted} />
    </Pressable>
  );
}

export default function Pay() {
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const { t, userId, lang } = useApp();
  const cfg = usePayConfig(userId);
  const { cards } = useSavedCards(userId, !!cfg?.card);
  const [rows, setRows] = useState<any[] | null>(null);
  const [method, setMethod] = useState<string | null>(null); // card:<id> · new · mobile · bank
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [lastAttempt, setLastAttempt] = useState<string | null>(null);
  const list = useMemo(() => String(ids ?? '').split(',').filter(Boolean), [ids]);

  const load = useCallback(() => Promise.all(list.map((id) => supabase.rpc('payment_instructions', { p_order: id }).then(({ data }) => data)))
    .then((r) => setRows(r.filter(Boolean))), [list]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`pay-${list.join('-').slice(0, 60)}`);
    list.forEach((id) => ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () => load()));
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  // Moyen proposé d'abord : la carte par défaut, sinon une nouvelle carte, le mobile money, puis le virement
  useEffect(() => {
    if (method || cfg === undefined || (cfg?.card && cards === null)) return;
    const def = cards?.find((c) => c.is_default && !cardExpired(c)) ?? cards?.find((c) => !cardExpired(c));
    setMethod(cfg?.card ? (def ? `card:${def.id}` : 'new') : cfg?.mobile ? 'mobile' : 'bank');
  }, [cfg, cards, method]);

  if (!userId) return <SignedOut icon="card-outline" />;
  if (!rows) return <ListSkeleton n={4} />;
  const bank = rows.find((r) => r.bank)?.bank ?? null;
  const email = rows.find((r) => typeof r.support_email === 'string')?.support_email ?? null;
  const pending = rows.filter((r) => r.order.status === 'pending_payment');
  // Une devise = un paiement : le serveur refuse de mélanger les devises
  const groups: { cur: string; total: number; ids: string[] }[] = [];
  for (const r of pending) {
    const g = groups.find((x) => x.cur === r.order.currency);
    if (g) { g.total += Number(r.order.total); g.ids.push(r.order.id); } else groups.push({ cur: r.order.currency, total: Number(r.order.total), ids: [r.order.id] });
  }
  const online = !!(cfg?.card || cfg?.mobile);
  const mobileAll = groups.every((g) => mobileOk(g.cur, g.total));

  const verify = async (attempt: string, mobile: boolean) => {
    setChecking(true);
    try {
      const v = await verifyAttempt(attempt, mobile ? 20 : 12, 2500);
      await load();
      if (v.status === 'succeeded') { setNotice(null); setLastAttempt(null); toast(t('payment_confirmed')); }
      else if (v.status === 'attention') setNotice({ tone: 'wait', text: t('pay_attention_msg') });
      else if (v.status === 'pending') setNotice({ tone: 'wait', text: t('pay_still_pending'), recheck: true });
      else { setNotice({ tone: 'bad', text: v.error ?? t('pay_failed_msg') }); setLastAttempt(null); }
    } finally { setChecking(false); }
  };

  const pay = async (g: { cur: string; ids: string[] }) => {
    if (!method || busy || checking) return;
    setBusy(g.cur); setNotice(null);
    try {
      const mobile = method === 'mobile';
      const body = method.startsWith('card:') ? { action: 'pay_card', orders: g.ids, card_id: method.slice(5), lang }
        : method === 'new' ? { action: 'pay_card', orders: g.ids, save, lang } : { action: 'pay_mobile', orders: g.ids, lang };
      const r = await callFunction('payments', body);
      if (r.error || !r.data) { setNotice({ tone: 'bad', text: r.error === 'not_configured' ? t('pay_unavailable') : (r.error ?? t('error')) }); return; }
      const attempt: string | undefined = r.data.attempt_id;
      if (attempt) setLastAttempt(attempt);
      if (r.data.status === 'failed') { setNotice({ tone: 'bad', text: r.data.error ?? t('pay_failed_msg') }); return; }
      if (r.data.status === 'redirect' && r.data.url) {
        const res = await openSecurePage(r.data.url, r.data.return_url ?? cfg?.return_url ?? '');
        if (res.etat === 'annule') { setNotice({ tone: 'wait', text: t('pay_cancelled_msg') }); return; }
      }
      if (attempt) await verify(attempt, mobile);
    } finally { setBusy(null); }
  };

  const methodRows = (
    <View style={{ gap: 10 }}>
      {cfg?.card && (cards ?? []).map((c) => (
        <MethodRow key={c.id} logo={<PayLogo id={c.brand} h={26} />} title={t('card_ending', c.last4)} label={`${brandLabel(c.brand)} ${t('card_ending', c.last4)}`} selected={method === `card:${c.id}`}
          sub={cardExpired(c) ? t('card_expired') : t('card_expires', cardExpiry(c))} disabled={cardExpired(c)} badge={c.is_default ? t('card_default') : undefined}
          onPress={() => setMethod(`card:${c.id}`)} />
      ))}
      {cfg?.card && (
        <MethodRow icon="add-circle-outline" title={t('new_card')} subNode={<PayLogos ids={['visa', 'mastercard', 'amex']} h={16} />} label={`${t('new_card')}, ${t('add_card_sub')}`} selected={method === 'new'} onPress={() => setMethod('new')} />
      )}
      {method === 'new' && <Checkbox value={save} onChange={setSave} label={t('save_card')} />}
      {cfg?.mobile && (
        <MethodRow icon="phone-portrait-outline" title={t('pm_mobile_money')} subNode={<PayLogos ids={['mobile_money']} h={16} />} label={`${t('pm_mobile_money')}, ${t('mobile_money_sub')}`} selected={method === 'mobile'} onPress={() => setMethod('mobile')} />
      )}
      {method === 'mobile' && !mobileAll && <Text style={[sx.small, { color: C.wait }]}>{t('mobile_limits')}</Text>}
      <MethodRow logo={<PayLogo id="bank_transfer" h={26} />} title={t('pm_bank_transfer')} sub={t('bank_transfer_sub')} selected={method === 'bank'} onPress={() => setMethod('bank')} />
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <FadeIn>
        <View style={{ backgroundColor: C.white, padding: 18, gap: 8, alignItems: 'center' }}>
          <Ionicons name={pending.length ? 'time-outline' : 'checkmark-circle'} size={sz(46)} color={pending.length ? C.wait : C.good} />
          <Text style={[sx.h1, { textAlign: 'center' }]}>{pending.length ? t('order_registered') : t('payment_confirmed')}</Text>
          <Text style={[sx.body, { textAlign: 'center' }]}>{pending.length ? t('order_registered_sub') : t('payment_confirmed_sub')}</Text>
          {groups.map((g) => <Text key={g.cur} style={{ fontSize: fs(26), fontWeight: '800', color: C.ink }}>{payAmount(g.total, g.cur, lang)}</Text>)}
        </View>
      </FadeIn>

      {pending.length > 0 && (
        <Card title={t('choose_method')}>
          {cfg === undefined ? <ListSkeleton n={2} /> : methodRows}
          {cfg === null && <Text style={[sx.small, { color: C.wait }]}>{t('pay_unavailable')}</Text>}
          {checking && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.paper, borderRadius: R.sm, padding: 10 }}>
              <ActivityIndicator color={C.brand} />
              <Text style={{ flex: 1, color: C.text }}>{t('pay_checking')}</Text>
            </View>
          )}
          {notice && !checking && (
            <View style={{ gap: 8, backgroundColor: notice.tone === 'bad' ? '#FCE3E6' : C.waitBg, borderRadius: R.sm, padding: 10 }}>
              <Text style={{ color: notice.tone === 'bad' ? C.danger : C.wait, fontSize: fs(14) }}>{notice.text}</Text>
              {notice.recheck && lastAttempt ? (
                <Pressable onPress={() => verify(lastAttempt, method === 'mobile')} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: C.deep, fontWeight: '800' }}>{t('pay_check_again')}</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          {method && method !== 'bank' && groups.length > 1 && <Text style={sx.small}>{t('pay_separately')}</Text>}
          {method && method !== 'bank' && groups.map((g) => (
            <PrimaryButton key={g.cur} title={t('pay_amount', payAmount(g.total, g.cur, lang))} icon={method === 'mobile' ? 'phone-portrait-outline' : 'lock-closed'}
              busy={busy === g.cur} disabled={!!busy || checking || (method === 'mobile' && !mobileOk(g.cur, g.total))} onPress={() => pay(g)} />
          ))}
          {method && method !== 'bank' && online && <SecureNote text={t('pay_secure_note')} />}
        </Card>
      )}

      {pending.length > 0 && method === 'bank' && (
        <Card title={t('pm_bank_transfer')}>
          {bank ? (
            <>
              {BANK_FIELDS.filter((k) => bank[k]).map((k) => <CopyRow key={k} label={t(`bank_${k}`)} value={String(bank[k])} />)}
              {pending.map((r) => <CopyRow key={r.order.id} label={t('payment_reference')} value={r.order.number} />)}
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

      {rows.map((r) => (
        <Card key={r.order.id} title={r.store?.name ?? r.order.number} onAction={() => router.push(`/order/${r.order.id}`)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{r.order.number}</Text>
            <StatusPill s={r.order.status} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: C.text }}>{t('amount_to_pay')}</Text>
            <Text style={{ fontWeight: '800', color: C.ink }}>{payAmount(Number(r.order.total), r.order.currency, lang)}</Text>
          </View>
        </Card>
      ))}

      <View style={{ padding: 12, gap: 10 }}>
        <PrimaryButton title={t('my_orders')} icon="receipt-outline" tone="outline" onPress={() => router.replace('/orders')} />
        {cfg?.card ? <PrimaryButton title={t('my_cards')} icon="card-outline" tone="outline" onPress={() => router.push('/payment-methods')} /> : null}
        <PrimaryButton title={t('contact_support')} icon="headset-outline" tone="outline" onPress={() => router.push('/support')} />
      </View>
    </ScrollView>
  );
}
