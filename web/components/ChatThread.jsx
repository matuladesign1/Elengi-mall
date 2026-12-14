'use client';
// Messagerie de l'espace vendeur : fil en temps réel, texte, photos et documents, messages vocaux, traduction et transcription.
// Les droits sont ceux du vendeur connecté (règles RLS) ; le filtrage anti-contournement s'applique comme dans l'application.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { CallAnswer } from './IncomingCall';

const LANG_NAMES = { fr: 'français', en: 'anglais', ln: 'lingala', sw: 'swahili' };
const EVENTS = { accept: 'Devis accepté par l’acheteur', decline: 'Devis refusé par l’acheteur', change: 'L’acheteur demande une modification du devis' };
const tz = 'Africa/Kinshasa';
const hour = (d) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(d));
const dayOf = (d) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(new Date(d));

function Attachment({ supabase, m }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.storage.from('chat-media').createSignedUrl(m.media_path, 3600).then(({ data }) => { if (alive) setUrl(data?.signedUrl ?? null); });
    return () => { alive = false; };
  }, [m.media_path]);
  if (!url) return <span className="muted">Chargement…</span>;
  if (m.kind === 'image') return <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt="Photo envoyée dans la conversation" className="chat-img" /></a>;
  if (m.kind === 'voice') return <audio controls src={url} preload="metadata" className="chat-audio" />;
  return <a href={url} target="_blank" rel="noopener noreferrer">Ouvrir le document</a>;
}

