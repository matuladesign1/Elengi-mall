'use client';
// Image d'un live pour l'application : WebView sur Android, cadre (iframe) dans la version web pour iPhone.
// L'application dessine tout le reste (commentaires, cadeaux, produits, boutons) par-dessus cette page.
// Identifiants LiveKit : injectés avant le chargement (window.ELENGI_LIVE) ou envoyés par message, jamais dans l'adresse.
// Ordres reçus : window.ELENGI_LIVE_DO(action, valeur) ou message { type: 'elengi-live-do', what, arg }.
// État renvoyé : { type: 'state', state } (et 'ended' / 'error').
import { useEffect, useRef, useState } from 'react';
import { startLive } from '@/lib/live-session';

const PARENTS = [/^https:\/\/elengi-mall-app\.vercel\.app$/, /^https:\/\/elengi-mall-app-[a-z0-9-]+\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];

export default function LiveScene() {
  const video = useRef(null);
  const live = useRef(null);
  const [st, setSt] = useState({ phase: 'waiting', front: true, role: 'viewer', hasVideo: false });

  useEffect(() => {
    const post = (msg) => {
      const text = JSON.stringify(msg);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
      else if (window.parent !== window) window.parent.postMessage({ elengiLive: msg }, '*');
    };
    const begin = (init) => {
      if (live.current || !init?.creds?.token) return;
      const role = init.role === 'host' ? 'host' : 'viewer';
      live.current = startLive(init.creds, {
        role, video: video.current, initial: init.initial ?? {},
        onChange: (s) => { setSt({ ...s, role }); post({ type: 'state', state: { ...s, devices: s.devices } }); },
        onEnd: (kind) => post({ type: kind === 'error' ? 'error' : 'ended' }),
      });
    };
    window.ELENGI_LIVE_DO = (what, arg) => live.current?.[what]?.(arg);
    const onMsg = (e) => {
      const m = e.data;
      if (!m || typeof m !== 'object') return;
      if (window.parent !== window && !PARENTS.some((re) => re.test(e.origin))) return;
      if (m.type === 'elengi-live-init') begin(m);
      if (m.type === 'elengi-live-do') live.current?.[m.what]?.(m.arg);
    };
    window.addEventListener('message', onMsg);
    if (window.ELENGI_LIVE) begin(window.ELENGI_LIVE);
    else post({ type: 'ready' });
    return () => { window.removeEventListener('message', onMsg); live.current?.close(); delete window.ELENGI_LIVE_DO; };
  }, []);

  const mirror = st.role === 'host' && st.front && !st.videoDevice;
  return (
    <main style={{ position: 'fixed', inset: 0, background: '#0d0d10', overflow: 'hidden' }}>
      <video ref={video} autoPlay playsInline muted={st.role === 'host'}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: mirror ? 'scaleX(-1)' : undefined, opacity: st.paused ? 0.25 : 1 }} />
      {!st.hasVideo && st.phase !== 'waiting' ? (
        <p style={{ position: 'absolute', top: '45%', width: '100%', textAlign: 'center', color: '#fff', font: '600 15px system-ui', opacity: 0.8 }}>
          {st.phase === 'connecting' ? 'Connexion…' : st.phase === 'error' ? 'Connexion impossible' : st.role === 'host' ? 'Caméra coupée' : 'En attente de la vidéo…'}
        </p>
      ) : null}
    </main>
  );
}
