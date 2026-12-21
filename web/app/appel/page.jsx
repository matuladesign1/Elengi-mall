'use client';
// Écran d'appel. Trois façons d'y arriver :
// - application 5.4 et suivantes (ELENGI_CALL.ui = 2) : la page ne montre que la vidéo ; noms et boutons sont dessinés par
//   l'application, qui donne ses ordres par window.ELENGI_DO et reçoit l'état de l'appel par postMessage ;
// - application plus ancienne : la page affiche ses propres boutons (l'application écrit le nom pendant la sonnerie) ;
// - espace vendeur : identifiants gardés un instant par le bouton « Répondre » (sessionStorage).
// Les identifiants LiveKit ne passent jamais par l'adresse.
import { useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { START, startCall } from '@/lib/call-session';

const TXT = {
  fr: {
    audio: 'Appel audio Elengi Mall', video: 'Appel vidéo Elengi Mall', other: 'Votre correspondant', about: 'À propos de', connecting: 'Connexion…', waiting: 'Sonnerie…', ended: 'Appel terminé',
    error: 'Connexion impossible. Autorisez le micro, vérifiez votre réseau et réessayez.', missing: 'Ouvrez cet appel depuis l’application Elengi Mall.', lost: 'Reconnexion…', weak: 'Connexion faible',
    held: 'En attente', peerHold: '%1 vous a mis en attente', peerMuted: 'Micro de %1 coupé', record: 'Enregistrer', asking: 'Accord demandé…', stopRec: 'Arrêter', mute: 'Couper le son', camera: 'Appel vidéo', flip: 'Retourner',
    hold: 'En attente', speaker: 'Haut-parleur', hang: 'Raccrocher', messages: 'Messages', recAsk: '%1 souhaite enregistrer cet appel.', allow: 'Autoriser', refuse: 'Refuser', recOn: 'Enregistrement', recPeer: '%1 enregistre l’appel',
    rec_refused: '%1 a refusé l’enregistrement.', rec_no_answer: 'Pas de réponse : l’appel n’est pas enregistré.', rec_failed: 'Enregistrement impossible sur cet appareil.', rec_stopped: '%1 a arrêté l’enregistrement.', failed: 'Action impossible pour le moment.',
  },
  en: {
    audio: 'Elengi Mall audio call', video: 'Elengi Mall video call', other: 'The other person', about: 'About', connecting: 'Connecting…', waiting: 'Ringing…', ended: 'Call ended',
    error: 'Could not connect. Allow the microphone, check your network and try again.', missing: 'Open this call from the Elengi Mall app.', lost: 'Reconnecting…', weak: 'Weak connection',
    held: 'On hold', peerHold: '%1 put you on hold', peerMuted: '%1’s microphone is off', record: 'Record', asking: 'Asking…', stopRec: 'Stop', mute: 'Mute', camera: 'Video call', flip: 'Flip',
    hold: 'Hold', speaker: 'Speaker', hang: 'Hang up', messages: 'Messages', recAsk: '%1 would like to record this call.', allow: 'Allow', refuse: 'Decline', recOn: 'Recording', recPeer: '%1 is recording the call',
    rec_refused: '%1 declined the recording.', rec_no_answer: 'No answer: the call is not recorded.', rec_failed: 'Recording is not possible on this device.', rec_stopped: '%1 stopped the recording.', failed: 'That is not possible right now.',
  },
  ln: {
    audio: 'Libenga Elengi Mall', video: 'Libenga ya vidéo Elengi Mall', other: 'Moninga na yo', about: 'Mpo na', connecting: 'Ezali kokangisa…', waiting: 'Ezali kobeta…', ended: 'Libenga esili',
    error: 'Ekoki te kokangisa. Pesa nzela na mikro, tala réseau mpe meka lisusu.', missing: 'Fungola libenga oyo na application Elengi Mall.', lost: 'Ezali kokangisa lisusu…', weak: 'Réseau ezali na makasi te',
    held: 'Etelemi', peerHold: '%1 atie yo na kozela', peerMuted: 'Mikro ya %1 ekangami', record: 'Kanga mongongo', asking: 'Tozali kosenga…', stopRec: 'Telemisa', mute: 'Kanga mikro', camera: 'Vidéo', flip: 'Balola',
    hold: 'Telemisa', speaker: 'Haut-parleur', hang: 'Kokata', messages: 'Masolo', recAsk: '%1 alingi kokanga mongongo ya libenga oyo.', allow: 'Ndima', refuse: 'Boya', recOn: 'Mongongo ezali kokangama', recPeer: '%1 azali kokanga mongongo',
    rec_refused: '%1 aboyi.', rec_no_answer: 'Eyano te : mongongo ekangami te.', rec_failed: 'Ekoki te na esaleli oyo.', rec_stopped: '%1 atelemisi yango.', failed: 'Ekoki te sikoyo.',
  },
  sw: {
    audio: 'Simu ya Elengi Mall', video: 'Simu ya video ya Elengi Mall', other: 'Mwenzako', about: 'Kuhusu', connecting: 'Inaunganisha…', waiting: 'Inalia…', ended: 'Simu imeisha',
    error: 'Imeshindwa kuunganisha. Ruhusu kipaza sauti, angalia mtandao na ujaribu tena.', missing: 'Fungua simu hii kwenye programu ya Elengi Mall.', lost: 'Inaunganisha tena…', weak: 'Mtandao dhaifu',
    held: 'Imesubirishwa', peerHold: '%1 amekusubirisha', peerMuted: 'Kipaza sauti cha %1 kimezimwa', record: 'Rekodi', asking: 'Inaomba…', stopRec: 'Simamisha', mute: 'Zima sauti', camera: 'Video', flip: 'Geuza',
    hold: 'Subirisha', speaker: 'Spika', hang: 'Kata simu', messages: 'Ujumbe', recAsk: '%1 anataka kurekodi simu hii.', allow: 'Ruhusu', refuse: 'Kataa', recOn: 'Inarekodi', recPeer: '%1 anarekodi simu',
    rec_refused: '%1 amekataa kurekodi.', rec_no_answer: 'Hakuna jibu: simu hairekodiwi.', rec_failed: 'Haiwezekani kurekodi kwenye kifaa hiki.', rec_stopped: '%1 amesimamisha kurekodi.', failed: 'Haiwezekani kwa sasa.',
  },
};
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + `${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const ICONS = {
  record: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" fill="currentColor" /></>,
  mute: <><path d="M2 2l20 20" /><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" /><path d="M5 10v2a7 7 0 0 0 12 5" /><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" /><path d="M9 9v3a3 3 0 0 0 5.12 2.12" /><path d="M12 19v3" /></>,
  camera: <><path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.87a.5.5 0 0 0-.75-.43L16 10.5" /><rect x="2" y="6" width="14" height="12" rx="2" /></>,
  hold: <path d="M9 5v14M15 5v14" strokeWidth="2.2" />,
  speaker: <><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.41 7.59A1.4 1.4 0 0 1 5.42 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.42a1.4 1.4 0 0 1 .99.41l3.39 3.39a.7.7 0 0 0 1.2-.5z" /><path d="M16 9a5 5 0 0 1 0 6" /><path d="M19.36 18.36a9 9 0 0 0 0-12.72" /></>,
  messages: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  flip: <><path d="M20 11a8 8 0 0 0-14.9-3.98L3 9" /><path d="M3 4v5h5" /><path d="M4 13a8 8 0 0 0 14.9 3.98L21 15" /><path d="M21 20v-5h-5" /></>,
  hang: <path fill="currentColor" stroke="none" d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.99.99 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z" />,
};

function Key({ icon, label, on, danger, disabled, onClick }) {
  return (
    <button type="button" className={`call-key${danger ? ' danger' : ''}`} aria-pressed={danger || on === undefined ? undefined : !!on} disabled={disabled} onClick={onClick}>
      <span><svg width={danger ? 36 : 28} height={danger ? 36 : 28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[icon]}</svg></span>
      {label}
    </button>
  );
}

export default function CallPage() {
  const [s, setS] = useState(START);
  const [c, setC] = useState({ who: '', kind: 'voice' }); // who : app (5.4+), old (application plus ancienne), web (espace vendeur)
  const [now, setNow] = useState(0);
  const call = useRef(null), stage = useRef(null), local = useRef(null);
  const post = (msg) => window.ReactNativeWebView?.postMessage(JSON.stringify(msg));

  useEffect(() => {
    let creds = window.ELENGI_CALL, who = window.ELENGI_CALL?.ui >= 2 ? 'app' : 'old';
    if (!creds) {
      try { creds = JSON.parse(sessionStorage.getItem('elengi_call') || 'null'); } catch { creds = null; }
      sessionStorage.removeItem('elengi_call');
      who = 'web';
    }
    if (!creds?.token || !creds?.url) { setC({ who, kind: 'voice' }); setS({ ...START, phase: 'missing' }); return undefined; }
    setC({ ...creds, who });
    if (who === 'app') post({ type: 'hello', ui: 2 });
    const hangUp = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
      .functions.invoke('call-token', { body: { call_id: creds.call_id, action: 'end' } });
    call.current = startCall(creds, {
      stage: stage.current, local: local.current,
      onChange: (n) => { setS(n); if (who === 'app') post({ type: 'state', state: n }); },
      onEnd: (kind) => {
        post({ type: kind === 'error' ? 'error' : 'ended' });
        if (who !== 'web') return;
        const back = () => setTimeout(() => { window.location.href = creds.back || '/vendeur/messages'; }, kind === 'error' ? 3500 : 1200);
        hangUp().then(back, back);
      },
      onRecording: ({ blob, seconds }) => new Promise((ok) => {
        const name = `appel-elengi-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${/mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm'}`;
        if (who === 'app') {
          const r = new FileReader();
          r.onload = () => { post({ type: 'recording', name, mime: blob.type, seconds, data: String(r.result).split(',')[1] }); ok(); };
          r.onerror = ok;
          r.readAsDataURL(blob);
        } else {
          const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
          a.click();
          ok();
        }
      }),
    });
    window.ELENGI_DO = (what, arg) => call.current?.[what]?.(arg);
    return () => { call.current?.close(); delete window.ELENGI_DO; };
  }, []);

  const live = s.phase === 'live';
  useEffect(() => { if (!live) return undefined; setNow(Date.now()); const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [live]);
  useEffect(() => { if (!s.note || c.who === 'app') return undefined; const i = setTimeout(() => call.current?.seen(), 4000); return () => clearTimeout(i); }, [s.note, c.who]);

  const t = TXT[c.lang] ?? TXT.fr;
  const name = c.peer?.name || t.other;
  const say = (k) => t[k].replace('%1', name);
  const video = s.cam || s.peerCam;
  const over = ['missing', 'ended', 'error'].includes(s.phase);
  const status = s.lost ? t.lost : s.hold ? t.held : s.peerHold ? say('peerHold') : live ? clock(Math.max(0, Math.round((now - s.since) / 1000))) : t[s.phase];
  const sub = !live || s.lost || s.hold || s.peerHold ? '' : s.peerMuted ? say('peerMuted') : s.weak ? t.weak : '';
  const act = (k, arg) => () => call.current?.[k]?.(arg);
  // Avant la 5.4, l'application écrit elle-même le nom et « Sonnerie… » par-dessus la page
  const quiet = c.who === 'old' && !live && !over;
  return (
    <main className={`call-page${video ? ' video' : ''}`}>
      <div ref={stage} className="call-stage" />
      <video ref={local} className={`call-local${s.front ? ' mirror' : ''}`} muted playsInline autoPlay hidden={!s.cam} />
      {c.who !== 'app' && c.who !== '' && (
        <div className="call-ui">
          {!quiet && (
            <header>
              <p className="call-pill"><img src="/icon.png" alt="" width="22" height="22" />{video || c.kind === 'video' ? t.video : t.audio}</p>
              {c.peer?.name && <h1>{c.peer.name}</h1>}
              {c.peer?.sub && <p className="call-sub">{c.peer.sub}</p>}
              <p className="call-status" role="status">{status}</p>
              {sub && <p className="call-hint">{sub}</p>}
              {c.peer?.product && !video && <p className="call-pill about"><span>{t.about}</span> {c.peer.product}</p>}
              {(s.rec === 'on' || s.rec === 'peer') && (
                <p className="call-pill rec"><i />{s.rec === 'on' ? `${t.recOn} ${clock(Math.max(0, Math.round((now - s.recSince) / 1000)))}` : say('recPeer')}
                  {s.rec === 'peer' && <button type="button" onClick={act('refuse')}>{t.stopRec}</button>}</p>
              )}
            </header>
          )}
          <div className="call-gap" />
          {s.note && <p className="call-note" role="alert">{say(s.note)}</p>}
          {s.rec === 'asked' && (
            <div className="call-ask" role="alertdialog" aria-label={t.record}>
              <p>{say('recAsk')}</p>
              <div><button type="button" onClick={act('answer', false)}>{t.refuse}</button><button type="button" className="yes" onClick={act('answer', true)}>{t.allow}</button></div>
            </div>
          )}
          {!over && (
            <div className="call-keys">
              <Key icon="mute" label={t.mute} on={!s.mic} disabled={!live || s.hold} onClick={act('mic', !s.mic)} />
              <Key icon="camera" label={t.camera} on={s.cam} disabled={!live || s.hold} onClick={act('cam', !s.cam)} />
              <Key icon="hold" label={t.hold} on={s.hold} disabled={!live} onClick={act('hold', !s.hold)} />
              {s.cam && s.canFlip ? <Key icon="flip" label={t.flip} onClick={act('flip')} />
                : s.speaker !== null ? <Key icon="speaker" label={t.speaker} on={s.speaker} onClick={act('speaker', !s.speaker)} />
                : c.who === 'web' ? <Key icon="record" label={s.rec === 'asking' ? t.asking : s.rec === 'on' ? t.stopRec : t.record} on={s.rec === 'on'} disabled={!live || s.rec === 'peer'} onClick={act('record')} /> : <span />}
              <Key icon="hang" label={t.hang} danger onClick={act('hang')} />
              {c.who === 'web' ? <Key icon="messages" label={t.messages} onClick={() => window.open(c.back || '/vendeur/messages', '_blank', 'noopener')} /> : <span />}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
