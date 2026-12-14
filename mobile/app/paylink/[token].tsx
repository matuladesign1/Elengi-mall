// Détails d'une commande préparée par le vendeur (lien de paiement) : commande prête, produits, retrait ou livraison,
// expédition convenue, résumé des montants, protection Elengi Mall, puis « Payer maintenant » vers le choix du moyen de
// paiement. La commande ne passe « payée » qu'après confirmation du paiement par le serveur (jamais par l'appli).
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, useApp } from '@/lib/app';
import { Card, ListSkeleton, PrimaryButton, SignedOut, sx, toast } from '@/components';
import { STATE_KEY, deliveryLine, linkState, shipLine, stateColor } from '@/paylink';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const TOKEN = /^[0-9a-f]{32}$/;

function Row({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
      <Text style={{ color: strong ? C.ink : C.text, fontWeight: strong ? '800' : '500', fontSize: fs(strong ? 16 : 15) }}>{k}</Text>
      <Text style={{ color: tone ?? (strong ? C.ink : C.text), fontWeight: strong ? '800' : '500', fontSize: fs(strong ? 16 : 15), flexShrink: 1, textAlign: 'right' }}>{v}</Text>
    </View>
  );
}
function Field({ label, value, onChange, keyboard }: { label: string; value: string; onChange: (v: string) => void; keyboard?: any }) {
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 140 }}>
      <Text style={sx.small}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType={keyboard} placeholderTextColor={C.muted}
        style={{ height: 44, borderRadius: R.sm, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontSize: fs(15.5), color: C.ink, backgroundColor: C.white }} />
    </View>
  );
}
function Protect({ icon, title, text }: { icon: any; title: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Ionicons name={icon} size={22} color={C.good} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{title}</Text>
        <Text style={{ color: C.text, fontSize: fs(14) }}>{text}</Text>
      </View>
    </View>
  );
}

