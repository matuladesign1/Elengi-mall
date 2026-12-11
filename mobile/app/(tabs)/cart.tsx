// Panier : articles groupés par boutique, sélection, quantités au-dessus du minimum de commande, coupons de la
// boutique, protection des commandes, recommandations et commande de la sélection (une commande par boutique).
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, unitLabel, useApp } from '@/lib/app';
import { Checkbox, EmptyState, ListSkeleton, PrimaryButton, Stepper, sx, toast } from '@/components';
import { CARD_SELECT, ProductCard, Sheet, firstImage, flag } from '@/shop';
import { CheckoutSheet, tierPrice, type Group } from '@/checkout';
import { C, R, fs, lh, barStyle } from '@/theme';
import { Text } from '@/text';
import { gridW } from '@/lib/hooks';

const ITEM_SELECT = 'id, qty, variant_id, created_at, product_variants(name), products(id, title, currency, moq, unit, status, store_id, category_id, stores(id, name, status, logo_path), price_tiers(min_qty, unit_price), product_media(path, sort, kind))';

function CouponsSheet({ store, onClose }: { store: any; onClose: () => void }) {
  const { t, money } = useApp();
  const [list, setList] = useState<any[] | null>(null);
  const load = useCallback(() => { supabase.rpc('store_coupons', { p_store: store.id }).then(({ data }) => setList(Array.isArray(data) ? data : [])); }, [store.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function claim(c: any) {
    const { error } = await supabase.rpc('claim_coupon', { p_coupon: c.id });
    if (error) return toast(error.message, 'error');
    toast(t('coupon_claimed')); load();
  }
  return (
    <Sheet visible onClose={onClose} title={t('store_coupons', store.name)}>
      {list === null ? <ListSkeleton n={2} /> : list.length === 0 ? <Text style={sx.small}>{t('no_store_coupons')}</Text> : list.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.blush }}>
          <View style={{ width: 96, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center', padding: 10 }}>
            <Text style={{ fontSize: fs(20), fontWeight: '800', color: C.brand }}>{c.discount_type === 'percent' ? `-${Number(c.value)}%` : money(c.value, c.currency ?? 'USD')}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, gap: 3 }}>
            <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{c.title || t('coupon')}</Text>
            <Text style={sx.small}>{Number(c.min_order) > 0 ? t('from_amount', money(c.min_order, c.currency ?? 'USD')) : t('no_minimum')}</Text>
            {c.ends_at ? <Text style={sx.small}>{t('valid_until', new Date(c.ends_at).toLocaleDateString())}</Text> : null}
          </View>
          <Pressable onPress={() => !c.claimed && claim(c)} disabled={c.claimed} style={{ justifyContent: 'center', paddingHorizontal: 12 }}>
            <Text style={{ fontWeight: '800', color: c.claimed ? C.muted : C.brand }}>{c.claimed ? t('claimed') : t('claim')}</Text>
          </Pressable>
        </View>
      ))}
    </Sheet>
  );
}

