// Appel audio ou vidéo : l'application obtient des identifiants LiveKit auprès du serveur, puis ouvre la salle d'appel
// (call-room) et dessine par-dessus le nom, l'état et les boutons (call-view).
// Appel sortant : tonalité de retour jusqu'à la réponse, fin automatique après 45 s sans réponse.
// Appel entrant : sonnerie et vibration, nom de l'appelant, fermeture si l'appelant raccroche.
// Produit, boutique et message s'ouvrent en fiches sans quitter l'appel.
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Image } from 'expo-image';
import { AudioModule, createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Vibration, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { CallRoom, type CallCreds, type CallHandle, type CallState } from '@/call-room';
import { ANSWER, AskCard, CallBackdrop, CallHead, CallKey, CallNote, HANG, KeyRow, Pill, Ringing, VideoShade, callClock } from '@/call-view';
import { callFunction, supabase } from '@/lib/supabase';
import { unitLabel, useApp } from '@/lib/app';
import { publicUrl } from '@/lib/media';
import { askPushPermission } from '@/lib/push';
import { Avatar, PrimaryButton, toast } from '@/components';
import { responseLabel } from '@/chat-parts';
import { Sheet, Stars } from '@/shop';
import { C, R, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';

const RING_TIMEOUT = 45_000;
const FINISHED = ['ended', 'missed', 'declined', 'failed'];
const REMIND_AFTER = 3600;

export default function Call() {
  const { id, kind = 'voice', incoming, name: nameParam } = useLocalSearchParams<{ id: string; kind?: string; incoming?: string; name?: string }>();
  const { t, lang, userId, countryName, range } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [creds, setCreds] = useState<CallCreds | null>(null);
  const [state, setState] = useState<'ask' | 'loading' | 'error' | 'unavailable' | 'mic'>(incoming ? 'ask' : 'loading');
  const [conv, setConv] = useState<string | null>(incoming ? null : id);
  const [info, setInfo] = useState<any>(null);
  const [answered, setAnswered] = useState(false);
  const [s, setS] = useState<CallState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [sheet, setSheet] = useState<null | 'product' | 'peer' | 'message'>(null);
  const [note, setNote] = useState('');
  const [bare, setBare] = useState(false); // vidéo sans les boutons (toucher l'image)
  const room = useRef<CallHandle | null>(null);
  const sound = useRef<AudioPlayer | null>(null);
  const callId = useRef<string | null>(incoming ? id : null);
  const closed = useRef(false);
  const act = (what: string, arg?: boolean) => room.current?.act(what, arg);

  function stopSound() {
    Vibration.cancel();
    try { sound.current?.pause(); sound.current?.remove(); } catch { /* déjà libéré */ }
    sound.current = null;
  }
  async function playLoop(file: number) {
    stopSound();
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      const p = createAudioPlayer(file);
      p.loop = true;
      p.play();
      sound.current = p;
    } catch { /* son indisponible : l'écran suffit */ }
  }
  function close(message?: string, to?: string) {
    if (closed.current) return;
    closed.current = true;
    stopSound();
    if (message) toast(message);
    if (to) router.replace(to as any); else if (router.canGoBack()) router.back(); else router.replace('/');
  }

  // Correspondant, boutique et produit de la conversation ; appel entrant déjà terminé
  useEffect(() => {
    (async () => {
      let c = conv;
      if (incoming) {
        const { data: call } = await supabase.from('calls').select('status, conversation_id').eq('id', id).maybeSingle();
        if (!call || FINISHED.includes(call.status)) { close(t('call_missed')); return; }
        c = call.conversation_id;
        setConv(c);
      }
      const { data } = await supabase.rpc('conversation_info', { p_conv: c });
      if (data) setInfo(data);
    })();
  }, [id]);

  // Sonnerie de l'appel entrant, arrêtée au bout de 45 s
  useEffect(() => {
    if (!incoming || answered) return;
    playLoop(require('../../assets/sounds/ringtone.wav'));
    Vibration.vibrate([0, 700, 500, 700, 1500], true);
    const timer = setTimeout(() => close(t('call_missed')), RING_TIMEOUT);
    return () => { clearTimeout(timer); stopSound(); };
  }, [incoming, answered]);

  // Suivi de l'appel : réponse, refus ou fin par l'autre personne
  useEffect(() => {
    const cid = incoming ? id : creds?.call_id;
    if (!cid) return;
    const ch = supabase.channel(`call-${cid}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${cid}` }, (p: any) => {
        const st = p.new.status;
        if (st === 'active') { setAnswered(true); stopSound(); }
        if (st === 'declined') close(incoming ? undefined : t('call_declined_by'));
        else if (st === 'missed') close(incoming ? t('call_missed') : t('call_no_answer'));
        else if (st === 'ended' || st === 'failed') close(t('call_finished'));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [creds?.call_id]);

  // Appel sortant : tonalité de retour, puis « pas de réponse » après 45 s
  useEffect(() => {
    if (incoming || !creds || answered) return;
    playLoop(require('../../assets/sounds/ringback.wav'));
    const timer = setTimeout(async () => {
      await callFunction('call-token', { call_id: creds.call_id, action: 'end' });
      close(t('call_no_answer'));
    }, RING_TIMEOUT);
    return () => { clearTimeout(timer); stopSound(); };
  }, [creds, answered]);

  useEffect(() => () => { stopSound(); }, []);

  const live = s?.phase === 'live';
  useEffect(() => { if (live) setAnswered(true); }, [live]);
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, [live]);
  useEffect(() => { if (s?.note) { setNote(t(`call_${s.note}`, who)); act('seen'); } }, [s?.note]);
  useEffect(() => { if (!note) return; const i = setTimeout(() => setNote(''), 3500); return () => clearTimeout(i); }, [note]);

  async function start(body: object) {
    stopSound();
    setState('loading');
    if (Platform.OS !== 'web') {
      const mic = await AudioModule.requestRecordingPermissionsAsync();
      if (kind === 'video') await ImagePicker.requestCameraPermissionsAsync();
      if (!mic.granted) { setState('mic'); return; }
    }
    const { data, error } = await callFunction<any>('call-token', body);
    if (error) {
      if (error === 'call_finished') { close(t('call_missed')); return; }
      setState(error === 'not_configured' ? 'unavailable' : 'error');
      return;
    }
    callId.current = data.call_id;
    if (incoming) setAnswered(true);
    setCreds(data);
  }
  useEffect(() => { if (!incoming) start({ conversation_id: id, kind }); }, []);
  const finish = async (failed?: boolean) => {
    const cid = creds?.call_id ?? callId.current;
    if (cid) await callFunction('call-token', { call_id: cid, action: 'end' });
    close(failed ? t('call_lost') : undefined);
  };
  const decline = async (message?: string, to?: string) => {
    stopSound();
    await callFunction('call-token', { call_id: id, action: 'decline' });
    close(message, to);
  };
  async function remind() {
    if (!(await askPushPermission())) { setNote(t('call_remind_off')); return; }
    await Notifications.scheduleNotificationAsync({
      content: { title: t('call_remind_title', who), body: t('call_remind_body'), data: { kind: 'reminder', conversation_id: conv }, sound: 'default', color: '#D5053F' },
      trigger: { type: 'timeInterval', seconds: REMIND_AFTER, channelId: 'calls' } as any,
    }).catch(() => undefined);
    decline(t('call_remind_set'));
  }
  async function video() {
    if (!s?.cam && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { setNote(t('call_cam_needed')); return; }
    setBare(false);
    act('cam', !s?.cam);
  }
  async function send(row: object) {
    const { error } = await supabase.from('messages').insert({ conversation_id: conv, sender_id: userId, lang, ...row });
    setNote(t(error ? 'error' : 'call_msg_sent'));
    if (!error) setSheet(null);
    return !error;
  }

  const buyer = info?.role === 'buyer';
  const store = info?.store;
  const who = nameParam || (info ? (buyer ? store?.contact_name || store?.name : info.buyer?.name) : '') || (info && !buyer ? t('client') : 'Elengi Mall');
  const sub = !info ? '' : buyer ? [store?.name !== who && store?.name, store?.city].filter(Boolean).join(' · ') : [t('client'), countryName(info.buyer?.country_code)].filter(Boolean).join(' · ');
  const product = info?.product;
  const wide = !!(s?.cam || s?.peerCam);
  const isVideo = wide || kind === 'video';
  const small = height < 720;

  // Page d'appel pas encore à jour : elle affiche ses propres boutons
  const legacy = s?.phase === 'legacy';
  const status = !creds
    ? (state === 'ask' ? t('call_incoming_now') : state === 'loading' ? t('call_calling') : state === 'unavailable' ? t('call_unavailable') : state === 'mic' ? t('call_mic_needed') : t('error'))
    : s?.lost ? t('call_reconnecting') : s?.hold ? t('call_held') : s?.peerHold ? t('call_peer_hold', who) : live ? callClock((now - s!.since) / 1000)
    : s?.phase === 'ended' ? t('call_finished') : incoming ? t('call_connecting') : s?.phase === 'waiting' ? t('call_ringing') : t('call_calling');
  const hint = !live || s?.lost || s?.hold || s?.peerHold ? '' : s?.peerMuted ? t('call_peer_muted', who) : s?.weak ? t('call_weak') : '';

  const head = (
    <View style={{ gap: small || wide ? 8 : 16 }}>
      {!wide && <Pill app>{t(isVideo ? 'call_pill_video' : 'call_pill')}</Pill>}
      <View style={{ marginTop: wide || small ? 0 : 14 }}><CallHead name={who} sub={sub} verified={buyer && !!store?.verified} status={status} hint={hint} small={wide} /></View>
      {product && !wide && !(small && ['on', 'peer'].includes(s?.rec ?? '')) && <Pill icon="bag-handle-outline" onPress={creds ? () => setSheet('product') : undefined}><Text style={{ fontWeight: '400', color: 'rgba(255,255,255,0.76)' }}>{t('call_about')} </Text>{product.title}</Pill>}
      {s?.rec === 'on' && <Pill tone="rec" icon="ellipse" onPress={() => act('record')}>{t('call_rec_on', callClock((now - s.recSince) / 1000))}</Pill>}
      {s?.rec === 'peer' && <Pill tone="rec" icon="ellipse" onPress={() => act('refuse')}>{t('call_rec_peer', who)}</Pill>}
    </View>
  );
  const hang = <CallKey icon="call" turn fill={HANG} label={t(creds || state === 'loading' ? 'call_hang' : 'close')} onPress={() => (creds && s && !legacy ? act('hang') : finish())} small={wide} hideLabel={wide} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#1A0009' }}>
      <StatusBar style="light" />
      {creds && <CallRoom creds={creds} lang={lang} handle={room} onState={setS} onEnd={(k) => finish(k === 'error')} />}
      {!legacy && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {wide ? !bare && <VideoShade /> : <CallBackdrop />}
          {wide && <Pressable style={StyleSheet.absoluteFill} onPress={() => setBare(!bare)} accessibilityLabel={t('call_controls')} />}
          {!(wide && bare) && (
            <View pointerEvents="box-none" style={{ flex: 1, paddingTop: insets.top + (small ? 12 : 18), paddingBottom: insets.bottom + (small ? 16 : 28), paddingHorizontal: 20 }}>
              {head}
              <View style={{ flex: 1, justifyContent: 'center' }} pointerEvents="none">{state === 'ask' && !creds && <Ringing name={who} />}</View>
              <View style={{ gap: small ? 14 : 22 }}>
                {note ? <CallNote text={note} /> : null}
                {s?.rec === 'asked' && <AskCard text={t('call_rec_ask', who)} yes={t('call_allow')} no={t('decline')} onAnswer={(ok) => act('answer', ok)} />}
                {state === 'ask' && !creds ? (
                  <>
                    <KeyRow>
                      {Platform.OS !== 'web' ? <CallKey icon="alarm-outline" label={t('call_remind')} onPress={remind} small /> : null}
                      <CallKey icon="chatbubble-outline" label={t('message')} onPress={() => decline(undefined, conv ? `/chat/${conv}` : undefined)} small />
                    </KeyRow>
                    <KeyRow>
                      <CallKey icon="call" turn fill={HANG} label={t('decline')} onPress={() => decline()} />
                      <CallKey icon={kind === 'video' ? 'videocam' : 'call'} fill={ANSWER} label={t('call_answer')} onPress={() => start({ call_id: id })} />
                    </KeyRow>
                  </>
                ) : wide ? (
                  <KeyRow>
                    <CallKey icon="mic-off-outline" label={t('call_mute')} on={!s!.mic} disabled={s!.hold} onPress={() => act('mic', !s!.mic)} small hideLabel />
                    {s!.cam && s!.canFlip ? <CallKey icon="camera-reverse-outline" label={t('call_flip')} onPress={() => act('flip')} small hideLabel />
                      : <CallKey icon="volume-high-outline" label={t('call_speaker')} on={!!s!.speaker} disabled={s!.speaker === null} onPress={() => act('speaker', !s!.speaker)} small hideLabel />}
                    {hang}
                    <CallKey icon="videocam-outline" label={t('call_video')} on={s!.cam} disabled={s!.hold} onPress={video} small hideLabel />
                    <CallKey icon="chatbubble-outline" label={t('message')} onPress={() => setSheet('message')} small hideLabel />
                  </KeyRow>
                ) : creds ? (
                  <>
                    {/* Téléphone court : la demande d'enregistrement prend la place des deux premières rangées */}
                    {!(small && s?.rec === 'asked') && (<>
                    <KeyRow>
                      <CallKey icon="recording-outline" label={t(s?.rec === 'asking' ? 'call_rec_asking' : s?.rec === 'on' ? 'call_rec_stop' : 'call_record')} on={s?.rec === 'on'} disabled={!live || s?.rec === 'peer' || s?.rec === 'asked'} onPress={() => act('record')} />
                      <CallKey icon="mic-off-outline" label={t('call_mute')} on={!!s && !s.mic} disabled={!live || s?.hold} onPress={() => act('mic', !s!.mic)} />
                      <CallKey icon="bag-handle-outline" label={t('call_product')} disabled={!product} onPress={() => setSheet('product')} />
                    </KeyRow>
                    <KeyRow>
                      <CallKey icon="videocam-outline" label={t('call_video')} disabled={!live || s?.hold} onPress={video} />
                      <CallKey icon="pause" label={t('call_hold')} on={!!s?.hold} disabled={!live} onPress={() => act('hold', !s!.hold)} />
                      <CallKey icon={buyer ? 'storefront-outline' : 'person-outline'} label={t(buyer ? 'call_store' : 'client')} disabled={!info} onPress={() => setSheet('peer')} />
                    </KeyRow>
                    </>)}
                    <View style={{ marginTop: small ? 0 : 6 }}>
                      <KeyRow>
                        <CallKey icon="volume-high-outline" label={t('call_speaker')} on={!!s?.speaker} disabled={s?.speaker == null} onPress={() => act('speaker', !s!.speaker)} />
                        {hang}
                        <CallKey icon="chatbubble-outline" label={t('message')} disabled={!conv} onPress={() => setSheet('message')} />
                      </KeyRow>
                    </View>
                  </>
                ) : <KeyRow>{hang}</KeyRow>}
              </View>
            </View>
          )}
        </View>
      )}

      {product && (
        <Sheet visible={sheet === 'product'} onClose={() => setSheet(null)} title={t('call_product')}
          footer={<PrimaryButton title={t('call_send_product')} icon="send" onPress={() => send({ kind: 'product', product_id: product.id, body: product.title })} />}>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <Image source={publicUrl('product-media', product.image) ?? require('../../assets/icon.png')} style={{ width: 104, height: 104, borderRadius: R.md, backgroundColor: C.paper }} contentFit="cover" />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: fs(17), lineHeight: lh(22), fontWeight: '700', color: C.ink }} numberOfLines={3}>{product.title}</Text>
              <Text style={{ fontSize: fs(18), fontWeight: '800', color: C.brand }}>{range(product.price_min, product.price_max, product.currency)}</Text>
              <Text style={{ fontSize: fs(14), color: C.muted }}>{t('moq', product.moq, unitLabel(product.unit, lang, product.moq))}</Text>
            </View>
          </View>
        </Sheet>
      )}
      <Sheet visible={sheet === 'peer'} onClose={() => setSheet(null)} title={t(buyer ? 'call_store' : 'client')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={buyer ? store?.name : who} uri={buyer ? publicUrl('store-assets', store?.logo_path) ?? undefined : undefined} square={buyer} size={64} verified={buyer && !!store?.verified} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: fs(19), fontWeight: '800', color: C.ink }}>{buyer ? store?.name : who}</Text>
            <Text style={{ fontSize: fs(15), color: C.muted }}>{buyer ? [store?.city, countryName(store?.country_code)].filter(Boolean).join(', ') : countryName(info?.buyer?.country_code)}</Text>
          </View>
        </View>
        {buyer && store?.verified && <Fact icon="shield-checkmark" color={C.blue} text={t('verified')} />}
        {buyer && Number(store?.rating_count) > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Stars value={Number(store.rating)} size={18} />
            <Text style={{ fontSize: fs(16), color: C.text }}>{Number(store.rating).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} ({store.rating_count})</Text>
          </View>
        )}
        {buyer && responseLabel(store?.response_minutes) && <Fact icon="chatbubbles-outline" text={t('replies_in', responseLabel(store.response_minutes)!)} />}
        {!buyer && <Fact icon="receipt-outline" text={t(info?.ordered ? 'call_ordered' : 'call_never_ordered')} />}
      </Sheet>
      <MessageSheet visible={sheet === 'message'} seller={!!info && !buyer} onClose={() => setSheet(null)} onSend={(body) => send({ kind: 'text', body })} />
    </View>
  );
}