export default function PayLinkDetails() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { t, lang, money, userId, profile, requireAuth } = useApp();
  const insets = useSafeAreaInsets();
  const [l, setL] = useState<any>(undefined);
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState<'pickup' | 'delivery' | null>(null);
  const [office, setOffice] = useState<string | null>(null);
  const [f, setF] = useState({ full_name: '', phone: '', city: 'Kinshasa', commune: '', street: '', details: '' });
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!TOKEN.test(String(token))) { setL(null); return; }
    const { data } = await supabase.rpc('payment_link_view', { p_token: token });
    setL(data ?? null);
  }, [token]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    const id = l?.my_order?.id;
    if (!id) return;
    const ch = supabase.channel(`paylink-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [l?.my_order?.id]);
  // Adresse par défaut du client pour la livraison
  useEffect(() => {
    if (!userId) return;
    supabase.from('addresses').select('*').eq('user_id', userId).order('is_default', { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
      setF((x) => ({
        full_name: x.full_name || data?.full_name || profile?.full_name || '', phone: x.phone || data?.phone || '',
        city: data?.city || x.city, commune: x.commune || data?.commune || '', street: x.street || data?.street || '', details: x.details || data?.details || '',
      }));
    });
  }, [userId]);

  if (!userId) return <SignedOut icon="receipt-outline" />;
  if (l === undefined) return <ListSkeleton n={5} />;
  if (l === null) return <View style={{ padding: 24 }}><Text style={sx.body}>{t('pl_unavailable')}</Text></View>;

  const st = linkState(l);
  const o = l.my_order && l.my_order.status !== 'cancelled' ? l.my_order : null;
  const pending = o?.status === 'pending_payment';
  const canChoose = !l.is_seller && l.for_me && l.status === 'active' && (!o || pending);
  const showChoice = canChoose && (!o || choosing);
  const cur = l.currency;
  const items: any[] = l.items ?? [];
  const ship = shipLine(l, t);
  const fee = o ? Number(o.shipping_fee) : choice === 'delivery' ? Number(l.delivery?.fee ?? 0) : 0;
  const rounding = o ? Number(o.rounding ?? 0) : 0;
  const total = o ? Number(o.total) : Number(l.subtotal) + fee;
  const a = o?.shipping_address ?? {};

  async function chat() {
    if (!requireAuth()) return;
    if (l.conversation_id) { router.push(`/chat/${l.conversation_id}`); return; }
    const { data, error } = await supabase.rpc('start_conversation', { p_store: l.store.id, p_product: items[0]?.product_id ?? null });
    if (error) return toast(error.message, 'error');
    router.push(`/chat/${data}`);
  }
  async function confirm() {
    const pick = choice ?? (l.pickup && !l.delivery ? 'pickup' : !l.pickup && l.delivery ? 'delivery' : null);
    if (!pick) return toast(t('pl_choose_title'), 'error');
    if (pick === 'pickup' && !office && (l.offices ?? []).length !== 1) return toast(t('pl_choose_title'), 'error');
    setBusy('confirm');
    const { error } = await supabase.rpc('payment_link_accept', {
      p_token: token, p_choice: pick, p_office: pick === 'pickup' ? (office ?? l.offices?.[0]?.id ?? null) : null,
      p_address: { ...f, country_code: 'CD' },
    });
    setBusy(null);
    if (error) return Alert.alert('Elengi Mall', error.message);
    setChoosing(false);
    await load();
  }
  async function cancel() {
    if (!o) return;
    Alert.alert(t('cancel_order'), t('cancel_order_q', o.number), [
      { text: t('back'), style: 'cancel' },
      { text: t('cancel_order'), style: 'destructive', onPress: async () => {
        setBusy('cancel');
        const { error } = await supabase.rpc('update_order_status', { p_order: o.id, p_status: 'cancelled', p_note: null });
        setBusy(null);
        if (error) return Alert.alert('Elengi Mall', error.message);
        load();
      } },
    ]);
  }
  const pay = () => o && router.push({ pathname: '/pay', params: { ids: o.id } });

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
        {/* Commande prête */}
        <View style={{ backgroundColor: C.white, padding: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: stateColor(st) }} />
            <Text style={{ fontWeight: '800', color: stateColor(st), fontSize: fs(15.5) }}>{t(STATE_KEY[st] ?? 'pl_st_pending')}</Text>
          </View>
          {!l.is_seller && !l.for_me ? <Text style={{ color: C.danger, fontSize: fs(14.5) }}>{t('pl_not_for_you')}</Text>
            : canChoose ? <Text style={{ color: C.text, fontSize: fs(14.5) }}>{o ? t('pl_ready_pay') : t('pl_ready')}</Text>
            : st === 'paid' && o?.paid_at ? <Text style={{ color: C.text, fontSize: fs(14.5) }}>{t('pl_paid_on', dateLabel(o.paid_at, lang, true))}</Text> : null}
          {pending && !choosing ? <PrimaryButton title={t('pl_pay_now')} icon="card-outline" onPress={pay} /> : null}
          {canChoose ? <PrimaryButton title={t('pl_modify')} tone="outline" icon="chatbubble-ellipses-outline" onPress={chat} /> : null}
          {canChoose ? <Text style={sx.small}>{t('pl_modify_hint')}</Text> : null}
        </View>

        {/* Produits */}
        <Card title={t('pl_products')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image source={l.store?.logo_path ? publicUrl('store-media', l.store.logo_path) : undefined} style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: C.paper }} />
            <Pressable onPress={() => router.push(`/store/${l.store.id}`)} style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={2}>{l.store?.name}</Text>
            </Pressable>
            {!l.is_seller ? <Pressable onPress={chat}><Text style={{ color: C.blue, fontWeight: '700', textDecorationLine: 'underline' }}>{t('pl_chat_now')}</Text></Pressable> : null}
          </View>
          {items.map((i, k) => (
            <Pressable key={k} onPress={() => i.product_id && router.push(`/product/${i.product_id}`)} style={{ flexDirection: 'row', gap: 10 }}>
              <Image source={i.image ? publicUrl('product-media', i.image) : undefined} style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: C.ink, fontWeight: '700' }} numberOfLines={2}>{i.description}</Text>
                <Text style={{ color: C.ink, fontWeight: '800' }}>{money(i.unit_price, cur)} <Text style={sx.small}>× {i.quantity}</Text></Text>
              </View>
            </Pressable>
          ))}
          {l.note ? <View style={{ backgroundColor: C.paper, borderRadius: 10, padding: 10, gap: 2 }}>
            <Text style={sx.small}>{t('pl_note')}</Text><Text style={{ color: C.ink }}>{l.note}</Text>
          </View> : null}
          {pending && !choosing ? <PrimaryButton title={t('cancel_order')} tone="outline" busy={busy === 'cancel'} onPress={cancel} /> : null}
        </Card>

        {/* Retrait ou livraison */}
        {showChoice ? (
          <Card title={t('pl_choose_title')}>
            {l.pickup && (l.offices ?? []).length ? (
              <View style={{ gap: 8 }}>
                <Pressable onPress={() => setChoice('pickup')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={choice === 'pickup' ? 'radio-button-on' : 'radio-button-off'} size={22} color={C.brand} />
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('pl_pickup_opt')}</Text>
                </Pressable>
                {choice === 'pickup' && l.offices.map((x: any) => (
                  <Pressable key={x.id} onPress={() => setOffice(x.id)} style={{ flexDirection: 'row', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: (office ?? (l.offices.length === 1 ? x.id : null)) === x.id ? C.brand : C.line }}>
                    <Ionicons name="business-outline" size={20} color={C.ink} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{x.name}</Text>
                      <Text style={{ color: C.text }}>{[x.street, x.commune, x.city].filter(Boolean).join(', ')}</Text>
                      {x.hours || x.phone ? <Text style={sx.small}>{[x.hours, x.phone].filter(Boolean).join(' · ')}</Text> : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {l.delivery ? (
              <Pressable onPress={() => setChoice('delivery')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name={choice === 'delivery' ? 'radio-button-on' : 'radio-button-off'} size={22} color={C.brand} />
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('pl_delivery_opt', Number(l.delivery.fee) > 0 ? money(l.delivery.fee, cur) : t('pl_free'))}</Text>
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Field label={t('pl_name')} value={f.full_name} onChange={(v) => setF({ ...f, full_name: v })} />
              <Field label={t('pl_phone')} value={f.phone} onChange={(v) => setF({ ...f, phone: v })} keyboard="phone-pad" />
            </View>
            {choice === 'delivery' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Field label={t('pl_city')} value={f.city} onChange={(v) => setF({ ...f, city: v })} />
                <Field label={t('pl_commune')} value={f.commune} onChange={(v) => setF({ ...f, commune: v })} />
                <Field label={t('pl_street')} value={f.street} onChange={(v) => setF({ ...f, street: v })} />
                <Field label={t('pl_landmark')} value={f.details} onChange={(v) => setF({ ...f, details: v })} />
              </View>
            ) : null}
            <PrimaryButton title={t('pl_confirm')} busy={busy === 'confirm'} onPress={confirm} />
          </Card>
        ) : null}

        {/* Expédition */}
        <Card title={t('pl_shipping')}>
          {ship ? <Row k={t('pl_ship_date')} v={ship} /> : null}
          {o ? (o.pickup_office
            ? <Row k={t('pl_method')} v={`${t('pl_method_pickup')} : ${o.pickup_office.name}, ${[o.pickup_office.street, o.pickup_office.commune, o.pickup_office.city].filter(Boolean).join(', ')}`} />
            : <>
                <Row k={t('pl_ship_to')} v={[`${a.full_name ?? ''} ${a.phone ?? ''}`.trim(), [a.street, a.commune, a.city].filter(Boolean).join(', '), a.details].filter(Boolean).join('\n')} />
                <Row k={t('pl_method')} v={l.shipping_method || t('pl_method_seller')} />
              </>)
            : <Row k={t('pl_deliver')} v={deliveryLine(l, t)} />}
          <Row k={t('pl_ship_from')} v={[l.store?.city, l.store?.country_code].filter(Boolean).join(', ') || '—'} />
          {o && canChoose && !choosing ? <Pressable onPress={() => { setChoosing(true); setChoice(o.pickup_office ? 'pickup' : 'delivery'); }}>
            <Text style={{ color: C.blue, fontWeight: '700' }}>{t('pl_change')}</Text>
          </Pressable> : null}
        </Card>

        {/* Résumé */}
        <Card title={t('pl_summary')}>
          <Row k={t('pl_items_total')} v={money(o ? o.subtotal : l.subtotal, cur)} />
          <Row k={t('pl_delivery_fee')} v={fee > 0 ? money(fee, cur) : t('pl_free')} />
          {rounding !== 0 ? <Row k={t('pl_rounding')} v={money(rounding, cur)} /> : null}
          <View style={{ height: 1, backgroundColor: C.line }} />
          <Row k={t('pl_order_total')} v={money(total, cur)} strong />
          <Row k={t('pl_pay_in', cur)} v={money(total, cur)} strong tone={C.brand} />
          {rounding !== 0 ? <Text style={sx.small}>{t('pl_round_note')}</Text> : null}
        </Card>

        {/* Protection */}
        <Card title={t('pl_protect')}>
          <Text style={sx.small}>{t('pl_protect_sub')}</Text>
          <Protect icon="shield-checkmark-outline" title={t('pl_p1_t')} text={t('pl_p1')} />
          <Protect icon="lock-closed-outline" title={t('pl_p2_t')} text={t('pl_p2')} />
          <Protect icon="refresh-circle-outline" title={t('pl_p3_t')} text={t('pl_p3')} />
          <Pressable onPress={() => router.push('/support')}><Protect icon="headset-outline" title={t('pl_p4_t')} text={t('pl_p4')} /></Pressable>
        </Card>

        {/* Références */}
        <Card>
          {o ? (
            <Pressable onPress={async () => { await Clipboard.setStringAsync(o.number); toast(t('copied')); }} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: C.text }}>{t('pl_number')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={{ fontWeight: '800', color: C.ink }}>{o.number}</Text><Ionicons name="copy-outline" size={16} color={C.muted} /></View>
            </Pressable>
          ) : <Row k={t('pl_reference')} v={l.reference} />}
          <Row k={t('pl_sent')} v={dateLabel(l.created_at, lang, true)} />
          {l.status === 'active' ? <Text style={sx.small}>{t('pl_valid_until', dateLabel(l.expires_at, lang, true))}</Text> : null}
        </Card>
      </ScrollView>

      {/* Barre du bas */}
      {pending && !choosing ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.white, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderTopColor: C.line }}>
          <PrimaryButton title={`${t('pl_pay_now')} · ${money(total, cur)}`} onPress={pay} />
        </View>
      ) : null}
    </View>
  );
}
