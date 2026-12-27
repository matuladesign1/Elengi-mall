// Elengi Live · regarder un live : vidéo en plein écran (page sécurisée /live/scene), boutique et bouton Suivre,
// spectateurs, commentaires en temps réel, j'aime, cadeaux virtuels payés en Elengi Coins, produit épinglé et liste des
// produits (achat sans quitter l'application), partage, signalement, masquer un auteur. Rien n'est simulé : tout vient
// de la base (live_open, live_messages en temps réel, live_heartbeat) et la vidéo de LiveKit.
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, FlatList, KeyboardAvoidingView, Platform, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, pick, useApp } from '@/lib/app';
import { Avatar, PressScale, tap, toast } from '@/components';
import { ActionSheet, Sheet, compactCount } from '@/shop';
import { Button } from '@/ui';
import { LiveStage, type LiveCreds } from '@/live/stage';
import { liveCover, liveToken } from '@/live/cards';
import { LiveBadge } from '@/feed-card';
import { C, fs, lh, sz } from '@/theme';
import { Text, TextInput } from '@/text';

const REASONS = ['inappropriate', 'fraud', 'counterfeit', 'violence', 'harassment', 'spam', 'other'];
const QTY = [1, 5, 10, 99];
const idem = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

// Cœurs qui montent quand on aime le live : couleurs et tailles variées, trajet ondulé
const HEART_COLORS = ['#FF3B6B', '#FF2D95', '#FF6A00', '#B04BFF', '#FFC02E', '#FF4D4D', '#4DD2FF'];
function Hearts({ n }: { n: number }) {
  const [list, setList] = useState<{ k: number; a: Animated.Value; x: number; c: string; s: number; r: number }[]>([]);
  useEffect(() => {
    if (!n) return;
    const a = new Animated.Value(0);
    const item = { k: n, a, x: Math.random() * 34 - 17, c: HEART_COLORS[n % HEART_COLORS.length], s: 24 + Math.round(Math.random() * 14), r: Math.random() * 30 - 15 };
    setList((l) => [...l.slice(-16), item]);
    Animated.timing(a, { toValue: 1, duration: 1900 + Math.random() * 500, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(() => setList((l) => l.filter((x) => x.k !== item.k)));
  }, [n]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: 18, bottom: 230, width: 70, height: 300 }}>
      {list.map(({ k, a, x, c, s, r }) => (
        <Animated.View key={k} style={{ position: 'absolute', bottom: 0, right: 14, opacity: a.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 0.85, 0] }),
          transform: [
            { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -280] }) },
            { translateX: a.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, x, -x / 2, x, x / 3] }) },
            { scale: a.interpolate({ inputRange: [0, 0.12, 0.25, 1], outputRange: [0.3, 1.25, 1, 0.85] }) },
            { rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${r}deg`] }) },
          ] }}>
          <Ionicons name="heart" size={s} color={c} />
        </Animated.View>
      ))}
    </View>
  );
}

// Toucher l'écran du live : un grand cœur éclate à l'endroit touché, entouré de petits cœurs, et compte un j'aime
function TapLikes({ onLike }: { onLike: () => void }) {
  const [bursts, setBursts] = useState<{ k: number; x: number; y: number; a: Animated.Value; r: number }[]>([]);
  const seq = useRef(0);
  function hit(e: any) {
    const x = e.nativeEvent.locationX ?? 0; const y = e.nativeEvent.locationY ?? 0;
    const a = new Animated.Value(0); const k = ++seq.current;
    setBursts((b) => [...b.slice(-6), { k, x, y, a, r: Math.random() * 40 - 20 }]);
    Animated.timing(a, { toValue: 1, duration: 950, easing: Easing.out(Easing.quad), useNativeDriver: true })
      .start(() => setBursts((b) => b.filter((z) => z.k !== k)));
    onLike();
  }
  return (
    <Pressable onPress={hit} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="J'aime">
      {bursts.map(({ k, x, y, a, r }) => (
        <View key={k} pointerEvents="none" style={{ position: 'absolute', left: x - 50, top: y - 50, width: 100, height: 100, alignItems: 'center', justifyContent: 'center' }}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const ang = (i / 7) * Math.PI * 2;
            return (
              <Animated.View key={i} style={{ position: 'absolute', opacity: a.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
                transform: [
                  { translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(ang) * 62] }) },
                  { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(ang) * 62 - 20] }) },
                  { scale: a.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 0.8, 0.5] }) },
                ] }}>
                <Ionicons name={i % 2 ? 'sparkles' : 'heart'} size={16} color={HEART_COLORS[(k + i) % HEART_COLORS.length]} />
              </Animated.View>
            );
          })}
          <Animated.View style={{ opacity: a.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: a.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0, -90] }) },
              { scale: a.interpolate({ inputRange: [0, 0.14, 0.28, 1], outputRange: [0, 1.45, 1, 0.95] }) },
              { rotate: `${r}deg` },
            ] }}>
            <Ionicons name="heart" size={84} color={HEART_COLORS[k % HEART_COLORS.length]} style={{ textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 10 } as any} />
          </Animated.View>
        </View>
      ))}
    </Pressable>
  );
}

// Animation d'un cadeau reçu (bandeau, et grand cadeau au centre pour les cadeaux premium)
function GiftBurst({ g, onDone }: { g: any; onDone: () => void }) {
  const { t, lang } = useApp();
  const a = useRef(new Animated.Value(0)).current;
  const big = ['rocket', 'crown', 'fullscreen', 'rain'].includes(g?.data?.animation);
  useEffect(() => {
    a.setValue(0);
    Animated.sequence([
      Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 9 }),
      Animated.delay(big ? 2200 : 1500),
      Animated.timing(a, { toValue: 2, duration: 320, useNativeDriver: true }),
    ]).start(onDone);
  }, [g?.id]);
  if (!g) return null;
  const name = pick(g.data?.name, lang) || '';
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '30%' }}>
      <Animated.View style={{ alignSelf: 'flex-start', marginLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(213,5,63,0.85)', borderRadius: 999, paddingVertical: 5, paddingLeft: 5, paddingRight: 14,
        opacity: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }), transform: [{ translateX: a.interpolate({ inputRange: [0, 1, 2], outputRange: [-220, 0, -40] }) }] }}>
        <Avatar uri={publicUrl('avatars', g.avatar_path)} name={g.author} size={30} />
        <View>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }} numberOfLines={1}>{g.author}</Text>
          <Text style={{ color: '#ffffffdd', fontSize: fs(12) }} numberOfLines={1}>{t('lv_sent', name, g.data?.qty ?? 1)}</Text>
        </View>
        <Text style={{ fontSize: 30 }}>{g.data?.icon}</Text>
      </Animated.View>
      {big ? (
        <Animated.Text style={{ alignSelf: 'center', marginTop: 30, fontSize: 110, opacity: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
          transform: [{ scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.4] }) }] }}>{g.data?.icon}</Animated.Text>
      ) : null}
    </View>
  );
}

export default function LiveWatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, range, userId, requireAuth, deviceId } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [info, setInfo] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [creds, setCreds] = useState<LiveCreds | null>(null);
  const [videoErr, setVideoErr] = useState(false);
  const [stage, setStage] = useState<any>({ phase: 'connecting' });
  const [msgs, setMsgs] = useState<any[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [stats, setStats] = useState({ viewers: 0, likes: 0, status: '' });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [hearts, setHearts] = useState(0);
  const [gifts, setGifts] = useState<any[]>([]);
  const [sheet, setSheet] = useState<null | 'products' | 'gifts' | 'more' | 'report' | 'donors'>(null);
  const [msgAct, setMsgAct] = useState<any>(null);
  const [reportMsg, setReportMsg] = useState<number | null>(null);
  const [shop, setShop] = useState<any>(null);
  const [gift, setGift] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const likeBatch = useRef({ n: 0, t: null as any });
  const listRef = useRef<FlatList<any>>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('live_open', { p_stream: id });
    if (error || !data) { setMissing(true); return null; }
    setInfo(data); setMuted(Array.isArray(data.muted) ? data.muted : []);
    setStats({ viewers: Number(data.viewers_now) || 0, likes: Number(data.likes) || 0, status: data.status });
    setMsgs((m) => (m.length ? m : (data.recent ?? [])));
    return data;
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Vidéo : jeton de spectateur, seulement quand le live est en cours
  const live = ['live', 'paused'].includes(stats.status);
  useEffect(() => {
    if (!live || creds || videoErr) return;
    liveToken(String(id), 'viewer').then((r) => { if (r.data?.token) setCreds(r.data); else setVideoErr(true); });
  }, [live, id, creds, videoErr]);

  // Présence (spectateurs), état du live et mise à jour de la page toutes les 20 secondes
  useEffect(() => {
    if (!info) return;
    let alive = true;
    const beat = async () => {
      const { data } = await supabase.rpc('live_heartbeat', { p_stream: id, p_device: deviceId || null });
      if (!alive || !data) return;
      setStats((s) => {
        if (s.status !== data.status) load();
        return { viewers: Number(data.viewers_now) || 0, likes: Math.max(s.likes, Number(data.likes) || 0), status: data.status };
      });
    };
    beat();
    const h = setInterval(beat, 20000);
    return () => { alive = false; clearInterval(h); };
  }, [!!info, id, deviceId]);

  // Commentaires, cadeaux, arrivées et abonnements en temps réel
  useEffect(() => {
    const ch = supabase.channel(`live-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${id}` }, (p: any) => {
        const m = p.new;
        if (m.kind === 'like') { setStats((s) => ({ ...s, likes: s.likes + (Number(m.data?.n) || 1) })); if (m.user_id !== userId) setHearts((n) => n + 1); return; }
        if (m.kind === 'system') { load(); return; }
        if (m.kind === 'product') load();
        if (m.kind === 'gift') setGifts((g) => [...g.slice(-6), m]);
        setMsgs((list) => [...list.slice(-80), m]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${id}` }, (p: any) => {
        if (p.new.hidden) setMsgs((list) => list.filter((m) => m.id !== p.new.id));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, userId]);

  useEffect(() => {
    if (sheet !== 'gifts' || !userId) return;
    supabase.rpc('coin_shop').then(({ data }) => { setShop(data ?? null); if (!gift && data?.gifts?.[0]) setGift(data.gifts[0].id); });
  }, [sheet, userId]);

  useEffect(() => { const h = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60); return () => clearTimeout(h); }, [msgs.length]);

  async function send() {
    const body = text.trim();
    if (!body || !requireAuth()) return;
    setSending(true);
    const { error } = await supabase.rpc('live_comment', { p_stream: id, p_body: body });
    setSending(false);
    if (error) return toast(error.message, 'error');
    setText('');
  }
  function like() {
    tap(); setHearts((n) => n + 1); setStats((s) => ({ ...s, likes: s.likes + 1 }));
    const b = likeBatch.current;
    b.n += 1;
    if (!b.t) b.t = setTimeout(() => { const n = b.n; b.n = 0; b.t = null; supabase.rpc('live_like', { p_stream: id, p_count: n }).then(() => undefined); }, 1200);
  }
  async function follow() {
    if (!requireAuth()) return;
    const { error } = await supabase.rpc('live_follow', { p_stream: id });
    if (error) return toast(error.message, 'error');
    setInfo((x: any) => ({ ...x, following: true }));
  }
  async function shareLive() {
    const url = `${WEB_URL}/live/${id}`;
    await Share.share({ message: t('lv_share_text', info?.store?.name ?? 'Elengi Mall', url), url, title: info?.title }).catch(() => undefined);
  }
  function openProduct(p: any, buy = false) {
    supabase.rpc('live_track', { p_stream: id, p_product: p.id, p_event: 'click' }).then(() => undefined);
    setSheet(null);
    router.push({ pathname: '/product/[id]', params: { id: p.id, live: String(id), ...(buy ? { opts: '1' } : {}) } });
  }
  async function sendGift() {
    if (!requireAuth() || !gift) return;
    const g = shop?.gifts?.find((x: any) => x.id === gift);
    if (!g) return;
    const need = g.coins * qty;
    if ((shop?.wallet?.total ?? 0) < need) { toast(t('lv_gift_low', need), 'error'); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('live_send_gift', { p_stream: id, p_gift: gift, p_qty: qty, p_idem: idem() });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    if (data?.wallet) setShop((s: any) => ({ ...s, wallet: data.wallet }));
    toast(t('lv_gift_sent'));
    setSheet(null);
  }
  async function report(reason: string) {
    if (!requireAuth()) return;
    const { error } = await supabase.rpc('live_report_stream', { p_stream: id, p_reason: reason, p_details: null, p_message: reportMsg });
    setSheet(null); setReportMsg(null);
    if (error) return toast(error.message, 'error');
    Alert.alert('Elengi Mall', t('lv_reported'));
  }
  async function toggleMute(uid: string) {
    if (!requireAuth()) return;
    const on = !muted.includes(uid);
    const { error } = await supabase.rpc('live_mute', { p_user: uid, p_mute: on });
    if (error) return toast(error.message, 'error');
    setMuted((m) => (on ? [...m, uid] : m.filter((x) => x !== uid)));
  }
  const close = () => (router.canGoBack() ? router.back() : router.replace('/live'));

  if (missing) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0d0b0c', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <Stack.Screen options={{ headerShown: false }} />
        <Ionicons name="radio-outline" size={48} color="#ffffff88" />
        <Text style={{ color: C.white, fontSize: fs(16), textAlign: 'center' }}>{t('unavailable')}</Text>
        <Button title={t('back')} onPress={close} />
      </View>
    );
  }

  const products: any[] = info?.products ?? [];
  const pinned = products.find((p) => p.pinned) ?? products.find((p) => p.featured);
  const visible = msgs.filter((m) => !muted.includes(m.user_id) && m.kind !== 'like');
  const followersOnly = !!info?.moderation?.followers_only && !info?.following && !info?.is_host;
  const ended = ['ended', 'cancelled', 'banned'].includes(stats.status);
  const scheduled = stats.status === 'scheduled';
  const cover = liveCover(info);

  return (
    <View style={{ flex: 1, backgroundColor: '#0d0b0c' }}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />
      {/* ---------- Vidéo ---------- */}
      {live && creds ? (
        <LiveStage creds={creds} role="viewer" onState={setStage} onEnd={(k) => (k === 'error' ? setVideoErr(true) : load())} />
      ) : cover ? <Image source={cover} style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} contentFit="cover" blurRadius={ended ? 8 : 0} /> : null}
      {live && (!creds || !stage?.hasVideo) ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: height * 0.42, left: 0, right: 0, alignItems: 'center' }}>
          <Text style={{ color: '#ffffffcc', fontSize: fs(14.5), fontWeight: '600' }}>{videoErr ? t('lv_video_off') : stats.status === 'paused' ? t('lv_paused') : t('lv_connecting')}</Text>
        </View>
      ) : null}

      {live ? <TapLikes onLike={like} /> : null}

      {/* ---------- En-tête : boutique, suivre, spectateurs, fermer ---------- */}
      <View style={{ position: 'absolute', top: insets.top + 8, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => info?.store?.id && router.push(`/store/${info.store.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(0,0,0,0.42)', borderRadius: 999, padding: 4, paddingRight: 6, maxWidth: '62%' }}>
          <Avatar uri={publicUrl('store-assets', info?.store?.logo_path)} name={info?.store?.name} size={34} verified={!!info?.store?.verified} />
          <View style={{ flexShrink: 1 }}>
            <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13.5) }} numberOfLines={1}>{info?.store?.name ?? ' '}</Text>
            <Text style={{ color: '#ffffffbb', fontSize: fs(11.5) }} numberOfLines={1}>♥ {compactCount(stats.likes, lang)}</Text>
          </View>
          {info && !info.is_host ? (
            <Pressable onPress={follow} disabled={info.following} hitSlop={6} accessibilityRole="button"
              style={{ backgroundColor: info.following ? 'rgba(255,255,255,0.22)' : C.brand, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
              <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(12.5) }}>{info.following ? t('lv_following') : t('lv_follow')}</Text>
            </Pressable>
          ) : null}
        </Pressable>
        <View style={{ flex: 1 }} />
        {(info?.top_donors ?? []).slice(0, 3).map((d: any) => (
          <Pressable key={d.user_id} onPress={() => setSheet('donors')}><Avatar uri={publicUrl('avatars', d.avatar_path)} name={d.name} size={28} /></Pressable>
        ))}
        {live ? <LiveBadge viewers={stats.viewers} /> : null}
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('close')}
          style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.42)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={22} color={C.white} />
        </Pressable>
      </View>
      {info?.title ? <Text style={{ position: 'absolute', top: insets.top + 56, left: 14, right: 90, color: '#ffffffdd', fontSize: fs(13), fontWeight: '600' }} numberOfLines={1}>{info.title}</Text> : null}

      {/* ---------- Live terminé ou programmé ---------- */}
      {(ended || scheduled) && info ? (
        <View style={{ position: 'absolute', left: 16, right: 16, top: height * 0.28, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 18, padding: 18, gap: 10, alignItems: 'center' }}>
          <Ionicons name={ended ? 'stop-circle-outline' : 'time-outline'} size={40} color={C.white} />
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(17), textAlign: 'center' }}>{ended ? t('lv_ended') : t('lv_starts', dateLabel(info.scheduled_at, lang, true))}</Text>
          {ended ? <Text style={{ color: '#ffffffcc', textAlign: 'center' }}>{t('lv_ended_sub')}</Text> : null}
          {scheduled && !info.following && !info.is_host ? <Button title={t('lv_remind')} icon="notifications-outline" onPress={follow} /> : null}
          <Button kind="ghost" title={t('lv_visit_store')} onPress={() => router.push(`/store/${info.store.id}`)} />
        </View>
      ) : null}

      <Hearts n={hearts} />
      {gifts[0] ? <GiftBurst g={gifts[0]} onDone={() => setGifts((g) => g.slice(1))} /> : null}

      {/* ---------- Boutons à droite ---------- */}
      {live || ended ? (
        <View style={{ position: 'absolute', right: 10, bottom: insets.bottom + 90, gap: 14, alignItems: 'center' }}>
          {live ? <RoundBtn icon="heart" color="#FF3B6B" label={compactCount(stats.likes, lang)} onPress={like} a11y={t('lv_like')} /> : null}
          {live && !info?.is_host ? <RoundBtn icon="gift" color="#FFD34D" label={t('lv_gift')} onPress={() => (requireAuth() ? setSheet('gifts') : undefined)} a11y={t('lv_gift')} /> : null}
          {products.length ? <RoundBtn icon="bag-handle" color={C.white} label={String(products.length)} onPress={() => setSheet('products')} a11y={t('lv_products')} /> : null}
          <RoundBtn icon="arrow-redo" color={C.white} label={t('lv_share')} onPress={shareLive} a11y={t('lv_share')} />
          <RoundBtn icon="ellipsis-horizontal" color={C.white} label={t('lv_more')} onPress={() => setSheet('more')} a11y={t('lv_more')} />
        </View>
      ) : null}

      {/* ---------- Commentaires, produit épinglé, saisie ---------- */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
        <View style={{ paddingHorizontal: 10, paddingBottom: insets.bottom + 8, gap: 8 }} pointerEvents="box-none">
          <FlatList ref={listRef} data={visible.slice(-30)} keyExtractor={(m) => String(m.id)} style={{ maxHeight: height * 0.28, width: '76%' }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item: m }) => (
              <Pressable onLongPress={() => m.user_id && m.user_id !== userId ? setMsgAct(m) : undefined} delayLongPress={350}
                style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.34)', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5, marginTop: 4, maxWidth: '100%' }}>
                <Text style={{ color: C.white, fontSize: fs(13.5), lineHeight: lh(18) }}>
                  <Text style={{ fontWeight: '800', color: m.data?.host ? '#FFD34D' : '#ffffffcc' }}>{m.author ?? ''}{m.data?.host ? ` · ${t('lv_host')}` : ''} </Text>
                  {m.kind === 'join' ? t('lv_joined') : m.kind === 'follow' ? t('lv_followed_store') : m.kind === 'gift' ? `${t('lv_sent', pick(m.data?.name, lang), m.data?.qty ?? 1)} ${m.data?.icon ?? ''}` : m.body}
                </Text>
              </Pressable>
            )} />
          {pinned && live ? (
            <PressScale onPress={() => openProduct(pinned)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 14, padding: 7, width: '76%' }}>
              <Image source={publicUrl('product-media', pinned.image)} style={{ width: 52, height: 52, borderRadius: 9, backgroundColor: C.paper }} contentFit="cover" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: fs(11), color: C.brand, fontWeight: '800' }}>{pinned.pinned ? t('lv_pinned') : t('lv_featured')}</Text>
                <Text style={{ fontSize: fs(13), color: C.ink, fontWeight: '700' }} numberOfLines={1}>{pinned.title}</Text>
                <View style={{ flexDirection: 'row', gap: 5, alignItems: 'baseline' }}>
                  <Text style={{ fontSize: fs(14), color: pinned.promo_pct ? C.brand : C.ink, fontWeight: '900' }}>{range(pinned.price_min, pinned.price_max, pinned.currency)}</Text>
                  {pinned.old_price_min ? <Text style={{ fontSize: fs(11), color: C.muted, textDecorationLine: 'line-through' }}>{range(pinned.old_price_min, null, pinned.currency)}</Text> : null}
                </View>
              </View>
              <Pressable onPress={() => openProduct(pinned, true)} style={{ backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }} accessibilityRole="button">
                <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }}>{t('lv_buy')}</Text>
              </Pressable>
            </PressScale>
          ) : null}
          {live ? (
            info?.blocked ? <Text style={{ color: '#ffffffcc', fontSize: fs(13) }}>{t('lv_blocked')}</Text>
              : followersOnly ? (
                <Pressable onPress={follow} style={{ backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, width: '80%' }}>
                  <Text style={{ color: C.white, fontSize: fs(13) }}>{t('lv_followers_only')} · <Text style={{ fontWeight: '800' }}>{t('lv_follow')}</Text></Text>
                </Pressable>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, width: '80%' }}>
                  <TextInput value={text} onChangeText={setText} placeholder={t('lv_comment_ph')} placeholderTextColor="#ffffffaa" maxLength={200}
                    onFocus={() => { if (!userId) requireAuth(); }} onSubmitEditing={send} returnKeyType="send"
                    style={{ flex: 1, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', color: C.white, paddingHorizontal: 14, fontSize: fs(14) }} />
                  {text.trim() ? (
                    <Pressable onPress={send} disabled={sending} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('send')}
                      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', opacity: sending ? 0.6 : 1 }}>
                      <Ionicons name="send" size={18} color={C.white} />
                    </Pressable>
                  ) : null}
                </View>
              )
          ) : null}
        </View>
      </KeyboardAvoidingView>

      {/* ---------- Produits du live ---------- */}
      <Sheet visible={sheet === 'products'} onClose={() => setSheet(null)} title={`${t('lv_products')} · ${products.length}`}>
        {products.map((p) => (
          <Pressable key={p.id} onPress={() => openProduct(p)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Image source={publicUrl('product-media', p.image)} style={{ width: 70, height: 70, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              {p.pinned || p.featured ? <Text style={{ fontSize: fs(11), color: C.brand, fontWeight: '800' }}>{p.pinned ? t('lv_pinned') : t('lv_featured')}</Text> : null}
              <Text style={{ fontSize: fs(14), color: C.ink, fontWeight: '700' }} numberOfLines={2}>{p.title}</Text>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <Text style={{ fontSize: fs(15), color: p.promo_pct ? C.brand : C.ink, fontWeight: '900' }}>{range(p.price_min, p.price_max, p.currency)}</Text>
                {p.old_price_min ? <Text style={{ fontSize: fs(12), color: C.muted, textDecorationLine: 'line-through' }}>{range(p.old_price_min, null, p.currency)}</Text> : null}
                {p.promo_pct ? <Text style={{ fontSize: fs(12), color: C.brand, fontWeight: '800' }}>-{Math.round(Number(p.promo_pct))} %</Text> : null}
              </View>
            </View>
            {live ? (
              <Pressable onPress={() => openProduct(p, true)} style={{ backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }} accessibilityRole="button">
                <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }}>{t('lv_buy')}</Text>
              </Pressable>
            ) : <Ionicons name="chevron-forward" size={18} color={C.muted} />}
          </Pressable>
        ))}
      </Sheet>

      {/* ---------- Cadeaux ---------- */}
      <Sheet visible={sheet === 'gifts'} onClose={() => setSheet(null)} title={t('lv_gift_title')} footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => { setSheet(null); router.push('/coins'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityRole="button">
            <Ionicons name="logo-bitcoin" size={18} color="#E0A100" />
            <Text style={{ fontWeight: '800', color: C.ink }}>{compactCount(Number(shop?.wallet?.total ?? 0), lang)}</Text>
            <Text style={{ color: C.blue, fontWeight: '800' }}>{t('lv_recharge')}</Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          <Button title={t('lv_send_gift')} icon="gift-outline" busy={busy} disabled={!gift} onPress={sendGift} />
        </View>
      }>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(shop?.gifts ?? []).map((g: any) => (
            <Pressable key={g.id} onPress={() => setGift(g.id)} accessibilityRole="radio" accessibilityState={{ selected: gift === g.id }}
              style={{ width: '23%', alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: gift === g.id ? C.brand : C.line, backgroundColor: gift === g.id ? C.mist : C.white }}>
              <Text style={{ fontSize: 30 }}>{g.icon}</Text>
              <Text style={{ fontSize: fs(12), color: C.ink, fontWeight: '700' }} numberOfLines={1}>{pick(g.name, lang)}</Text>
              <Text style={{ fontSize: fs(11.5), color: C.muted }}>{g.coins} E</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {QTY.map((n) => (
            <Pressable key={n} onPress={() => setQty(n)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: qty === n ? C.brand : C.line }}>
              <Text style={{ fontWeight: '800', color: qty === n ? C.brand : C.ink }}>× {n}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t('lv_gift_note')}</Text>
      </Sheet>

      {/* ---------- Meilleurs soutiens ---------- */}
      <Sheet visible={sheet === 'donors'} onClose={() => setSheet(null)} title={t('lv_top_donors')}>
        {(info?.top_donors ?? []).map((d: any, i: number) => (
          <View key={d.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ width: 22, fontWeight: '900', color: i < 3 ? C.brand : C.muted }}>{i + 1}</Text>
            <Avatar uri={publicUrl('avatars', d.avatar_path)} name={d.name} size={36} />
            <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }} numberOfLines={1}>{d.name ?? '—'}</Text>
            <Text style={{ color: C.muted }}>{compactCount(Number(d.coins), lang)} E</Text>
          </View>
        ))}
      </Sheet>

      <ActionSheet visible={sheet === 'more'} title={info?.title ?? 'Elengi Live'} onClose={() => setSheet(null)} actions={[
        { label: t('lv_visit_store'), icon: 'storefront-outline', onPress: () => info?.store?.id && router.push(`/store/${info.store.id}`) },
        { label: t('lv_top_donors'), icon: 'trophy-outline', onPress: () => setSheet('donors') },
        { label: t('lv_report'), icon: 'flag-outline', danger: true, onPress: () => { setReportMsg(null); setSheet('report'); } },
      ]} />
      <ActionSheet visible={!!msgAct} title={msgAct?.author ?? ''} onClose={() => setMsgAct(null)} actions={msgAct ? [
        { label: muted.includes(msgAct.user_id) ? t('lv_unmute') : t('lv_mute'), icon: 'eye-off-outline', onPress: () => toggleMute(msgAct.user_id) },
        { label: t('lv_report_comment'), icon: 'flag-outline', danger: true, onPress: () => { setReportMsg(Number(msgAct.id)); setSheet('report'); } },
      ] : []} />
      <Sheet visible={sheet === 'report'} onClose={() => setSheet(null)} title={reportMsg ? t('lv_report_comment') : t('lv_report')}>
        {REASONS.map((r) => (
          <Pressable key={r} onPress={() => report(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }} accessibilityRole="button">
            <Ionicons name="flag-outline" size={20} color={C.ink} />
            <Text style={{ fontSize: fs(15.5), color: C.ink }}>{t(`lv_reason_${r}`)}</Text>
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

function RoundBtn({ icon, color, label, onPress, a11y }: { icon: any; color: string; label: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={{ alignItems: 'center', gap: 3 }} hitSlop={4}>
      <View style={{ width: sz(44), height: sz(44), borderRadius: sz(22), backgroundColor: 'rgba(0,0,0,0.38)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={sz(24)} color={color} />
      </View>
      <Text style={{ color: C.white, fontSize: fs(11), fontWeight: '700', textShadowColor: '#000', textShadowRadius: 3 }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
