// Fiche produit complète : galerie (photos, options, vidéo), prix par quantité, fournisseur vérifié, protection des commandes,
// caractéristiques, livraison, avis vérifiés, indicateurs du fournisseur, bandeaux de produits, certifications, description,
// détails du fournisseur, FAQ et autres produits en défilement sans fin.
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, pick, unitLabel, useApp } from '@/lib/app';
import { Button, Empty, Loading } from '@/ui';
import { toast } from '@/components';
import {
  BLUE, BLUE_BG, CARD_SELECT, STAR, MoreFooter, ProductCard, ReviewItem, SectionHead, Sheet, Stars, StoreStats, Strip, Tag,
  VerifiedBadge, compactCount, dedupe, flag, placeLabel, satisfaction, st, yearsLabel,
} from '@/shop';
import { C, fs, lh, sz } from '@/theme';
import { Text, TextInput } from '@/text';
import { gridW } from '@/lib/hooks';
import { PayLogos } from '@/paylogo';
import { axesFromVariants, colorHex } from '@/seller/specs';
import { OwnerBar } from '@/seller/owner';
import { SponsoredStrip } from '@/ads';
import { LiveDot, SmallBadge } from '@/feed-card';

type Viewer = { bucket: string; paths: string[]; index: number } | null;
type SheetName = null | 'options' | 'specs' | 'report' | 'country' | 'menu' | 'protection';
const PAGE = 20;
const PROTECTION = [
  ['secure_payment', 'shield-checkmark-outline'], ['refund_policy', 'cash-outline'], ['support', 'headset-outline'], ['data_privacy', 'lock-closed-outline'],
] as const;
const SERVICE_ICONS: Record<string, any> = {
  oem: 'construct-outline', odm: 'color-palette-outline', obm: 'pricetag-outline', private_label: 'bookmark-outline',
  samples: 'flask-outline', design: 'brush-outline', packaging: 'cube-outline', logistics: 'boat-outline',
};

