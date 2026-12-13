// Validation de la commande depuis le panier : adresse de livraison, coupon de chaque boutique, récapitulatif.
// Les prix, remises et totaux définitifs sont recalculés par la base (checkout_cart) ; aucun paiement n'est simulé ici.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './lib/supabase';
import { useApp } from './lib/app';
import { Checkbox, PrimaryButton, sx, toast } from './components';
import { Sheet } from './shop';
import { C, R, fs } from './theme';
import { Text, TextInput } from './text';
import { PayLogos } from './paylogo';

export const tierPrice = (tiers: any[], qty: number) =>
  [...(tiers ?? [])].sort((a, b) => b.min_qty - a.min_qty).find((x) => x.min_qty <= qty)?.unit_price ?? null;

export type Group = { store: any; rows: any[]; currency: string; subtotal: number };

export const discountOf = (c: any, subtotal: number) =>
  !c ? 0 : c.discount_type === 'percent' ? Math.round(subtotal * Number(c.value)) / 100 : Math.min(Number(c.value), subtotal);

export function AddressFields({ v, set }: { v: any; set: (k: string, val: string) => void }) {
  const { t } = useApp();
  const f = (k: string, label: string, props: object = {}) => (
    <View style={{ gap: 5 }}>
      <Text style={sx.label}>{label}</Text>
      <TextInput value={v[k] ?? ''} onChangeText={(x) => set(k, x)} placeholderTextColor={C.muted} style={sx.input} {...props} />
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      {f('full_name', t('full_name'), { autoComplete: 'name' })}
      {f('phone', t('phone'), { keyboardType: 'phone-pad', autoComplete: 'tel', placeholder: '+243 …' })}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>{f('city', t('city'), { placeholder: 'Kinshasa' })}</View>
        <View style={{ flex: 1 }}>{f('commune', t('commune'), { placeholder: 'Gombe' })}</View>
      </View>
      {f('street', t('street'))}
      {f('details', t('address_details'), { placeholder: t('address_details_ph') })}
    </View>
  );
}

