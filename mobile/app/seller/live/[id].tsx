// Espace vendeur · studio d'un live : passer en direct avec la caméra de ce téléphone (avant ou arrière, micro) ou avec
// un logiciel / appareil photo professionnel (accès RTMP ou WHIP), couper le micro ou la caméra, pause, fin du live,
// commentaires en temps réel (masquer, bloquer), produits (épingler, produit principal, ajouter, retirer), statistiques
// en direct, boost du live et rapport de fin. La base décide de tout (live_go, live_end, live_moderate…).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Camera } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { Chips, ListSkeleton, toast } from '@/components';
import { Button } from '@/ui';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { LiveStage, type LiveCreds, type LiveHandle } from '@/live/stage';
import { liveToken } from '@/live/cards';
import { GiftArt, GiftBurst } from '@/live/gift-art';
import { LiveBadge } from '@/feed-card';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const clock = (from?: string | null) => {
  if (!from) return '00:00';
  const s = Math.max(0, Math.floor((Date.now() - new Date(from).getTime()) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
};

function KeepAwake() { useKeepAwake(); return null; }

export default function LiveStudioScreen() {
  const L = useL();
  const money = useMoney();
  const { range } = useApp();
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const { store } = useMyStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [v, setV] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creds, setCreds] = useState<LiveCreds | null>(null);
  const [preview, setPreview] = useState<LiveCreds | null>(null);
  const [st, setSt] = useState<any>({});
  const [stats, setStats] = useState<any>({});
  const [msgs, setMsgs] = useState<any[]>([]);
  const [giftQ, setGiftQ] = useState<any[]>([]);
  const [tab, setTab] = useState('comments');
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<any>(null);
  const [say, setSay] = useState('');
  const [storeProducts, setStoreProducts] = useState<any[]>([]);
  const [daily, setDaily] = useState('5');
  const [days, setDays] = useState(1);
  const [, setTick] = useState(0);
  const stage = useRef<LiveHandle | null>(null);
  const went = useRef(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('live_host_view', { p_stream: id });
    if (error) { setErr(error.message); return null; }
    if (!data) { setErr(L('Ce live est introuvable ou n’appartient pas à votre boutique.', 'This live cannot be found or does not belong to your store.')); return null; }
    setV(data); setErr(null);
    return data;
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Live déjà terminé à l'ouverture : son rapport est relu
  useEffect(() => { if (['ended', 'cancelled', 'banned'].includes(v?.status) && !report) supabase.rpc('live_report', { p_stream: id }).then(({ data }) => { if (data) setReport(data); }); }, [v?.status]);
  useEffect(() => {
    if (!store) return;
    supabase.from('products').select('id, title, price_min, price_max, currency').eq('store_id', store.id).eq('status', 'published').is('deleted_at', null).order('created_at', { ascending: false }).limit(300)
      .then(({ data }) => setStoreProducts(data ?? []));
  }, [store?.id]);

  const isLive = ['live', 'paused'].includes(v?.status);
  const ended = ['ended', 'cancelled', 'banned'].includes(v?.status);
  const encoder = v?.source === 'encoder';

  // Le studio se signale toutes les 20 secondes (sinon le live est clos au bout de 3 minutes) et reçoit les chiffres
  useEffect(() => {
    if (!isLive) return;
    const ping = () => supabase.rpc('live_host_ping', { p_stream: id }).then(({ data }) => { if (data) setStats(data); });
    ping();
    const h = setInterval(ping, 20000);
    const c = setInterval(() => setTick((n) => n + 1), 1000);
    return () => { clearInterval(h); clearInterval(c); };
  }, [isLive, id]);

  useEffect(() => {
    setMsgs(v?.recent ?? []);
  }, [v?.id]);
  useEffect(() => {
    const ch = supabase.channel(`studio-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${id}` }, (p: any) => {
        if (p.new.kind === 'like' || p.new.kind === 'join') return;
        setMsgs((m) => [...m.slice(-199), p.new]);
        if (p.new?.kind === 'gift') setGiftQ((q) => [...q.slice(-6), p.new]);
      }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  // Arrivée depuis « Aller au studio » : la caméra s'ouvre tout de suite (source téléphone)
  useEffect(() => { if (start === '1' && v && !isLive && !encoder && !creds) goLive(); }, [start, v?.id]);

  async function goLive() {
    setErr(null); setBusy('go');
    try {
      if (Platform.OS !== 'web') {
        const cam = await Camera.requestCameraPermissionsAsync();
        const mic = await Camera.requestMicrophonePermissionsAsync();
        if (!cam.granted || !mic.granted) { setErr(L('Autorisez la caméra et le micro pour passer en direct.', 'Allow the camera and microphone to go live.')); return; }
      }
      const r = await liveToken(String(id), 'host');
      if (!r.data?.token) { setErr(r.error === 'not_configured' || r.error === 'live_not_configured' ? L('La vidéo en direct n’est pas encore activée sur le serveur.', 'Live video is not switched on yet on the server.') : (r.error ?? L('Connexion impossible.', 'Could not connect.'))); return; }
      went.current = false;
      setCreds(r.data);
    } finally { setBusy(null); }
  }
  // Dès que la caméra diffuse, le live passe « en direct » et les abonnés sont prévenus
  async function onStage(s: any) {
    setSt(s);
    if (s.phase === 'live' && !went.current) {
      went.current = true;
      const { error } = await supabase.rpc('live_go', { p_stream: id });
      if (error) setErr(error.message);
      load();
    }
  }
  async function goEncoder() {
    setBusy('go');
    const { error } = await supabase.rpc('live_go', { p_stream: id });
    setBusy(null);
    if (error) return setErr(error.message);
    await load();
    const r = await liveToken(String(id), 'viewer');
    if (r.data?.token) setPreview(r.data);
  }
  async function makeIngress(input: 'rtmp' | 'whip') {
    setBusy('ingress');
    const r = await liveToken(String(id), 'host', { action: 'ingress', input });
    setBusy(null);
    if (r.error) return setErr(r.error === 'live_not_configured' ? L('La vidéo en direct n’est pas encore activée sur le serveur.', 'Live video is not switched on yet on the server.') : r.error);
    load();
  }
  async function pause(on: boolean) {
    stage.current?.act('pause', on);
    const { error } = on ? await supabase.rpc('live_pause', { p_stream: id }) : await supabase.rpc('live_go', { p_stream: id });
    if (error) setErr(error.message);
    load();
  }
  function end() {
    Alert.alert(L('Terminer le live ?', 'End the live?'), L('Le live s’arrête pour tous les spectateurs.', 'The live stops for every viewer.'), [
      { text: L('Continuer', 'Keep going'), style: 'cancel' },
      { text: L('Terminer', 'End'), style: 'destructive', onPress: async () => {
        setBusy('end');
        stage.current?.act('close');
        const { data, error } = await supabase.rpc('live_end', { p_stream: id });
        setBusy(null); setCreds(null); setPreview(null);
        if (error) return setErr(error.message);
        setReport(data);
        if (v?.ingress) liveToken(String(id), 'host', { action: 'ingress_delete' }).catch(() => undefined);
        load();
      } },
    ]);
  }
  async function act(fn: string, args: object) {
    const { error } = await supabase.rpc(fn, args);
    if (error) toast(error.message, 'error');
    load();
  }
  const ids: string[] = (v?.products ?? []).map((p: any) => p.id);
  const setOrder = (list: string[]) => act('live_products_set', { p_stream: id, p_products: list });
  async function sendSay() {
    const b = say.trim();
    if (!b) return;
    const { error } = await supabase.rpc('live_comment', { p_stream: id, p_body: b });
    if (error) return toast(error.message, 'error');
    setSay('');
  }
  function msgMenu(m: any) {
    if (!m.user_id || m.data?.host) return;
    Alert.alert(m.author ?? '', m.body ?? '', [
      { text: L('Annuler', 'Cancel'), style: 'cancel' },
      { text: L('Masquer', 'Hide'), onPress: () => act('live_moderate', { p_stream: id, p_action: 'hide', p_message: m.id }) },
      { text: L('Bloquer cette personne', 'Block this person'), style: 'destructive', onPress: () => act('live_moderate', { p_stream: id, p_action: 'block', p_user: m.user_id, p_message: m.id }) },
    ]);
  }
  async function boost() {
    const n = Number(daily.replace(',', '.'));
    if (!(n > 0)) return toast(L('Indiquez un budget par jour.', 'Enter a daily budget.'), 'error');
    setBusy('boost');
    const { error } = await supabase.rpc('boost_live', { p_stream: id, p_daily: n, p_days: days, p_audience: { type: 'auto' } });
    setBusy(null);
    if (error) {
      Alert.alert('Elengi Ads', error.message, [{ text: 'OK' }, { text: L('Centre publicitaire', 'Ad center'), onPress: () => router.push('/seller/ads') }]);
      return;
    }
    toast(L('Boost lancé : le live est mis en avant avec la mention « Sponsorisé ».', 'Boost started: the live is promoted with the “Sponsored” label.'));
    load();
  }
  const share = `${WEB_URL}/live/${id}`;

  if (!v) return <View style={{ flex: 1, backgroundColor: C.paper }}><Stack.Screen options={{ title: 'Elengi Live Studio' }} />{err ? <Text style={{ color: C.danger, margin: 16 }}>{err}</Text> : <ListSkeleton n={4} />}</View>;

  // ---------- Rapport de fin ----------
  if (ended) {
    const r = report ?? {};
    const rows: [string, string][] = [
      [L('Spectateurs uniques', 'Unique viewers'), String(r.unique_viewers ?? v.views ?? 0)], [L('Pic de spectateurs', 'Peak viewers'), String(r.peak_viewers ?? '—')],
      [L('Durée', 'Duration'), r.duration_s != null ? clock(new Date(Date.now() - Number(r.duration_s) * 1000).toISOString()) : '—'],
      [L('Likes', 'Likes'), String(r.likes ?? v.likes ?? 0)], [L('Commentaires', 'Comments'), String(r.comments ?? v.comments ?? 0)],
      [L('Abonnés gagnés', 'New followers'), String(r.new_followers ?? '—')], [L('Cadeaux (pièces)', 'Gifts (coins)'), String(r.gifts_coins ?? v.gifts_coins ?? 0)],
      [L('Gains nets', 'Net earnings'), r.gifts_net_usd != null ? money(r.gifts_net_usd, 'USD') : '—'], [L('Commandes', 'Orders'), String(r.orders ?? '—')],
    ];
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}>
        <Stack.Screen options={{ title: L('Rapport du live', 'Live report') }} />
        <Panel title={v.title}>
          <Text style={textMuted}>{v.status === 'banned' ? L('Ce live a été arrêté par la modération.', 'This live was stopped by moderation.') : L('Live terminé. Les gains des cadeaux deviennent disponibles après la période d’attente.', 'Live ended. Gift earnings become available after the holding period.')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {rows.map(([k, x]) => (
              <View key={k} style={{ width: '31.5%', backgroundColor: C.paper, borderRadius: R.sm, padding: 10, gap: 2 }}>
                <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{x}</Text>
                <Text style={{ color: C.muted, fontSize: fs(11.5) }} numberOfLines={2}>{k}</Text>
              </View>
            ))}
          </View>
          {(r.top_sold ?? []).length ? (
            <View style={{ gap: 4 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{L('Produits les plus vendus', 'Best-selling products')}</Text>
              {r.top_sold.map((p: any) => <Text key={p.id} style={textMuted}>{p.title} · {p.qty}</Text>)}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="ghost" title={L('Studio', 'Studio')} onPress={() => router.replace('/seller/live')} style={{ flex: 1 }} />
            <Button title={L('Mes revenus', 'My earnings')} onPress={() => router.push('/seller/live/revenus')} style={{ flex: 1 }} />
          </View>
        </Panel>
      </ScrollView>
    );
  }

  const stageH = Math.min(width * 1.25, 560);
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <Stack.Screen options={{ title: 'Elengi Live Studio' }} />
      {isLive || creds ? <KeepAwake /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        {/* ---------- Image ---------- */}
        <View style={{ height: stageH, backgroundColor: '#0d0d10' }}>
          {creds ? <LiveStage creds={creds} role="host" handle={stage} onState={onStage} onEnd={(k) => { if (k === 'error') setErr(L('La connexion vidéo a été perdue. Touchez « Reconnecter ».', 'The video connection was lost. Tap “Reconnect”.')); setCreds(null); }} />
            : preview ? <LiveStage creds={preview} role="viewer" onState={setSt} /> : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 }}>
                {v.cover_path ? <Image source={publicUrl('live-media', v.cover_path)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.35 }} contentFit="cover" /> : null}
                <Ionicons name={encoder ? 'desktop-outline' : 'videocam-outline'} size={40} color="#ffffffcc" />
                <Text style={{ color: '#ffffffdd', textAlign: 'center' }}>{encoder ? L('Créez un accès encodeur, lancez la diffusion dans votre logiciel, puis passez en direct.', 'Create an encoder access, start streaming in your software, then go live.') : isLive ? L('Le live est en cours : reconnectez la caméra.', 'The live is running: reconnect the camera.') : L('Touchez « Passer en direct » : la caméra s’ouvre et le live commence.', 'Tap “Go live”: the camera opens and the live starts.')}</Text>
              </View>
            )}
          <View style={{ position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', gap: 6, flexWrap: 'wrap' }} pointerEvents="none">
            {isLive ? <LiveBadge viewers={stats.viewers_now ?? v.viewers_now} /> : <Text style={{ color: C.white, backgroundColor: 'rgba(0,0,0,0.55)', fontWeight: '800', fontSize: fs(11), paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{L('PRÉPARATION', 'PREPARING')}</Text>}
            {isLive ? <Text style={{ color: C.white, backgroundColor: 'rgba(0,0,0,0.55)', fontWeight: '800', fontSize: fs(11), paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{v.status === 'paused' ? L('EN PAUSE', 'PAUSED') : clock(v.started_at)}</Text> : null}
            {st?.weak ? <Text style={{ color: C.white, backgroundColor: C.wait, fontSize: fs(11), paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{L('Connexion faible', 'Weak connection')}</Text> : null}
            {st?.lost ? <Text style={{ color: C.white, backgroundColor: C.danger, fontSize: fs(11), paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{L('Reconnexion…', 'Reconnecting…')}</Text> : null}
          </View>
        </View>
        {err ? <Text style={{ color: C.danger, marginHorizontal: 14, marginTop: 10 }}>{err}</Text> : null}

        {/* ---------- Commandes ---------- */}
        <Panel>
          {!isLive && !encoder ? <Button title={L('Passer en direct', 'Go live')} icon="radio-outline" busy={busy === 'go'} onPress={goLive} /> : null}
          {isLive && !encoder && !creds ? <Button title={L('Reconnecter la caméra', 'Reconnect the camera')} icon="videocam-outline" busy={busy === 'go'} onPress={goLive} /> : null}
          {encoder ? (
            <View style={{ gap: 8 }}>
              <Text style={textMuted}>{L('Appareil photo professionnel, régie ou plusieurs caméras : diffusez depuis OBS, vMix, un encodeur matériel ou l’appareil lui-même s’il envoie en RTMP. WHIP convient aux logiciels récents.', 'Professional camera, switcher or several cameras: stream from OBS, vMix, a hardware encoder or the camera itself if it sends RTMP. WHIP suits recent software.')}</Text>
              {v.ingress ? (
                <View style={{ backgroundColor: C.paper, borderRadius: R.sm, padding: 10, gap: 6 }}>
                  <Pressable onPress={async () => { await Clipboard.setStringAsync(v.ingress.url); toast(L('Adresse copiée', 'Address copied')); }}>
                    <Text style={{ fontSize: fs(12), color: C.muted }}>{L('Serveur', 'Server')} ({v.ingress.input === 'whip' ? 'WHIP' : 'RTMP'}) · {L('toucher pour copier', 'tap to copy')}</Text>
                    <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: C.ink, fontSize: fs(12.5) }}>{v.ingress.url}</Text>
                  </Pressable>
                  {v.ingress.stream_key ? (
                    <Pressable onPress={async () => { await Clipboard.setStringAsync(v.ingress.stream_key); toast(L('Clé copiée', 'Key copied')); }}>
                      <Text style={{ fontSize: fs(12), color: C.muted }}>{L('Clé de stream (ne la partagez pas) · toucher pour copier', 'Stream key (keep it private) · tap to copy')}</Text>
                      <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: C.ink, fontSize: fs(12.5) }}>{v.ingress.stream_key}</Text>
                    </Pressable>
                  ) : null}
                  <Text style={textMuted}>{L('Dans OBS : Paramètres › Stream › Service « Personnalisé », collez le serveur et la clé, puis « Démarrer le streaming ».', 'In OBS: Settings › Stream › Service “Custom”, paste the server and key, then “Start streaming”.')}</Text>
                </View>
              ) : null}
              {!isLive ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button kind="ghost" title={v.ingress?.input === 'rtmp' ? L('Nouvelle clé RTMP', 'New RTMP key') : L('Accès RTMP', 'RTMP access')} busy={busy === 'ingress'} onPress={() => makeIngress('rtmp')} style={{ flex: 1 }} />
                  <Button kind="ghost" title={L('Accès WHIP', 'WHIP access')} busy={busy === 'ingress'} onPress={() => makeIngress('whip')} style={{ flex: 1 }} />
                </View>
              ) : null}
              {!isLive ? <Button title={L('Passer en direct', 'Go live')} icon="radio-outline" busy={busy === 'go'} disabled={!v.ingress} onPress={goEncoder} /> : null}
            </View>
          ) : null}
          {isLive ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {creds ? (
                <>
                  <Key icon={st?.mic === false ? 'mic-off' : 'mic'} label={st?.mic === false ? L('Micro coupé', 'Mic off') : L('Micro', 'Mic')} off={st?.mic === false} onPress={() => stage.current?.act('mic', st?.mic === false)} />
                  <Key icon={st?.cam === false ? 'videocam-off' : 'videocam'} label={st?.cam === false ? L('Caméra coupée', 'Camera off') : L('Caméra', 'Camera')} off={st?.cam === false} onPress={() => stage.current?.act('cam', st?.cam === false)} />
                  <Key icon="camera-reverse" label={L('Avant / arrière', 'Front / back')} onPress={() => stage.current?.act('flip')} />
                  <Key icon="speedometer" label={st?.quality === 'low' ? '360p' : st?.quality === 'medium' ? '540p' : st?.quality === 'full' ? '1080p' : '720p'} onPress={() => stage.current?.act('quality', st?.quality === 'high' ? 'medium' : st?.quality === 'medium' ? 'low' : 'high')} />
                </>
              ) : null}
              <Key icon={v.status === 'paused' ? 'play' : 'pause'} label={v.status === 'paused' ? L('Reprendre', 'Resume') : L('Pause', 'Pause')} onPress={() => pause(v.status !== 'paused')} />
              <Key icon="share-social" label={L('Partager', 'Share')} onPress={() => Share.share({ message: `${v.title} · ${share}`, url: share }).catch(() => undefined)} />
              <Key icon="stop-circle" label={L('Terminer', 'End')} danger onPress={end} />
            </View>
          ) : null}
          {isLive && creds ? <FilterStrip value={st?.filter ?? 'none'} onPick={(k) => stage.current?.act('filter', k)} /> : null}
          {isLive ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[[L('Spectateurs', 'Viewers'), stats.viewers_now ?? 0], [L('Likes', 'Likes'), stats.likes ?? v.likes ?? 0], [L('Commentaires', 'Comments'), stats.comments ?? 0],
                [L('Abonnés', 'Followers'), stats.new_followers ?? 0], [L('Cadeaux', 'Gifts'), `${stats.gifts_coins ?? 0} E`], [L('Gains', 'Earnings'), money(stats.gifts_net_usd, 'USD')], [L('Commandes', 'Orders'), stats.orders ?? 0]]
                .map(([k, x]) => (
                  <View key={String(k)} style={{ backgroundColor: C.paper, borderRadius: R.sm, paddingHorizontal: 10, paddingVertical: 6 }}>
                    <Text style={{ fontWeight: '900', color: C.ink }}>{String(x)}</Text><Text style={{ fontSize: fs(11), color: C.muted }}>{k}</Text>
                  </View>
                ))}
            </View>
          ) : null}
          {!isLive ? <Button kind="ghost" title={L('Modifier le live', 'Edit the live')} icon="create-outline" onPress={() => router.push({ pathname: '/seller/live/new', params: { id: String(id) } })} /> : null}
        </Panel>

        <Chips items={[{ key: 'comments', label: L('Commentaires', 'Comments') }, { key: 'products', label: L(`Produits (${ids.length})`, `Products (${ids.length})`) }, { key: 'moderation', label: L('Modération', 'Moderation') }, { key: 'boost', label: L('Booster', 'Boost') }]}
          value={tab} onChange={setTab} />

        {tab === 'comments' ? (
          <Panel>
            {!msgs.length ? <Text style={textMuted}>{L('Les commentaires apparaissent ici en direct. Appui long : masquer ou bloquer.', 'Comments appear here live. Long press: hide or block.')}</Text> : null}
            {msgs.slice(-80).map((m) => (
              <Pressable key={m.id} onLongPress={() => msgMenu(m)} delayLongPress={300} style={{ opacity: m.hidden ? 0.4 : 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {m.kind === 'gift' && m.data?.image_path ? <GiftArt image={m.data.image_path} icon={m.data.icon} size={28} /> : null}
                <Text style={{ color: C.ink, fontSize: fs(14), flexShrink: 1 }}>
                  <Text style={{ fontWeight: '800', color: m.data?.host ? C.brand : C.text }}>{m.author ?? ''} </Text>
                  {m.kind === 'gift' ? `${m.data?.image_path ? (m.data?.name?.fr ?? '') : (m.data?.icon ?? '')} × ${m.data?.qty ?? 1} (${m.data?.coins ?? ''} E)` : m.kind === 'follow' ? L('suit maintenant la boutique', 'now follows the store') : m.kind === 'system' ? '' : m.body}
                </Text>
              </Pressable>
            ))}
            {isLive ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput value={say} onChangeText={setSay} placeholder={L('Répondre aux spectateurs…', 'Reply to viewers…')} placeholderTextColor={C.muted} onSubmitEditing={sendSay} maxLength={200}
                  style={{ flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 14, height: 40, color: C.ink }} />
                <Pressable onPress={sendSay} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="send" size={17} color={C.white} /></Pressable>
              </View>
            ) : null}
          </Panel>
        ) : null}

        {tab === 'products' ? (
          <Panel>
            <Text style={textMuted}>{L('Épinglez un produit : il s’affiche sur l’écran des clients avec « Acheter ».', 'Pin a product: it shows on customers’ screens with “Buy”.')}</Text>
            {(v.products ?? []).map((p: any, i: number) => (
              <View key={p.id} style={{ gap: 6, borderWidth: 1, borderColor: p.pinned ? C.brand : C.line, borderRadius: R.sm, padding: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Image source={publicUrl('product-media', p.image)} style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{p.title}</Text>
                    <Text style={textMuted}>{range(p.price_min, p.price_max, p.currency)}{p.promo_pct ? ` · -${Math.round(p.promo_pct)} %` : ''}{p.stock != null ? ` · ${L('stock', 'stock')} ${p.stock}` : ''}{p.featured ? ` · ${L('principal', 'main')}` : ''}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Small onPress={() => act('live_product_action', { p_stream: id, p_product: p.id, p_action: p.pinned ? 'unpin' : 'pin' })} label={p.pinned ? L('Désépingler', 'Unpin') : L('Épingler', 'Pin')} on={p.pinned} />
                  <Small onPress={() => act('live_product_action', { p_stream: id, p_product: p.id, p_action: p.featured ? 'unfeature' : 'feature' })} label={p.featured ? L('Normal', 'Normal') : L('Principal', 'Main')} on={p.featured} />
                  {i > 0 ? <Small onPress={() => { const l = [...ids]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; setOrder(l); }} label="↑" /> : null}
                  {i < ids.length - 1 ? <Small onPress={() => { const l = [...ids]; [l[i + 1], l[i]] = [l[i], l[i + 1]]; setOrder(l); }} label="↓" /> : null}
                  <Small onPress={() => setOrder(ids.filter((x) => x !== p.id))} label={L('Retirer', 'Remove')} />
                </View>
              </View>
            ))}
            <Text style={{ fontWeight: '800', color: C.ink, marginTop: 4 }}>{L('Ajouter un produit', 'Add a product')}</Text>
            {storeProducts.filter((p) => !ids.includes(p.id)).slice(0, 30).map((p) => (
              <Pressable key={p.id} onPress={() => setOrder([...ids, p.id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                <Ionicons name="add-circle-outline" size={20} color={C.brand} />
                <Text style={{ flex: 1, color: C.ink }} numberOfLines={1}>{p.title}</Text>
                <Text style={textMuted}>{range(p.price_min, p.price_max, p.currency)}</Text>
              </Pressable>
            ))}
          </Panel>
        ) : null}

        {tab === 'moderation' ? (
          <Panel>
            <Text style={{ fontWeight: '700', color: C.ink }}>{L('Mode lent', 'Slow mode')}</Text>
            <Chips items={[0, 5, 10, 30, 60].map((n) => ({ key: String(n), label: n ? `${n} s` : L('Désactivé', 'Off') }))} value={String(v.moderation?.slow_s ?? 0)}
              onChange={(k) => act('live_moderate', { p_stream: id, p_action: 'slow', p_reason: k })} style={{ marginHorizontal: -14 }} />
            <Button kind="ghost" title={v.moderation?.followers_only ? L('Ouvrir les commentaires à tous', 'Open comments to everyone') : L('Commentaires : abonnés seulement', 'Comments: followers only')}
              onPress={() => act('live_moderate', { p_stream: id, p_action: 'followers_only', p_reason: v.moderation?.followers_only ? 'off' : 'on' })} />
            <Text style={{ fontWeight: '700', color: C.ink }}>{L('Personnes bloquées', 'Blocked people')}</Text>
            {(v.blocked_users ?? []).length ? v.blocked_users.map((b: any) => (
              <View key={b.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: C.ink }}>{b.name ?? '—'}</Text>
                <Small label={L('Débloquer', 'Unblock')} onPress={() => act('live_moderate', { p_stream: id, p_action: 'unblock', p_user: b.user_id })} />
              </View>
            )) : <Text style={textMuted}>{L('Personne n’est bloqué.', 'Nobody is blocked.')}</Text>}
          </Panel>
        ) : null}

        {tab === 'boost' ? (
          <Panel>
            <Text style={textMuted}>{L('Mettez ce live en avant dans Elengi Live et sur l’accueil, avec la mention « Sponsorisé ». Le budget est pris sur votre solde Elengi Ads.', 'Promote this live in Elengi Live and on the home page, labeled “Sponsored”. The budget comes from your Elengi Ads balance.')}</Text>
            {v.sponsored ? <Text style={{ color: C.good, fontWeight: '800' }}>{L('Boost actif sur ce live.', 'Boost running on this live.')}</Text> : null}
            <Text style={{ fontWeight: '700', color: C.ink }}>{L('Budget par jour ($US)', 'Daily budget (US$)')}</Text>
            <TextInput value={daily} onChangeText={setDaily} keyboardType="decimal-pad" style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, height: 44, color: C.ink }} />
            <Text style={{ fontWeight: '700', color: C.ink }}>{L('Durée', 'Duration')}</Text>
            <Chips items={[1, 3, 7, 15, 30].map((n) => ({ key: String(n), label: L(`${n} jour${n > 1 ? 's' : ''}`, `${n} day${n > 1 ? 's' : ''}`) }))} value={String(days)} onChange={(k) => setDays(Number(k))} style={{ marginHorizontal: -14 }} />
            <Button title={L(`Booster · ${money(Number(daily.replace(',', '.')) * days || 0, 'USD')} au total`, `Boost · ${money(Number(daily.replace(',', '.')) * days || 0, 'USD')} total`)} icon="trending-up" busy={busy === 'boost'} onPress={boost} />
          </Panel>
        ) : null}
      </ScrollView>
      {giftQ[0] ? <GiftBurst g={giftQ[0]} onDone={() => setGiftQ((q) => q.slice(1))} /> : null}
    </View>
  );
}

function Key({ icon, label, onPress, off, danger }: { icon: any; label: string; onPress: () => void; off?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: danger ? C.danger : off ? C.waitBg : C.paper }}>
      <Ionicons name={icon} size={17} color={danger ? C.white : C.ink} />
      <Text style={{ color: danger ? C.white : C.ink, fontWeight: '700', fontSize: fs(13) }}>{label}</Text>
    </Pressable>
  );
}
function Small({ label, onPress, on }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ borderWidth: 1, borderColor: on ? C.brand : C.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: on ? C.brand : C.ink, fontWeight: '700', fontSize: fs(12.5) }}>{label}</Text>
    </Pressable>
  );
}

// Filtres caméra (vus par tous les spectateurs) : pastille de couleur qui annonce le rendu, choix en un toucher
const FILTER_LIST: { key: string; fr: string; en: string; colors: [string, string] }[] = [
  { key: 'none', fr: 'Aucun', en: 'None', colors: ['#d9d9de', '#9a9aa4'] },
  { key: 'natural', fr: 'Naturel', en: 'Natural', colors: ['#ffd9b8', '#e88f5e'] },
  { key: 'bright', fr: 'Lumineux', en: 'Bright', colors: ['#fff7d1', '#ffcf4a'] },
  { key: 'beauty', fr: 'Beauté', en: 'Beauty', colors: ['#ffe1ec', '#f58bb0'] },
  { key: 'warm', fr: 'Chaud', en: 'Warm', colors: ['#ffc98a', '#d9692b'] },
  { key: 'cool', fr: 'Froid', en: 'Cool', colors: ['#cfe8ff', '#4f8fe0'] },
  { key: 'vivid', fr: 'Éclatant', en: 'Vivid', colors: ['#ff6a00', '#7a2bff'] },
  { key: 'vintage', fr: 'Rétro', en: 'Retro', colors: ['#e6d2a8', '#8f6a3a'] },
  { key: 'mono', fr: 'Noir et blanc', en: 'Black & white', colors: ['#f2f2f2', '#222226'] },
];
function FilterStrip({ value, onPick }: { value: string; onPick: (k: string) => void }) {
  const { lang } = useApp();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(13.5) }}>{lang === 'fr' ? 'Filtre de la caméra' : 'Camera filter'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
        {FILTER_LIST.map((f) => {
          const on = value === f.key;
          const label = lang === 'fr' ? f.fr : f.en;
          return (
            <Pressable key={f.key} onPress={() => onPick(f.key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} style={{ alignItems: 'center', gap: 4, width: 64 }}>
              <View style={{ width: 52, height: 52, borderRadius: 26, padding: 3, borderWidth: 2.5, borderColor: on ? C.brand : 'transparent' }}>
                <LinearGradient colors={f.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: 23, alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Ionicons name="checkmark" size={20} color={C.white} /> : null}
                </LinearGradient>
              </View>
              <Text numberOfLines={1} style={{ fontSize: fs(11.5), fontWeight: on ? '800' : '600', color: on ? C.brand : C.muted }}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
