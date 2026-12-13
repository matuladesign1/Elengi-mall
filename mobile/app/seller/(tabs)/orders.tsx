// Espace vendeur · Commandes : préparer, expédier (transporteur et numéro de suivi), ajouter une étape de suivi,
// écrire ou appeler le client. La livraison est confirmée par l'acheteur ; elle libère le paiement.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Avatar, Chips, EmptyState, FadeIn, ListSkeleton, PressScale, toast } from '@/components';
import { Sheet } from '@/shop';
import { Button, Field } from '@/ui';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { ORDER, StatusPill, ago, openChat, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';

const STEPS: Record<string, [string, string]> = {
  ready: ['Prête à partir', 'Ready'], picked_up: ['Prise en charge', 'Picked up'], in_transit: ['En route', 'In transit'],
  out_for_delivery: ['En cours de livraison', 'Out for delivery'], delayed: ['Retardée', 'Delayed'], returned: ['Retournée', 'Returned'], lost: ['Perdue', 'Lost'],
};
const FILTERS: Record<string, string[] | null> = {
  todo: ['paid', 'preparing'], shipped: ['shipped'], done: ['delivered', 'completed'], waiting: ['pending_payment'], all: null,
};

export default function SellerOrders() {
  const { lang } = useApp();
  const L = useL();
  const money = useMoney();
  const insets = useSafeAreaInsets();
  const { store } = useMyStore();
  const [filter, setFilter] = useState('todo');
  const [rows, setRows] = useState<any[] | null>(null);
  const [people, setPeople] = useState<Record<string, any>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [ship, setShip] = useState<any>(null);
  const [step, setStep] = useState<any>(null);
  const [form, setForm] = useState({ carrier: '', tracking: '', status: 'in_transit', location: '', note: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    let q = supabase.from('orders').select('id, number, buyer_id, total, currency, commission_amount, shipping_fee, delivery_mode, status, created_at, paid_at, shipping_address, order_items(description, quantity), shipments(carrier, tracking_number, status, shipment_events(id, status, note, location, created_at))')
      .eq('store_id', store.id).order('created_at', { ascending: false }).limit(100);
    const f = FILTERS[filter];
    if (f) q = q.in('status', f);
    const { data } = await q;
    setRows(data ?? []);
    const ids = [...new Set((data ?? []).map((o: any) => o.buyer_id))].filter((id) => !people[id]);
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name, avatar_path, city').in('id', ids);
      setPeople((m) => ({ ...m, ...Object.fromEntries((ps ?? []).map((p: any) => [p.id, p])) }));
    }
  }, [store?.id, filter]);
  useEffect(() => { setRows(null); load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (!store) return;
    const ch = supabase.channel(`seller-orders-${store.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${store.id}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [store?.id, load]);

  async function setStatus(o: any, status: string) {
    setBusy(true);
    const { error } = await supabase.rpc('update_order_status', { p_order: o.id, p_status: status, p_note: null });
    if (!error && status === 'shipped' && (form.carrier || form.tracking)) {
      await supabase.from('shipments').upsert({ order_id: o.id, carrier: form.carrier || null, tracking_number: form.tracking || null, status: 'in_transit' }, { onConflict: 'order_id' });
    }
    setBusy(false);
    if (error) return toast(error.message, 'error');
    toast(status === 'preparing' ? L('Préparation commencée : le client est prévenu.', 'Preparation started: the buyer is notified.')
      : status === 'shipped' ? L('Commande expédiée : le client peut suivre son colis.', 'Order shipped: the buyer can track it.')
        : L('Commande mise à jour.', 'Order updated.'));
    setShip(null); load();
  }
  async function addStep() {
    if (!step) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    let { data: sh } = await supabase.from('shipments').select('id').eq('order_id', step.id).maybeSingle();
    if (!sh) sh = (await supabase.from('shipments').insert({ order_id: step.id, status: form.status }).select('id').single()).data;
    const { error } = sh ? await supabase.from('shipment_events').insert({ shipment_id: sh.id, status: form.status, location: form.location || null, note: form.note || null, created_by: u.user?.id })
      : { error: { message: L('Suivi indisponible.', 'Tracking unavailable.') } };
    setBusy(false);
    if (error) return toast(error.message, 'error');
    toast(L('Étape ajoutée : le client la voit dans son suivi.', 'Step added: the buyer sees it in tracking.'));
    setStep(null); load();
  }

  const item = ({ item: o, index }: any) => {
    const b = people[o.buyer_id];
    const events = [...(o.shipments?.shipment_events ?? [])].sort((a: any, c: any) => Date.parse(c.created_at) - Date.parse(a.created_at));
    const addr = o.shipping_address ?? {};
    return (
      <FadeIn delay={Math.min(index, 8) * 40} style={[{ backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 10, marginHorizontal: 14, marginTop: 10, borderWidth: 1, borderColor: '#F0E9EC' }, shadow]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(15.5) }}>N° {o.number}</Text>
          <StatusPill map={ORDER} value={o.status} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={b?.full_name} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{b?.full_name || L('Client', 'Customer')}</Text>
            <Text style={textMuted} numberOfLines={1}>{[addr.city, addr.country_code].filter(Boolean).join(', ') || b?.city || ''}{(addr.city || b?.city) ? ' · ' : ''}{ago(o.created_at, lang)}</Text>
          </View>
          <PressScale onPress={async () => { if (!(await openChat(store!.id, o.buyer_id))) toast(L('Aucune conversation avec ce client pour l’instant.', 'No chat with this buyer yet.'), 'info'); }}
            style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }} label={L('Écrire au client', 'Message buyer')}>
            <Ionicons name="chatbubble-ellipses-outline" size={19} color={C.brand} />
          </PressScale>
        </View>
        <Text style={{ color: C.text, fontSize: fs(14) }} numberOfLines={3}>{(o.order_items ?? []).map((i: any) => `${i.quantity} × ${i.description}`).join('\n')}</Text>
        <View style={{ flexDirection: 'row', backgroundColor: C.paper, borderRadius: R.md, padding: 10 }}>
          <View style={{ flex: 1 }}><Text style={textMuted}>{L('Total', 'Total')}</Text><Text style={{ fontWeight: '900', color: C.ink }}>{money(o.total, o.currency)}</Text></View>
          <View style={{ flex: 1 }}><Text style={textMuted}>{L('Vous recevez', 'You receive')}</Text><Text style={{ fontWeight: '900', color: C.good }}>{money(Number(o.total) - Number(o.commission_amount || 0) - (o.delivery_mode === 'elengi' ? Number(o.shipping_fee || 0) : 0), o.currency)}</Text></View>
        </View>
        {o.shipments?.tracking_number ? <Text style={textMuted}>{L('Suivi', 'Tracking')} : {o.shipments.carrier} {o.shipments.tracking_number}</Text> : null}
        {events[0] ? <Text style={textMuted}>{L('Dernière étape', 'Last step')} : {STEPS[events[0].status] ? L(...STEPS[events[0].status]) : events[0].status}{events[0].location ? ` · ${events[0].location}` : ''}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {o.status === 'paid' && <Button title={L('Commencer la préparation', 'Start preparing')} icon="cube-outline" busy={busy} onPress={() => setStatus(o, 'preparing')} style={{ flex: 1 }} />}
          {o.status === 'preparing' && o.delivery_mode === 'elengi' && <Text style={{ flex: 1, color: C.muted }}>{L('Livraison Elengi : un livreur viendra prendre le colis.', 'Elengi delivery: a courier will pick up the parcel.')}</Text>}
          {o.status === 'preparing' && o.delivery_mode !== 'elengi' && <Button title={L('Marquer expédiée', 'Mark shipped')} icon="airplane-outline" onPress={() => { setForm({ ...form, carrier: '', tracking: '' }); setShip(o); }} style={{ flex: 1 }} />}
          {o.delivery_mode !== 'elengi' && ['preparing', 'shipped'].includes(o.status) && <Button kind="ghost" title={L('Étape de suivi', 'Tracking step')} icon="navigate-outline" onPress={() => { setForm({ ...form, status: o.status === 'preparing' ? 'ready' : 'in_transit', location: '', note: '' }); setStep(o); }} style={{ flex: 1 }} />}
          {o.status === 'pending_payment' && <Button kind="danger" title={L('Annuler', 'Cancel')} icon="close-circle-outline" onPress={() => Alert.alert(L('Annuler la commande ?', 'Cancel this order?'), L(`La commande ${o.number} sera annulée et le client prévenu.`, `Order ${o.number} will be cancelled and the buyer notified.`), [{ text: L('Non', 'No'), style: 'cancel' }, { text: L('Annuler la commande', 'Cancel order'), style: 'destructive', onPress: () => setStatus(o, 'cancelled') }])} style={{ flex: 1 }} />}
        </View>
      </FadeIn>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
      <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink, paddingHorizontal: 16, paddingTop: 8 }}>{L('Commandes', 'Orders')}</Text>
      <Chips value={filter} onChange={setFilter} items={[
        { key: 'todo', label: L('À traiter', 'To do'), icon: 'flash-outline' }, { key: 'shipped', label: L('Expédiées', 'Shipped') },
        { key: 'done', label: L('Livrées', 'Delivered') }, { key: 'waiting', label: L('Paiement attendu', 'Awaiting payment') }, { key: 'all', label: L('Toutes', 'All') },
      ]} />
      {rows === null ? <ListSkeleton n={4} /> : (
        <FlatList data={rows} keyExtractor={(o) => o.id} renderItem={item} contentContainerStyle={{ paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListEmptyComponent={<EmptyState icon="receipt-outline" title={L('Aucune commande ici', 'No orders here')} text={L('Préparez une commande quand elle est « payée » : l’argent est bloqué en séquestre et vous est reversé après la livraison.', 'Prepare an order once it is “paid”: the money is held in escrow and paid out after delivery.')} />} />
      )}
      <Sheet visible={!!ship} onClose={() => setShip(null)} title={L(`Expédier la commande ${ship?.number ?? ''}`, `Ship order ${ship?.number ?? ''}`)}
        footer={<Button title={L('Confirmer l’expédition', 'Confirm shipping')} busy={busy} onPress={() => setStatus(ship, 'shipped')} />}>
        <View style={{ gap: 12 }}>
          <Field label={L('Transporteur', 'Carrier')} value={form.carrier} onChangeText={(v) => setForm({ ...form, carrier: v })} placeholder="DHL, Transco, livreur…" />
          <Field label={L('Numéro de suivi (facultatif)', 'Tracking number (optional)')} value={form.tracking} onChangeText={(v) => setForm({ ...form, tracking: v })} autoCapitalize="characters" />
          <Text style={textMuted}>{L('Le client reçoit une notification et suit son colis dans l’application.', 'The buyer is notified and can track the parcel in the app.')}</Text>
        </View>
      </Sheet>
      <Sheet visible={!!step} onClose={() => setStep(null)} title={L('Ajouter une étape de suivi', 'Add a tracking step')}
        footer={<Button title={L('Ajouter l’étape', 'Add step')} busy={busy} onPress={addStep} />}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(STEPS).map(([k, v]) => {
              const on = form.status === k;
              return <PressScale key={k} onPress={() => setForm({ ...form, status: k })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}>
                <Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600', fontSize: fs(13.5) }}>{L(v[0], v[1])}</Text>
              </PressScale>;
            })}
          </View>
          <Field label={L('Lieu', 'Location')} value={form.location} onChangeText={(v) => setForm({ ...form, location: v })} placeholder={L('Ex. : Matadi, port', 'e.g. Matadi port')} />
          <Field label={L('Précision pour le client', 'Note for the buyer')} value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} multiline />
        </View>
      </Sheet>
    </View>
  );
}
