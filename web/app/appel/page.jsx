'use client';
// Écran d'appel ouvert par l'application mobile : les identifiants LiveKit sont injectés par l'application
// (window.ELENGI_CALL), jamais transmis dans l'adresse.
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { createBrowserClient } from '@supabase/ssr';

const TXT = {
  fr: { connecting: 'Connexion…', waiting: 'Appel en cours, en attente de votre correspondant…', live: 'En communication', ended: 'Appel terminé', error: 'Connexion impossible. Vérifiez votre réseau et réessayez.', missing: 'Ouvrez cet appel depuis l’application Elengi Mall.', mic: 'Micro', cam: 'Caméra', hang: 'Raccrocher' },
  en: { connecting: 'Connecting…', waiting: 'Calling, waiting for the other person…', live: 'In call', ended: 'Call ended', error: 'Could not connect. Check your network and try again.', missing: 'Open this call from the Elengi Mall app.', mic: 'Mic', cam: 'Camera', hang: 'Hang up' },
  ln: { connecting: 'Ezali kokangisa…', waiting: 'Ezali kobenga, tozali kozela moninga…', live: 'Bozali kosolola', ended: 'Libenga esili', error: 'Ekoki te kokangisa. Tala réseau mpe meka lisusu.', missing: 'Fungola libenga oyo na application Elengi Mall.', mic: 'Mikro', cam: 'Kamera', hang: 'Kokata' },
  sw: { connecting: 'Inaunganisha…', waiting: 'Inapiga simu, inamsubiri mwenzako…', live: 'Mko kwenye simu', ended: 'Simu imeisha', error: 'Imeshindwa kuunganisha. Angalia mtandao na ujaribu tena.', missing: 'Fungua simu hii kwenye programu ya Elengi Mall.', mic: 'Kipaza sauti', cam: 'Kamera', hang: 'Kata simu' },
};

export default function CallPage() {
  const [state, setState] = useState('connecting');
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(false);
  const [lang, setLang] = useState('fr');
  const room = useRef(null), remote = useRef(null), local = useRef(null), web = useRef(null);
  const post = (type) => window.ReactNativeWebView?.postMessage(JSON.stringify({ type }));

  useEffect(() => {
    // Application mobile : identifiants injectés ; espace vendeur : gardés un instant par le bouton « Répondre »
    let c = window.ELENGI_CALL;
    if (!c) {
      try { c = JSON.parse(sessionStorage.getItem('elengi_call') || 'null'); } catch { c = null; }
      sessionStorage.removeItem('elengi_call');
      if (c) web.current = c;
    }
    if (c?.lang && TXT[c.lang]) setLang(c.lang);
    if (!c?.token || !c?.url) { setState('missing'); return; }
    const r = new Room({ adaptiveStream: true, dynacast: true });
    room.current = r;
    r.on(RoomEvent.TrackSubscribed, (track) => {
      const el = track.attach();
      if (track.kind === 'video') el.className = 'call-remote';
      remote.current?.appendChild(el);
      setState('live');
    });
    r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
    r.on(RoomEvent.ParticipantConnected, () => setState('live'));
    r.on(RoomEvent.ParticipantDisconnected, () => r.disconnect());
    r.on(RoomEvent.Disconnected, () => {
      setState('ended'); post('ended');
      if (web.current) {
        const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
        sb.functions.invoke('call-token', { body: { call_id: web.current.call_id, action: 'end' } }).finally(() => {
          setTimeout(() => { window.location.href = web.current.back || '/vendeur/messages'; }, 1200);
        });
      }
    });
    (async () => {
      await r.connect(c.url, c.token);
      await r.localParticipant.setMicrophoneEnabled(true);
      if (c.kind === 'video') {
        await r.localParticipant.setCameraEnabled(true);
        r.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.attach(local.current);
        setCam(true);
      }
      setState(r.remoteParticipants.size ? 'live' : 'waiting');
    })().catch(() => {
      setState('error'); post('error');
      if (web.current) {
        const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
        sb.functions.invoke('call-token', { body: { call_id: web.current.call_id, action: 'end' } }).catch(() => {});
      }
    });
    return () => { r.disconnect(); };
  }, []);

  async function toggleMic() { await room.current?.localParticipant.setMicrophoneEnabled(!mic); setMic(!mic); }
  async function toggleCam() {
    const lp = room.current?.localParticipant;
    if (!lp) return;
    await lp.setCameraEnabled(!cam);
    if (!cam) lp.getTrackPublication(Track.Source.Camera)?.track?.attach(local.current);
    setCam(!cam);
  }
  const t = TXT[lang];
  return (
    <main className="call-page">
      <div ref={remote} className="call-stage" />
      <video ref={local} className="call-local" muted playsInline autoPlay hidden={!cam} />
      <p className="call-state" role="status">{t[state]}</p>
      {!['missing', 'ended', 'error'].includes(state) && (
        <div className="call-bar">
          <button onClick={toggleMic} aria-pressed={!mic}>{t.mic} {mic ? '●' : '○'}</button>
          <button onClick={toggleCam} aria-pressed={cam}>{t.cam} {cam ? '●' : '○'}</button>
          <button className="hang" onClick={() => room.current?.disconnect()}>{t.hang}</button>
        </div>
      )}
    </main>
  );
}