const Fact = ({ icon, text, color = C.text }: { icon: any; text: string; color?: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <Ionicons name={icon} size={20} color={color} />
    <Text style={{ flex: 1, fontSize: fs(16), color: C.text }}>{text}</Text>
  </View>
);

// Écrire dans la conversation sans quitter l'appel : phrases prêtes ou texte libre
function MessageSheet({ visible, seller, onClose, onSend }: { visible: boolean; seller: boolean; onClose: () => void; onSend: (body: string) => Promise<boolean> }) {
  const { t } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async (body: string) => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const ok = await onSend(body.trim());
    if (ok) setText('');
    setFailed(!ok);
    setBusy(false);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('message')}>
      {['call_quick_1', ...(seller ? ['call_quick_s2', 'call_quick_s3'] : ['call_quick_2', 'call_quick_3'])].map((k) => (
        <Pressable key={k} onPress={() => go(t(k))} disabled={busy} accessibilityRole="button" style={{ backgroundColor: C.paper, borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 13 }}>
          <Text style={{ fontSize: fs(16), color: C.ink }}>{t(k)}</Text>
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <TextInput value={text} onChangeText={setText} placeholder={t('call_msg_ph')} placeholderTextColor={C.faint} multiline
          style={{ flex: 1, minHeight: 46, maxHeight: 110, borderWidth: 1, borderColor: C.line, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 11, fontSize: fs(16), color: C.ink }} />
        <Pressable onPress={() => go(text)} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel={t('send')}
          style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brand, opacity: busy || !text.trim() ? 0.4 : 1 }}>
          <Ionicons name="send" size={20} color={C.white} />
        </Pressable>
      </View>
      {failed && <Text style={{ color: C.danger, fontSize: fs(15) }}>{t('error')}</Text>}
    </Sheet>
  );
}
