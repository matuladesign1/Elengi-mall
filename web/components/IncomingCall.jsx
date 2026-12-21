'use client';
// Appels entrants dans l'espace vendeur : une fenêtre « Répondre / Refuser » apparaît dès qu'un client appelle
// (temps réel, et vérification à l'ouverture de la page), avec la sonnerie si le navigateur l'autorise.
// Répondre demande les identifiants LiveKit au serveur puis ouvre l'écran d'appel /appel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

export const browserClient = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const RING_MS = 45_000;

// Ce que l'écran d'appel affiche de l'acheteur : nom, pays, produit de la conversation
const peerOf = (info) => ({
  name: info?.buyer?.name || 'Client',
  sub: ['Client', info?.buyer?.country_code && new Intl.DisplayNames(['fr'], { type: 'region' }).of(info.buyer.country_code)].filter(Boolean).join(' · '),
  product: info?.product?.title ?? '',
});

// Rejoint l'appel : identifiants gardés le temps d'ouvrir /appel (jamais dans l'adresse)
export async function answerCall(supabase, callId, conversationId) {
  const info = conversationId ? supabase.rpc('conversation_info', { p_conv: conversationId }).then((r) => r.data, () => null) : null;
  const { data, error } = await supabase.functions.invoke('call-token', { body: { call_id: callId } });
  if (error || !data?.token) {
    let code = '';
    try { code = (await error?.context?.json?.())?.error ?? ''; } catch { /* réponse illisible */ }
    return code === 'call_finished' ? 'finished' : 'error';
  }
  sessionStorage.setItem('elengi_call', JSON.stringify({ ...data, lang: 'fr', back: window.location.pathname, peer: peerOf(await info) }));
  window.location.href = '/appel';
  return 'ok';
}
export const declineCall = (supabase, callId) => supabase.functions.invoke('call-token', { body: { call_id: callId, action: 'decline' } });

export default function IncomingCall({ me }) {
  const supabase = useMemo(browserClient, []);
  const [call, setCall] = useState(null);
  const [peer, setPeer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const seen = useRef(new Set());
  const audio = useRef(null);

  function stopRing() { try { audio.current?.pause(); } catch { /* rien à arrêter */ } audio.current = null; }
  function show(c) {
    if (!c || c.caller_id === me || c.status !== 'ringing' || seen.current.has(c.id)) return;
    if (c.started_at && Date.now() - Date.parse(c.started_at) > RING_MS) return;
    seen.current.add(c.id);
    setCall(c); setNote(''); setPeer(null);
    supabase.rpc('conversation_info', { p_conv: c.conversation_id }).then(({ data }) => setPeer(peerOf(data)));
    try { const a = new Audio('/sons/sonnerie.wav'); a.loop = true; a.play().catch(() => {}); audio.current = a; } catch { /* son indisponible */ }
  }

  useEffect(() => {
    let alive = true;
    supabase.from('calls').select('id, kind, status, caller_id, conversation_id, started_at').eq('status', 'ringing').neq('caller_id', me)
      .gte('started_at', new Date(Date.now() - RING_MS).toISOString()).order('started_at', { ascending: false }).limit(1)
      .then(({ data }) => { if (alive && data?.[0]) show(data[0]); });
    const ch = supabase.channel('vendeur-appels')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls' }, (p) => show(p.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls' }, (p) => {
        setCall((cur) => { if (cur && cur.id === p.new.id && p.new.status !== 'ringing') { stopRing(); return null; } return cur; });
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); stopRing(); };
  }, [me]);

  useEffect(() => {
    if (!call) return;
    const tm = setTimeout(() => { stopRing(); setCall(null); }, RING_MS);
    return () => clearTimeout(tm);
  }, [call?.id]);

  if (!call) return null;
  const video = call.kind === 'video';
  return (
    <div role="alertdialog" aria-label="Appel entrant" className="call-card">
      <p className="call-pill"><img src="/icon.png" alt="" width="22" height="22" />{video ? 'Appel vidéo entrant' : 'Appel audio entrant'}</p>
      <p className="call-card-name">{peer?.name ?? 'Client'}</p>
      {peer?.sub && <p className="call-sub">{peer.sub}</p>}
      {peer?.product && <p className="call-hint">À propos de {peer.product}</p>}
      {note && <p className="call-hint" role="alert">{note}</p>}
      <div className="call-card-keys">
        <button type="button" className="no" disabled={busy}
          onClick={async () => { stopRing(); setBusy(true); await declineCall(supabase, call.id); setBusy(false); setCall(null); }}>Refuser</button>
        <button type="button" className="yes" disabled={busy}
          onClick={async () => {
            stopRing(); setBusy(true);
            const r = await answerCall(supabase, call.id, call.conversation_id);
            setBusy(false);
            if (r === 'finished') { setCall(null); }
            else if (r === 'error') setNote('Connexion impossible. Réessayez.');
          }}>{busy ? 'Connexion…' : 'Répondre'}</button>
      </div>
    </div>
  );
}

// Bouton « Répondre » dans la conversation, tant que l'appel sonne
export function CallAnswer({ supabase, callId, me }) {
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.from('calls').select('id, status, caller_id, conversation_id, started_at').eq('id', callId).maybeSingle().then(({ data }) => { if (alive) setC(data); });
    const ch = supabase.channel(`appel-${callId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${callId}` }, (p) => setC(p.new))
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [callId]);
  if (!c) return null;
  if (c.status === 'ringing' && c.caller_id !== me && Date.now() - Date.parse(c.started_at) < RING_MS) {
    return <button type="button" className="btn small" disabled={busy} style={{ background: '#1E9E5A', borderColor: '#1E9E5A', marginTop: 6 }}
      onClick={async () => { setBusy(true); await answerCall(supabase, callId, c.conversation_id); setBusy(false); }}>Répondre</button>;
  }
  const label = { missed: 'Manqué', declined: 'Refusé', ended: 'Terminé', active: 'En cours' }[c.status];
  return label ? <span className="muted"> · {label}</span> : null;
}
