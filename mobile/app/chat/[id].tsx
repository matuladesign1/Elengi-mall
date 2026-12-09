import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { signedUrl, uid, uploadFile } from '@/lib/media';
import { useApp } from '@/lib/app';
import { LANGS } from '@/lib/i18n';
import { Loading, s } from '@/ui';
import { C } from '@/theme';

function Voice({ path, mine }: { path: string; mine: boolean }) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => { signedUrl('chat-media', path).then(setUrl); }, [path]);
  const player = useAudioPlayer(url ? { uri: url } : null);
  const st = useAudioPlayerStatus(player);
  const color = mine ? C.white : C.deep;
  return (
    <Pressable onPress={() => { if (st.playing) player.pause(); else { if (st.didJustFinish || st.currentTime >= st.duration) player.seekTo(0); player.play(); } }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 150 }} accessibilityLabel="lecture">
      <Ionicons name={st.playing ? 'pause-circle' : 'play-circle'} size={32} color={color} />
      <Text style={{ color }}>{Math.round(st.currentTime)} / {Math.round(st.duration || 0)} s</Text>
    </Pressable>
  );
}

function Photo({ path }: { path: string }) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => { signedUrl('chat-media', path).then(setUrl); }, [path]);
  return <Image source={url} style={{ width: 200, height: 200, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, userId } = useApp();
  const [conv, setConv] = useState<any>(null);
  const [title, setTitle] = useState('');
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [text, setText] = useState('');
  const [auto, setAuto] = useState(false);
  const [showOriginal, setShowOriginal] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder);
  const [recording, setRecording] = useState(false);
  const autoRef = useRef(auto); autoRef.current = auto;

  const translateMsg = async (m: any) => {
    if (!m.body && !m.translations?.transcript) return;
    const { error } = await callFunction('ai', { action: 'translate', message_id: m.id, target: lang });
    if (error) Alert.alert('Elengi Mall', error === 'not_configured' ? t('service_soon') : t('error'));
  };

  useEffect(() => {
    (async () => {
      const { data: c } = await supabase.from('conversations').select('*, stores(id, name, owner_id, calls_enabled)').eq('id', id).single();
      setConv(c);
      if (c && c.buyer_id === userId) setTitle(c.stores?.name);
      else if (c) {
        const { data: p } = await supabase.from('profiles').select('full_name').eq('id', c.buyer_id).maybeSingle();
        setTitle(p?.full_name || c.stores?.name);
      }
      const { data } = await supabase.from('messages').select('*').eq('conversation_id', id).order('created_at', { ascending: false }).limit(150);
      setMsgs(data ?? []);
      supabase.rpc('mark_conversation_read', { p_conv: id }).then(() => undefined);
    })();
    const ch = supabase.channel(`chat-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (p: any) => {
        setMsgs((m) => [p.new, ...(m ?? []).filter((x) => x.id !== p.new.id)]);
        if (p.new.sender_id !== userId) {
          supabase.rpc('mark_conversation_read', { p_conv: id }).then(() => undefined);
          if (autoRef.current && p.new.lang && p.new.lang !== lang && p.new.body) translateMsg(p.new);
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (p: any) => {
        setMsgs((m) => (m ?? []).map((x) => (x.id === p.new.id ? p.new : x)));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, userId]);

  async function insert(row: object) {
    const { data, error } = await supabase.from('messages').insert({ conversation_id: id, sender_id: userId, lang, ...row }).select().single();
    if (error) { Alert.alert('Elengi Mall', error.message); return; }
    setMsgs((m) => [data, ...(m ?? []).filter((x) => x.id !== data.id)]);
  }
  async function sendText() {
    const body = text.trim(); if (!body) return;
    setSending(true); setText('');
    await insert({ kind: 'text', body });
    setSending(false);
  }
  async function sendPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    const a = res.assets?.[0]; if (res.canceled || !a) return;
    setSending(true);
    try {
      const path = await uploadFile('chat-media', `${id}/${uid()}.jpg`, a.uri, a.mimeType ?? 'image/jpeg');
      await insert({ kind: 'image', media_path: path, media_mime: a.mimeType ?? 'image/jpeg' });
    } catch (e: any) { Alert.alert('Elengi Mall', e.message); }
    setSending(false);
  }
  async function toggleRecord() {
    if (!recording) {
      const perm = await AudioModule.requestRecordingPermissionsAsync(); if (!perm.granted) return;
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync(); recorder.record(); setRecording(true);
      return;
    }
    const seconds = (rec.durationMillis ?? 0) / 1000;
    await recorder.stop(); setRecording(false);
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (!recorder.uri || seconds < 1) return;
    setSending(true);
    try {
      const path = await uploadFile('chat-media', `${id}/${uid()}.m4a`, recorder.uri, 'audio/m4a');
      await insert({ kind: 'voice', media_path: path, media_mime: 'audio/m4a', media_duration: Math.round(seconds * 10) / 10 });
    } catch (e: any) { Alert.alert('Elengi Mall', e.message); }
    setSending(false);
  }
  function actions(m: any) {
    if (m.sender_id === userId || !conv) return;
    const other = conv.buyer_id === userId ? conv.stores?.owner_id : conv.buyer_id;
    Alert.alert('Elengi Mall', undefined, [
      { text: t('report'), onPress: async () => { await supabase.from('message_reports').insert({ message_id: m.id, reporter_id: userId, reason: 'signalé depuis l’application' }); Alert.alert('Elengi Mall', t('reported')); } },
      { text: t('block'), style: 'destructive', onPress: async () => { await supabase.from('user_blocks').insert({ blocker_id: userId, blocked_id: other }); Alert.alert('Elengi Mall', t('blocked')); } },
      { text: t('cancel'), style: 'cancel' },
    ]);
  }
  async function transcribe(m: any) {
    const { error } = await callFunction('ai', { action: 'transcribe', message_id: m.id });
    if (error) Alert.alert('Elengi Mall', error === 'not_configured' ? t('service_soon') : t('error'));
  }

  const langName = (c?: string) => LANGS.find((l) => l.code === c)?.label ?? '';
  function Bubble({ m }: { m: any }) {
    const mine = m.sender_id === userId;
    const fg = mine ? C.white : C.text;
    if (m.kind === 'system') {
      const [code, ...rest] = String(m.body ?? '').split('\n');
      return <Text style={{ alignSelf: 'center', color: C.muted, fontSize: 13, marginVertical: 6, textAlign: 'center' }}>{t(`ev_${code}`)}{rest.length ? ` — « ${rest.join(' ')} »` : ''}</Text>;
    }
    const tr = m.translations?.[lang];
    const source = m.body || m.translations?.transcript;
    const canTranslate = source && m.lang !== lang && !tr;
    return (
      <Pressable onLongPress={() => actions(m)} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', marginVertical: 4 }}>
        <View style={{ backgroundColor: mine ? C.brand : C.white, borderRadius: 14, padding: 10, gap: 6, borderWidth: mine ? 0 : 1, borderColor: C.line }}>
          {m.kind === 'text' && <Text style={{ color: fg, fontSize: 15.5, lineHeight: 21 }}>{tr && !showOriginal[m.id] ? tr : m.body}</Text>}
          {m.kind === 'voice' && <><Voice path={m.media_path} mine={mine} />{m.translations?.transcript ? <Text style={{ color: fg }}>{tr && !showOriginal[m.id] ? tr : m.translations.transcript}</Text> : null}</>}
          {m.kind === 'image' && <Photo path={m.media_path} />}
          {m.kind === 'call' && <Text style={{ color: fg }}>📞 {t(m.body === 'video' ? 'call_video' : 'call_voice')}</Text>}
          {m.kind === 'rfq' && <><Text style={{ color: fg, fontWeight: '700' }}>📝 {t('rfq')}</Text>{m.body ? <Text style={{ color: fg }}>{tr && !showOriginal[m.id] ? tr : m.body}</Text> : null}</>}
          {m.kind === 'quote' && (
            <Pressable onPress={() => router.push(`/quote/${m.quote_id}`)} style={{ gap: 4 }}>
              <Text style={{ color: fg, fontWeight: '800' }}>🧾 {t('quote')} {m.body}</Text>
              <Text style={{ color: mine ? C.white : C.deep, fontWeight: '700' }}>{t('view_quote')} ›</Text>
            </Pressable>
          )}
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
            {m.kind === 'voice' && !m.translations?.transcript && <Pressable onPress={() => transcribe(m)}><Text style={{ color: mine ? C.white : C.deep, fontSize: 12.5, fontWeight: '700' }}>{t('transcribe')}</Text></Pressable>}
            {canTranslate && <Pressable onPress={() => translateMsg(m)}><Text style={{ color: mine ? C.white : C.deep, fontSize: 12.5, fontWeight: '700' }}>{t('translate')}</Text></Pressable>}
            {tr && <Pressable onPress={() => setShowOriginal((o) => ({ ...o, [m.id]: !o[m.id] }))}><Text style={{ color: mine ? '#FFE3EA' : C.muted, fontSize: 12 }}>{showOriginal[m.id] ? t('translate') : `${t('translated')} · ${langName(m.lang)} · ${t('original')}`}</Text></Pressable>}
            <Text style={{ color: mine ? '#FFE3EA' : C.muted, fontSize: 11 }}>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </View>
        </View>
        {mine && m.risk_flag && <Text style={{ fontSize: 11.5, color: C.muted, marginTop: 2, textAlign: 'right' }}>{t('masked')}</Text>}
      </Pressable>
    );
  }

  if (!msgs) return <Loading />;
  const callsOn = conv?.stores?.calls_enabled !== false;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title, headerRight: () => callsOn ? (
        <View style={{ flexDirection: 'row', gap: 18 }}>
          <Pressable onPress={() => router.push(`/call/${id}?kind=voice`)} accessibilityLabel={t('call_voice')} hitSlop={8}><Ionicons name="call-outline" size={22} color="#fff" /></Pressable>
          <Pressable onPress={() => router.push(`/call/${id}?kind=video`)} accessibilityLabel={t('call_video')} hitSlop={8}><Ionicons name="videocam-outline" size={24} color="#fff" /></Pressable>
        </View>) : null }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 6, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <Text style={{ color: C.text, fontWeight: '600' }}>{t('auto_translate')} · {langName(lang)}</Text>
        <Switch value={auto} onValueChange={setAuto} trackColor={{ true: C.rose }} thumbColor={auto ? C.brand : undefined} />
      </View>
      <FlatList inverted data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 12 }} renderItem={({ item }) => <Bubble m={item} />}
        ListFooterComponent={<Text style={{ color: C.muted, fontSize: 12.5, textAlign: 'center', padding: 12 }}>{t('safety')}</Text>} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, paddingBottom: 24, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
        <Pressable onPress={sendPhoto} accessibilityLabel={t('photo')} style={{ padding: 6 }}><Ionicons name="image-outline" size={26} color={C.deep} /></Pressable>
        {recording ? (
          <Text style={{ flex: 1, color: C.brand, fontWeight: '700', paddingVertical: 12 }}>● {Math.round((rec.durationMillis ?? 0) / 1000)} s — {t('recording')}</Text>
        ) : (
          <TextInput value={text} onChangeText={setText} placeholder={t('type_message')} placeholderTextColor={C.muted} multiline
            style={{ flex: 1, maxHeight: 120, borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: C.ink }} />
        )}
        {text.trim() && !recording ? (
          <Pressable onPress={sendText} disabled={sending} accessibilityLabel="envoyer" style={{ backgroundColor: C.brand, borderRadius: 22, padding: 10 }}><Ionicons name="send" size={20} color="#fff" /></Pressable>
        ) : (
          <Pressable onPress={toggleRecord} disabled={sending} accessibilityLabel={t('voice')} style={{ backgroundColor: recording ? C.deep : C.brand, borderRadius: 22, padding: 10 }}>
            <Ionicons name={recording ? 'stop' : 'mic'} size={20} color="#fff" />
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
