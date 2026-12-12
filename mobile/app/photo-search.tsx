// Recherche par photo : appareil photo plein écran (flash, caméra avant/arrière, galerie, QR), mode « Recherche »
// ou « Demander à l'IA », animation d'analyse, puis résultats réels : produits, fournisseurs, offres mondiales
// et réponse de l'IA sur la photo. Sans IA activée, l'écran le dit et propose la recherche par mots.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { Chips, EmptyState, FadeIn, GridSkeleton, ListSkeleton, PressScale, PrimaryButton, TopTabs, TypingDots, sx, tap } from '@/components';
import { CARD_SELECT, ProductCard, StoreCard } from '@/shop';
import { RfqSheet } from '@/rfq';
import { C, G, R, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';
import { gridCols, gridW, LIST_PERF } from '@/lib/hooks';

type Shot = { uri: string; base64: string; type: string };
type Found = { label: string | null; query: string | null; keywords: string[]; category: any } | null;

function Corners({ size }: { size: number }) {
  const c = { position: 'absolute' as const, width: 34, height: 34, borderColor: C.white };
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <View style={[c, { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 }]} />
      <View style={[c, { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 }]} />
      <View style={[c, { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 }]} />
      <View style={[c, { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 }]} />
    </View>
  );
}

// Ligne lumineuse qui balaie la photo pendant l'analyse
function ScanLine({ height }: { height: number }) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(y, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(y, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 70, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-35, height - 35] }) }] }}>
      <LinearGradient colors={['rgba(213,5,63,0)', 'rgba(255,255,255,0.55)', 'rgba(213,5,63,0)'] as any} style={{ flex: 1 }} />
      <View style={{ position: 'absolute', top: 34, left: 0, right: 0, height: 2, backgroundColor: C.white }} />
    </Animated.View>
  );
}

