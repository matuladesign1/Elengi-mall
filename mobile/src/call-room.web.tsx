// Salle d'appel de la version web (Safari sur iPhone, navigateurs) : LiveKit directement dans la page,
// micro et caméra demandés par le navigateur. Même déroulé que l'écran d'appel du téléphone.
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

export type CallCreds = { url: string; token: string; call_id: string; kind: string };

const TXT: Record<string, Record<string, string>> = {
  fr: { connecting: 'Connexion…', waiting: 'Appel en cours, en attente de votre correspondant…', live: 'En communication', ended: 'Appel terminé', error: 'Connexion impossible. Autorisez le micro et réessayez.', mic: 'Micro', cam: 'Caméra', hang: 'Raccrocher' },
  en: { connecting: 'Connecting…', waiting: 'Calling, waiting for the other person…', live: 'In call', ended: 'Call ended', error: 'Could not connect. Allow the microphone and try again.', mic: 'Mic', cam: 'Camera', hang: 'Hang up' },
  ln: { connecting: 'Ezali kokangisa…', waiting: 'Ezali kobenga, tozali kozela moninga…', live: 'Bozali kosolola', ended: 'Libenga esili', error: 'Ekoki te kokangisa. Pesa nzela na mikro mpe meka lisusu.', mic: 'Mikro', cam: 'Kamera', hang: 'Kokata' },
  sw: { connecting: 'Inaunganisha…', waiting: 'Inapiga simu, inamsubiri mwenzako…', live: 'Mko kwenye simu', ended: 'Simu imeisha', error: 'Imeshindwa kuunganisha. Ruhusu kipaza sauti ujaribu tena.', mic: 'Kipaza sauti', cam: 'Kamera', hang: 'Kata simu' },
};

export function CallRoom({ creds, lang, onEnd }: { creds: CallCreds; lang: string; onEnd: () => void }) {
  const t = TXT[lang] ?? TXT.fr;
  const [state, setState] = useState('connecting');
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(false);
  const room = useRef<Room | null>(null);
  const remote = useRef<HTMLDivElement | null>(null);
  const local = useRef<HTMLVideoElement | null>(null);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const r = new Room({ adaptiveStream: true, dynacast: true });
    room.current = r;
    r.on(RoomEvent.TrackSubscribed, (track) => {
      const el = track.attach();
      if (track.kind === 'video') Object.assign(el.style, { width: '100%', height: '100%', objectFit: 'cover' });
      remote.current?.appendChild(el);
      setState('live');
    });
    r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
    r.on(RoomEvent.ParticipantConnected, () => setState('live'));
    r.on(RoomEvent.ParticipantDisconnected, () => r.disconnect());
    r.on(RoomEvent.Disconnected, () => { setState('ended'); setTimeout(() => endRef.current(), 900); });
    (async () => {
      await r.connect(creds.url, creds.token);
      await r.localParticipant.setMicrophoneEnabled(true);
      if (creds.kind === 'video') {
        await r.localParticipant.setCameraEnabled(true);
        const v = r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
        if (v && local.current) v.attach(local.current);
        setCam(true);
      }
      setState(r.remoteParticipants.size ? 'live' : 'waiting');
    })().catch(() => { setState('error'); setTimeout(() => endRef.current(), 2500); });
    return () => { r.disconnect(); };
  }, []);

  async function toggleMic() { await room.current?.localParticipant.setMicrophoneEnabled(!mic); setMic(!mic); }
  async function toggleCam() {
    const lp = room.current?.localParticipant;
    if (!lp) return;
    await lp.setCameraEnabled(!cam);
    if (!cam) { const v = lp.getTrackPublication(Track.Source.Camera)?.track; if (v && local.current) v.attach(local.current); }
    setCam(!cam);
  }
  const btn = { font: '600 15px system-ui, sans-serif', padding: '14px 18px', borderRadius: 999, border: 0, background: 'rgba(255,255,255,.16)', color: '#fff', cursor: 'pointer' } as const;
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#1A0009', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', padding: '24px 16px calc(40px + env(safe-area-inset-bottom))', zIndex: 10 }}>
      <div ref={remote} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }} />
      <video ref={local} muted playsInline autoPlay hidden={!cam}
        style={{ position: 'absolute', top: 'calc(16px + env(safe-area-inset-top))', right: 16, width: 112, height: 160, objectFit: 'cover', borderRadius: 12, border: '2px solid rgba(255,255,255,.6)' }} />
      <p role="status" style={{ position: 'relative', font: '600 18px system-ui, sans-serif', textAlign: 'center', margin: '0 0 24px' }}>{t[state]}</p>
      {!['ended', 'error'].includes(state) && (
        <div style={{ position: 'relative', display: 'flex', gap: 12 }}>
          <button style={btn} onClick={toggleMic} aria-pressed={!mic}>{t.mic} {mic ? '●' : '○'}</button>
          <button style={btn} onClick={toggleCam} aria-pressed={cam}>{t.cam} {cam ? '●' : '○'}</button>
          <button style={{ ...btn, background: '#D5053F' }} onClick={() => room.current?.disconnect()}>{t.hang}</button>
        </div>
      )}
    </div>
  );
}
