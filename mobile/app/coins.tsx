// Elengi Coins : solde (pièces achetées et pièces offertes), packs et montant personnalisé fixés par l'administration,
// paiement par carte ou mobile money (serveur de paiement) ou par virement constaté par l'équipe, commandes à payer et
// historique. Les pièces ne sont créditées qu'après la confirmation du paiement par le serveur : jamais par l'appli.
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase, WEB_URL } from '@/lib/supabase';
import { dateLabel, pick, useApp } from '@/lib/app';
import { EmptyState, ListSkeleton, SignedOut, toast } from '@/components';
import { Button } from '@/ui';
import { MethodRow, usePayConfig, verifyAttempt } from '@/payments';
import { openSecurePage } from '@/securepay';
import { C, R, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';

const BANK: Record<string, [string, string]> = {
  beneficiary: ['Bénéficiaire', 'Beneficiary'], bank: ['Banque', 'Bank'], account: ['Compte', 'Account'], iban: ['IBAN', 'IBAN'],
  swift: ['SWIFT/BIC', 'SWIFT/BIC'], branch: ['Agence', 'Branch'], currency: ['Devise', 'Currency'],
};
const KIND: Record<string, string> = { purchase: 'co_k_purchase', gift_sent: 'co_k_gift', promo_grant: 'co_k_promo', refund: 'co_k_refund', adjustment: 'co_k_reversal' };

export default function Coins() {
  const { t, lang, money, userId, requireAuth } = useApp();
  const cfg = usePayConfig(userId);
  const [shop, setShop] = useState<any>(null);
  const [hist, setHist] = useState<any>(null);
  const [pack, setPack] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [channel, setChannel] = useState<'card' | 'mobile' | 'bank' | null>(null);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'wait' | 'bad'; text: string } | null>(null);
  const [bank, setBank] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const [a, b] = await Promise.all([supabase.rpc('coin_shop'), supabase.rpc('coin_history', { p_limit: 60 })]);
    setShop(a.data ?? null); setHist(b.data ?? null);
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!userId) return <View style={{ flex: 1, backgroundColor: C.paper }}><Stack.Screen options={{ title: t('co_title') }} /><SignedOut icon="logo-bitcoin" /></View>;

  const packs: any[] = shop?.packs ?? [];
  const rate = Number(shop?.coins_per_usd) || 3;
  const min = Number(shop?.custom_min_coins) || 3, max = Number(shop?.custom_max_coins) || 30000;
  const customN = Math.floor(Number(custom.replace(/\s/g, '')) || 0);
  const chosen = pack ? packs.find((p) => p.id === pack) : customN >= min && customN <= max ? { coins: customN, price: Math.ceil((customN / rate) * 100) / 100, currency: 'USD' } : null;
  const hasBank = shop?.bank && typeof shop.bank === 'object' && Object.keys(shop.bank).length > 0;

  async function buy() {
    if (!requireAuth() || !chosen || !channel) return;
    setBusy(true); setNotice(null); setBank(null);
    try {
      const { data: o, error } = await supabase.rpc('coin_order_create', pack ? { p_pack: pack } : { p_custom_coins: customN });
      if (error || !o) { setNotice({ tone: 'bad', text: error?.message ?? t('co_failed') }); return; }
      if (channel === 'bank') { setBank(o); load(); return; }
      const r = await callFunction<any>('payments', { action: 'pay_purpose', purpose: 'coins', id: o.id, channel, phone: phone || undefined, return_to: 'coins', lang });
      if (r.error || !r.data?.url) { setNotice({ tone: 'bad', text: r.error === 'not_configured' ? t('co_unavailable') : (r.error ?? t('co_failed')) }); return; }
      const res = await openSecurePage(r.data.url, `${WEB_URL}/paiement/retour`);
      if (res.etat === 'annule') { setNotice({ tone: 'bad', text: t('co_failed') }); return; }
      if (r.data.attempt_id) {
        setNotice({ tone: 'wait', text: t('co_pending') });
        const v = await verifyAttempt(r.data.attempt_id, channel === 'mobile' ? 24 : 12, 2500);
        setNotice(v.status === 'succeeded' ? { tone: 'ok', text: t('co_paid', o.coins) } : v.status === 'pending' || v.status === 'attention' ? { tone: 'wait', text: t('co_pending') } : { tone: 'bad', text: v.error ?? t('co_failed') });
      }
      load();
    } finally { setBusy(false); }
  }
  async function cancel(id: string) {
    const { error } = await supabase.rpc('coin_order_cancel', { p_order: id });
    if (error) return toast(error.message, 'error');
    load();
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <Stack.Screen options={{ title: t('co_title') }} />
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}>
        {!shop ? <ListSkeleton n={4} /> : (
          <>
            <View style={{ backgroundColor: C.ink, borderRadius: R.lg, padding: 16, gap: 4 }}>
              <Text style={{ color: '#ffffffaa', fontSize: fs(13) }}>{t('co_balance')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="logo-bitcoin" size={30} color="#FFD34D" />
                <Text style={{ color: C.white, fontSize: fs(30), fontWeight: '900' }}>{Number(shop.wallet?.total ?? 0).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}</Text>
              </View>
              <Text style={{ color: '#ffffffcc', fontSize: fs(13) }}>{t('co_purchased', shop.wallet?.purchased ?? 0)} · {t('co_promo', shop.wallet?.promo ?? 0)}</Text>
              <Text style={{ color: '#ffffff88', fontSize: fs(12) }}>{t('co_rate', rate)}</Text>
            </View>

            <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 10 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('co_packs')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {packs.map((k) => (
                  <Pressable key={k.id} onPress={() => { setPack(k.id); setCustom(''); }} accessibilityRole="radio" accessibilityState={{ selected: pack === k.id }}
                    style={{ width: '31.5%', alignItems: 'center', paddingVertical: 12, gap: 3, borderRadius: 12, borderWidth: 1.5, borderColor: pack === k.id ? C.brand : C.line, backgroundColor: pack === k.id ? C.mist : C.white }}>
                    <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(17) }}>{Number(k.coins).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}</Text>
                    <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{money(k.price, k.currency)}</Text>
                    {k.label ? <Text style={{ color: C.brand, fontSize: fs(11), fontWeight: '800' }} numberOfLines={1}>{k.label}</Text> : null}
                  </Pressable>
                ))}
              </View>
              <Text style={{ fontWeight: '700', color: C.ink }}>{t('co_custom')}</Text>
              <TextInput value={custom} onChangeText={(v) => { setCustom(v.replace(/[^0-9]/g, '')); setPack(null); }} keyboardType="number-pad" placeholder={t('co_custom_ph', min, max)} placeholderTextColor={C.muted}
                style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, height: 44, fontSize: fs(15), color: C.ink }} />
            </View>

            {chosen ? (
              <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 8 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('co_how')}</Text>
                <MethodRow icon="card-outline" title={t('co_card')} selected={channel === 'card'} onPress={() => setChannel('card')} disabled={cfg ? !cfg.card : false} sub={cfg && !cfg.card ? t('co_unavailable') : undefined} />
                <MethodRow icon="phone-portrait-outline" title={t('co_mobile')} selected={channel === 'mobile'} onPress={() => setChannel('mobile')} disabled={cfg ? !cfg.mobile : false} sub={cfg && !cfg.mobile ? t('co_unavailable') : undefined} />
                {channel === 'mobile' ? (
                  <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('co_phone')} placeholderTextColor={C.muted}
                    style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, height: 44, fontSize: fs(15), color: C.ink }} />
                ) : null}
                <MethodRow icon="business-outline" title={t('co_bank')} selected={channel === 'bank'} onPress={() => setChannel('bank')} />
                <Button title={t('co_buy', Number(chosen.coins).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR'), money(chosen.price, chosen.currency ?? 'USD'))} busy={busy} disabled={!channel} onPress={buy} />
              </View>
            ) : null}

            {notice ? (
              <View style={{ backgroundColor: notice.tone === 'ok' ? C.goodBg : notice.tone === 'wait' ? C.waitBg : '#FDE3E6', borderRadius: R.md, padding: 12 }}>
                <Text style={{ color: notice.tone === 'ok' ? C.good : notice.tone === 'wait' ? C.wait : C.danger, fontWeight: '700', lineHeight: lh(19) }}>{notice.text}</Text>
              </View>
            ) : null}
            {bank ? (
              <View style={{ backgroundColor: C.blueBg, borderRadius: R.md, padding: 14, gap: 6 }}>
                <Text style={{ fontWeight: '900', color: C.ink }}>{t('co_bank_title', money(bank.amount, bank.currency))}</Text>
                {hasBank ? (
                  <>
                    <Text style={{ color: C.text, lineHeight: lh(19) }}>{t('co_bank_ref', bank.number)}</Text>
                    {Object.entries(shop.bank).filter(([, v]) => v).map(([k, v]) => (
                      <Text key={k} selectable style={{ color: C.ink }}>{(BANK[k] ? BANK[k][lang === 'en' ? 1 : 0] : k)} : <Text style={{ fontWeight: '800' }}>{String(v)}</Text></Text>
                    ))}
                  </>
                ) : <Text style={{ color: C.text, lineHeight: lh(19) }}>{t('co_bank_missing', bank.number)}</Text>}
              </View>
            ) : null}

            {(shop.open_orders ?? []).length ? (
              <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 8 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('co_open')}</Text>
                {shop.open_orders.map((o: any) => (
                  <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.ink, fontWeight: '700' }}>{o.number} · {o.coins} E</Text>
                      <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{money(o.amount, o.currency)} · {dateLabel(o.created_at, lang, true)}</Text>
                    </View>
                    <Pressable onPress={() => cancel(o.id)} hitSlop={8}><Text style={{ color: C.danger, fontWeight: '700' }}>{t('co_cancel')}</Text></Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 8 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('co_history')}</Text>
              {!(hist?.ledger ?? []).length && !(hist?.orders ?? []).length ? <EmptyState icon="logo-bitcoin" title={t('co_history')} text={t('co_rules')} /> : null}
              {(hist?.ledger ?? []).map((l: any) => {
                const d = Number(l.d_purchased) + Number(l.d_promo);
                return (
                  <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                    <Text style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{l.gift?.icon ?? (d > 0 ? '＋' : '−')}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.ink, fontWeight: '700' }} numberOfLines={1}>{t(KIND[l.kind] ?? 'co_k_purchase')}{l.gift ? ` · ${pick(l.gift.name, lang)} × ${l.gift.qty} · ${l.gift.store}` : ''}</Text>
                      <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{dateLabel(l.created_at, lang, true)}</Text>
                    </View>
                    <Text style={{ fontWeight: '900', color: d >= 0 ? C.good : C.ink }}>{d > 0 ? '+' : ''}{d}</Text>
                  </View>
                );
              })}
              {(hist?.orders ?? []).filter((o: any) => o.status !== 'open').slice(0, 20).map((o: any) => (
                <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 }}>
                  <Ionicons name="receipt-outline" size={18} color={C.muted} />
                  <Text style={{ flex: 1, color: C.text, fontSize: fs(13) }} numberOfLines={1}>{o.number} · {o.coins} E · {money(o.amount, o.currency)}</Text>
                  <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t(`co_status_${o.status}`)}</Text>
                </View>
              ))}
            </View>
            <Text style={{ color: C.muted, fontSize: fs(12.5), lineHeight: lh(18) }}>{t('co_rules')}</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}