export default function Cart() {
  const { t, lang, money, userId, country, countryName, countries, setCountry, refreshCounts } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<any[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [seeded, setSeeded] = useState(false);
  const [edit, setEdit] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [coupons, setCoupons] = useState<any>(null);
  const [checkout, setCheckout] = useState(false);
  const [countrySheet, setCountrySheet] = useState(false);
  const [recos, setRecos] = useState<any[]>([]);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from('cart_items').select(ITEM_SELECT).eq('user_id', userId).order('created_at', { ascending: false });
    const rows = (data ?? []).filter((r: any) => r.products);
    setItems(rows);
    setSel((s) => {
      if (!seeded) { setSeeded(true); return new Set(rows.filter((r: any) => r.products.status === 'published').map((r: any) => r.id)); }
      return new Set([...s].filter((id) => rows.some((r: any) => r.id === id)));
    });
    const { data: rec } = await supabase.rpc('inspired_products', { p_source: rows.length ? 'history' : 'favorites', p_limit: 10 }).select(CARD_SELECT);
    if (rec?.length) setRecos(rec);
    else supabase.rpc('feed_products', { p_sort: 'popular', p_limit: 10 }).select(CARD_SELECT).then(({ data: f }) => setRecos(f ?? []));
  }, [userId, seeded]);
  useFocusEffect(useCallback(() => { setStatusBarStyle(barStyle()); load(); }, [load]));

  const groups = useMemo(() => {
    const map = new Map<string, { store: any; rows: any[] }>();
    for (const it of items ?? []) {
      const s = it.products.stores;
      if (!map.has(s.id)) map.set(s.id, { store: s, rows: [] });
      map.get(s.id)!.rows.push(it);
    }
    return [...map.values()];
  }, [items]);

  if (!userId) {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
        <Text style={[sx.h1, { padding: 16 }]}>{t('cart')}</Text>
        <EmptyState icon="cart-outline" title={t('guest_title')} text={t('guest_sub')} action={t('sign_in')} onAction={() => router.push('/login')} />
      </View>
    );
  }

  const line = (r: any) => { const u = tierPrice(r.products.price_tiers, r.qty); return u == null ? 0 : Number(u) * r.qty; };
  const selected = (items ?? []).filter((r) => sel.has(r.id));
  const byCur: Record<string, number> = {};
  for (const r of selected) byCur[r.products.currency] = (byCur[r.products.currency] ?? 0) + line(r);
  const allOn = !!items?.length && items.every((r) => sel.has(r.id));
  const toggle = (ids: string[], on: boolean) => setSel((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  async function setQty(r: any, qty: number) {
    setItems((list) => (list ?? []).map((x) => (x.id === r.id ? { ...x, qty } : x)));
    const { error } = await supabase.from('cart_items').update({ qty, updated_at: new Date().toISOString() }).eq('id', r.id);
    if (error) { toast(error.message, 'error'); load(); }
  }
  async function remove(ids: string[]) {
    const { error } = await supabase.from('cart_items').delete().in('id', ids);
    if (error) return toast(error.message, 'error');
    toast(t('removed_n', ids.length)); setEdit(false); load(); refreshCounts();
  }
  function startCheckout() {
    const bad = selected.find((r) => r.qty < r.products.moq);
    if (bad) return Alert.alert('Elengi Mall', t('moq_fix', bad.products.title, bad.products.moq));
    const off = selected.find((r) => r.products.status !== 'published' || r.products.stores?.status !== 'verified');
    if (off) return Alert.alert('Elengi Mall', t('item_unavailable', off.products.title));
    setCheckout(true);
  }
  const checkoutGroups: Group[] = groups.map((g) => {
    const rows = g.rows.filter((r) => sel.has(r.id));
    return { store: g.store, rows, currency: rows[0]?.products.currency ?? 'USD', subtotal: rows.reduce((n, r) => n + line(r), 0) };
  }).filter((g) => g.rows.length);

  const cardW = gridW(width, 16, 8);
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ backgroundColor: C.card, paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 10, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[sx.h1, { flex: 1 }]}>{t('cart')}{items?.length ? ` (${items.length})` : ''}</Text>
          {!!items?.length && <Pressable onPress={() => setEdit(!edit)} hitSlop={8}><Text style={{ fontSize: fs(15.5), fontWeight: '700', color: C.ink }}>{edit ? t('done') : t('manage')}</Text></Pressable>}
        </View>
        <Pressable onPress={() => setCountrySheet(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} hitSlop={6}>
          <Ionicons name="location-outline" size={15} color={C.muted} />
          <Text style={{ color: C.muted, fontSize: fs(13.5) }}>{t('deliver_to')} </Text>
          <Text style={{ color: C.ink, fontSize: fs(13.5), fontWeight: '700' }}>{flag(country)} {countryName(country)}</Text>
          <Ionicons name="chevron-down" size={14} color={C.muted} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.brand]} />}>
        {items === null ? <ListSkeleton n={4} /> : items.length === 0 ? (
          <EmptyState icon="cart-outline" title={t('cart_empty')} text={t('cart_empty_sub')} action={t('explore_products')} onAction={() => router.push('/')} />
        ) : groups.map((g) => {
          const ids = g.rows.map((r) => r.id);
          const groupOn = ids.every((id) => sel.has(id));
          return (
            <View key={g.store.id} style={{ backgroundColor: C.card, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 12, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Checkbox value={groupOn} onChange={(v) => toggle(ids, v)} label={g.store.name} />
                <Pressable onPress={() => router.push(`/store/${g.store.id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="storefront-outline" size={17} color={C.ink} />
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15), flexShrink: 1 }} numberOfLines={1}>{g.store.name}</Text>
                  <Ionicons name="chevron-forward" size={16} color={C.muted} />
                </Pressable>
                <Pressable onPress={() => setCoupons(g.store)} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Ionicons name="pricetags-outline" size={15} color={C.brand} />
                  <Text style={{ color: C.brand, fontWeight: '700', fontSize: fs(13) }}>{t('coupons')}</Text>
                </Pressable>
              </View>
              {g.rows.map((r) => {
                const p = r.products;
                const unit = tierPrice(p.price_tiers, r.qty);
                const off = p.status !== 'published' || p.stores?.status !== 'verified';
                return (
                  <View key={r.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', opacity: off ? 0.55 : 1 }}>
                    <View style={{ paddingTop: 30 }}><Checkbox value={sel.has(r.id)} onChange={(v) => toggle([r.id], v)} /></View>
                    <Pressable onPress={() => router.push(`/product/${p.id}`)}>
                      <Image source={publicUrl('product-media', firstImage(p))} style={{ width: 84, height: 84, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
                    </Pressable>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text numberOfLines={2} style={{ color: C.ink, fontSize: fs(14), lineHeight: lh(19) }}>{p.title}</Text>
                      {r.product_variants?.name ? <Text style={[sx.small, { backgroundColor: C.paper, alignSelf: 'flex-start', paddingHorizontal: 6, borderRadius: 4, overflow: 'hidden' }]}>{r.product_variants.name}</Text> : null}
                      {off ? <Text style={{ color: C.danger, fontSize: fs(12.5) }}>{t('unavailable_short')}</Text> : null}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <Text style={{ fontSize: fs(15.5), fontWeight: '800', color: C.ink }}>{unit == null ? '—' : money(unit, p.currency)}<Text style={sx.small}> / {unitLabel(p.unit, lang)}</Text></Text>
                        <Stepper value={r.qty} min={Math.min(p.moq, r.qty)} onChange={(v) => setQty(r, v)} small />
                      </View>
                      {r.qty < p.moq
                        ? <Text style={{ color: C.danger, fontSize: fs(12.5) }}>{t('moq', p.moq, unitLabel(p.unit, lang, p.moq))}</Text>
                        : <Text style={sx.small}>{t('subtotal')} : {money(line(r), p.currency)}</Text>}
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}

        {!!items?.length && (
          <Pressable onPress={() => router.push('/protection')} style={{ backgroundColor: C.card, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Ionicons name="shield-checkmark" size={30} color={C.good} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{t('protection_title')}</Text>
              <Text style={sx.small}>{t('protection_cart')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        )}

        {recos.length > 0 && (
          <View style={{ marginTop: 14 }}>
            <Text style={[sx.h2, { paddingHorizontal: 12, marginBottom: 8 }]}>{t('you_may_like')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8 }}>
              {recos.map((p) => <ProductCard key={p.id} p={p} width={cardW} />)}
            </View>
          </View>
        )}
      </ScrollView>

      {!!items?.length && (
        <View style={{ backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Checkbox value={allOn} onChange={(v) => toggle((items ?? []).map((r) => r.id), v)} label={t('select_all')} />
          <Text style={{ color: C.text }}>{t('all')}</Text>
          {edit ? (
            <>
              <View style={{ flex: 1 }} />
              <PrimaryButton title={t('delete_n', selected.length)} tone="outline" disabled={!selected.length} onPress={() => remove(selected.map((r) => r.id))} style={{ height: 44 }} />
            </>
          ) : (
            <>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                {Object.keys(byCur).length === 0 ? <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>—</Text>
                  : Object.entries(byCur).map(([cur, v]) => <Text key={cur} style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{money(v, cur)}</Text>)}
                <Text style={sx.small}>{t('excl_shipping')}</Text>
              </View>
              <PrimaryButton title={t('checkout_n', selected.length)} disabled={!selected.length} onPress={startCheckout} style={{ height: 46 }} />
            </>
          )}
        </View>
      )}

      {coupons && <CouponsSheet store={coupons} onClose={() => setCoupons(null)} />}
      <CheckoutSheet visible={checkout} groups={checkoutGroups} onClose={() => setCheckout(false)} onDone={(ids) => {
        setCheckout(false); refreshCounts(); load();
        router.push({ pathname: '/pay', params: { ids: ids.join(',') } });
      }} />
      <Sheet visible={countrySheet} onClose={() => setCountrySheet(false)} title={t('choose_country')}>
        {countries.filter((c) => c.enabled).map((c) => (
          <Pressable key={c.code} onPress={() => { setCountry(c.code); setCountrySheet(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            <Text style={{ fontSize: fs(22) }}>{flag(c.code)}</Text>
            <Text style={{ flex: 1, fontSize: fs(16), color: C.ink }}>{pick(c.name, lang)}</Text>
            {country === c.code && <Ionicons name="checkmark" size={22} color={C.brand} />}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