export function CheckoutSheet({ visible, groups, onClose, onDone }: { visible: boolean; groups: Group[]; onClose: () => void; onDone: (orders: string[]) => void }) {
  const { t, money, userId, settings, country } = useApp();
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addr, setAddr] = useState<string | null>(null);
  const [form, setForm] = useState<any>({});
  const [save, setSave] = useState(true);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [choice, setChoice] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState<any>(null);
  const [svc, setSvc] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !userId) return;
    supabase.from('addresses').select('*').eq('user_id', userId).order('is_default', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data }) => { setAddresses(data ?? []); setAddr(data?.[0]?.id ?? null); });
    supabase.rpc('my_coupons').then(({ data }) => {
      const list = (Array.isArray(data) ? data : []).filter((c: any) => c.state === 'available');
      setCoupons(list);
      // Le meilleur coupon applicable de chaque boutique est proposé d'office
      const pre: Record<string, string | null> = {};
      for (const g of groups) {
        const ok = list.filter((c: any) => c.store_id === g.store.id && Number(c.min_order) <= g.subtotal && (!c.currency || c.currency === g.currency));
        ok.sort((a: any, b: any) => discountOf(b, g.subtotal) - discountOf(a, g.subtotal));
        pre[g.store.id] = ok[0]?.claim_id ?? null;
      }
      setChoice(pre);
    });
  }, [visible, userId]);

  const chosen = addresses.find((a) => a.id === addr);
  const address = chosen ? { full_name: chosen.full_name, phone: chosen.phone, country_code: chosen.country_code, city: chosen.city, commune: chosen.commune, street: chosen.street, details: chosen.details }
    : { ...form, country_code: country };
  const ready = !!(address.full_name?.trim() && address.phone?.trim() && address.city?.trim());
  const methods: string[] = Array.isArray(settings?.accepted_payment_methods) ? settings.accepted_payment_methods : [];
  // Livraison Elengi : prix calculés par la base pour l'adresse choisie ; proposée seulement si chaque boutique la permet
  const itemIds = groups.flatMap((g) => g.rows.map((r) => r.id));
  const addrKey = `${address.country_code ?? ''}|${address.city ?? ''}|${address.commune ?? ''}`;
  useEffect(() => {
    if (!visible || !address.city?.trim()) { setOpts(null); return; }
    let live = true;
    const h = setTimeout(() => {
      supabase.rpc('delivery_options', { p_items: itemIds, p_address: address }).then(({ data }) => { if (live) setOpts(data ?? null); });
    }, 400);
    return () => { live = false; clearTimeout(h); };
  }, [visible, addrKey, itemIds.join(',')]);
  const storesOpts: any[] = opts?.enabled ? (opts.stores ?? []) : [];
  const services = (['standard', 'express', 'international'] as const).filter((k) =>
    storesOpts.length > 0 && storesOpts.length === groups.length && storesOpts.every((st: any) => (st.options ?? []).some((o: any) => o.service === k)));
  useEffect(() => { if (svc && !services.includes(svc as any)) setSvc(null); }, [services.join(',')]);
  const feeOf = (storeId: string) => {
    if (!svc) return null;
    const o = storesOpts.find((st: any) => st.store_id === storeId)?.options?.find((x: any) => x.service === svc);
    return o ?? null;
  };
  const totals = useMemo(() => groups.map((g) => {
    const c = coupons.find((x) => x.claim_id === choice[g.store.id]);
    const d = discountOf(c, g.subtotal);
    const fee = feeOf(g.store.id);
    return { g, c, d, fee, total: g.subtotal - d + (fee ? Number(fee.price) : 0) };
  }), [groups, coupons, choice, svc, opts]);

  async function confirm() {
    setBusy(true);
    if (!chosen && save) {
      await supabase.from('addresses').insert({ user_id: userId, ...address, is_default: addresses.length === 0 });
    }
    const items = groups.flatMap((g) => g.rows.map((r) => r.id));
    const p_coupons = Object.fromEntries(Object.entries(choice).filter(([, v]) => !!v));
    const { data, error } = await supabase.rpc('checkout_cart', svc
      ? { p_items: items, p_address: address, p_coupons, p_delivery: svc }
      : { p_items: items, p_address: address, p_coupons });
    setBusy(false);
    if (error) { toast(error.message, 'error'); return; }
    onDone(data ?? []);
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t('confirm_order')}
      footer={<PrimaryButton title={t('place_order')} icon="lock-closed-outline" busy={busy} disabled={!ready || !groups.length} onPress={confirm} />}>
      <Text style={sx.h2}>{t('delivery_address')}</Text>
      {addresses.map((a) => (
        <Pressable key={a.id} onPress={() => setAddr(a.id)} accessibilityRole="radio" accessibilityState={{ selected: addr === a.id }}
          style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: R.md, borderWidth: 1.5, borderColor: addr === a.id ? C.brand : C.line, backgroundColor: addr === a.id ? C.mist : C.white }}>
          <Ionicons name={addr === a.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={addr === a.id ? C.brand : C.muted} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{a.full_name} · {a.phone}</Text>
            <Text style={sx.small}>{[a.street, a.commune, a.city, a.country_code].filter(Boolean).join(', ')}</Text>
          </View>
        </Pressable>
      ))}
      <Pressable onPress={() => setAddr(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }} accessibilityRole="radio" accessibilityState={{ selected: !addr }}>
        <Ionicons name={!addr ? 'radio-button-on' : 'add-circle-outline'} size={20} color={C.brand} />
        <Text style={{ fontWeight: '700', color: C.brand }}>{t('new_address')}</Text>
      </Pressable>
      {!addr && (
        <>
          <AddressFields v={form} set={(k, val) => setForm((f: any) => ({ ...f, [k]: val }))} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Checkbox value={save} onChange={setSave} label={t('save_address')} />
            <Text style={{ color: C.text }}>{t('save_address')}</Text>
          </View>
        </>
      )}

      <Text style={[sx.h2, { marginTop: 6 }]}>{t('summary')}</Text>
      {services.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={[sx.h2, { marginTop: 6 }]}>{t('delivery_choice')}</Text>
          {[null, ...services].map((k) => {
            const on = svc === k;
            const first = k ? storesOpts[0]?.options?.find((o: any) => o.service === k) : null;
            return (
              <Pressable key={k ?? 'seller'} onPress={() => setSvc(k)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: R.md, borderWidth: 1.5, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.mist : C.white }}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? C.brand : C.muted} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{k ? t('delivery_elengi', t(`delivery_${k}`)) : t('delivery_by_seller')}</Text>
                  {first ? <Text style={sx.small}>{t('delivery_days', first.lead_min_days, first.lead_max_days)}{storesOpts.length === 1 ? ` · ${money(first.price, first.currency)}` : ''}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {totals.map(({ g, c, d, fee, total }) => {
        const usable = coupons.filter((x) => x.store_id === g.store.id && (!x.currency || x.currency === g.currency));
        return (
          <View key={g.store.id} style={{ borderRadius: R.md, backgroundColor: C.paper, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{g.store.name}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: C.text }}>{t('items_n', g.rows.length)}</Text>
              <Text style={{ color: C.text }}>{money(g.subtotal, g.currency)}</Text>
            </View>
            {usable.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={sx.small}>{t('store_coupon')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {[null, ...usable].map((x: any) => {
                    const on = (choice[g.store.id] ?? null) === (x?.claim_id ?? null);
                    const tooLow = x && Number(x.min_order) > g.subtotal;
                    return (
                      <Pressable key={x?.claim_id ?? 'none'} disabled={!!tooLow} onPress={() => setChoice((ch) => ({ ...ch, [g.store.id]: x?.claim_id ?? null }))}
                        style={{ borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white, paddingHorizontal: 10, paddingVertical: 6, opacity: tooLow ? 0.45 : 1 }}>
                        <Text style={{ fontSize: fs(13), fontWeight: '700', color: on ? C.brand : C.text }}>
                          {x ? (x.discount_type === 'percent' ? `-${Number(x.value)} %` : `-${money(x.value, x.currency ?? g.currency)}`) : t('no_coupon')}
                          {x && Number(x.min_order) > 0 ? ` · ${t('from_amount', money(x.min_order, x.currency ?? g.currency))}` : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            {c && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: C.good }}>{t('discount')}</Text>
                <Text style={{ color: C.good }}>- {money(d, g.currency)}</Text>
              </View>
            )}
            {fee && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: C.text }}>{t('delivery_fee')}</Text>
                <Text style={{ color: C.text }}>{money(fee.price, fee.currency)}</Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{t('total')}</Text>
              <Text style={{ fontWeight: '800', color: C.ink }}>{money(total, g.currency)}</Text>
            </View>
          </View>
        );
      })}
      <View style={{ borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: 12, gap: 6 }}>
        <Text style={{ fontWeight: '800', color: C.ink }}>{t('payment')}</Text>
        {methods.length ? <PayLogos ids={methods} h={20} bankLabel={t('pm_bank_transfer')} /> : null}
        <Text style={sx.small}>{t('pay_after_order')}</Text>
      </View>
      <Text style={sx.small}>{t('price_check')}</Text>
    </Sheet>
  );
}