export default function PhotoSearch() {
  const { t, lang, country, requireAuth, ai } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<any>(null);
  const [mode, setMode] = useState<'search' | 'ask'>('search');
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flash, setFlash] = useState<'off' | 'on'>('off');
  const [shot, setShot] = useState<Shot | null>(null);
  const [phase, setPhase] = useState<'camera' | 'scanning' | 'results' | 'ask'>('camera');
  const [found, setFound] = useState<Found>(null);
  const [aiIssue, setAiIssue] = useState<null | 'off' | 'quota' | 'error' | 'session'>(null);
  const [tab, setTab] = useState('products');
  const [sort, setSort] = useState('relevance');
  const [products, setProducts] = useState<any[] | null>(null);
  const [world, setWorld] = useState<any[] | null>(null);
  const [stores, setStores] = useState<any[] | null>(null);
  const [answer, setAnswer] = useState<{ answer: string; label?: string | null; query?: string | null } | null>(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [manual, setManual] = useState('');
  const [rfq, setRfq] = useState(false);
  const [camError, setCamError] = useState(false);
  const cols = gridCols(width);
  const cardW = gridW(width, 16, 8);

  useEffect(() => { setStatusBarStyle('light'); return () => setStatusBarStyle('dark'); }, []);

  async function capture() {
    if (!requireAuth()) return;
    tap();
    try {
      const p = await cam.current?.takePictureAsync({ quality: 0.5, base64: true, skipProcessing: false });
      if (p?.base64) start({ uri: p.uri, base64: p.base64, type: 'image/jpeg' });
    } catch { /* appareil occupé : l'utilisateur peut réessayer */ }
  }
  async function gallery() {
    if (!requireAuth()) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
    const a = res.assets?.[0];
    if (res.canceled || !a?.base64) return;
    start({ uri: a.uri, base64: a.base64, type: a.mimeType ?? 'image/jpeg' });
  }
  function start(s: Shot) {
    setShot(s); setFound(null); setAnswer(null); setProducts(null); setStores(null); setWorld(null); setAiIssue(null);
    if (mode === 'ask') { setPhase('ask'); return; }
    setPhase('scanning');
    identify(s);
  }

  const runSearch = async (f: Found, sortKey = sort) => {
    const q = f?.query ?? '';
    const cat = f?.category?.id ?? null;
    const base = { p_query: q || null, p_category: cat, p_sort: q ? sortKey : 'popular', p_limit: 30 };
    let { data } = await supabase.rpc('feed_products', base).select(CARD_SELECT);
    if (!data?.length && f?.keywords?.length) ({ data } = await supabase.rpc('feed_products', { ...base, p_query: f.keywords.slice(0, 3).join(' ') }).select(CARD_SELECT));
    if (!data?.length && cat) ({ data } = await supabase.rpc('feed_products', { ...base, p_category: null }).select(CARD_SELECT));
    setProducts(data ?? []);
    supabase.rpc('feed_products', { ...base, p_tab: 'global', p_country: country }).select(CARD_SELECT).then(({ data: w }) => setWorld(w ?? []));
    supabase.rpc('feed_stores', { p_query: q || null, p_category: cat, p_limit: 20 }).then(({ data: s }) => setStores(Array.isArray(s) ? s : []));
  };

  async function identify(s: Shot) {
    if (ai && !ai.vision) { setAiIssue('off'); setPhase('results'); setProducts([]); return; }
    const { data, error } = await callFunction<Found>('ai', { action: 'image_search', image_base64: s.base64, media_type: s.type, lang });
    if (error || !data) { setAiIssue(error === 'not_configured' ? 'off' : error === 'quota_exceeded' ? 'quota' : error === 'session_expired' ? 'session' : 'error'); setPhase('results'); setProducts([]); setStores([]); setWorld([]); return; }
    setFound(data);
    await runSearch(data);
    setPhase('results');
    if (data.query) supabase.auth.getUser().then(({ data: u }) => u.user && supabase.from('search_history').insert({ user_id: u.user.id, query: data.query!.slice(0, 200), kind: 'image' }));
  }
  async function ask() {
    if (!shot) return;
    setAsking(true);
    const { data, error } = await callFunction<any>('ai', { action: 'image_ask', image_base64: shot.base64, media_type: shot.type, lang, question: question.trim() || undefined });
    setAsking(false);
    if (error) { setAnswer({ answer: error === 'not_configured' ? t('ai_photo_off') : error === 'quota_exceeded' ? t('ai_quota') : t('error') }); return; }
    setAnswer(data);
  }
  function askTab() {
    setTab('ai');
    if (!answer && !asking) ask();
  }
  const reset = () => { setShot(null); setPhase('camera'); setQuestion(''); setAnswer(null); };

  // ---------- Permission de l'appareil photo ----------
  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted && phase === 'camera') {
    return (
      <View style={{ flex: 1, backgroundColor: C.white, paddingTop: insets.top + 12 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 12 }}><Ionicons name="close" size={28} color={C.ink} /></Pressable>
        <EmptyState icon="camera-outline" title={t('camera_needed')} text={t('camera_needed_sub')} action={t('allow')} onAction={requestPerm} />
        <View style={{ paddingHorizontal: 24 }}><PrimaryButton title={t('choose_gallery')} tone="outline" icon="images-outline" onPress={gallery} /></View>
      </View>
    );
  }

  // ---------- Appareil photo ----------
  if (phase === 'camera') {
    const frame = width * 0.72;
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView ref={cam} style={{ flex: 1 }} facing={facing} flash={flash} animateShutter onCameraReady={() => setCamError(false)} onMountError={() => setCamError(true)} />
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('close')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={26} color={C.white} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => setFlash(flash === 'off' ? 'on' : 'off')} hitSlop={8} accessibilityLabel={t('flash')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
              <Ionicons name={flash === 'on' ? 'flash' : 'flash-off'} size={21} color={C.white} />
            </Pressable>
            <Pressable onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} hitSlop={8} accessibilityLabel={t('switch_camera')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="camera-reverse-outline" size={22} color={C.white} />
            </Pressable>
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            {camError ? (
              <View style={{ alignItems: 'center', gap: 10, paddingHorizontal: 34 }}>
                <Ionicons name="camera-outline" size={44} color={C.white} />
                <Text style={{ color: C.white, fontSize: fs(16), fontWeight: '800', textAlign: 'center' }}>{t('camera_unavailable')}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: fs(14), textAlign: 'center' }}>{t('camera_unavailable_sub')}</Text>
              </View>
            ) : (
              <>
                <Corners size={frame} />
                <Text style={{ color: C.white, fontSize: fs(14.5), textAlign: 'center', paddingHorizontal: 30, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 }}>
                  {mode === 'search' ? t('photo_hint') : t('photo_ask_hint')}
                </Text>
              </>
            )}
          </View>
          <View style={{ paddingBottom: insets.bottom + 18, gap: 18, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', paddingHorizontal: 34 }}>
              <PressScale onPress={gallery} label={t('choose_gallery')} style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)' }}>
                <Ionicons name="images" size={24} color={C.white} />
              </PressScale>
              <PressScale onPress={capture} scale={0.9} label={t('take_photo')} style={{ width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: mode === 'ask' ? C.ai : C.white }} />
              </PressScale>
              <PressScale onPress={() => router.replace('/scan')} label={t('scan')} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="qr-code-outline" size={24} color={C.white} />
              </PressScale>
            </View>
            <View style={{ flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: R.pill, padding: 4 }}>
              {(['search', 'ask'] as const).map((k) => (
                <Pressable key={k} onPress={() => { tap(); setMode(k); }} style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: R.pill, backgroundColor: mode === k ? C.white : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Ionicons name={k === 'search' ? 'search' : 'sparkles'} size={15} color={mode === k ? (k === 'ask' ? C.ai : C.ink) : C.white} />
                  <Text style={{ fontWeight: '800', color: mode === k ? C.ink : C.white }}>{k === 'search' ? t('photo_mode_search') : t('photo_mode_ask')}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </View>
    );
  }

  const photoH = Math.min(height * 0.36, width);

  // ---------- Analyse ----------
  if (phase === 'scanning') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <Image source={{ uri: shot!.uri }} style={{ flex: 1 }} contentFit="cover" />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)' }} />
        <ScanLine height={height} />
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 60, alignItems: 'center', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 10 }}>
            <TypingDots color={C.white} />
            <Text style={{ color: C.white, fontWeight: '700' }}>{t('photo_scanning')}</Text>
          </View>
        </View>
        <Pressable onPress={reset} hitSlop={10} style={{ position: 'absolute', top: insets.top + 8, left: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={26} color={C.white} />
        </Pressable>
      </View>
    );
  }

  // ---------- « Demander à l'IA » (avant la réponse) ----------
  const header = (
    <View style={{ height: photoH, backgroundColor: '#000' }}>
      <Image source={{ uri: shot!.uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
      <View style={{ position: 'absolute', top: insets.top + 8, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={26} color={C.white} />
        </Pressable>
        <Pressable onPress={reset} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: R.pill, paddingHorizontal: 14 }}>
          <Ionicons name="camera-outline" size={19} color={C.white} />
          <Text style={{ color: C.white, fontWeight: '700' }}>{t('new_photo')}</Text>
        </Pressable>
      </View>
    </View>
  );

  if (phase === 'ask') {
    return (
      <View style={{ flex: 1, backgroundColor: C.paper }}>
        {header}
        <View style={{ flex: 1, marginTop: -16, backgroundColor: C.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <LinearGradient colors={G.ai as any} style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="sparkles" size={16} color={C.white} />
            </LinearGradient>
            <Text style={sx.h2}>{t('photo_mode_ask')}</Text>
          </View>
          {!answer ? (
            <>
              <TextInput value={question} onChangeText={setQuestion} placeholder={t('photo_question_ph')} placeholderTextColor={C.muted} multiline maxLength={500} style={[sx.input, { minHeight: 80, textAlignVertical: 'top' }]} />
              <PrimaryButton title={t('ask_ai')} icon="sparkles" busy={asking} onPress={ask} />
              <Text style={sx.small}>{t('photo_ask_note')}</Text>
            </>
          ) : (
            <FadeIn style={{ gap: 12 }}>
              <Text style={{ fontSize: fs(15.5), color: C.text, lineHeight: lh(22) }}>{answer.answer}</Text>
              {answer.query ? <PrimaryButton title={t('see_products', answer.label ?? answer.query)} icon="search" onPress={() => {
                const f = { label: answer.label ?? null, query: answer.query ?? null, keywords: [], category: null };
                setFound(f); setProducts(null); setPhase('results'); setTab('products'); runSearch(f);
              }} /> : null}
              <PrimaryButton title={t('ask_again')} tone="outline" onPress={() => setAnswer(null)} />
            </FadeIn>
          )}
        </View>
      </View>
    );
  }

  // ---------- Résultats ----------
  const label = found?.label ?? found?.query;
  const list = tab === 'products' ? products : tab === 'global' ? world : null;
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      {header}
      <View style={{ flex: 1, marginTop: -16, backgroundColor: C.paper, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden' }}>
        <View style={{ backgroundColor: C.white, paddingTop: 12, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
            <Image source={{ uri: shot!.uri }} style={{ width: 38, height: 38, borderRadius: 8 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }} numberOfLines={1}>{label ? t('photo_found', label) : t('photo_results')}</Text>
              {found?.category ? <Text style={sx.small} numberOfLines={1}>{pick(found.category.name, lang)}</Text> : null}
            </View>
            {found?.query ? <Pressable onPress={() => router.push({ pathname: '/search', params: { q: found.query!, category: found.category?.id ?? undefined } })} hitSlop={8}>
              <Ionicons name="search" size={22} color={C.ink} />
            </Pressable> : null}
          </View>
          <TopTabs scroll size={15} value={tab} onChange={(k) => (k === 'ai' ? askTab() : setTab(k))} items={[
            { key: 'ai', label: t('ai_mode'), icon: 'sparkles' }, { key: 'products', label: t('products') },
            { key: 'stores', label: t('suppliers') }, { key: 'global', label: t('worldwide') },
          ]} />
          {tab === 'products' && found?.query ? (
            <Chips value={sort} onChange={(k) => { setSort(k); setProducts(null); runSearch(found, k); }} items={[
              { key: 'relevance', label: t('sort_relevance') }, { key: 'popular', label: t('sort_popular') }, { key: 'price_asc', label: t('sort_price_asc') }, { key: 'new', label: t('sort_new') },
            ]} />
          ) : null}
        </View>
        {aiIssue ? (
          <View style={{ padding: 16, gap: 12 }}>
            {aiIssue === 'session' ? (
              <EmptyState icon="person-circle-outline" title={t('session_expired_title')} text={t('session_expired_sub')} action={t('sign_in')} onAction={() => router.push('/login')} />
            ) : (
              <EmptyState icon="image-outline" title={aiIssue === 'off' ? t('ai_photo_off_title') : t('photo_not_analysed')}
                text={aiIssue === 'off' ? t('ai_photo_off') : aiIssue === 'quota' ? t('ai_quota') : t('ai_photo_error')}
                action={aiIssue === 'error' && shot ? t('retry') : undefined} onAction={aiIssue === 'error' && shot ? () => start(shot) : undefined} />
            )}
            <TextInput value={manual} onChangeText={setManual} placeholder={t('photo_describe')} placeholderTextColor={C.muted} style={sx.input} onSubmitEditing={() => manual.trim() && router.push({ pathname: '/search', params: { q: manual.trim() } })} />
            <PrimaryButton title={t('search')} icon="search" disabled={!manual.trim()} onPress={() => router.push({ pathname: '/search', params: { q: manual.trim() } })} />
          </View>
        ) : tab === 'ai' ? (
          <View style={{ padding: 16, gap: 12 }}>
            {asking || !answer ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <TypingDots color={C.ai} /><Text style={{ color: C.muted }}>{t('ai_searching')}</Text>
              </View>
            ) : (
              <FadeIn style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 8, borderWidth: 1, borderColor: '#DCCFF7' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="sparkles" size={15} color={C.ai} />
                  <Text style={{ fontWeight: '800', color: C.ai }}>{t('ai_assistant')}</Text>
                </View>
                <Text style={{ fontSize: fs(15.5), color: C.text, lineHeight: lh(22) }}>{answer.answer}</Text>
              </FadeIn>
            )}
            <PrimaryButton title={t('rfq_multi_short')} icon="document-text-outline" tone="dark" onPress={() => setRfq(true)} />
          </View>
        ) : tab === 'stores' ? (
          <FlatList key="stores" data={stores ?? []} keyExtractor={(s) => s.id}
            ListEmptyComponent={stores === null ? <ListSkeleton /> : <EmptyState icon="business-outline" title={t('no_suppliers')} />}
            renderItem={({ item }) => <StoreCard s={item} />} contentContainerStyle={{ paddingBottom: insets.bottom + 16 }} />
        ) : (
          <FlatList data={list ?? []} keyExtractor={(p) => p.id} key={`grid-${cols}`} numColumns={cols} {...LIST_PERF} columnWrapperStyle={{ gap: 8, paddingHorizontal: 8 }}
            contentContainerStyle={{ gap: 8, paddingVertical: 8, paddingBottom: insets.bottom + 16 }}
            ListEmptyComponent={list === null ? <GridSkeleton width={cardW} n={4} /> : (
              <EmptyState icon="search-outline" title={t('no_results')} text={t('no_results_rfq')} action={t('rfq_multi_short')} onAction={() => setRfq(true)} />
            )}
            renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
        )}
      </View>
      <RfqSheet visible={rfq} onClose={() => setRfq(false)} prefill={{ title: found?.label ?? found?.query ?? answer?.label ?? '', category: found?.category ?? null }} />
    </View>
  );
}
