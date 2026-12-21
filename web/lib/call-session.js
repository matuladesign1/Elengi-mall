// Séance d'appel (LiveKit), sans interface : micro, caméra, haut-parleur, mise en attente, enregistrement avec accord.
// Même fichier dans web/lib et mobile/src : « npm test » (web) vérifie qu'ils restent identiques.
// L'interface reçoit l'état complet à chaque changement (onChange) et appelle les actions renvoyées.
import { ConnectionQuality, Room, RoomEvent, Track } from 'livekit-client';

const TOPIC = 'elengi';
const ASK_MS = 20000;

// phase : connecting → waiting (l'autre n'a pas encore répondu) → live → ended | error
// speaker : null quand le téléphone ne laisse pas choisir la sortie du son
// rec : off · asking (accord demandé) · asked (l'autre demande mon accord) · on (j'enregistre) · peer (je suis enregistré)
export const START = {
  phase: 'connecting', since: 0, lost: false, weak: false, mic: true, cam: false, front: true, canFlip: false, speaker: null,
  hold: false, peerHold: false, peerMuted: false, peerCam: false, rec: 'off', recSince: 0, note: '',
};

export function startCall(creds, { stage, local, onChange, onEnd, onRecording }) {
  const room = new Room({ adaptiveStream: true, dynacast: true });
  let s = { ...START };
  let over = false;
  let before = { mic: true, cam: false };
  let outputs = null; // identifiants du haut-parleur et de l'écouteur (ou du casque)
  let route = null;   // micro ouvert seulement pour changer la sortie du son pendant que le micro est coupé
  let tape = null;    // enregistrement en cours
  let asking = null;
  const set = (p) => { s = { ...s, ...p }; onChange(s); };
  const me = () => room.localParticipant;
  const say = (m) => me().publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: true, topic: TOPIC }).catch(() => undefined);
  const live = () => { if (s.phase !== 'live') set({ phase: 'live', since: s.since || Date.now() }); };
  const media = () => (stage ? [...stage.querySelectorAll('audio, video')] : []);

  function finish(kind) {
    if (over) return;
    over = true;
    clearTimeout(asking);
    route?.getTracks().forEach((t) => t.stop());
    const done = () => { set({ phase: kind, rec: 'off' }); onEnd(kind); };
    if (tape) tape.stop().catch(() => undefined).then(done); else done();
  }

  // ---------- Sortie du son : Android présente haut-parleur, écouteur et casque comme autant de micros ----------
  async function findOutputs() {
    const list = await Room.getLocalDevices('audioinput', false).catch(() => []);
    const id = (re) => list.find((d) => re.test(d.label))?.deviceId;
    const headset = id(/bluetooth/i) ?? id(/wired|usb/i);
    const loud = id(/speaker/i), ear = headset ?? id(/earpiece/i);
    outputs = loud && ear ? { loud, ear } : null;
    set({ speaker: outputs ? s.speaker ?? !headset : null });
  }
  async function speaker(on) {
    if (!outputs) return;
    const deviceId = on ? outputs.loud : outputs.ear;
    await room.switchActiveDevice('audioinput', deviceId);
    route?.getTracks().forEach((t) => t.stop());
    route = s.mic && !s.hold ? null : await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
    set({ speaker: on });
  }

  // ---------- Micro, caméra, mise en attente ----------
  async function mic(on) {
    if (s.hold) return;
    await me().setMicrophoneEnabled(on);
    if (on) { route?.getTracks().forEach((t) => t.stop()); route = null; }
    set({ mic: on });
  }
  async function cam(on) {
    if (s.hold) return;
    await me().setCameraEnabled(on, on ? { facingMode: s.front ? 'user' : 'environment' } : undefined);
    if (on && local) me().getTrackPublication(Track.Source.Camera)?.track?.attach(local);
    const cams = on ? await Room.getLocalDevices('videoinput', false).catch(() => []) : [];
    set({ cam: on, canFlip: cams.length > 1 });
  }
  async function flip() {
    const front = !s.front;
    await me().getTrackPublication(Track.Source.Camera)?.track?.restartTrack({ facingMode: front ? 'user' : 'environment' });
    set({ front });
  }
  async function hold(on) {
    if (s.phase !== 'live' || on === s.hold) return;
    if (on) before = { mic: s.mic, cam: s.cam };
    media().forEach((el) => { el.muted = on; });
    await me().setMicrophoneEnabled(on ? false : before.mic);
    if (before.cam) await me().setCameraEnabled(!on);
    say({ t: 'hold', on });
    set({ hold: on, mic: on ? false : before.mic, cam: on ? false : before.cam });
  }

  // ---------- Enregistrement : seulement avec l'accord de l'autre personne, qui peut l'arrêter à tout moment ----------
  const TYPE = typeof MediaRecorder === 'undefined' ? null : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  function record() {
    clearTimeout(asking);
    if (!TYPE || tape) { set({ rec: 'off', note: 'rec_failed' }); return; }
    const ctx = new AudioContext();
    ctx.resume?.().catch(() => undefined);
    const mix = ctx.createMediaStreamDestination();
    const heard = new Set();
    // Une piste change quand on passe au haut-parleur ou après une coupure : on rebranche la nouvelle
    const plug = () => {
      const tracks = [me(), ...room.remoteParticipants.values()].map((p) => p.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack);
      for (const t of tracks) if (t && !heard.has(t.id)) { heard.add(t.id); ctx.createMediaStreamSource(new MediaStream([t])).connect(mix); }
    };
    plug();
    const poll = setInterval(plug, 1500);
    const parts = [], rec = new MediaRecorder(mix.stream, { mimeType: TYPE, audioBitsPerSecond: 32000 }), t0 = Date.now();
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const closed = new Promise((ok) => { rec.onstop = ok; });
    rec.start(1000);
    tape = {
      stop: async () => {
        tape = null;
        clearInterval(poll);
        if (rec.state !== 'inactive') rec.stop();
        await closed;
        ctx.close().catch(() => undefined);
        await onRecording?.({ blob: new Blob(parts, { type: TYPE.split(';')[0] }), seconds: Math.round((Date.now() - t0) / 1000) });
      },
    };
    say({ t: 'rec', a: 'on' });
    set({ rec: 'on', recSince: t0 });
  }
  async function stopRecording() {
    say({ t: 'rec', a: 'off' });
    set({ rec: 'off' });
    await tape?.stop();
  }
  function askRecording() {
    if (s.phase !== 'live') return;
    if (s.rec === 'on') { stopRecording(); return; }
    if (s.rec === 'asking') { clearTimeout(asking); say({ t: 'rec', a: 'off' }); set({ rec: 'off' }); return; }
    if (s.rec !== 'off') return;
    if (!TYPE) { set({ note: 'rec_failed' }); return; }
    say({ t: 'rec', a: 'ask' });
    set({ rec: 'asking' });
    asking = setTimeout(() => { if (s.rec === 'asking') { say({ t: 'rec', a: 'off' }); set({ rec: 'off', note: 'rec_no_answer' }); } }, ASK_MS);
  }
  function answerRecording(yes) {
    if (s.rec !== 'asked') return;
    say({ t: 'rec', a: yes ? 'yes' : 'no' });
    set({ rec: yes ? 'peer' : 'off' });
  }
  const REC = {
    ask: () => { if (s.rec === 'off') set({ rec: 'asked' }); else say({ t: 'rec', a: 'no' }); },
    yes: () => { if (s.rec === 'asking') record(); },
    no: () => { if (s.rec === 'asking') { clearTimeout(asking); set({ rec: 'off', note: 'rec_refused' }); } },
    on: () => set({ rec: 'peer' }),
    off: () => { if (s.rec === 'peer' || s.rec === 'asked') set({ rec: 'off' }); },
    stop: () => { if (s.rec === 'on') { set({ note: 'rec_stopped' }); stopRecording(); } },
  };

  // ---------- Événements de la salle ----------
  room.on(RoomEvent.TrackSubscribed, (track, pub) => {
    const el = track.attach();
    el.muted = s.hold;
    if (track.kind === 'video') { el.className = 'call-remote'; set({ peerCam: !pub?.isMuted }); }
    stage?.appendChild(el);
    if (track.kind === 'audio') set({ peerMuted: !!pub?.isMuted });
    live();
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    track.detach().forEach((el) => el.remove());
    if (track.kind === 'video') set({ peerCam: false });
  });
  const muted = (yes) => (pub, who) => {
    if (who === me()) return;
    if (pub.source === Track.Source.Microphone) set({ peerMuted: yes });
    if (pub.source === Track.Source.Camera) set({ peerCam: !yes });
  };
  room.on(RoomEvent.TrackMuted, muted(true));
  room.on(RoomEvent.TrackUnmuted, muted(false));
  room.on(RoomEvent.ParticipantConnected, live);
  room.on(RoomEvent.ParticipantDisconnected, () => room.disconnect());
  room.on(RoomEvent.Reconnecting, () => set({ lost: true }));
  room.on(RoomEvent.Reconnected, () => { set({ lost: false }); if (s.hold) say({ t: 'hold', on: true }); });
  room.on(RoomEvent.ConnectionQualityChanged, () => {
    const poor = [ConnectionQuality.Poor, ConnectionQuality.Lost];
    set({ weak: [me(), ...room.remoteParticipants.values()].some((p) => poor.includes(p.connectionQuality)) });
  });
  room.on(RoomEvent.MediaDevicesChanged, findOutputs);
  room.on(RoomEvent.DataReceived, (data, from, kind, topic) => {
    if (topic !== TOPIC) return;
    let m;
    try { m = JSON.parse(new TextDecoder().decode(data)); } catch { return; }
    if (m.t === 'hold') set({ peerHold: !!m.on });
    if (m.t === 'rec') REC[m.a]?.();
  });
  room.on(RoomEvent.Disconnected, () => finish('ended'));

  (async () => {
    await room.connect(creds.url, creds.token);
    await me().setMicrophoneEnabled(true);
    // Une caméra occupée ou refusée n'arrête pas l'appel : il continue avec la voix
    if (creds.kind === 'video') await cam(true).catch(() => set({ note: 'failed' }));
    if (room.remoteParticipants.size) live(); else if (s.phase === 'connecting') set({ phase: 'waiting' });
    await findOutputs();
  })().catch(() => { if (!over) { finish('error'); room.disconnect(); } });

  // Chaque action vient d'un toucher : un refus du téléphone (caméra occupée…) laisse l'appel continuer
  const safe = (f) => async (...a) => { try { await f(...a); } catch { set({ note: 'failed' }); } };
  return {
    mic: safe(mic), cam: safe(cam), flip: safe(flip), speaker: safe(speaker), hold: safe(hold),
    record: safe(askRecording), answer: safe(answerRecording), refuse: () => { if (s.rec === 'peer') { say({ t: 'rec', a: 'stop' }); set({ rec: 'off' }); } },
    seen: () => set({ note: '' }), hang: () => room.disconnect(), close: () => { over = true; tape?.stop(); room.disconnect(); },
  };
}
