// Discussion : interlocuteur (heure locale, réactivité), carte de sécurité et produit, messages avec traduction
// sous l'original (« Traduction Elengi »), réponses de l'assistant IA de la boutique signalées comme telles,
// suggestions rapides, traduction en direct avant l'envoi, photos, vocaux, devis et appels.
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { useVoiceRecorder } from '@/lib/voice';
import { publicUrl, uid, uploadFile } from '@/lib/media';
import { useApp } from '@/lib/app';
import { useDebounced } from '@/lib/hooks';
import { Avatar, ListSkeleton, TypingDots, tap, toast } from '@/components';
import { ActionSheet, Sheet } from '@/shop';
import { Photo, ProductBubble, Voice, WelcomeCard, localTime, responseLabel } from '@/chat-parts';
import { PayLinkCard } from '@/paylink';
import { C, R, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';

const LANG_NAMES: Record<string, string> = { fr: 'Français', en: 'English', ln: 'Lingála', sw: 'Kiswahili', zh: '中文', ar: 'العربية', pt: 'Português', es: 'Español', tr: 'Türkçe', hi: 'हिन्दी' };

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, userId, ai, dataSaver, refreshCounts } = useApp();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<any>(null);
  const [conv, setConv] = useState<any>(null);
  const [calls, setCalls] = useState<Record<string, any>>({});
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [products, setProducts] = useState<Record<string, any>>({});
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [auto, setAuto] = useState(true);
  const [showOriginal, setShowOriginal] = useState<Record<string, boolean>>({});
  const [live, setLive] = useState(false);
  const [target, setTarget] = useState('en');
  const [preview, setPreview] = useState<{ src: string; text: string } | null>(null);
  const [aiTyping, setAiTyping] = useState(false);
  const [plus, setPlus] = useState(false);
  const [menu, setMenu] = useState<any>(null);
  const [more, setMore] = useState(false);
  const [langSheet, setLangSheet] = useState(false);
  const voice = useVoiceRecorder();
  const recording = voice.recording;
  const translating = useRef(new Set<string>());
  const assistTimer = useRef<any>(null);
  const draft = useDebounced(text, 700);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [i, c, m] = await Promise.all([
        supabase.rpc('conversation_info', { p_conv: id }),
        supabase.from('conversations').select('id, buyer_id, store_id, buyer_unread, store_unread, product_id').eq('id', id).maybeSingle(),
        supabase.from('messages').select('*').eq('conversation_id', id).order('created_at', { ascending: false }).limit(200),
      ]);
      if (!alive) return;
      if (i.error || !i.data) { setMsgs([]); toast(t('error'), 'error'); return; }
      setInfo(i.data); setConv(c.data); setMsgs(m.data ?? []);
      const other = i.data.role === 'buyer' ? i.data.store?.lang : i.data.buyer?.lang;
      setTarget(other && other !== lang ? other : lang === 'en' ? 'fr' : 'en');
      supabase.rpc('mark_conversation_read', { p_conv: id }).then(() => refreshCounts());
    })();
    const ch = supabase.channel(`chat-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (p: any) => {
        setMsgs((m) => [p.new, ...(m ?? []).filter((x) => x.id !== p.new.id)]);
        if (p.new.sender_id !== userId) { setAiTyping(false); supabase.rpc('mark_conversation_read', { p_conv: id }).then(() => refreshCounts()); }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (p: any) => {
        setMsgs((m) => (m ?? []).map((x) => (x.id === p.new.id ? p.new : x)));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${id}` }, (p: any) => setConv(p.new))
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); clearTimeout(assistTimer.current); };
  }, [id, userId]);

  // État des appels affichés dans la conversation (manqué, refusé, durée)
  useEffect(() => {
    const ids = (msgs ?? []).filter((m) => m.kind === 'call' && m.call_id && (!calls[m.call_id] || ['ringing', 'active'].includes(calls[m.call_id].status))).map((m) => m.call_id);
    if (!ids.length) return;
    supabase.from('calls').select('id, kind, status, caller_id, duration_seconds, started_at').in('id', ids)
      .then(({ data }) => { if (data?.length) setCalls((c) => ({ ...c, ...Object.fromEntries(data.map((x: any) => [x.id, x])) })); });
  }, [msgs]);
  useEffect(() => {
    const ch = supabase.channel(`chat-calls-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `conversation_id=eq.${id}` },
        (p: any) => setCalls((c) => ({ ...c, [p.new.id]: p.new })))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  // Traduction automatique des messages reçus dans une autre langue (mise en cache par la base)
  useEffect(() => {
    if (!auto || !msgs || ai?.translate === false) return;
    msgs.slice(0, 20).forEach((m) => {
      const src = m.body || m.translations?.transcript;
      if (!src || m.sender_id === userId || m.kind === 'system' || !m.lang || m.lang === lang || m.translations?.[lang] || translating.current.has(m.id)) return;
      translating.current.add(m.id);
      callFunction('ai', { action: 'translate', message_id: m.id, target: lang });
    });
  }, [msgs, auto, lang, ai]);

  // Produits envoyés dans la discussion
  useEffect(() => {
    const need = [...new Set((msgs ?? []).filter((m) => m.kind === 'product' && m.product_id && !(m.product_id in products)).map((m) => m.product_id as string))];
    if (!need.length) return;
    supabase.from('products').select('id, title, price_min, price_max, currency, moq, unit, product_media(path, sort, kind)').in('id', need)
      .then(({ data }) => setProducts((p) => ({ ...p, ...Object.fromEntries(need.map((x) => [x, (data ?? []).find((d: any) => d.id === x) ?? null])) })));
  }, [msgs]);

  // Traduction en direct du brouillon
  useEffect(() => {
    if (!live || !draft.trim() || target === lang) { setPreview(null); return; }
    let alive = true;
    // Attendre une courte pause dans la saisie : une seule traduction par phrase, pas une par lettre
    const timer = setTimeout(() => {
      callFunction<{ text: string }>('ai', { action: 'translate_text', text: draft.trim(), source: lang, target }).then(({ data, error }) => {
        if (!alive) return;
        if (error) { setPreview(null); if (error === 'not_configured') { setLive(false); toast(t('translation_unavailable'), 'info'); } return; }
        setPreview({ src: draft.trim(), text: data?.text ?? '' });
      });
    }, 700);
    return () => { alive = false; clearTimeout(timer); };
  }, [draft, live, target]);

  const buyer = info?.role === 'buyer';
  const store = info?.store ?? {};
  const product = info?.product;

  function askAssistant() {
    if (!buyer || !store.ai_assistant || ai?.assistant === false) return;
    clearTimeout(assistTimer.current);
    assistTimer.current = setTimeout(async () => {
      setAiTyping(true);
      const { data, error } = await callFunction<any>('ai', { action: 'assistant', conversation_id: id });
      if (error || !data?.message_id) setAiTyping(false);
      else setTimeout(() => setAiTyping(false), 6000);
    }, 1800);
  }
  async function insert(row: object) {
    const { data, error } = await supabase.from('messages').insert({ conversation_id: id, sender_id: userId, lang, ...row }).select().single();
    if (error) { Alert.alert('Elengi Mall', error.message); return false; }
    setMsgs((m) => [data, ...(m ?? []).filter((x) => x.id !== data.id)]);
    return true;
  }
  async function sendText(raw?: string) {
    const body = (raw ?? text).trim();
    if (!body || sending) return;
    const translated = !raw && live && preview && preview.src === body && preview.text ? preview.text : null;
    tap();
    setSending(true);
    if (!raw) setText('');
    setPreview(null);
    const ok = await insert({ kind: 'text', body: translated ?? body, lang: translated ? target : lang });
    setSending(false);
    if (ok) askAssistant();
  }
  async function sendImage(fromCamera: boolean) {
    setPlus(false);
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = fromCamera ? await ImagePicker.launchCameraAsync({ quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    const a = res.assets?.[0];
    if (res.canceled || !a) return;
    setSending(true);
    try {
      const path = await uploadFile('chat-media', `${id}/${uid()}.jpg`, a.uri, a.mimeType ?? 'image/jpeg');
      await insert({ kind: 'image', media_path: path, media_mime: a.mimeType ?? 'image/jpeg' });
    } catch (e: any) { Alert.alert('Elengi Mall', e.message); }
    setSending(false);
  }
  async function sendProduct() {
    setPlus(false);
    if (!product) return;
    if (await insert({ kind: 'product', product_id: product.id, body: product.title })) askAssistant();
  }
  async function toggleRecord() {
    if (!recording) {
      if (await voice.start().catch(() => false)) tap();
      return;
    }
    const clip = await voice.stop();
    if (!clip || clip.seconds < 1) return;
    setSending(true);
    try {
      const path = await uploadFile('chat-media', `${id}/${uid()}.wav`, clip.uri, 'audio/wav');
      if (await insert({ kind: 'voice', media_path: path, media_mime: 'audio/wav', media_duration: Math.round(clip.seconds * 10) / 10 })) askAssistant();
    } catch (e: any) { Alert.alert('Elengi Mall', e.message); }
    setSending(false);
  }
  async function transcribe(m: any) {
    const { error } = await callFunction('ai', { action: 'transcribe', message_id: m.id });
    if (error) toast(error === 'not_configured' ? t('voice_unavailable') : error === 'audio_format_unsupported' ? t('voice_old_format') : t('error'), 'error');
  }
  async function translateOne(m: any) {
    const { error } = await callFunction('ai', { action: 'translate', message_id: m.id, target: lang });
    if (error) toast(error === 'not_configured' ? t('translation_unavailable') : t('error'), 'error');
  }
  const quote = () => { setPlus(false); router.push(product ? `/rfq/${product.id}` : `/rfq/boutique?store=${store.id}`); };
  const call = (kind: 'voice' | 'video') => {
    setPlus(false); setMore(false);
    const who = info ? (info.role === 'buyer' ? (info.store?.contact_name || info.store?.name || '') : (info.buyer?.name || '')) : '';
    router.push(`/call/${id}?kind=${kind}&name=${encodeURIComponent(who)}`);
  };
  async function archive() {
    const col = buyer ? 'buyer_archived' : 'store_archived';
    await supabase.from('conversations').update({ [col]: true }).eq('id', id);
    toast(t('archived_done')); router.back();
  }
  async function block() {
    const other = buyer ? store.owner_id : info?.buyer?.id;
    if (!other) return;
    const { error } = await supabase.from('user_blocks').insert({ blocker_id: userId, blocked_id: other });
    if (error && error.code !== '23505') return toast(error.message, 'error');
    toast(t('blocked'));
  }
  async function report(m: any) {
    await supabase.from('message_reports').insert({ message_id: m.id, reporter_id: userId, reason: 'signalé depuis l’application' });
    toast(t('reported'));
  }

  if (!msgs || !info) {
    return <View style={{ flex: 1, paddingTop: insets.top + 60, backgroundColor: C.paper }}><ListSkeleton n={4} /></View>;
  }

  const title = buyer ? (store.contact_name || store.name) : (info.buyer?.name || t('client'));
  const sub = buyer ? (store.contact_name ? store.name : t(`st_${store.seller_type}`)) : (info.buyer?.country_code ?? '');
  const time = buyer ? localTime(store.timezone, store.country_code, lang) : localTime(null, info.buyer?.country_code, lang);
  const resp = buyer ? responseLabel(store.response_minutes) : null;
  const lastMine = msgs.find((m) => m.sender_id === userId);
  const readByOther = buyer ? conv?.store_unread === 0 : conv?.buyer_unread === 0;
  const callsOn = store.calls_enabled !== false;
  const chips = buyer ? ['qc_price', 'qc_lead', 'qc_sample', 'qc_custom', 'qc_shipping'] : ['qc_thanks', 'qc_quote_soon', 'qc_details'];

  function CallLine({ c, kindName, mine, fg }: { c?: any; kindName?: string; mine: boolean; fg: string }) {
    const video = (c?.kind ?? kindName) === 'video';
    const missed = c && ['missed', 'declined'].includes(c.status);
    // Appel qui sonne pour moi : un bouton « Répondre » ouvre l'écran d'appel (utile sans notification)
    const ringingForMe = c && c.status === 'ringing' && c.caller_id !== userId && (!c.started_at || Date.now() - Date.parse(c.started_at) < 60_000);
    const secs = c?.duration_seconds ?? 0;
    const label = !c ? t(video ? 'call_video' : 'call_voice')
      : c.status === 'missed' ? t(mine ? 'call_no_answer' : 'call_missed')
      : c.status === 'declined' ? t('call_declined_by')
      : ringingForMe ? t('call_incoming_now')
      : c.status === 'ended' && secs > 0 ? `${t(video ? 'call_video' : 'call_voice')} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
      : t(video ? 'call_video' : 'call_voice');
    return (
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name={video ? 'videocam' : missed ? 'call-outline' : 'call'} size={18} color={missed && !mine ? C.danger : fg} />
          <Text style={{ color: missed && !mine ? C.danger : fg, fontWeight: '700' }}>{label}</Text>
        </View>
        {ringingForMe && (
          <Pressable onPress={() => router.push(`/call/${c.id}?incoming=1&kind=${c.kind}`)} hitSlop={6} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#1E9E5A', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
            <Ionicons name={video ? 'videocam' : 'call'} size={16} color={C.white} />
            <Text style={{ color: C.white, fontWeight: '800' }}>{t('call_answer')}</Text>
          </Pressable>
        )}
        {callsOn && c && !['ringing', 'active'].includes(c.status) && (
          <Pressable onPress={() => call(video ? 'video' : 'voice')} hitSlop={6}>
            <Text style={{ color: mine ? C.white : C.deep, fontWeight: '700' }}>{t('call_callback')} ›</Text>
          </Pressable>
        )}
      </View>
    );
  }
  function Bubble({ m }: { m: any }) {
    const mine = m.sender_id === userId;
    if (m.kind === 'system') {
      const [code, ...rest] = String(m.body ?? '').split('\n');
      return <Text style={{ alignSelf: 'center', color: C.muted, fontSize: fs(12.5), marginVertical: 8, textAlign: 'center', backgroundColor: '#ECE7EA', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' }}>{t(`ev_${code}`)}{rest.length ? ` — « ${rest.join(' ')} »` : ''}</Text>;
    }
    const fg = mine ? C.white : C.text;
    const source = m.body || m.translations?.transcript;
    const tr = m.translations?.[lang];
    const foreign = !!source && !!m.lang && m.lang !== lang && ['text', 'voice', 'rfq'].includes(m.kind);
    const showTr = foreign && tr && !showOriginal[m.id];
    const bg = mine ? C.brand : C.white;
    return (
      <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', marginVertical: 3 }}>
        {m.ai_generated && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 }}>
            <Ionicons name="sparkles" size={13} color={C.ai} />
            <Text style={{ fontSize: fs(12), fontWeight: '800', color: C.ai }}>{t('ai_assistant')}</Text>
            <Text style={{ fontSize: fs(12), color: C.muted }}>· {t('auto_reply')}</Text>
          </View>
        )}
        <Pressable onLongPress={() => setMenu(m)} delayLongPress={300}
          style={{ backgroundColor: bg, borderRadius: 16, borderTopRightRadius: mine ? 4 : 16, borderTopLeftRadius: mine ? 16 : 4, padding: 10, gap: 6, borderWidth: m.ai_generated ? 1 : 0, borderColor: '#DCCFF7' }}>
          {m.kind === 'text' && <Text style={{ color: fg, fontSize: fs(15.5), lineHeight: lh(21) }}>{m.body}</Text>}
          {m.kind === 'voice' && <><Voice path={m.media_path} mine={mine} duration={m.media_duration} />{m.translations?.transcript ? <Text style={{ color: fg, fontSize: fs(14.5) }}>{m.translations.transcript}</Text> : null}</>}
          {m.kind === 'image' && <Photo path={m.media_path} lazy={dataSaver} label={t('tap_to_load')} />}
          {m.kind === 'product' && <ProductBubble p={products[m.product_id]} mine={mine} />}
          {m.kind === 'payment_link' && m.payment_link_id && <PayLinkCard linkId={m.payment_link_id} />}
          {m.kind === 'call' && <CallLine c={calls[m.call_id]} kindName={m.body} mine={mine} fg={fg} />}
          {m.kind === 'rfq' && (
            <View style={{ gap: 4 }}>
              <Text style={{ color: fg, fontWeight: '800' }}>📝 {t('rfq')}</Text>
              {m.body ? <Text style={{ color: fg }}>{m.body}</Text> : null}
            </View>
          )}
          {m.kind === 'quote' && (
            <Pressable onPress={() => router.push(`/quote/${m.quote_id}`)} style={{ gap: 4 }}>
              <Text style={{ color: fg, fontWeight: '800' }}>🧾 {t('quote')} {m.body}</Text>
              <Text style={{ color: mine ? C.white : C.deep, fontWeight: '700' }}>{t('view_quote')} ›</Text>
            </Pressable>
          )}
          {showTr && (
            <View style={{ borderTopWidth: 1, borderTopColor: mine ? 'rgba(255,255,255,0.3)' : C.line, paddingTop: 6, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="language" size={12} color={mine ? '#FFE3EA' : C.muted} />
                <Text style={{ fontSize: fs(11.5), color: mine ? '#FFE3EA' : C.muted, fontWeight: '700' }}>{t('elengi_translation')}</Text>
              </View>
              <Text style={{ color: mine ? C.white : C.ink, fontSize: fs(15), lineHeight: lh(20) }}>{tr}</Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
            {m.kind === 'voice' && !m.translations?.transcript && <Pressable onPress={() => transcribe(m)}><Text style={{ color: mine ? C.white : C.deep, fontSize: fs(12.5), fontWeight: '700' }}>{t('transcribe')}</Text></Pressable>}
            {foreign && !tr && (!auto || ai?.translate === false) && <Pressable onPress={() => translateOne(m)}><Text style={{ color: mine ? C.white : C.deep, fontSize: fs(12.5), fontWeight: '700' }}>{t('translate')}</Text></Pressable>}
            {foreign && !tr && auto && ai?.translate !== false && <Text style={{ fontSize: fs(11.5), color: mine ? '#FFE3EA' : C.muted }}>{t('translating')}</Text>}
            {foreign && tr && <Pressable onPress={() => setShowOriginal((o) => ({ ...o, [m.id]: !o[m.id] }))}><Text style={{ color: mine ? '#FFE3EA' : C.muted, fontSize: fs(11.5) }}>{showOriginal[m.id] ? t('show_translation') : t('hide_translation')}</Text></Pressable>}
            <Text style={{ color: mine ? '#FFE3EA' : C.muted, fontSize: fs(11) }}>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </View>
        </Pressable>
        {mine && lastMine?.id === m.id && <Text style={{ fontSize: fs(11.5), color: readByOther ? C.blue : C.muted, textAlign: 'right', marginTop: 2 }}>{readByOther ? t('read') : t('sent')}</Text>}
        {mine && m.risk_flag && <Text style={{ fontSize: fs(11.5), color: C.muted, marginTop: 2, textAlign: 'right' }}>{t('masked')}</Text>}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: '#F1EDEF' }}>
      {/* En-tête */}
      <View style={{ backgroundColor: C.white, paddingTop: insets.top + 4, paddingBottom: 8, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))} hitSlop={10} style={{ padding: 4 }} accessibilityLabel={t('back')}>
          <Ionicons name="chevron-back" size={26} color={C.ink} />
        </Pressable>
        <Pressable onPress={() => buyer && router.push(`/store/${store.id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar uri={buyer ? publicUrl('store-assets', store.contact_avatar_path || store.logo_path) : undefined} name={title} size={40} online={buyer && !!store.active_recently} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }} numberOfLines={1}>{title}</Text>
            <Text style={{ color: C.muted, fontSize: fs(12) }} numberOfLines={1}>
              {[sub, time ? t('local_time', time) : null, resp ? t('replies_in', resp) : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Pressable>
        {buyer && <Pressable onPress={() => router.push(`/store/${store.id}`)} hitSlop={8} style={{ padding: 4 }} accessibilityLabel={t('store_btn')}><Ionicons name="storefront-outline" size={23} color={C.ink} /></Pressable>}
        {callsOn && <Pressable onPress={() => call('voice')} hitSlop={8} style={{ padding: 4 }} accessibilityLabel={t('call_voice')}><Ionicons name="call-outline" size={22} color={C.ink} /></Pressable>}
        <Pressable onPress={() => setMore(true)} hitSlop={8} style={{ padding: 4 }} accessibilityLabel={t('more_options')}><Ionicons name="ellipsis-horizontal" size={23} color={C.ink} /></Pressable>
      </View>

      <FlatList inverted data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 12 }} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={aiTyping ? (
          <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.white, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 4, borderWidth: 1, borderColor: '#DCCFF7' }}>
            <Ionicons name="sparkles" size={14} color={C.ai} />
            <TypingDots color={C.ai} />
            <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t('ai_typing')}</Text>
          </View>
        ) : null}
        ListFooterComponent={<WelcomeCard storeName={store.name} product={product} seller={!buyer} onSendProduct={sendProduct} onQuote={quote} />}
        renderItem={({ item }) => <Bubble m={item} />} />

      {/* Suggestions rapides */}
      {!recording && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 10, paddingVertical: 6 }} style={{ flexGrow: 0 }}>
          {buyer && (
            <Pressable onPress={quote} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: R.pill, backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 7 }}>
              <Ionicons name="document-text-outline" size={14} color={C.white} />
              <Text style={{ color: C.white, fontWeight: '700', fontSize: fs(13) }}>{t('request_quote')}</Text>
            </Pressable>
          )}
          {chips.map((k) => (
            <Pressable key={k} onPress={() => sendText(t(k))} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
              <Text style={{ color: C.text, fontSize: fs(13) }}>{t(k)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Traduction en direct */}
      <View style={{ backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 12, paddingTop: 6, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="language-outline" size={18} color={live ? C.brand : C.muted} />
          <Text style={{ flex: 1, color: C.text, fontSize: fs(13) }}>{t('live_translate')}</Text>
          <Pressable onPress={() => setLangSheet(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ fontSize: fs(12.5), fontWeight: '800', color: C.ink }}>{lang.toUpperCase()} → {target.toUpperCase()}</Text>
            <Ionicons name="chevron-down" size={13} color={C.muted} />
          </Pressable>
          <Switch value={live} onValueChange={(v) => { setLive(v); if (!v) setPreview(null); }} trackColor={{ true: C.rose }} thumbColor={live ? C.brand : undefined} style={{ transform: [{ scale: 0.85 }] }} />
        </View>
        {live && text.trim() ? (
          <Text style={{ color: preview ? C.ink : C.muted, fontSize: fs(13.5), paddingBottom: 2 }} numberOfLines={3}>
            {preview && preview.src === text.trim() ? `${LANG_NAMES[target] ?? target} : ${preview.text}` : t('translating')}
          </Text>
        ) : null}
      </View>

      {/* Saisie */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingTop: 6, paddingBottom: insets.bottom + 8, backgroundColor: C.white }}>
        <Pressable onPress={() => setPlus(true)} accessibilityLabel={t('more')} style={{ padding: 6 }}><Ionicons name="add-circle-outline" size={28} color={C.ink} /></Pressable>
        {recording ? (
          <Text style={{ flex: 1, color: C.brand, fontWeight: '700', paddingVertical: 12 }}>● {Math.round(voice.seconds)} s — {t('recording')}</Text>
        ) : (
          <TextInput value={text} onChangeText={setText} placeholder={t('type_message')} placeholderTextColor={C.muted} multiline maxLength={4000}
            style={{ flex: 1, maxHeight: 120, minHeight: 42, borderRadius: 21, backgroundColor: C.paper, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: fs(16), color: C.ink }} />
        )}
        {text.trim() && !recording ? (
          <Pressable onPress={() => sendText()} disabled={sending} accessibilityLabel={t('send')} style={{ backgroundColor: C.brand, borderRadius: 22, padding: 11 }}>
            <Ionicons name="send" size={19} color={C.white} />
          </Pressable>
        ) : (
          <Pressable onPress={toggleRecord} disabled={sending} accessibilityLabel={t('voice')} style={{ backgroundColor: recording ? C.deep : C.brand, borderRadius: 22, padding: 11 }}>
            <Ionicons name={recording ? 'stop' : 'mic'} size={19} color={C.white} />
          </Pressable>
        )}
      </View>

      {/* Feuilles */}
      <Sheet visible={plus} onClose={() => setPlus(false)} title={t('send_more')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {([
            ['images-outline', t('photo'), () => sendImage(false)],
            ['camera-outline', t('camera'), () => sendImage(true)],
            ...(product && buyer ? [['cube-outline', t('send_product'), sendProduct]] : []),
            ...(!buyer && store.id ? [['receipt-outline', t('pl_send_link'), () => { setPlus(false); router.push({ pathname: '/seller/payment-link', params: { conv: id, store: store.id } }); }]] : []),
            ['document-text-outline', t('request_quote'), quote],
            ...(callsOn ? [['call-outline', t('call_voice'), () => call('voice')], ['videocam-outline', t('call_video'), () => call('video')]] : []),
          ] as [string, string, () => void][]).map(([icon, label, fn]) => (
            <Pressable key={label} onPress={fn} style={{ width: '25%', alignItems: 'center', gap: 6, paddingVertical: 10 }}>
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={icon as any} size={25} color={C.ink} />
              </View>
              <Text style={{ fontSize: fs(12), color: C.text, textAlign: 'center' }} numberOfLines={2}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <ActionSheet visible={more} onClose={() => setMore(false)} title={title} actions={[
        ...(buyer ? [{ label: t('store_btn'), icon: 'storefront-outline', onPress: () => router.push(`/store/${store.id}`) }] : []),
        ...(callsOn ? [{ label: t('call_video'), icon: 'videocam-outline', onPress: () => call('video') }] : []),
        { label: auto ? t('auto_translate_off') : t('auto_translate_on'), icon: 'language-outline', onPress: () => setAuto(!auto) },
        { label: t('archive'), icon: 'archive-outline', onPress: archive },
        { label: t('block'), icon: 'ban-outline', danger: true, onPress: block },
      ]} />
      <ActionSheet visible={!!menu} onClose={() => setMenu(null)} title={t('message')} actions={menu ? [
        ...(menu.body ? [{ label: t('copy'), icon: 'copy-outline', onPress: async () => { await Clipboard.setStringAsync(menu.translations?.[lang] && !showOriginal[menu.id] ? `${menu.body}\n${menu.translations[lang]}` : menu.body); toast(t('copied')); } }] : []),
        ...(menu.sender_id !== userId && (menu.body || menu.translations?.transcript) && menu.lang !== lang ? [{ label: t('translate'), icon: 'language-outline', onPress: () => translateOne(menu) }] : []),
        ...(menu.sender_id !== userId ? [{ label: t('report'), icon: 'flag-outline', onPress: () => report(menu) }, { label: t('block'), icon: 'ban-outline', danger: true, onPress: block }] : []),
      ] : []} />
      <Sheet visible={langSheet} onClose={() => setLangSheet(false)} title={t('translate_to')}>
        {Object.keys(LANG_NAMES).filter((k) => k !== lang).map((k) => (
          <Pressable key={k} onPress={() => { setTarget(k); setLangSheet(false); setLive(true); }} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 }}>
            <Text style={{ flex: 1, fontSize: fs(16), color: C.ink }}>{LANG_NAMES[k]}</Text>
            {target === k && <Ionicons name="checkmark" size={20} color={C.brand} />}
          </Pressable>
        ))}
      </Sheet>
    </KeyboardAvoidingView>
  );
}
