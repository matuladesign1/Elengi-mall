// Appel vocal ou vidéo : l'application obtient des identifiants LiveKit auprès du serveur,
// puis ouvre l'écran d'appel sécurisé d'Elengi Mall en les y injectant (ils ne passent jamais par l'adresse).
// Appel sortant : tonalité de retour jusqu'à la réponse, fin automatique après 45 s sans réponse.
// Appel entrant : sonnerie et vibration, nom de l'appelant, fermeture si l'appelant raccroche.
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Vibration, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase, WEB_URL } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Avatar, toast } from '@/components';
import { C, fs } from '@/theme';
import { Text } from '@/text';

const RING_TIMEOUT = 45_000;
const FINISHED = ['ended', 'missed', 'declined', 'failed'];

export default function Call() {
  const { id, kind = 'voice', incoming, name: nameParam } = useLocalSearchParams<{ id: string; kind?: string; incoming?: string; name?: string }>();
  const { t, lang } = useApp();
  const [creds, setCreds] = useState<{ url: string; token: string; call_id: string; kind: string } | null>(null);
  const [state, setState] = useState<'ask' | 'loading' | 'error' | 'unavailable' | 'mic'>(incoming ? 'ask' : 'loading');
  const [name, setName] = useState(nameParam ?? '');
  const [answered, setAnswered] = useState(false);
  const sound = useRef<AudioPlayer | null>(null);
  const callId = useRef<string | null>(incoming ? id : null);
  const closed = useRef(false);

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
  function close(message?: string) {
    if (closed.current) return;
    closed.current = true;
    stopSound();
    if (message) toast(message);
    if (router.canGoBack()) router.back(); else router.replace('/');
  }

  // Nom du correspondant (appel entrant) et appel déjà terminé
  useEffect(() => {
    if (!incoming) return;
    (async () => {
      const { data: call } = await supabase.from('calls').select('status, conversation_id').eq('id', id).maybeSingle();
      if (!call || FINISHED.includes(call.status)) { close(t('call_missed')); return; }
      if (!nameParam) {
        const { data: info } = await supabase.rpc('conversation_info', { p_conv: call.conversation_id });
        if (info) setName(info.role === 'buyer' ? (info.store?.contact_name || info.store?.name || '') : (info.buyer?.name || t('client')));
      }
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
        const s = p.new.status;
        if (s === 'active') { setAnswered(true); stopSound(); }
        if (s === 'declined') close(incoming ? undefined : t('call_declined_by'));
        else if (s === 'missed') close(incoming ? t('call_missed') : t('call_no_answer'));
        else if (s === 'ended' || s === 'failed') close(t('call_finished'));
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

  async function start(body: object) {
    stopSound();
    setState('loading');
    const mic = await AudioModule.requestRecordingPermissionsAsync();
    if (kind === 'video') await ImagePicker.requestCameraPermissionsAsync();
    if (!mic.granted) { setState('mic'); return; }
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
  const end = async () => {
    const cid = creds?.call_id ?? callId.current;
    if (cid) await callFunction('call-token', { call_id: cid, action: 'end' });
    close();
  };
  const decline = async () => {
    await callFunction('call-token', { call_id: id, action: 'decline' });
    close();
  };

  if (creds) {
    const inject = `window.ELENGI_CALL=${JSON.stringify({ ...creds, lang })};true;`;
    return (
      <View style={{ flex: 1, backgroundColor: '#1A0009' }}>
        <WebView source={{ uri: `${WEB_URL}/appel` }} style={{ flex: 1, backgroundColor: '#1A0009' }}
          injectedJavaScriptBeforeContentLoaded={inject} javaScriptEnabled originWhitelist={['https://*']}
          mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback mediaCapturePermissionGrantType="grant"
          onMessage={(e) => {
            let msg: any = {};
            try { msg = JSON.parse(e.nativeEvent.data || '{}'); } catch { /* message inconnu */ }
            if (msg.type === 'ended' || msg.type === 'error') end();
          }} />
        {!answered && !incoming && (
          <View pointerEvents="none" style={{ position: 'absolute', top: 70, left: 0, right: 0, alignItems: 'center', gap: 6 }}>
            {name ? <Text style={{ color: C.white, fontSize: fs(22), fontWeight: '800' }}>{name}</Text> : null}
            <Text style={{ color: '#FFD6E0', fontSize: fs(15) }}>{t('call_ringing')}</Text>
          </View>
        )}
      </View>
    );
  }

  const title = incoming
    ? (name ? t(kind === 'video' ? 'call_video_from' : 'call_voice_from', name) : t('incoming_call'))
    : (name || t(kind === 'video' ? 'call_video' : 'call_voice'));
  return (
    <View style={{ flex: 1, backgroundColor: C.deep, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 28, paddingTop: 110, paddingBottom: 70 }}>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <Avatar name={name || 'E'} size={96} />
        <Text style={{ color: C.white, fontSize: fs(23), fontWeight: '800', textAlign: 'center' }}>{title}</Text>
        <Text style={{ color: '#FFD6E0', fontSize: fs(15), textAlign: 'center' }}>
          {state === 'ask' ? t(kind === 'video' ? 'call_video' : 'call_voice')
            : state === 'loading' ? t('call_calling')
            : state === 'unavailable' ? t('call_unavailable')
            : state === 'mic' ? t('call_mic_needed') : t('error')}
        </Text>
        {state === 'loading' && <ActivityIndicator color={C.white} size="large" />}
      </View>
      {state === 'ask' ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch' }}>
          <RoundButton color="#D32F2F" icon="call" rotate label={t('decline')} onPress={decline} />
          <RoundButton color="#1E9E5A" icon={kind === 'video' ? 'videocam' : 'call'} label={t('accept')} onPress={() => start({ call_id: id })} />
        </View>
      ) : (
        <RoundButton color="#D32F2F" icon="call" rotate label={state === 'loading' ? t('cancel') : t('close')} onPress={end} />
      )}
    </View>
  );
}

function RoundButton({ color, icon, label, onPress, rotate }: { color: string; icon: any; label: string; onPress: () => void; rotate?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => ({ width: 72, height: 72, borderRadius: 36, backgroundColor: color, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
        <Ionicons name={icon} size={32} color="#fff" style={rotate ? { transform: [{ rotate: '135deg' }] } : undefined} />
      </Pressable>
      <Text style={{ color: C.white, fontSize: fs(14), fontWeight: '600' }}>{label}</Text>
    </View>
  );
}