export default function ChatThread({ conversationId, me, buyerId, lang = 'fr' }) {
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), []);
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [auto, setAuto] = useState(false);
  const [orig, setOrig] = useState({});
  const [recording, setRecording] = useState(false);
  const recRef = useRef(null);
  const endRef = useRef(null);
  const autoRef = useRef(auto);
  autoRef.current = auto;

  const ai = async (body, label) => {
    const { error } = await supabase.functions.invoke('ai', { body });
    if (error) setErr(error.context?.status === 503 ? `${label} sera activée très bientôt.` : `${label} impossible pour le moment.`);
  };
  const translate = (m) => ai({ action: 'translate', message_id: m.id, target: lang }, 'La traduction automatique');
  const transcribe = (m) => ai({ action: 'transcribe', message_id: m.id }, 'La transcription');

  useEffect(() => {
    let alive = true;
    supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (!alive) return; if (error) setErr(error.message); setMsgs((data ?? []).reverse()); });
    supabase.rpc('mark_conversation_read', { p_conv: conversationId }).then(() => {});
    const ch = supabase.channel(`vendeur-${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (p) => {
        setMsgs((list) => (list && !list.some((x) => x.id === p.new.id) ? [...list, p.new] : list));
        if (p.new.sender_id === buyerId) {
          supabase.rpc('mark_conversation_read', { p_conv: conversationId }).then(() => {});
          if (autoRef.current && p.new.body && p.new.lang && p.new.lang !== lang) translate(p.new);
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (p) => {
        setMsgs((list) => list?.map((x) => (x.id === p.new.id ? p.new : x)));
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [conversationId]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length]);

  async function insert(row) {
    setErr('');
    const { data, error } = await supabase.from('messages').insert({ conversation_id: conversationId, sender_id: me, lang, ...row }).select().single();
    if (error) { setErr(error.message); return false; }
    setMsgs((list) => (list && !list.some((x) => x.id === data.id) ? [...list, data] : list));
    return true;
  }
  async function send(e) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setText('');
    if (!(await insert({ kind: 'text', body }))) setText(body);
    setBusy(false);
  }
  async function upload(file, fallbackExt) {
    const ext = ((file.name || '').split('.').pop() || fallbackExt).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || fallbackExt;
    const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('chat-media').upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
  }
  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const kind = file.type.startsWith('image/') ? 'image' : 'document';
      const path = await upload(file, kind === 'image' ? 'jpg' : 'pdf');
      await insert({ kind, media_path: path, media_mime: file.type });
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  // Vocal : MP4/AAC quand le navigateur le permet (lisible sur iPhone et Android), sinon WebM
  async function toggleVoice() {
    if (recording) { recRef.current?.stop(); return; }
    setErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((x) => window.MediaRecorder?.isTypeSupported?.(x)) || '';
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks = [];
      const started = Date.now();
      rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setRecording(false);
        const seconds = (Date.now() - started) / 1000;
        if (seconds < 1) return;
        const mime = (rec.mimeType || type || 'audio/webm').split(';')[0];
        const file = new File(chunks, `vocal.${mime.includes('mp4') ? 'm4a' : 'webm'}`, { type: mime });
        setBusy(true);
        try {
          const path = await upload(file, mime.includes('mp4') ? 'm4a' : 'webm');
          await insert({ kind: 'voice', media_path: path, media_mime: mime, media_duration: Math.round(seconds * 10) / 10 });
        } catch (x) { setErr(x.message); }
        setBusy(false);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setErr('Micro indisponible : autorisez l’accès au micro pour ce site dans votre navigateur.');
    }
  }

  if (!msgs) return <div className="chat card"><p className="muted">Chargement des messages…</p></div>;
  let lastDay = '';
  return (
    <div className="chat card">
      <div className="chat-bar">
        <label className="check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Traduire automatiquement les nouveaux messages en {LANG_NAMES[lang] ?? lang}</label>
      </div>
      <div className="chat-log" aria-live="polite">
        {!msgs.length && <p className="muted" style={{ textAlign: 'center' }}>Aucun message pour l’instant.</p>}
        {msgs.map((m) => {
          const d = dayOf(m.created_at);
          const sep = d !== lastDay;
          lastDay = d;
          if (m.kind === 'system') {
            const [code, ...rest] = String(m.body ?? '').split('\n');
            return (
              <Fragment key={m.id}>
                {sep && <div className="chat-day">{d}</div>}
                <div className="chat-event">{EVENTS[code] ?? 'Mise à jour'}{rest.length ? ` : « ${rest.join(' ')} »` : ''}</div>
              </Fragment>
            );
          }
          // Réponse de l'assistant IA : écrite au nom de la boutique (sans auteur), donc de votre côté
          const ours = m.ai_generated || (m.sender_id && m.sender_id !== buyerId);
          const tr = m.translations?.[lang];
          const source = m.body || m.translations?.transcript;
          const showTr = tr && !orig[m.id];
          return (
            <Fragment key={m.id}>
              {sep && <div className="chat-day">{d}</div>}
              <div className={`bubble ${ours ? 'ours' : 'theirs'}${m.ai_generated ? ' ai' : ''}`}>
                {m.ai_generated && <p className="bubble-ai">✦ Assistant IA · réponse automatique</p>}
                {m.kind === 'text' && <p>{showTr ? tr : m.body}</p>}
                {m.kind === 'rfq' && <><p className="bubble-title">Demande de devis</p>{m.body && <p>{showTr ? tr : m.body}</p>}<a href="/vendeur/demandes">Voir la demande</a></>}
                {m.kind === 'quote' && <><p className="bubble-title">Devis {m.body}</p><a href={`/vendeur/devis/${m.quote_id}`}>Ouvrir le devis</a></>}
                {m.kind === 'call' && <p>Appel {m.body === 'video' ? 'vidéo' : 'vocal'}{m.call_id && <CallAnswer supabase={supabase} callId={m.call_id} me={me} />}</p>}
                {m.kind === 'product' && <p>Produit partagé</p>}
                {m.kind === 'payment_link' && <><p className="bubble-title">{m.body || 'Commande'}</p><p className="muted">Lien de paiement envoyé au client</p><a href="/vendeur/liens">Voir mes liens</a></>}
                {['image', 'voice', 'document'].includes(m.kind) && m.media_path && <Attachment supabase={supabase} m={m} />}
                {m.kind === 'voice' && m.translations?.transcript && <p>{showTr ? tr : m.translations.transcript}</p>}
                <div className="bubble-meta">
                  {m.kind === 'voice' && !m.translations?.transcript && <button type="button" className="linkish" onClick={() => transcribe(m)}>Transcrire</button>}
                  {source && !ours && m.lang && m.lang !== lang && !tr && <button type="button" className="linkish" onClick={() => translate(m)}>Traduire</button>}
                  {tr && <button type="button" className="linkish" onClick={() => setOrig((o) => ({ ...o, [m.id]: !o[m.id] }))}>{orig[m.id] ? 'Voir la traduction' : `Traduit du ${LANG_NAMES[m.lang] ?? m.lang} · voir l’original`}</button>}
                  <span>{hour(m.created_at)}</span>
                </div>
                {ours && m.risk_flag && <div className="bubble-note">Coordonnées masquées par Elengi Mall</div>}
              </div>
            </Fragment>
          );
        })}
        <div ref={endRef} />
      </div>
      {err && <p className="flash err" role="alert" style={{ margin: '8px 0 0' }}>{err}</p>}
      <form className="chat-compose" onSubmit={send}>
        <label className={`btn ghost${busy ? ' busy' : ''}`} title="Joindre une photo ou un PDF">
          Joindre
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={onFile} disabled={busy} />
        </label>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Écrire un message…" aria-label="Message"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button type="button" className={`btn ghost${recording ? ' recording' : ''}`} onClick={toggleVoice} disabled={busy && !recording}>
          {recording ? 'Arrêter et envoyer' : 'Vocal'}
        </button>
        <button className="btn" disabled={busy || !text.trim()}>Envoyer</button>
      </form>
      <p className="muted" style={{ margin: '8px 0 0' }}>Pour la sécurité de tous, numéros et e-mails sont masqués automatiquement. Le paiement se fait toujours dans Elengi Mall.</p>
    </div>
  );
}