function VideoPlayer({ uri, size }: { uri: string; size: number }) {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain}</style></head><body><video src="${encodeURI(uri)}" controls playsinline autoplay></video></body></html>`;
  // Version web : le navigateur lit la vidéo lui-même
  if (Platform.OS === 'web') {
    return <View style={{ width: size, height: size, backgroundColor: '#000' }}>
      {(<video src={uri} controls playsInline autoPlay style={{ width: '100%', height: '100%', objectFit: 'contain' }} />) as any}
    </View>;
  }
  return (
    <WebView source={{ html }} style={{ width: size, height: size, backgroundColor: '#000' }} originWhitelist={['*']}
      allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo />
  );
}

// Description : une ligne par point ; « - », « • » ou « * » en début de ligne donnent une puce
function Description({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (
    <View style={{ gap: 8 }}>
      {lines.map((l, i) => {
        const bullet = /^[-•*·]\s*/.test(l);
        const body = l.replace(/^[-•*·]\s*/, '');
        const kv = bullet ? body.match(/^([^:：]{2,60})\s*[:：]\s*(.+)$/) : null;
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
            {bullet && <Text style={{ fontSize: fs(13), color: C.ink, lineHeight: lh(22) }}>●</Text>}
            <Text style={{ flex: 1, fontSize: fs(15.5), color: C.text, lineHeight: lh(22) }}>
              {kv ? <><Text style={{ fontWeight: '700', color: C.ink }}>{kv[1]} : </Text>{kv[2]}</> : body}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Block({ children, onLayout, style }: { children: ReactNode; onLayout?: (y: number) => void; style?: object }) {
  return <View onLayout={onLayout ? (e) => onLayout(e.nativeEvent.layout.y) : undefined} style={[st.block, style]}>{children}</View>;
}

function OptionsSheet({ d, onClose, onAdd }: { d: any; onClose: () => void; onAdd: (variant: string | null, qty: number) => Promise<void> }) {
  const { t, lang, money } = useApp();
  const p = d.product, tiers: any[] = d.tiers, variants: any[] = d.variants;
  // Options groupées (Couleur, Taille…) quand le vendeur les a renseignées ; sinon liste simple
  const structured = variants.filter((v) => v.options && Object.keys(v.options).length);
  const axes = structured.length ? axesFromVariants(structured) : [];
  const [sel, setSel] = useState<Record<string, string>>(() => Object.fromEntries(axes.filter((a) => a.values.length === 1).map((a) => [a.key, a.values[0]])));
  const matched = axes.length ? structured.find((v) => axes.every((a) => v.options[a.key] === sel[a.key])) ?? null : null;
  const [flat, setFlat] = useState<string | null>(variants[0]?.id ?? null);
  const variant = axes.length ? matched?.id ?? null : flat;
  const exists = (key: string, val: string) => structured.some((v) => v.options[key] === val && axes.every((a) => a.key === key || !sel[a.key] || v.options[a.key] === sel[a.key]));
  const missingAxis = axes.find((a) => !sel[a.key]);
  const pickedLabel = axes.map((a) => sel[a.key]).filter(Boolean).join(' · ');
  const [qty, setQty] = useState<number>(p.moq);
  const [txt, setTxt] = useState(String(p.moq));
  const [busy, setBusy] = useState(false);
  const tier = [...tiers].reverse().find((x) => x.min_qty <= qty) ?? tiers[0];
  const setQ = (n: number) => { const v = Math.max(p.moq, Math.min(10_000_000, Math.floor(n) || p.moq)); setQty(v); setTxt(String(v)); };
  const unit = (n: number) => unitLabel(p.unit, lang, n);
  return (
    <Sheet visible onClose={onClose} title={t('choose_options')} footer={
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="ghost" title={t('go_cart')} onPress={() => { onClose(); router.push('/cart'); }} style={{ flex: 1, paddingHorizontal: 8 }} />
        <Button icon="cart-outline" title={t('add_cart')} busy={busy} onPress={async () => {
          if (axes.length && !matched) { toast(lang === 'en' ? `Choose: ${missingAxis?.key ?? 'an option'}` : `Choisissez : ${(missingAxis?.key ?? 'une option').toLowerCase()}`, 'error'); return; }
          setBusy(true); await onAdd(variant, qty); setBusy(false);
        }} style={{ flex: 1.4, paddingHorizontal: 8 }} />
      </View>
    }>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Text style={{ fontSize: fs(23), fontWeight: '800', color: C.ink }}>{tier ? money(tier.unit_price, p.currency) : '—'}</Text>
        <Text style={st.small}>/ {unit(1)}</Text>
      </View>
      <View style={{ gap: 4 }}>
        {tiers.map((x, i) => {
          const next = tiers[i + 1];
          const on = tier?.min_qty === x.min_qty;
          return (
            <View key={x.min_qty} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: on ? C.ink : C.muted, fontWeight: on ? '700' : '400' }}>
                {next ? `${x.min_qty}–${next.min_qty - 1}` : `≥ ${x.min_qty}`} {unit(2)}
              </Text>
              <Text style={{ color: on ? C.brand : C.text, fontWeight: '700' }}>{money(x.unit_price, p.currency)}</Text>
            </View>
          );
        })}
      </View>
      {axes.length > 0 ? axes.map((a) => {
        const isColor = /couleur|colour|color|teinte/i.test(a.key);
        return (
          <View key={a.key} style={{ gap: 8 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{a.key}{sel[a.key] ? <Text style={{ fontWeight: '500', color: C.muted }}> : {sel[a.key]}</Text> : null}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {a.values.map((val) => {
                const on = sel[a.key] === val, ok = exists(a.key, val), hex = isColor ? colorHex(val) : null;
                return (
                  <Pressable key={val} onPress={() => setSel((x) => (x[a.key] === val ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== a.key)) : { ...x, [a.key]: val }))}
                    accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !ok }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1.5, borderColor: on ? C.brand : C.line, backgroundColor: on ? '#FFF0F4' : C.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, opacity: ok ? 1 : 0.4, minWidth: isColor ? undefined : 48, justifyContent: 'center' }}>
                    {hex ? (hex === 'multi'
                      ? <View style={{ width: 18, height: 18, borderRadius: 9, overflow: 'hidden', flexDirection: 'row' }}>{['#D01C1F', '#F5D000', '#2E8B3D', '#1E5BD8'].map((c) => <View key={c} style={{ flex: 1, backgroundColor: c }} />)}</View>
                      : <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: hex, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' }} />) : null}
                    <Text style={{ color: C.ink, fontWeight: on ? '800' : '600', textDecorationLine: ok ? 'none' : 'line-through' }}>{val}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      }) : variants.length > 0 && (
        <>
          <Text style={{ fontWeight: '700', color: C.ink }}>{t('options')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {variants.map((v) => (
              <Pressable key={v.id} onPress={() => setFlat(v.id)} accessibilityRole="radio" accessibilityState={{ selected: flat === v.id }}
                style={{ borderWidth: 1.5, borderColor: flat === v.id ? C.brand : C.line, backgroundColor: flat === v.id ? '#FFF0F4' : C.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: C.ink, fontWeight: '600' }}>{v.name}</Text>
                {v.stock > 0 && <Text style={st.small}>{t('in_stock', v.stock)}</Text>}
              </Pressable>
            ))}
          </View>
        </>
      )}
      {axes.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: matched ? '#EAF6EF' : '#FFF6E5', borderRadius: 8, padding: 10 }}>
          <Ionicons name={matched ? 'checkmark-circle' : 'information-circle'} size={18} color={matched ? C.good : C.wait} />
          <Text style={{ flex: 1, color: matched ? C.good : C.wait, fontWeight: '700' }}>
            {matched ? `${pickedLabel}${matched.stock > 0 ? ` · ${t('in_stock', matched.stock)}` : ''}` : lang === 'en' ? `Choose: ${axes.filter((a) => !sel[a.key]).map((a) => a.key).join(', ')}` : `Choisissez : ${axes.filter((a) => !sel[a.key]).map((a) => a.key.toLowerCase()).join(', ')}`}
          </Text>
        </View>
      )}
      <Text style={{ fontWeight: '700', color: C.ink }}>{t('quantity')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => setQ(qty - 1)} accessibilityLabel={t('decrease')} hitSlop={8}><Ionicons name="remove-circle-outline" size={sz(28)} color={C.deep} /></Pressable>
        <TextInput value={txt} onChangeText={(v) => setTxt(v.replace(/[^0-9]/g, ''))} onEndEditing={() => setQ(Number(txt))} keyboardType="number-pad"
          style={{ minWidth: sz(76), textAlign: 'center', fontSize: fs(16), fontWeight: '800', borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingVertical: 6, color: C.ink }} />
        <Pressable onPress={() => setQ(qty + 1)} accessibilityLabel={t('increase')} hitSlop={8}><Ionicons name="add-circle-outline" size={sz(28)} color={C.deep} /></Pressable>
        <Text style={st.small}>{unit(qty)}</Text>
      </View>
      <Text style={st.small}>{t('quantity_min', `${p.moq} ${unit(p.moq)}`)}</Text>
      <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink }}>{t('total')} : {tier ? money(tier.unit_price * qty, p.currency) : '—'}</Text>
      <Text style={st.small}>{t('price_check')}</Text>
    </Sheet>
  );
}

function ReportSheet({ onClose, onSend }: { onClose: () => void; onSend: (reason: string, details: string) => Promise<void> }) {
  const { t } = useApp();
  const [reason, setReason] = useState('misleading');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title={t('report_product')}
      footer={<Button title={t('send')} busy={busy} onPress={async () => { setBusy(true); await onSend(reason, details.trim()); setBusy(false); }} />}>
      {['counterfeit', 'prohibited', 'misleading', 'wrong_info', 'scam', 'other'].map((r) => (
        <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ selected: reason === r }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
          <Ionicons name={reason === r ? 'radio-button-on' : 'radio-button-off'} size={22} color={reason === r ? C.brand : C.muted} />
          <Text style={{ fontSize: fs(15.5), color: C.text }}>{t(`rr_${r}`)}</Text>
        </Pressable>
      ))}
      <TextInput value={details} onChangeText={setDetails} multiline maxLength={2000} placeholder={t('report_details')} placeholderTextColor={C.muted}
        style={{ minHeight: 90, textAlignVertical: 'top', borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: fs(15), color: C.ink }} />
    </Sheet>
  );
}

export default function ProductScreen() {
  const { id, live: fromLive, opts } = useLocalSearchParams<{ id: string; live?: string; opts?: string }>();
  const { t, lang, price, money, userId, requireAuth, deviceId, country, setCountry, currency, refreshCounts } = useApp();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const headerH = insets.top + 54;
  const [d, setD] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [strips, setStrips] = useState<Record<string, any[]>>({ similar: [], best: [], liked: [], recommended: [] });
  const [more, setMore] = useState<any[]>([]);
  const [moreEnd, setMoreEnd] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [fav, setFav] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [countries, setCountries] = useState<any[]>([]);
  const [mode, setMode] = useState<'photos' | 'video'>('photos');
  const [slide, setSlide] = useState(0);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [titleOpen, setTitleOpen] = useState(false);
  const [reviewTab, setReviewTab] = useState<'product' | 'store'>('product');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [commerce, setCommerce] = useState<any>(null);
  const [tabsOn, setTabsOn] = useState(false);
  const [tab, setTab] = useState<'overview' | 'details' | 'more'>('overview');
  const scrollRef = useRef<ScrollView>(null);
  const buyRef = useRef(false);
  const pagerRef = useRef<ScrollView>(null);
  const anchors = useRef({ details: 0, more: 0, certs: 0, reviews: 0 });
  const flags = useRef({ tabsOn: false, tab: 'overview', loading: false, offset: 0 });

  useEffect(() => {
    let alive = true;
    setD(null); setMissing(false); setMore([]); setMoreEnd(false); setMode('photos'); setSlide(0);
    flags.current.offset = 0;
    supabase.rpc('product_page', { p_product: id }).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data) { setMissing(true); return; }
      setD(data); setFav(!!data.is_favorite);
      // Ouvert depuis un live avec « Acheter » : le choix des options s'ouvre tout de suite
      if (opts === '1') setSheet('options');
      supabase.rpc('store_coupons', { p_store: data.store.id }).then(({ data: c }) => { if (alive) setCoupons(Array.isArray(c) ? c : []); });
    });
    const rel = (scope: string, limit = 10) => supabase.rpc('related_products', { p_product: id, p_scope: scope, p_limit: limit }).select(CARD_SELECT);
    Promise.all([rel('store_similar'), rel('store_best'), rel('also_liked'), rel('store_featured', 6)]).then(([a, b, c, e]) => {
      if (alive) setStrips({ similar: a.data ?? [], best: b.data ?? [], liked: c.data ?? [], recommended: e.data ?? [] });
    });
    supabase.from('countries').select('code, name').eq('enabled', true).order('code').then(({ data }) => { if (alive) setCountries(data ?? []); });
    // Promotion, badges, live en cours et délai d'expédition mesuré (version 6)
    setCommerce(null);
    supabase.rpc('product_commerce', { p_product: id }).then(({ data }) => { if (alive) setCommerce(data ?? null); });
    return () => { alive = false; };
  }, [id]);

  // Une vue comptée par appareil (ou compte) et par jour
  useEffect(() => {
    if (deviceId || userId) supabase.rpc('track_product_view', { p_product: id, p_device: deviceId || null }).then(() => undefined);
  }, [id, deviceId, userId]);

  useFocusEffect(useCallback(() => {
    if (!userId) { setCartCount(0); return; }
    supabase.from('cart_items').select('id', { count: 'exact', head: true }).eq('user_id', userId).then(({ count }) => setCartCount(count ?? 0));
  }, [userId]));

  const loadMore = useCallback(async () => {
    if (flags.current.loading || moreEnd) return;
    flags.current.loading = true; setMoreBusy(true);
    const { data } = await supabase.rpc('related_products', { p_product: id, p_scope: 'more', p_limit: PAGE, p_offset: flags.current.offset }).select(CARD_SELECT);
    const rows = data ?? [];
    flags.current.offset += rows.length;
    setMore((m) => dedupe([...m, ...rows]));
    if (rows.length < PAGE) setMoreEnd(true);
    flags.current.loading = false; setMoreBusy(false);
  }, [id, moreEnd]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const y = contentOffset.y;
    const on = y > width - 40;
    if (on !== flags.current.tabsOn) { flags.current.tabsOn = on; setTabsOn(on); }
    const a = anchors.current, probe = y + headerH + 50;
    const cur = a.more && probe >= a.more ? 'more' : a.details && probe >= a.details ? 'details' : 'overview';
    if (cur !== flags.current.tab) { flags.current.tab = cur; setTab(cur); }
    if (d && layoutMeasurement.height + y >= contentSize.height - 1400) loadMore();
  };
  const jump = (key: 'overview' | 'details' | 'more' | 'certs' | 'reviews') =>
    scrollRef.current?.scrollTo({ y: key === 'overview' ? 0 : Math.max(0, anchors.current[key] - headerH - 44), animated: true });

  async function toggleFav() {
    if (!requireAuth()) return;
    const next = !fav; setFav(next);
    const { error } = next ? await supabase.from('favorites').insert({ user_id: userId, product_id: id })
      : await supabase.from('favorites').delete().eq('product_id', id).eq('user_id', userId);
    if (error && error.code !== '23505') setFav(!next);
  }
  async function chat() {
    if (!requireAuth() || !d) return;
    setBusy('chat');
    const { data, error } = await supabase.rpc('start_conversation', { p_store: d.store.id, p_product: id });
    setBusy(null);
    if (error) return Alert.alert('Elengi Mall', error.message);
    router.push(`/chat/${data}`);
  }
  const inquiry = () => { if (requireAuth()) router.push(`/rfq/${id}`); };
  async function share() {
    if (!d) return;
    const url = `${WEB_URL}/p/${id}`;
    await Share.share({ message: t('share_text', d.product.title, url), url, title: d.product.title }).catch(() => undefined);
  }
  async function addToCart(variant: string | null, qty: number) {
    if (!requireAuth()) return;
    const { error } = await supabase.from('cart_items').upsert({ user_id: userId, product_id: id, variant_id: variant, qty }, { onConflict: 'user_id,product_id,variant_id' });
    if (error) return Alert.alert('Elengi Mall', error.message);
    setSheet(null); setCartCount((c) => c + 1); refreshCounts();
    if (buyRef.current) { buyRef.current = false; router.push('/cart'); }
    // Ajouté depuis un live : compté pour ce live (statistiques et attribution de la commande)
    if (fromLive) supabase.rpc('live_track', { p_stream: fromLive, p_product: id, p_event: 'cart' }).then(() => undefined);
    toast(t('added'));
  }
  async function claim(c: any) {
    if (!requireAuth()) return;
    const { error } = await supabase.rpc('claim_coupon', { p_coupon: c.id });
    if (error) return toast(error.message, 'error');
    setCoupons((list) => list.map((x) => (x.id === c.id ? { ...x, claimed: true } : x)));
    toast(t('coupon_claimed'));
  }
  async function report(reason: string, details: string) {
    if (!requireAuth()) return;
    const { error } = await supabase.from('product_reports').insert({ product_id: id, reporter_id: userId, reason, details: details || null });
    if (error && error.code !== '23505') return Alert.alert('Elengi Mall', error.message);
    setSheet(null);
    Alert.alert('Elengi Mall', t('report_sent'));
  }
  const similarSearch = () => d && router.push({
    pathname: '/search',
    params: { q: d.product.title.split(/\s+/).slice(0, 3).join(' '), category: d.product.category_id ?? undefined, label: t('visual_search') },
  });

  const header = (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, height: headerH, paddingTop: insets.top + 6, paddingHorizontal: 10, backgroundColor: C.white, flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('back')} style={{ paddingTop: 8 }}>
        <Ionicons name="chevron-back" size={sz(25)} color={C.ink} />
      </Pressable>
      <Pressable onPress={() => router.push({ pathname: '/search', params: d?.category ? { q: d.product.title.split(/\s+/).slice(0, 3).join(' ') } : undefined })} accessibilityRole="search"
        style={{ flex: 1, height: sz(40), flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.white, borderRadius: 999, paddingHorizontal: 12, borderWidth: 1.6, borderColor: C.brand }}>
        <Ionicons name="search" size={sz(18)} color={C.ink} />
        <Text style={{ flex: 1, color: C.text, fontSize: fs(15) }} numberOfLines={1}>{d?.category ? pick(d.category.name, lang) : t('search_ph')}</Text>
      </Pressable>
      <Pressable onPress={() => router.push({ pathname: '/search', params: { photo: '1' } })} hitSlop={8} accessibilityLabel={t('photo_search')} style={{ paddingTop: 9 }}>
        <Ionicons name="camera-outline" size={sz(23)} color={C.ink} />
      </Pressable>
      <Pressable onPress={() => router.push('/cart')} hitSlop={8} accessibilityLabel={t('cart')} style={{ paddingTop: 9 }}>
        <Ionicons name="cart-outline" size={sz(24)} color={C.ink} />
        {cartCount > 0 && (
          <View style={{ position: 'absolute', top: 2, right: -8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: C.white, fontSize: fs(11), fontWeight: '800' }}>{cartCount > 99 ? '99+' : cartCount}</Text>
          </View>
        )}
      </Pressable>
      <Pressable onPress={() => setSheet('menu')} hitSlop={8} accessibilityLabel={t('more_options')} style={{ paddingTop: 9 }}>
        <Ionicons name="ellipsis-horizontal" size={sz(23)} color={C.ink} />
      </Pressable>
    </View>
  );

  if (missing || !d) {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper }}>
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <View style={{ paddingTop: headerH }}>{missing ? <Empty text={t('unavailable')} /> : <Loading />}</View>
      </View>
    );
  }

  const p = d.product, store = d.store, stats = store.stats ?? {};
  // Prix d'avant la promotion, palier par palier (null hors promotion)
  const oldTier = (minQty: number) => { const o = (commerce?.old_tiers ?? []).find((x: any) => Number(x.min_qty) === Number(minQty)); return o && Number(o.price) > 0 ? Number(o.price) : null; };
  const images: any[] = (d.media as any[]).filter((m) => m.kind !== 'video');
  const video = (d.media as any[]).find((m) => m.kind === 'video');
  const tiers: any[] = d.tiers, variants: any[] = d.variants, certs: any[] = d.certifications;
  const unit = (n: number) => unitLabel(p.unit, lang, n);
  const summary = reviewTab === 'product' ? d.reviews : d.store_reviews;
  const latest: any[] = reviewTab === 'product' ? d.latest_reviews : d.latest_store_reviews;
  const attrs: any[] = Array.isArray(p.attributes) ? p.attributes : [];
  const methods: string[] = Array.isArray(d.payment_methods) ? d.payment_methods : [];
  const protection = d.protection ?? {};
  const rank = stats.top_category?.rank, rankName = pick(stats.top_category?.name, lang), showRank = !!rank && rank <= 10;
  const countryNames = Object.fromEntries(countries.map((c) => [c.code, c.name]));
  const leads = (Array.isArray(p.lead_times) && p.lead_times.length ? p.lead_times
    : (p.lead_max_days ?? p.lead_min_days) != null ? [{ min_qty: p.moq, days: p.lead_max_days ?? p.lead_min_days }] : [])
    .map((x: any) => ({ min_qty: Math.max(1, Number(x.min_qty) || 1), days: x.days == null || x.days === '' ? null : Number(x.days) }))
    .sort((a: any, b: any) => a.min_qty - b.min_qty);
  const services: string[] = store.services ?? [], custom: string[] = store.customization ?? [];
  const company: any[] = d.company_media ?? [];
  const showViewer = (bucket: string, paths: string[], index: number) => paths.length && setViewer({ bucket, paths, index });
  const contactImg = publicUrl('store-assets', store.contact_avatar_path || store.logo_path);

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <Stack.Screen options={{ headerShown: false }} />
      {header}

      {tabsOn && (
        <View style={{ position: 'absolute', top: headerH, left: 0, right: 0, zIndex: 15, height: sz(40), backgroundColor: C.white, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line }}>
          {(['overview', 'details', 'more'] as const).map((k) => (
            <Pressable key={k} onPress={() => jump(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: tab === k ? C.ink : 'transparent' }}>
              <Text style={{ fontSize: fs(15), color: tab === k ? C.ink : C.muted, fontWeight: tab === k ? '700' : '500' }}>{t(`tab_${k}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView ref={scrollRef} onScroll={onScroll} scrollEventThrottle={48} contentContainerStyle={{ paddingTop: headerH, paddingBottom: 96 + insets.bottom }}>
        {/* ---------- Galerie ---------- */}
        <View style={{ width, height: width, backgroundColor: C.white }}>
          {mode === 'video' && video ? <VideoPlayer uri={publicUrl('product-media', video.path)!} size={width} /> : (
            <ScrollView ref={pagerRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / width))}>
              {(images.length ? images : [{ path: null }]).map((m: any, i: number) => (
                <Pressable key={i} onPress={() => showViewer('product-media', images.map((x) => x.path), i)} accessibilityLabel={`photo ${i + 1}`}>
                  <Image source={publicUrl('product-media', m.path)} style={{ width, height: width, backgroundColor: C.paper }} contentFit="cover" transition={150} />
                </Pressable>
              ))}
            </ScrollView>
          )}
          {commerce?.live_stream_id || commerce?.promo_pct ? (
            <View style={{ position: 'absolute', top: 12, left: 12, gap: 6, alignItems: 'flex-start' }}>
              {commerce?.live_stream_id ? (
                <Pressable onPress={() => router.push(`/live/${commerce.live_stream_id}`)} accessibilityRole="button" accessibilityLabel={t('pp_watch_live')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#E5254B', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <LiveDot />
                  <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(12.5) }}>{t('pp_watch_live')}</Text>
                </Pressable>
              ) : null}
              {commerce?.promo_pct ? <Text style={{ color: C.white, backgroundColor: C.brand, fontWeight: '900', fontSize: fs(13), paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' }}>-{Math.round(Number(commerce.promo_pct))} %</Text> : null}
            </View>
          ) : null}
          <View style={{ position: 'absolute', top: 12, right: 12, gap: 10 }}>
            <Pressable onPress={toggleFav} accessibilityRole="button" accessibilityLabel={t('favorites')}
              style={{ width: sz(38), height: sz(38), borderRadius: sz(19), backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
              <Ionicons name={fav ? 'heart' : 'heart-outline'} size={sz(20)} color={fav ? C.brand : C.ink} />
            </Pressable>
            <Pressable onPress={similarSearch} accessibilityRole="button" accessibilityLabel={t('visual_search')}
              style={{ width: sz(38), height: sz(38), borderRadius: sz(19), backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
              <Ionicons name="scan-outline" size={sz(18)} color={C.ink} />
            </Pressable>
          </View>
          <View style={{ position: 'absolute', bottom: 14, alignSelf: 'center', flexDirection: 'row', backgroundColor: 'rgba(20,20,20,0.62)', borderRadius: 999, padding: 3 }}>
            <Pressable onPress={() => setMode('photos')} style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: mode === 'photos' ? C.white : 'transparent' }}>
              <Text style={{ fontSize: fs(13), fontWeight: '700', color: mode === 'photos' ? C.ink : C.white }}>{t('photos_n', Math.min(slide + 1, Math.max(images.length, 1)), Math.max(images.length, 1))}</Text>
            </Pressable>
            {variants.length > 0 && (
              <Pressable onPress={() => setSheet('options')} style={{ paddingHorizontal: 12, paddingVertical: 5 }}>
                <Text style={{ fontSize: fs(13), color: C.white, fontWeight: '600' }}>{t('options')}</Text>
              </Pressable>
            )}
            {video && (
              <Pressable onPress={() => setMode('video')} style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: mode === 'video' ? C.white : 'transparent' }}>
                <Text style={{ fontSize: fs(13), fontWeight: '600', color: mode === 'video' ? C.ink : C.white }}>{t('video')}</Text>
              </Pressable>
            )}
          </View>
        </View>

        <OwnerBar product={p.id} storeId={store.id} views={p.view_count} published={p.status !== 'draft' && p.status !== 'archived'} />

        {/* ---------- En-tête : vignettes, titre, note, prix ---------- */}
        <View style={{ backgroundColor: C.white, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 10 }}>
          {(images.length > 1 || d.reviews.count > 0) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: 'center' }} style={{ flex: 1 }}>
                {d.reviews.count > 0 ? (
                  <Pressable onPress={() => jump('reviews')} accessibilityRole="button" accessibilityLabel={t('pp_reviews_tile')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F2F2F3', borderRadius: 8, paddingHorizontal: 8, height: sz(52) }}>
                    <Ionicons name="chatbox-ellipses-outline" size={sz(20)} color={C.ink} />
                    <Text style={{ fontSize: fs(13.5), color: C.ink, fontWeight: '600' }}>{t('pp_reviews_tile')} ({d.reviews.count})</Text>
                  </Pressable>
                ) : null}
                {images.length > 1 && images.slice(0, 8).map((m, i) => (
                  <Pressable key={m.id ?? i} onPress={() => { setMode('photos'); setSlide(i); setTimeout(() => pagerRef.current?.scrollTo({ x: i * width, animated: true }), 30); }}
                    style={{ borderWidth: 2, borderColor: slide === i && mode === 'photos' ? C.ink : 'transparent', borderRadius: 8 }}>
                    <Image source={publicUrl('product-media', m.path)} style={{ width: sz(48), height: sz(48), borderRadius: 5, backgroundColor: C.paper }} contentFit="cover" />
                  </Pressable>
                ))}
              </ScrollView>
              {images.length > 1 ? <Pressable onPress={() => showViewer('product-media', images.map((x) => x.path), 0)} style={{ flexDirection: 'row', alignItems: 'center' }} hitSlop={6}>
                <Text style={{ fontWeight: '700', color: C.ink, textDecorationLine: 'underline', fontSize: fs(13.5) }}>{t('more')}</Text>
                <Ionicons name="chevron-forward" size={sz(15)} color={C.ink} />
              </Pressable> : null}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <Pressable onPress={() => setTitleOpen(!titleOpen)} style={{ flex: 1 }} accessibilityRole="button">
              <Text style={{ fontSize: fs(16), color: C.ink, lineHeight: lh(22) }} numberOfLines={titleOpen ? undefined : 2}>
                {p.title} <Ionicons name={titleOpen ? 'chevron-up' : 'chevron-down'} size={sz(13)} color={C.muted} />
              </Text>
            </Pressable>
            <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: C.line }} />
            <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('share')} style={{ paddingTop: 2 }}>
              <Ionicons name="arrow-redo-outline" size={sz(21)} color={C.ink} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {d.reviews.count > 0 && (
              <Pressable onPress={() => jump('reviews')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Stars value={Number(d.reviews.avg)} size={sz(13)} />
                <Text style={{ fontSize: fs(14), color: C.ink }}>{Number(d.reviews.avg).toFixed(1)} <Text style={{ textDecorationLine: 'underline' }}>({d.reviews.count})</Text></Text>
              </Pressable>
            )}
            {p.sold_count > 0 && <Text style={{ fontSize: fs(14), color: C.ink }}>{d.reviews.count > 0 ? '· ' : ''}{t('sold_n', compactCount(p.sold_count, lang))}</Text>}
          </View>

          <View style={{ backgroundColor: '#F2F2F3', borderRadius: 10, overflow: 'hidden' }}>
            {tiers.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {tiers.map((x, i) => {
                  const next = tiers[i + 1];
                  const label = i === 0 ? t('min_order', `${p.moq} ${unit(p.moq)}`) : next ? `${x.min_qty}-${next.min_qty - 1} ${unit(2)}` : `≥ ${x.min_qty} ${unit(2)}`;
                  return (
                    <View key={x.min_qty} style={{ paddingVertical: 10, paddingLeft: 14, paddingRight: 12, minWidth: width * 0.4 }}>
                      <Text style={{ fontSize: fs(23), fontWeight: '800', color: oldTier(x.min_qty) ? C.brand : C.ink }}>{money(x.unit_price, p.currency)}</Text>
                      {oldTier(x.min_qty) ? <Text style={{ fontSize: fs(12.5), color: C.muted, textDecorationLine: 'line-through' }}>{money(oldTier(x.min_qty), p.currency)}</Text> : null}
                      <Text style={{ fontSize: fs(13.5), color: C.text }}>{label}</Text>
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={{ padding: 12 }}><Text style={{ fontSize: fs(13.5), color: C.text }}>{t('min_order', `${p.moq} ${unit(p.moq)}`)}</Text></View>
            )}
          </View>
          {tiers.length > 0 && p.currency !== currency && <Text style={st.small}>{price(tiers[0].unit_price, p.currency)}</Text>}
          {services.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {services.map((sv) => <Text key={sv} style={{ fontSize: fs(13), color: '#A04A00', backgroundColor: '#FFF4E5', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 5, overflow: 'hidden' }}>{t(`svc_${sv}`)}</Text>)}
            </ScrollView>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => { if (requireAuth()) { buyRef.current = false; setSheet('options'); } }} accessibilityRole="button"
              style={{ flex: 1, height: sz(40), borderRadius: sz(20), borderWidth: 1.2, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
              <Ionicons name="cart-outline" size={sz(17)} color={C.ink} />
              <Text style={{ fontSize: fs(14), fontWeight: '800', color: C.ink }} numberOfLines={1}>{t('add_cart')}</Text>
            </Pressable>
            <Pressable onPress={() => { if (requireAuth()) { buyRef.current = true; setSheet('options'); } }} accessibilityRole="button"
              style={{ flex: 1, height: sz(40), borderRadius: sz(20), backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: fs(14), fontWeight: '800', color: C.white }} numberOfLines={1}>{t('pp_buy_now')}</Text>
            </Pressable>
          </View>
          {commerce?.promo_pct && commerce?.promo_ends_at ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.mist, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 }}>
              <Ionicons name="pricetag" size={15} color={C.brand} />
              <Text style={{ flex: 1, color: C.brand, fontWeight: '700', fontSize: fs(13.5) }}>{t('pp_promo_until', Math.round(Number(commerce.promo_pct)), dateLabel(commerce.promo_ends_at, lang, true))}</Text>
            </View>
          ) : null}
          {(() => {
            const keep = ['top_sales', 'best_offer', 'price_drop', 'popular', 'new', 'fast_shipping'];
            const b: string[] = (commerce?.badges ?? []).filter((k: string) => keep.includes(k));
            return b.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{b.map((k) => <SmallBadge key={k} k={k} />)}</View> : null;
          })()}
          {commerce?.store_ship_median_days != null ? <Text style={st.small}>{t('pp_ship_median', commerce.store_ship_median_days)}</Text> : null}

          {coupons.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {coupons.map((c) => (
                <Pressable key={c.id} onPress={() => claim(c)} disabled={c.claimed} accessibilityRole="button"
                  style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#F6C6D3', backgroundColor: '#FFF5F7', overflow: 'hidden' }}>
                  <Text style={{ paddingHorizontal: 10, paddingVertical: 6, color: C.brand, fontWeight: '800', fontSize: fs(13.5) }}>
                    {c.discount_type === 'percent' ? `-${Number(c.value)} %` : `-${money(c.value, c.currency ?? p.currency)}`}
                    {Number(c.min_order) > 0 ? <Text style={{ fontWeight: '600', fontSize: fs(12.5) }}> · {t('from_amount', money(c.min_order, c.currency ?? p.currency))}</Text> : null}
                  </Text>
                  <Text style={{ backgroundColor: c.claimed ? '#F3E3E8' : C.brand, color: c.claimed ? C.muted : C.white, fontWeight: '800', fontSize: fs(12.5), paddingHorizontal: 10, paddingVertical: 7 }}>{c.claimed ? t('claimed') : t('claim')}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {(d.reviews.last_90d > 0 || certs.length > 0) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {d.reviews.last_90d > 0 && (
                <Pressable onPress={() => jump('reviews')}><Tag text={t('reviews_90d')} tone="amber" /></Pressable>
              )}
              {certs.length > 0 && (
                <Pressable onPress={() => jump('certs')}><Tag text={`${certs[0].name}  ›`} tone="green" icon="ribbon-outline" /></Pressable>
              )}
            </ScrollView>
          )}
          {variants.length > 0 && (
            <Pressable onPress={() => setSheet('options')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
              {(() => {
                const ax = axesFromVariants(variants.filter((v) => v.options && Object.keys(v.options).length));
                if (!ax.length) return <Text style={{ flex: 1, fontSize: fs(14), color: C.ink, fontWeight: '600' }} numberOfLines={1}>{t('options')} : {variants.slice(0, 3).map((v) => v.name).join(', ')}{variants.length > 3 ? '…' : ''}</Text>;
                const colorAx = ax.find((a) => /couleur|colour|color|teinte/i.test(a.key));
                return (
                  <View style={{ flex: 1, gap: 5 }}>
                    <Text style={{ fontSize: fs(14), color: C.ink, fontWeight: '600' }} numberOfLines={1}>{ax.map((a) => `${a.key} (${a.values.length})`).join(' · ')}</Text>
                    {colorAx ? (
                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                        {colorAx.values.slice(0, 8).map((c) => { const hex = colorHex(c); return hex && hex !== 'multi' ? <View key={c} style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: hex, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' }} /> : <Text key={c} style={{ fontSize: fs(12.5), color: C.muted }}>{c}</Text>; })}
                        {colorAx.values.length > 8 ? <Text style={{ fontSize: fs(12.5), color: C.muted }}>+{colorAx.values.length - 8}</Text> : null}
                      </View>
                    ) : <Text style={{ fontSize: fs(12.5), color: C.muted }} numberOfLines={1}>{ax[0].values.join(', ')}</Text>}
                  </View>
                );
              })()}
              <Ionicons name="chevron-forward" size={sz(17)} color={C.text} />
            </Pressable>
          )}
        </View>

        {/* ---------- Fournisseur (ligne) ---------- */}
        <Pressable onPress={() => router.push(`/store/${store.id}`)} style={[st.block, { flexDirection: 'row', gap: 12, alignItems: 'flex-start' }]} accessibilityRole="button">
          <Image source={publicUrl('store-assets', store.logo_path) ?? require('../../assets/icon.png')} style={{ width: sz(42), height: sz(42), borderRadius: 6, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }} contentFit="contain" />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: fs(15), fontWeight: '800', color: C.ink }}>
                {store.verified ? <Text style={{ color: BLUE, fontStyle: 'italic', fontWeight: '900' }}>Verified </Text> : null}
                {t('pp_verified_supplier')} {store.name}
              </Text>
            </View>
            {custom.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {custom.map((c) => <Tag key={c} text={t(`cust_${c}`)} tone="outline" icon="checkmark-circle-outline" />)}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Tag text={t(`st_${store.seller_type}`)} />
              {showRank && <Tag text={t('top_rank', rank, rankName)} />}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={sz(18)} color={C.text} />
        </Pressable>

        {/* ---------- Protection des commandes ---------- */}
        <Block>
          <SectionHead title={t('protection_title')} onPress={() => setSheet('protection')} />
          <Text style={{ color: C.muted, fontSize: fs(14) }}>{t('protection_sub')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 0 }} style={{ backgroundColor: '#F6F7F8', borderRadius: 12 }}>
            {PROTECTION.map(([k, icon], i) => (
              <Pressable key={k} onPress={() => setSheet('protection')} style={{ width: sz(104), padding: 10, gap: 6, borderLeftWidth: i ? 1 : 0, borderLeftColor: C.line }}>
                <Ionicons name={icon} size={sz(22)} color={C.good} />
                <Text style={{ color: C.ink, fontSize: fs(13) }}>{pick(protection[k]?.title, lang) || k}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {methods.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: C.muted, fontSize: fs(14) }}>{t('payments_accepted')}</Text>
              <PayLogos ids={methods} h={17} bankLabel={t('pm_bank_transfer')} />
            </View>
          )}
        </Block>

        {/* ---------- Caractéristiques ---------- */}
        {attrs.length > 0 && (
          <Block>
            <SectionHead title={t('specs')} onPress={() => setSheet('specs')} />
            <View style={{ backgroundColor: '#F6F7F8', borderRadius: 12, flexDirection: 'row', flexWrap: 'wrap' }}>
              {attrs.slice(0, 6).map((a, i) => (
                <View key={`${a.k}${i}`} style={{ width: '50%', padding: 14, gap: 4, borderLeftWidth: i % 2 ? 1 : 0, borderLeftColor: C.line, borderTopWidth: i >= 2 ? 1 : 0, borderTopColor: C.line }}>
                  <Text style={{ fontSize: fs(14.5), color: C.ink }} numberOfLines={2}>{a.v}</Text>
                  <Text style={{ fontSize: fs(12.5), color: C.muted }} numberOfLines={1}>{a.k}</Text>
                </View>
              ))}
            </View>
            {attrs.length > 6 ? (
              <Pressable onPress={() => setSheet('specs')} style={{ alignSelf: 'center', paddingVertical: 4 }}>
                <Text style={{ color: C.deep, fontWeight: '700', fontSize: fs(13.5) }}>{lang === 'en' ? `See all ${attrs.length} specifications` : `Voir les ${attrs.length} caractéristiques`}</Text>
              </Pressable>
            ) : null}
          </Block>
        )}

        {/* ---------- Livraison ---------- */}
        <Block>
          <Pressable onPress={() => setSheet('country')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="button">
            <Text style={st.head}>{t('delivery_to')} </Text>
            <Text style={[st.head, { textDecorationLine: 'underline' }]}>{country}</Text>
            <Text style={{ fontSize: fs(18) }}>{flag(country)}</Text>
          </Pressable>
          {leads.length > 0 && (
            <View style={{ backgroundColor: '#F6F7F8', borderRadius: 12, padding: 14, gap: 8 }}>
              <Text style={{ color: C.text, fontSize: fs(14) }}>{t('processing_time')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 28 }}>
                {leads.map((x: any) => (
                  <View key={x.min_qty} style={{ gap: 2 }}>
                    <Text style={{ fontSize: fs(19), fontWeight: '800', color: C.ink }}>{x.days == null ? t('negotiable') : t('days_short', x.days)}</Text>
                    <Text style={{ color: C.muted }}>{x.min_qty}+ {unit(2)}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
          <Text style={{ fontSize: fs(15), color: C.text, lineHeight: lh(21) }}>
            {t('shipping_negotiate')} <Text onPress={chat} style={{ color: C.deep, fontWeight: '700', textDecorationLine: 'underline' }}>{t('chat_supplier_now')}</Text>
          </Text>
          {p.shipping_terms ? <Text style={st.small}>{p.shipping_terms}</Text> : null}
          {p.return_policy ? <Text style={st.small}>{t('returns')} : {p.return_policy}</Text> : null}
        </Block>

        {/* ---------- Avis ---------- */}
        <Block onLayout={(y) => (anchors.current.reviews = y)}>
          <SectionHead title={t('reviews_title')} onPress={() => router.push({ pathname: '/reviews/[id]', params: { id: reviewTab === 'product' ? String(id) : store.id, type: reviewTab } })} />
          <View style={{ flexDirection: 'row', gap: 22, borderBottomWidth: 1, borderBottomColor: C.line }}>
            {(['product', 'store'] as const).map((k) => (
              <Pressable key={k} onPress={() => setReviewTab(k)} accessibilityRole="tab" accessibilityState={{ selected: reviewTab === k }}
                style={{ paddingBottom: 8, borderBottomWidth: 3, borderBottomColor: reviewTab === k ? C.ink : 'transparent' }}>
                <Text style={{ fontSize: fs(15.5), fontWeight: reviewTab === k ? '700' : '500', color: reviewTab === k ? C.ink : C.muted }}>
                  {k === 'product' ? t('product_reviews_n', d.reviews.count) : t('store_reviews')}
                </Text>
              </Pressable>
            ))}
          </View>
          {summary.count > 0 ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: fs(30), fontWeight: '800', color: C.ink }}>{Number(summary.avg).toFixed(1)}</Text>
                <Stars value={Number(summary.avg)} size={sz(17)} />
                <Text style={{ fontSize: fs(16), fontWeight: '700', color: C.ink }}>{t(satisfaction(Number(summary.avg)))}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="shield-checkmark" size={sz(15)} color={C.good} />
                <Text style={{ color: C.good, fontSize: fs(15) }}>{t('all_verified')}</Text>
              </View>
              {latest.map((r) => <ReviewItem key={r.id} r={r} onPhoto={(paths, i) => showViewer('avatars', paths, i)} />)}
            </>
          ) : <Text style={{ color: C.muted, fontSize: fs(14.5) }}>{t('no_reviews')}</Text>}
        </Block>

        {/* ---------- Carte fournisseur ---------- */}
        <View style={{ marginTop: 8, backgroundColor: BLUE_BG, padding: 16, gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Image source={publicUrl('store-assets', store.logo_path) ?? require('../../assets/icon.png')} style={{ width: sz(50), height: sz(50), borderRadius: 8, backgroundColor: C.white, borderWidth: 1, borderColor: '#D6E2FA' }} contentFit="contain" />
            <View style={{ flex: 1, gap: 3 }}>
              <Text onPress={() => router.push(`/store/${store.id}`)} style={{ fontSize: fs(16), fontWeight: '800', color: C.ink, textDecorationLine: 'underline' }} numberOfLines={2}>{store.name}</Text>
              <Text style={{ fontWeight: '700', color: C.ink }}>{t(`st_${store.seller_type}`)}</Text>
              <Text style={{ color: C.text }}>
                {store.rating_count > 0 ? <><Ionicons name="star" size={14} color={STAR} /> {Number(store.rating).toFixed(1)}/5 · </> : null}
                {yearsLabel(store.joined_at, t)}
              </Text>
              <Text style={{ color: C.text }}><Ionicons name="location-outline" size={14} color={C.text} /> {t('located_in', placeLabel(store, lang, countryNames))} {flag(store.country_code)}</Text>
            </View>
            {store.verified && <VerifiedBadge label={t('verified_short')} style={{ alignSelf: 'flex-start' }} />}
          </View>
          {showRank && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="ribbon-outline" size={sz(15)} color={C.ink} />
              <Text style={{ color: C.ink, textDecorationLine: 'underline', flex: 1 }}>{t('top_rank', rank, rankName)}</Text>
            </View>
          )}
          {store.trademark_verified && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="checkmark-circle" size={sz(15)} color={BLUE} />
              <Text style={{ color: C.ink }}>{t('trademark')}</Text>
            </View>
          )}
          <View style={{ backgroundColor: C.white, borderRadius: 12, padding: 14, gap: 12 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('company_overview')}</Text>
            <StoreStats stats={stats} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="ghost" title={t('more_products')} onPress={() => router.push({ pathname: '/store/[id]', params: { id: store.id, tab: 'products' } })} style={{ flex: 1, borderRadius: 999, paddingHorizontal: 6 }} />
            <Button kind="ghost" title={t('company_profile')} onPress={() => router.push({ pathname: '/store/[id]', params: { id: store.id, tab: 'profile' } })} style={{ flex: 1, borderRadius: 999, paddingHorizontal: 6 }} />
          </View>
        </View>

        {/* ---------- Bandeaux ---------- */}
        <Strip title={t('similar_from_supplier')} items={strips.similar} onMore={() => router.push({ pathname: '/store/[id]', params: { id: store.id, tab: 'products' } })}
          sub={(x) => (x.price_min != null && p.price_min != null && Number(x.price_min) < Number(p.price_min) && x.currency === p.currency
            ? <Text style={{ color: C.brand, fontSize: fs(13) }}>{t('lower_price')}</Text> : null)} />
        <Strip title={t('best_sellers')} items={strips.best} onMore={() => router.push({ pathname: '/store/[id]', params: { id: store.id, tab: 'products' } })}
          sub={(x) => (x.view_count > 0 ? <Text style={st.small}>{t('views_n', compactCount(x.view_count, lang))}</Text> : null)} />
        <Strip title={t('also_liked')} items={strips.liked} />
        <SponsoredStrip placement="product_page" product={p.id} title={t('sponsored_similar')} style={{ marginHorizontal: 0, borderRadius: 0 }} />

        {/* ---------- Certifications ---------- */}
        {certs.length > 0 && (
          <Block onLayout={(y) => (anchors.current.certs = y)}>
            <SectionHead title={t('verified_certs')} right={<Ionicons name="shield-checkmark" size={sz(18)} color={BLUE} />} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {certs.map((c, i) => (
                <Pressable key={c.id} disabled={!c.image_path} onPress={() => showViewer('store-assets', certs.filter((x) => x.image_path).map((x) => x.image_path), certs.filter((x) => x.image_path).findIndex((x) => x.id === c.id))}
                  style={{ width: sz(200), backgroundColor: BLUE_BG, borderRadius: 8, padding: 10, gap: 6, flexDirection: 'row' }}>
                  {c.image_path ? <Image source={publicUrl('store-assets', c.image_path)} style={{ width: sz(38), height: sz(48), borderRadius: 4, backgroundColor: C.white }} contentFit="cover" />
                    : <Ionicons name="ribbon" size={sz(28)} color={BLUE} />}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={2}>{c.name}</Text>
                    {c.issuer ? <Text style={st.small} numberOfLines={1}>{t('issued_by', c.issuer)}</Text> : null}
                    {c.valid_until ? <Text style={st.small}>{t('valid_until', new Date(c.valid_until).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR'))}</Text> : null}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </Block>
        )}

        {/* ---------- Avertissement ---------- */}
        {p.disclaimer ? (
          <Block>
            <Text style={st.head}>{t('disclaimer')}</Text>
            <Text style={{ fontSize: fs(15), color: C.text, lineHeight: lh(21) }} numberOfLines={noteOpen ? undefined : 3}>{p.disclaimer}</Text>
            {p.disclaimer.length > 140 && <Text onPress={() => setNoteOpen(!noteOpen)} style={{ color: C.ink, textDecorationLine: 'underline', fontWeight: '600' }}>{noteOpen ? t('see_less') : t('see_more')}</Text>}
          </Block>
        ) : null}

        {/* ---------- Description ---------- */}
        <Block>
          <SectionHead title={t('more_details')} right={<Text onPress={() => setSheet('report')} style={{ color: C.text, textDecorationLine: 'underline' }}>{t('report_short')}</Text>} />
        </Block>
        {(p.description || video) ? (
          <View style={[st.block, { marginTop: 1 }]}>
            <Text style={[st.head, { fontSize: fs(19) }]}>{t('product_description')}</Text>
            {p.description ? <Description text={p.description} /> : null}
            {video && mode !== 'video' && (
              <Pressable onPress={() => { setMode('video'); scrollRef.current?.scrollTo({ y: 0, animated: true }); }}
                style={{ height: width * 0.56, borderRadius: 12, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={t('video')}>
                <Ionicons name="play-circle" size={sz(50)} color={C.white} />
              </Pressable>
            )}
          </View>
        ) : null}

        {/* ---------- Détails : fournisseur, personnalisation, entreprise, FAQ, recommandations ---------- */}
        <View onLayout={(e) => (anchors.current.details = e.nativeEvent.layout.y)}>
          {store.description ? (
            <Block>
              <Text style={[st.head, { fontSize: fs(19) }]}>{t('about_supplier')}</Text>
              <Text style={{ fontSize: fs(15.5), color: C.text, lineHeight: lh(22) }} numberOfLines={aboutOpen ? undefined : 8}>{store.description}</Text>
              {store.description.length > 400 && <Text onPress={() => setAboutOpen(!aboutOpen)} style={{ color: C.ink, textDecorationLine: 'underline', fontWeight: '600' }}>{aboutOpen ? t('see_less') : t('see_more')}</Text>}
            </Block>
          ) : null}
          {(services.length > 0 || custom.length > 0 || p.customization_note) && (
            <Block>
              <Text style={[st.head, { fontSize: fs(19) }]}>{t('customization_options')}</Text>
              {services.map((sv) => (
                <View key={sv} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: sz(32), height: sz(32), borderRadius: sz(16), backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={SERVICE_ICONS[sv] ?? 'checkmark'} size={sz(16)} color={C.white} />
                  </View>
                  <Text style={{ flex: 1, fontSize: fs(15.5), color: C.ink, fontWeight: '600' }}>{t(`svc_${sv}`)}</Text>
                </View>
              ))}
              {custom.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{custom.map((c) => <Tag key={c} text={t(`cust_${c}`)} tone="outline" icon="checkmark-circle-outline" />)}</View>}
              {p.customization_note ? <Text style={{ fontSize: fs(15), color: C.text, lineHeight: lh(21) }}>{p.customization_note}</Text> : null}
            </Block>
          )}
          {company.length > 0 && (
            <Block>
              <Text style={[st.head, { fontSize: fs(19) }]}>{t('company_overview')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {company.map((m, i) => (
                  <Pressable key={m.path} onPress={() => showViewer('store-assets', company.map((x) => x.path), i)} style={{ gap: 4 }}>
                    <Image source={publicUrl('store-assets', m.path)} style={{ width: width * 0.7, height: width * 0.45, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
                    {m.caption ? <Text style={st.small} numberOfLines={1}>{m.caption}</Text> : null}
                  </Pressable>
                ))}
              </ScrollView>
            </Block>
          )}
          {(d.faqs ?? []).length > 0 && (
            <Block>
              <Text style={[st.head, { fontSize: fs(19) }]}>{t('faq')}</Text>
              {d.faqs.map((f: any, i: number) => (
                <View key={i} style={{ backgroundColor: '#F6F7F8', borderRadius: 10, padding: 14, gap: 6 }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>Q{i + 1} : {f.q}</Text>
                  <Text style={{ color: C.text, fontSize: fs(15), lineHeight: lh(21) }}><Text style={{ fontWeight: '800' }}>R{i + 1} : </Text>{f.a}</Text>
                </View>
              ))}
            </Block>
          )}
          {strips.recommended.length > 0 && (
            <Block>
              <Text style={[st.head, { fontSize: fs(19) }]}>{t('recommended_supplier')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {strips.recommended.map((x) => <ProductCard key={x.id} p={x} width={gridW(width, 32, 10)} />)}
              </View>
            </Block>
          )}
        </View>

        {/* ---------- Autres produits (sans fin) ---------- */}
        <View onLayout={(e) => (anchors.current.more = e.nativeEvent.layout.y)} style={[st.block, { gap: 10 }]}>
          <Text style={[st.head, { fontSize: fs(19) }]}>{t('tab_more')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {more.map((x) => <ProductCard key={x.id} p={x} width={gridW(width, 32, 10)} />)}
          </View>
          <MoreFooter loading={moreBusy} end={moreEnd} text={t('end_list')} />
        </View>
      </ScrollView>

      {/* ---------- Barre d'actions ---------- */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 10, paddingBottom: insets.bottom + 10, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
        <Pressable onPress={() => router.push(`/store/${store.id}`)} accessibilityRole="button" style={{ alignItems: 'center', width: sz(46) }}>
          <Ionicons name="storefront-outline" size={sz(21)} color={C.ink} />
          <Text style={{ fontSize: fs(11), color: C.ink }} numberOfLines={1}>{t('store_btn')}</Text>
        </Pressable>
        <Pressable onPress={chat} disabled={busy === 'chat'} accessibilityRole="button" accessibilityLabel={t('pp_chat_here')}
          style={{ flex: 1, height: sz(44), borderRadius: sz(22), borderWidth: 1.2, borderColor: C.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8, opacity: busy === 'chat' ? 0.6 : 1 }}>
          <View>
            {contactImg ? <Image source={contactImg} style={{ width: sz(28), height: sz(28), borderRadius: sz(14), backgroundColor: C.paper }} contentFit="cover" />
              : <Ionicons name="chatbubble-ellipses-outline" size={sz(21)} color={C.ink} />}
            {stats.active_recently && <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 5, backgroundColor: '#1FA855', borderWidth: 2, borderColor: C.white }} />}
            {store.ai_assistant && <Ionicons name="sparkles" size={12} color={C.ai} style={{ position: 'absolute', top: -4, right: -8 }} />}
          </View>
          <Text style={{ fontSize: fs(15), fontWeight: '800', color: C.ink }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('pp_chat_here')}</Text>
        </Pressable>
        <Pressable onPress={inquiry} accessibilityRole="button"
          style={{ flex: 1, height: sz(44), borderRadius: sz(22), backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <Text style={{ fontSize: fs(14), fontWeight: '800', color: C.white }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('send_inquiry')}</Text>
        </Pressable>
      </View>

      {/* ---------- Feuilles et visionneuse ---------- */}
      {sheet === 'options' && <OptionsSheet d={d} onClose={() => { buyRef.current = false; setSheet(null); }} onAdd={addToCart} />}
      {sheet === 'report' && <ReportSheet onClose={() => setSheet(null)} onSend={report} />}
      <Sheet visible={sheet === 'specs'} onClose={() => setSheet(null)} title={t('specs')}>
        {[...attrs, ...axesFromVariants(variants.filter((v) => v.options && Object.keys(v.options).length)).map((x) => ({ k: lang === 'en' ? `${x.key} available` : `${x.key} disponibles`, v: x.values.join(', ') })), { k: t('quantity'), v: t('min_order', `${p.moq} ${unit(p.moq)}`) },
          ...(p.weight_kg ? [{ k: 'kg', v: String(p.weight_kg) }] : []), ...(p.dimensions_cm ? [{ k: 'cm', v: p.dimensions_cm }] : []),
          ...(p.sku ? [{ k: 'SKU', v: p.sku }] : [])].map((a: any, i: number) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <Text style={{ width: '42%', color: C.muted, fontSize: fs(14.5) }}>{a.k}</Text>
            <Text style={{ flex: 1, color: C.ink, fontSize: fs(14.5) }}>{a.v}</Text>
          </View>
        ))}
      </Sheet>
      <Sheet visible={sheet === 'protection'} onClose={() => setSheet(null)} title={t('protection_title')}>
        <Text style={{ color: C.muted }}>{t('protection_sub')}</Text>
        {PROTECTION.map(([k, icon]) => protection[k] ? (
          <View key={k} style={{ flexDirection: 'row', gap: 12 }}>
            <Ionicons name={icon} size={26} color={C.good} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{pick(protection[k].title, lang)}</Text>
              <Text style={{ color: C.text, fontSize: fs(14.5), lineHeight: lh(20) }}>{pick(protection[k].body, lang)}</Text>
            </View>
          </View>
        ) : null)}
        {typeof d.support_email === 'string' && d.support_email ? <Text style={st.small}>{t('support_contact', d.support_email)}</Text> : null}
      </Sheet>
      <Sheet visible={sheet === 'country'} onClose={() => setSheet(null)} title={t('choose_country')}>
        {countries.map((c) => (
          <Pressable key={c.code} onPress={() => { setCountry(c.code); setSheet(null); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Text style={{ fontSize: fs(22) }}>{flag(c.code)}</Text>
            <Text style={{ flex: 1, fontSize: fs(16), color: C.ink }}>{pick(c.name, lang)}</Text>
            {country === c.code && <Ionicons name="checkmark" size={22} color={C.brand} />}
          </Pressable>
        ))}
      </Sheet>
      <Sheet visible={sheet === 'menu'} onClose={() => setSheet(null)} title="Elengi Mall">
        {([['arrow-redo-outline', t('share'), () => { setSheet(null); share(); }],
          ['flag-outline', t('report_product'), () => setSheet('report')],
          ['chatbubbles-outline', t('messages_menu'), () => { setSheet(null); router.push('/messages'); }],
          ['home-outline', t('home'), () => { setSheet(null); router.replace('/'); }]] as const).map(([icon, label, fn]) => (
          <Pressable key={label} onPress={fn} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}>
            <Ionicons name={icon} size={22} color={C.ink} />
            <Text style={{ fontSize: fs(16), color: C.ink }}>{label}</Text>
          </Pressable>
        ))}
      </Sheet>
      <Modal visible={!!viewer} animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {viewer && (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: Math.max(0, viewer.index) * width, y: 0 }}>
              {viewer.paths.map((path) => (
                <Image key={path} source={publicUrl(viewer.bucket, path)} style={{ width, height }} contentFit="contain" />
              ))}
            </ScrollView>
          )}
          <Pressable onPress={() => setViewer(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('close')}
            style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={C.white} />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

