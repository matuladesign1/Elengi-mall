// Boutique : Accueil (bannières, certificats, clients, meilleures ventes, contact), Produits (recherche, choix marchand,
// catégories, défilement sans fin) et Profil de l'entreprise (présentation, chiffres, services, photos, FAQ).
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { Empty, Loading, ProductCard } from '@/ui';
import {
  BLUE, BLUE_BG, CARD_SELECT, MoreFooter, Sheet, StoreStats, Tag, VerifiedBadge, dedupe, flag, placeLabel, st, yearsLabel,
} from '@/shop';
import { C, fs, lh, sz } from '@/theme';
import { toast } from '@/components';
import { Text, TextInput } from '@/text';
import { gridCols, gridW, LIST_PERF } from '@/lib/hooks';

type TabKey = 'home' | 'products' | 'profile';
const PAGE = 20;
const SERVICE_ICONS: Record<string, any> = {
  oem: 'construct-outline', odm: 'color-palette-outline', obm: 'pricetag-outline', private_label: 'bookmark-outline',
  samples: 'flask-outline', design: 'brush-outline', packaging: 'cube-outline', logistics: 'boat-outline',
};

export default function Store() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const id = params.id;
  const { t, lang, userId, requireAuth, money } = useApp();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const headerH = insets.top + 54;
  const [sp, setSp] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<TabKey>((['home', 'products', 'profile'].includes(params.tab ?? '') ? params.tab : 'home') as TabKey);
  const [best, setBest] = useState<any[]>([]);
  const [countries, setCountries] = useState<Record<string, any>>({});
  const [following, setFollowing] = useState(false);
  const [rows, setRows] = useState<any[] | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [featured, setFeatured] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [viewer, setViewer] = useState<{ bucket: string; paths: string[]; index: number } | null>(null);
  const [banner, setBanner] = useState(0);
  const [coupons, setCoupons] = useState<any[]>([]);
  const feed = useRef({ offset: 0, loading: false, end: false, run: 0 });

  useEffect(() => {
    supabase.rpc('store_profile', { p_store: id }).then(({ data, error }) => {
      if (error || !data) { setMissing(true); return; }
      setSp(data); setFollowing(!!data.is_following);
    });
    supabase.rpc('browse_products', { p_store: id, p_limit: 6 }).select(CARD_SELECT).then(({ data }) => setBest(data ?? []));
    supabase.from('countries').select('code, name').then(({ data }) => setCountries(Object.fromEntries((data ?? []).map((c) => [c.code, c.name]))));
    supabase.rpc('store_coupons', { p_store: id }).then(({ data }) => setCoupons(Array.isArray(data) ? data : []));
  }, [id, userId]);

  async function claim(c: any) {
    if (!requireAuth()) return;
    const { error } = await supabase.rpc('claim_coupon', { p_coupon: c.id });
    if (error) return toast(error.message, 'error');
    setCoupons((list) => list.map((x) => (x.id === c.id ? { ...x, claimed: true } : x)));
    toast(t('coupon_claimed'));
  }
  const off = (c: any) => (c.discount_type === 'percent' ? `-${Number(c.value)} %` : `-${c.currency ? money(c.value, c.currency) : Number(c.value)}`);

  const page = useCallback(async (reset = false) => {
    const f = feed.current;
    if (!reset && (f.loading || f.end)) return;
    const run = reset ? ++f.run : f.run;
    f.loading = true; setBusy(true);
    const offset = reset ? 0 : f.offset;
    const { data, error } = await supabase.rpc('browse_products', {
      p_store: id, p_query: q.trim() || null, p_featured: featured ? true : null, p_category: category,
      p_sort: q.trim() ? 'relevance' : featured ? 'popular' : 'popular', p_limit: PAGE, p_offset: offset,
    }).select(CARD_SELECT);
    if (run !== f.run) return;
    const got = data ?? [];
    f.offset = offset + got.length; f.end = !error && got.length < PAGE; f.loading = false;
    setEnd(f.end); setBusy(false);
    setRows((r) => dedupe([...(reset || !r ? [] : r), ...got]));
  }, [id, q, featured, category]);

  useEffect(() => { if (tab === 'products') { setRows(null); page(true); } }, [tab, featured, category]);

  async function toggleFollow() {
    if (!requireAuth() || !sp) return;
    const next = !following; setFollowing(next);
    const { error } = next ? await supabase.from('store_follows').insert({ user_id: userId, store_id: id })
      : await supabase.from('store_follows').delete().eq('store_id', id).eq('user_id', userId);
    if (error && error.code !== '23505') setFollowing(!next);
  }
  async function chat() {
    if (!requireAuth()) return;
    const { data, error } = await supabase.rpc('start_conversation', { p_store: id, p_product: null });
    if (error) return Alert.alert('Elengi Mall', error.message);
    router.push(`/chat/${data}`);
  }
  const inquiry = () => { if (requireAuth()) router.push({ pathname: '/rfq/[productId]', params: { productId: 'boutique', store: id } }); };
  const share = () => sp && Share.share({ message: t('share_text', sp.name, `${WEB_URL}/b/${id}`), url: `${WEB_URL}/b/${id}` }).catch(() => undefined);

  const header = (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, height: headerH, paddingTop: insets.top + 8, paddingHorizontal: 10, backgroundColor: C.brand, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityLabel={t('back')} style={{ paddingTop: 6 }}>
        <Ionicons name="chevron-back" size={sz(23)} color={C.white} />
      </Pressable>
      <View style={{ flex: 1, height: sz(34), flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderRadius: 999, paddingLeft: 12, paddingRight: 8 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(13) }}>{t('this_store')}</Text>
        <View style={{ width: 1, height: 18, backgroundColor: C.line, marginHorizontal: 8 }} />
        <TextInput value={q} onChangeText={setQ} placeholder={t('search_store')} placeholderTextColor={C.muted} returnKeyType="search"
          onSubmitEditing={() => { setTab('products'); setRows(null); page(true); }} style={{ flex: 1, fontSize: fs(13.5), color: C.ink, paddingVertical: 0 }} />
        <Pressable onPress={() => router.push({ pathname: '/search', params: { photo: '1' } })} hitSlop={8} accessibilityLabel={t('photo_search')}>
          <Ionicons name="camera-outline" size={sz(18)} color={C.deep} />
        </Pressable>
      </View>
      <Pressable onPress={() => router.push('/cart')} hitSlop={8} accessibilityLabel={t('cart')} style={{ paddingTop: 7 }}><Ionicons name="cart-outline" size={sz(22)} color={C.white} /></Pressable>
      <Pressable onPress={share} hitSlop={8} accessibilityLabel={t('share')} style={{ paddingTop: 7 }}><Ionicons name="arrow-redo-outline" size={sz(21)} color={C.white} /></Pressable>
    </View>
  );

  if (missing || !sp) {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper }}>
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <View style={{ paddingTop: headerH }}>{missing ? <Empty text={t('no_results')} /> : <Loading />}</View>
      </View>
    );
  }

  const media: any[] = sp.media ?? [];
  const banners = media.filter((m) => m.kind === 'banner');
  const customers = media.filter((m) => m.kind === 'customers');
  const company = media.filter((m) => m.kind === 'company' || m.kind === 'factory');
  const certs: any[] = sp.certifications ?? [];
  const certImgs = certs.filter((c) => c.image_path);
  const cats: any[] = sp.categories ?? [];
  const cols = gridCols(width);
  const cardW = gridW(width, 24, 10);
  const showViewer = (bucket: string, paths: string[], index: number) => paths.length && setViewer({ bucket, paths, index });
  const stats = sp.stats ?? {};
  const rank = stats.top_category?.rank;

  // Ligne d'informations : chaque élément avec son icône, sur une ou deux lignes selon la largeur
  const infos: { icon: any; text: string; color?: string }[] = [
    ...(sp.rating_count > 0 ? [{ icon: 'star', text: `${Number(sp.rating).toFixed(1)}/5`, color: C.star }] : []),
    ...(yearsLabel(sp.joined_at, t) ? [{ icon: 'time-outline', text: yearsLabel(sp.joined_at, t) }] : []),
    ...((sp.province || sp.city) ? [{ icon: 'location-outline', text: `${sp.province || sp.city} ${flag(sp.country_code)} ${sp.country_code ?? ''}`.trim() }] : []),
    ...(sp.followers_count > 0 ? [{ icon: 'people-outline', text: t('followers_n', sp.followers_count) }] : []),
  ];

  const storeHead = (
    <View style={{ backgroundColor: C.white, paddingHorizontal: 12, paddingTop: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Image source={publicUrl('store-assets', sp.logo_path) ?? require('../../assets/icon.png')} style={{ width: sz(48), height: sz(48), borderRadius: 8, borderWidth: 1, borderColor: C.line }} contentFit="contain" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: fs(17), lineHeight: lh(22), fontWeight: '800', color: C.ink }} numberOfLines={2}>{sp.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {sp.verified && <VerifiedBadge label={t('verified_short')} />}
            <Text style={{ fontSize: fs(12.5), color: C.muted, fontWeight: '600' }}>{t(`st_${sp.seller_type}`)}</Text>
          </View>
        </View>
        <Pressable onPress={toggleFollow} hitSlop={8} accessibilityRole="button" accessibilityLabel={following ? t('following') : t('follow')}>
          <Ionicons name={following ? 'heart' : 'heart-outline'} size={sz(22)} color={following ? C.brand : C.ink} />
        </Pressable>
        <Pressable onPress={chat} style={{ borderWidth: 1.2, borderColor: C.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }} accessibilityRole="button">
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(13) }}>{t('chat_now')}</Text>
        </Pressable>
      </View>
      {infos.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 }}>
          {infos.map((x) => (
            <View key={x.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Ionicons name={x.icon} size={sz(13)} color={x.color ?? C.muted} />
              <Text style={{ fontSize: fs(12.5), color: C.text }} numberOfLines={1}>{x.text}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 20, marginTop: 2 }}>
        {(['home', 'products', 'profile'] as const).map((k) => (
          <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}
            style={{ paddingBottom: 7, borderBottomWidth: 2.5, borderBottomColor: tab === k ? C.ink : 'transparent' }}>
            <Text style={{ fontSize: fs(15), fontWeight: tab === k ? '800' : '500', color: tab === k ? C.ink : C.muted }}>
              {k === 'home' ? t('home') : k === 'products' ? t('store_products') : t('company_profile')}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const facts: [string, string][] = [
    [t('year_established'), sp.year_established ? String(sp.year_established) : ''],
    [t('employees'), sp.employees_range ?? ''],
    [t('factory_area'), sp.factory_area_m2 ? `${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(sp.factory_area_m2)} m²` : ''],
    [t('main_markets'), (sp.main_markets ?? []).join(', ')],
    [t('located_in', '').replace(/\s*$/, ''), placeLabel(sp, lang, countries)],
  ].filter(([, v]) => v) as [string, string][];

  const homeTab = (
    <View>
      {banners.length > 0 && (
        <View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setBanner(Math.round(e.nativeEvent.contentOffset.x / width))}>
            {banners.map((m, i) => (
              <Pressable key={m.id} onPress={() => showViewer('store-assets', banners.map((x) => x.path), i)}>
                <Image source={publicUrl('store-assets', m.path)} style={{ width, height: width * 0.5, backgroundColor: C.paper }} contentFit="cover" />
              </Pressable>
            ))}
          </ScrollView>
          {banners.length > 1 && (
            <View style={{ position: 'absolute', bottom: 8, alignSelf: 'center', flexDirection: 'row', gap: 5 }}>
              {banners.map((m, i) => <View key={m.id} style={{ width: i === banner ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === banner ? C.white : 'rgba(255,255,255,0.6)' }} />)}
            </View>
          )}
        </View>
      )}
      {coupons.length > 0 && (
        <View style={st.block}>
          <Text style={st.head}>{t('coupons')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {coupons.map((c) => (
              <Pressable key={c.id} onPress={() => claim(c)} disabled={c.claimed} accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#F6C6D3', backgroundColor: '#FFF5F7', overflow: 'hidden' }}>
                <View style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
                  <Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(14) }}>{off(c)}</Text>
                  <Text style={{ color: C.brand, fontSize: fs(11.5) }} numberOfLines={1}>
                    {c.title || (Number(c.min_order) > 0 && c.currency ? t('from_amount', money(c.min_order, c.currency)) : c.code)}
                  </Text>
                </View>
                <Text style={{ alignSelf: 'stretch', textAlignVertical: 'center', backgroundColor: c.claimed ? '#F3E3E8' : C.brand, color: c.claimed ? C.muted : C.white, fontWeight: '800', fontSize: fs(12.5), paddingHorizontal: 10, paddingVertical: 14 }}>
                  {c.claimed ? t('claimed') : t('claim')}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {certs.length > 0 && (
        <View style={[st.block, { backgroundColor: '#1D1A16' }]}>
          <Text style={[st.head, { color: '#F4D58D' }]}>{t('verified_certs')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {certs.map((c) => (
              <Pressable key={c.id} disabled={!c.image_path} onPress={() => showViewer('store-assets', certImgs.map((x) => x.image_path), certImgs.findIndex((x) => x.id === c.id))}
                style={{ width: sz(108), gap: 6 }}>
                {c.image_path ? <Image source={publicUrl('store-assets', c.image_path)} style={{ width: sz(108), height: sz(144), borderRadius: 6, borderWidth: 2, borderColor: '#C9A44C', backgroundColor: C.white }} contentFit="cover" />
                  : <View style={{ width: sz(108), height: sz(144), borderRadius: 6, borderWidth: 2, borderColor: '#C9A44C', backgroundColor: '#FFFDF5', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ribbon" size={sz(36)} color="#C9A44C" /></View>}
                <Text style={{ color: C.white, fontWeight: '700', fontSize: fs(12.5) }} numberOfLines={2}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {customers.length > 0 && (
        <View style={st.block}>
          <Text style={st.head}>{t('our_customers')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {customers.slice(0, 9).map((m, i) => (
              <Pressable key={m.id} onPress={() => showViewer('store-assets', customers.map((x) => x.path), i)}>
                <Image source={publicUrl('store-assets', m.path)} style={{ width: (width - 32 - 12) / 3, height: (width - 32 - 12) / 3, borderRadius: 6, backgroundColor: C.paper }} contentFit="cover" />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {best.length > 0 && (
        <View style={[st.block, { paddingHorizontal: 12 }]}>
          <Pressable onPress={() => setTab('products')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
            <Text style={st.head}>{t('best_sellers')}</Text>
            <Ionicons name="chevron-forward" size={sz(18)} color={C.text} />
          </Pressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{best.map((p) => <ProductCard key={p.id} p={p} width={cardW} />)}</View>
        </View>
      )}
      <View style={st.block}>
        <Text style={st.head}>{t('contact_person')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Image source={publicUrl('store-assets', sp.contact_avatar_path || sp.logo_path) ?? require('../../assets/icon.png')} style={{ width: sz(52), height: sz(52), borderRadius: sz(26), backgroundColor: C.paper }} contentFit="cover" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: fs(16), color: C.ink, fontWeight: '700' }} numberOfLines={1}>{sp.contact_name || sp.name}</Text>
            {sp.contact_title ? <Text style={st.small}>{sp.contact_title}</Text> : null}
          </View>
        </View>
        {([[t('country_region'), countries[sp.country_code] ? pick(countries[sp.country_code], lang) : sp.country_code],
          [t('province_state'), sp.province], [t('city_label'), sp.city]] as [string, string][]).filter(([, v]) => v).map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', gap: 10 }}>
            <Text style={{ width: '38%', color: C.muted, fontSize: fs(13.5) }}>{k}</Text>
            <Text style={{ flex: 1, color: C.ink, fontSize: fs(13.5), fontWeight: '600' }}>{v}</Text>
          </View>
        ))}
        <Text style={{ color: C.muted, fontSize: fs(12.5), lineHeight: lh(17) }}>{t('contact_protected')}</Text>
      </View>
    </View>
  );

  const profileTab = (
    <View>
      <View style={[st.block, { backgroundColor: BLUE_BG }]}>
        <Text style={st.head}>{t('company_overview')}</Text>
        {rank && rank <= 10 ? <Tag text={t('top_rank', rank, pick(stats.top_category?.name, lang))} /> : null}
        {sp.trademark_verified && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="checkmark-circle" size={sz(15)} color={BLUE} />
            <Text style={{ fontSize: fs(13.5), color: C.ink }}>{t('trademark')}</Text>
          </View>
        )}
        <View style={{ backgroundColor: C.white, borderRadius: 10, padding: 12 }}><StoreStats stats={stats} /></View>
      </View>
      {facts.length > 0 && (
        <View style={[st.block, { gap: 0 }]}>
          <Text style={[st.head, { marginBottom: 6 }]}>{t('company_details')}</Text>
          {facts.map(([k, v], i) => (
            <View key={k} style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <Text style={{ width: '40%', color: C.muted, fontSize: fs(13.5) }}>{k}</Text>
              <Text style={{ flex: 1, color: C.ink, fontSize: fs(13.5), fontWeight: '600' }}>{v}</Text>
            </View>
          ))}
        </View>
      )}
      {sp.description ? (
        <View style={st.block}>
          <Text style={st.head}>{t('about_supplier')}</Text>
          <Text style={{ fontSize: fs(14), color: C.text, lineHeight: lh(21) }}>{sp.description}</Text>
        </View>
      ) : null}
      {((sp.services ?? []).length > 0 || (sp.customization ?? []).length > 0) && (
        <View style={st.block}>
          <Text style={st.head}>{t('customization_options')}</Text>
          {(sp.services ?? []).map((sv: string) => (
            <View key={sv} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: sz(30), height: sz(30), borderRadius: sz(15), backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={SERVICE_ICONS[sv] ?? 'checkmark'} size={sz(15)} color={C.white} /></View>
              <Text style={{ flex: 1, fontSize: fs(14), color: C.ink, fontWeight: '600' }}>{t(`svc_${sv}`)}</Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(sp.customization ?? []).map((c: string) => <Tag key={c} text={t(`cust_${c}`)} tone="outline" icon="checkmark-circle-outline" />)}</View>
        </View>
      )}
      {company.length > 0 && (
        <View style={st.block}>
          <Text style={st.head}>{t('company_photos')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {company.map((m, i) => (
              <Pressable key={m.id} onPress={() => showViewer('store-assets', company.map((x) => x.path), i)} style={{ gap: 4, width: width * 0.62 }}>
                <Image source={publicUrl('store-assets', m.path)} style={{ width: width * 0.62, height: width * 0.4, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
                {m.caption ? <Text style={st.small} numberOfLines={1}>{m.caption}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {certs.length > 0 && (
        <View style={st.block}>
          <Text style={st.head}>{t('verified_certs')}</Text>
          {certs.map((c) => (
            <View key={c.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Ionicons name="shield-checkmark" size={sz(18)} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(13.5) }}>{c.name}</Text>
                {c.issuer ? <Text style={st.small}>{t('issued_by', c.issuer)}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      )}
      {(sp.faqs ?? []).length > 0 && (
        <View style={st.block}>
          <Text style={st.head}>{t('faq')}</Text>
          {sp.faqs.map((f: any, i: number) => (
            <View key={i} style={{ backgroundColor: '#F6F7F8', borderRadius: 8, padding: 12, gap: 4 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(13.5) }}>Q{i + 1} : {f.q}</Text>
              <Text style={{ color: C.text, fontSize: fs(13.5), lineHeight: lh(20) }}><Text style={{ fontWeight: '800' }}>R{i + 1} : </Text>{f.a}</Text>
            </View>
          ))}
        </View>
      )}
      <Pressable onPress={() => router.push({ pathname: '/reviews/[id]', params: { id, type: 'store' } })} style={[st.block, { flexDirection: 'row', alignItems: 'center' }]}>
        <Text style={[st.head, { flex: 1 }]}>{t('store_reviews')}{sp.reviews?.count ? ` (${sp.reviews.count})` : ''}</Text>
        <Ionicons name="chevron-forward" size={sz(18)} color={C.text} />
      </Pressable>
    </View>
  );

  const filters = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 12 }}>
      {[{ key: 'all', label: t('all') }, ...(sp.featured_count > 0 ? [{ key: 'featured', label: t('merchant_choice') }] : []),
        ...cats.map((c) => ({ key: c.id, label: `${pick(c.name, lang)} (${c.count})` }))].map((f) => {
        const on = f.key === 'all' ? !featured && !category : f.key === 'featured' ? featured : category === f.key;
        return (
          <Pressable key={f.key} onPress={() => { setFeatured(f.key === 'featured'); setCategory(f.key === 'all' || f.key === 'featured' ? null : f.key); }}
            style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: on ? C.ink : '#EEEEF0' }}>
            <Text style={{ color: on ? C.white : C.ink, fontWeight: '700', fontSize: fs(13) }}>{f.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <Stack.Screen options={{ headerShown: false }} />
      {header}
      <FlatList
        data={tab === 'products' ? rows ?? [] : []}
        keyExtractor={(p) => p.id}
        key={`grid-${cols}`} numColumns={cols} {...LIST_PERF}
        columnWrapperStyle={{ gap: 10, paddingHorizontal: 12 }}
        contentContainerStyle={{ paddingTop: headerH, gap: 10, paddingBottom: 96 + insets.bottom }}
        onEndReached={() => tab === 'products' && page()}
        onEndReachedThreshold={0.8}
        ListHeaderComponent={<View>{storeHead}{tab === 'home' ? homeTab : tab === 'profile' ? profileTab : filters}</View>}
        ListEmptyComponent={tab === 'products' ? (rows === null ? <Loading /> : <Empty text={t('no_results')} />) : null}
        ListFooterComponent={tab === 'products' && rows?.length ? <MoreFooter loading={busy} end={end} text={t('end_list')} /> : null}
        renderItem={({ item }) => <ProductCard p={item} width={cardW} />}
      />

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 8, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
        <Pressable onPress={() => setCatsOpen(true)} style={{ alignItems: 'center', width: sz(62) }} accessibilityRole="button">
          <Ionicons name="list-outline" size={sz(21)} color={C.ink} />
          <Text style={{ fontSize: fs(11), color: C.ink }} numberOfLines={1}>{t('categories')}</Text>
        </Pressable>
        <Pressable onPress={inquiry} style={{ flex: 1, height: sz(40), borderRadius: sz(20), borderWidth: 1.2, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} accessibilityRole="button">
          <Text style={{ fontSize: fs(14), fontWeight: '800', color: C.ink }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('send_request')}</Text>
        </Pressable>
        <Pressable onPress={chat} style={{ flex: 1, height: sz(40), borderRadius: sz(20), backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} accessibilityRole="button">
          <Text style={{ fontSize: fs(14), fontWeight: '800', color: C.white }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('chat_now')}</Text>
        </Pressable>
      </View>

      <Sheet visible={catsOpen} onClose={() => setCatsOpen(false)} title={t('categories')}>
        {[{ id: null, label: t('all'), count: sp.product_count }, ...cats.map((c) => ({ id: c.id, label: pick(c.name, lang), count: c.count }))].map((c) => (
          <Pressable key={c.id ?? 'all'} onPress={() => { setCatsOpen(false); setFeatured(false); setCategory(c.id); setTab('products'); }}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <Text style={{ flex: 1, fontSize: fs(14.5), color: C.ink }}>{c.label}</Text>
            <Text style={st.small}>{c.count}</Text>
          </Pressable>
        ))}
      </Sheet>
      <Modal visible={!!viewer} animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {viewer && (
            <ScrollView horizontal pagingEnabled contentOffset={{ x: Math.max(0, viewer.index) * width, y: 0 }}>
              {viewer.paths.map((path) => <Image key={path} source={publicUrl(viewer.bucket, path)} style={{ width, height }} contentFit="contain" />)}
            </ScrollView>
          )}
          <Pressable onPress={() => setViewer(null)} accessibilityLabel={t('close')}
            style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={C.white} />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}
