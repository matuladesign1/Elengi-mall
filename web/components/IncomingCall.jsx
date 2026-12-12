'use client';
// Appels entrants dans l'espace vendeur : une fenêtre « Répondre / Refuser » apparaît dès qu'un client appelle
// (temps réel, et vérification à l'ouverture de la page), avec la sonnerie si le navigateur l'autorise.
// Répondre demande les identifiants LiveKit au serveur puis ouvre l'écran d'appel /appel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

export const browserClient = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const RING_MS = 45_000;

// Rejoint l'appel : identifiants gardés le temps d'ouvrir /appel (jamais dans l'adresse)
export async function answerCall(supabase, callId) {
  const { data, error } = await supabase.functions.invoke('call-token', { body: { call_id: callId } });
  if (error || !data?.token) {
    let code = '';
    try { code = (await error?.context?.json?.())?.error ?? ''; } catch { /* réponse illisible */ }
    return code === 'call_finished' ? 'finished' : 'error';
  }
  sessionStorage.setItem('elengi_call', JSON.stringify({ ...data, lang: 'fr', back: window.location.pathname }));
  window.location.href = '/appel';
  return 'ok';
}
export const declineCall = (supabase, callId) => supabase.functions.invoke('call-token', { body: { call_id: callId, action: 'decline' } });

export default function IncomingCall({ me }) {
  const supabase = useMemo(browserClient, []);
  const [call, setCall] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const seen = useRef(new Set());
  const audio = useRef(null);

  function stopRing() { try { audio.current?.pause(); } catch { /* rien à arrêter */ } audio.current = null; }
  function show(c) {
    if (!c || c.caller_id === me || c.status !== 'ringing' || seen.current.has(c.id)) return;
    if (c.started_at && Date.now() - Date.parse(c.started_at) > RING_MS) return;
    seen.current.add(c.id);
    setCall(c); setNote(''); setName('');
    supabase.rpc('conversation_info', { p_conv: c.conversation_id }).then(({ data }) => setName(data?.buyer?.name || 'Client'));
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
  const btn = { border: 0, borderRadius: 999, padding: '12px 22px', fontWeight: 800, fontSize: 15, color: '#fff', cursor: 'pointer' };
  return (
    <div role="alertdialog" aria-label="Appel entrant" style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 1000, width: 320, maxWidth: 'calc(100vw - 40px)', background: '#1A0009', color: '#fff', borderRadius: 22, padding: 20, boxShadow: '0 18px 50px rgba(42,10,20,.35)' }}>
      <p style={{ margin: 0, fontSize: 13, color: '#FFD6E0' }}>{video ? 'Appel vidéo entrant' : 'Appel vocal entrant'}</p>
      <p style={{ margin: '4px 0 16px', fontSize: 20, fontWeight: 800 }}>{name || 'Client'}</p>
      {note && <p style={{ margin: '0 0 12px', fontSize: 14, color: '#FFB3C4' }}>{note}</p>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" disabled={busy} style={{ ...btn, background: '#D32F2F', flex: 1 }}
          onClick={async () => { stopRing(); setBusy(true); await declineCall(supabase, call.id); setBusy(false); setCall(null); }}>Refuser</button>
        <button type="button" disabled={busy} style={{ ...btn, background: '#1E9E5A', flex: 1 }}
          onClick={async () => {
            stopRing(); setBusy(true);
            const r = await answerCall(supabase, call.id);
            setBusy(false);
            if (r === 'finished') { setCall(null); }
            else if (r === 'error') setNote('Connexion impossible. Réessayez.');
          }}>{busy ? '…' : 'Répondre'}</button>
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
    supabase.from('calls').select('id, status, caller_id, started_at').eq('id', callId).maybeSingle().then(({ data }) => { if (alive) setC(data); });
    const ch = supabase.channel(`appel-${callId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${callId}` }, (p) => setC(p.new))
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [callId]);
  if (!c) return null;
  if (c.status === 'ringing' && c.caller_id !== me && Date.now() - Date.parse(c.started_at) < RING_MS) {
    return <button type="button" className="btn small" disabled={busy} style={{ background: '#1E9E5A', borderColor: '#1E9E5A', marginTop: 6 }}
      onClick={async () => { setBusy(true); await answerCall(supabase, callId); setBusy(false); }}>Répondre</button>;
  }
  const label = { missed: 'Manqué', declined: 'Refusé', ended: 'Terminé', active: 'En cours' }[c.status];
  return label ? <span className="muted"> · {label}</span> : null;
}
