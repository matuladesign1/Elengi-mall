// Séance Elengi Live (LiveKit), sans interface. Deux rôles :
// - host : la boutique publie caméra et micro. Toute source vidéo que le navigateur voit peut servir : caméra avant ou
//   arrière d'un téléphone ou d'une tablette, webcam, carte d'acquisition HDMI/USB reliée à un appareil photo
//   professionnel, caméra virtuelle d'OBS. Choix du périphérique, de la qualité, coupure micro/caméra, pause.
// - viewer : le spectateur regarde seulement (jeton sans droit de publier).
// L'interface reçoit l'état à chaque changement (onChange) et appelle les actions renvoyées.
import { ConnectionQuality, Room, RoomEvent, Track, VideoPresets, createLocalTracks } from 'livekit-client';
import { EFFECTS, createEffectRunner } from './live-effects';

export { EFFECTS };

export const QUALITIES = {
  low: { label: '360p (réseau faible)', preset: VideoPresets.h360 },
  medium: { label: '540p', preset: VideoPresets.h540 },
  high: { label: '720p HD', preset: VideoPresets.h720 },
  full: { label: '1080p Full HD', preset: VideoPresets.h1080 },
};

// Filtres caméra au choix de la boutique : appliqués à l'image envoyée, donc vus par tous les spectateurs
export const FILTERS = {
  none: { label: 'Aucun', css: 'none' },
  natural: { label: 'Naturel', css: 'brightness(1.05) contrast(1.05) saturate(1.1)' },
  bright: { label: 'Lumineux', css: 'brightness(1.18) contrast(1.02) saturate(1.05)' },
  beauty: { label: 'Beauté', css: 'brightness(1.1) contrast(0.92) saturate(1.08) blur(0.6px)' },
  warm: { label: 'Chaud', css: 'sepia(0.22) saturate(1.3) brightness(1.04)' },
  cool: { label: 'Froid', css: 'saturate(0.9) hue-rotate(-14deg) brightness(1.04) contrast(1.05)' },
  vivid: { label: 'Éclatant', css: 'saturate(1.6) contrast(1.12)' },
  vintage: { label: 'Rétro', css: 'sepia(0.5) contrast(0.92) brightness(1.05) saturate(0.85)' },
  mono: { label: 'Noir et blanc', css: 'grayscale(1) contrast(1.1)' },
};

// Traitement LiveKit : la caméra passe par un canevas où le filtre est appliqué image par image
function filterProcessor(getCss, getEffect = () => 'none') {
  const fx = createEffectRunner();
  let vid = null; let canvas = null; let raf = 0; let alive = false;
  const p = {
    name: 'elengi-filter',
    processedTrack: undefined,
    async init({ track }) {
      alive = true;
      vid = document.createElement('video');
      vid.muted = true; vid.playsInline = true; vid.srcObject = new MediaStream([track]);
      await vid.play().catch(() => undefined);
      const set = track.getSettings?.() ?? {};
      canvas = document.createElement('canvas');
      canvas.width = set.width || vid.videoWidth || 1280; canvas.height = set.height || vid.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      const draw = () => {
        if (!alive) return;
        if (vid.videoWidth && (canvas.width !== vid.videoWidth || canvas.height !== vid.videoHeight)) { canvas.width = vid.videoWidth; canvas.height = vid.videoHeight; }
        ctx.filter = getCss();
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        ctx.filter = 'none';
        fx.draw(ctx, vid, canvas.width, canvas.height, getEffect());
        raf = vid.requestVideoFrameCallback ? vid.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
      };
      draw();
      p.processedTrack = canvas.captureStream(30).getVideoTracks()[0];
    },
    async restart(opts) { await p.destroy(); await p.init(opts); },
    async destroy() {
      alive = false;
      if (vid?.cancelVideoFrameCallback && raf) vid.cancelVideoFrameCallback(raf); else cancelAnimationFrame(raf);
      p.processedTrack?.stop(); p.processedTrack = undefined;
      if (vid) { vid.srcObject = null; vid = null; }
    },
  };
  return p;
}

export const LIVE_START = { phase: 'connecting', filter: 'none', effect: 'none', lost: false, weak: false, mic: true, cam: true, front: true, quality: 'high', paused: false,
  videoDevice: null, audioDevice: null, devices: { video: [], audio: [] }, hasVideo: false, error: '' };

export async function listDevices(ask = false) {
  if (ask) {
    // la liste n'a des noms qu'après une première autorisation
    try { const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); st.getTracks().forEach((t) => t.stop()); } catch { /* refus : liste sans noms */ }
  }
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  return {
    video: all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Caméra ${i + 1}` })),
    audio: all.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Micro ${i + 1}` })),
  };
}

function videoOpts(s) {
  const q = (QUALITIES[s.quality] ?? QUALITIES.high).preset;
  return { resolution: q.resolution, ...(s.videoDevice ? { deviceId: { exact: s.videoDevice } } : { facingMode: s.front ? 'user' : 'environment' }) };
}

export function startLive(creds, { role, video, onChange, onEnd, initial = {} }) {
  const room = new Room({ adaptiveStream: role !== 'host', dynacast: true });
  let s = { ...LIVE_START, ...initial, phase: 'connecting' };
  let over = false;
  const set = (p) => { s = { ...s, ...p }; onChange?.(s); };
  const me = () => room.localParticipant;

  function finish(kind) {
    if (over) return;
    over = true;
    set({ phase: kind });
    onEnd?.(kind);
  }

  // ---------- Spectateur : la vidéo et le son de la boutique ----------
  function attachRemote() {
    if (!video) return;
    let found = false;
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (!pub.track) continue;
        if (pub.kind === Track.Kind.Video) { pub.track.attach(video); found = true; }
        if (pub.kind === Track.Kind.Audio) { const el = pub.track.attach(); el.style.display = 'none'; document.body.appendChild(el); }
      }
    }
    set({ hasVideo: found });
  }

  // ---------- Boutique : caméra, micro, qualité ----------
  async function publishCamera() {
    const old = me().getTrackPublication(Track.Source.Camera);
    if (old?.track) await me().unpublishTrack(old.track, true);
    if (!s.cam) { set({ hasVideo: false }); return; }
    const [track] = await createLocalTracks({ video: videoOpts(s), audio: false });
    if (needsProcessor()) await track.setProcessor(makeProcessor()).catch(() => undefined);
    await me().publishTrack(track, { source: Track.Source.Camera, videoEncoding: (QUALITIES[s.quality] ?? QUALITIES.high).preset.encoding, simulcast: true });
    if (video) track.attach(video);
    const id = track.mediaStreamTrack?.getSettings?.().deviceId;
    set({ hasVideo: true, videoDevice: s.videoDevice ?? id ?? null });
  }
  async function publishMic() {
    await me().setMicrophoneEnabled(s.mic && !s.paused, s.audioDevice ? { deviceId: { exact: s.audioDevice } } : undefined);
  }

  const needsProcessor = () => (s.filter && s.filter !== 'none') || (s.effect && s.effect !== 'none');
  const makeProcessor = () => filterProcessor(() => FILTERS[s.filter]?.css ?? 'none', () => s.effect ?? 'none');
  async function syncProcessor() {
    const cam = me().getTrackPublication(Track.Source.Camera)?.track;
    if (!cam) return;
    if (!needsProcessor()) { if (cam.getProcessor?.()) await cam.stopProcessor?.().catch(() => undefined); return; }
    if (!cam.getProcessor?.()) await cam.setProcessor(makeProcessor()).catch(() => undefined);
  }

  const actions = {
    room,
    get state() { return s; },
    async mic(on) { set({ mic: on }); await publishMic(); },
    async cam(on) { set({ cam: on }); await publishCamera(); },
    async flip() { set({ front: !s.front, videoDevice: null }); await publishCamera(); },
    async device(kind, id) {
      if (kind === 'video') { set({ videoDevice: id || null }); await publishCamera(); }
      else { set({ audioDevice: id || null }); await publishMic(); }
    },
    // Filtre de couleur et effet (visage ou animé) : changement immédiat si le traitement tourne déjà, sinon il est branché
    async filter(name) { if (!FILTERS[name]) return; set({ filter: name }); await syncProcessor(); },
    async effect(name) { if (!EFFECTS[name]) return; set({ effect: name }); await syncProcessor(); },
    async quality(q) { if (!QUALITIES[q]) return; set({ quality: q }); await publishCamera(); },
    // Pause : image et son coupés pour les spectateurs, la diffusion reste ouverte
    async pause(on) {
      set({ paused: on });
      const cam = me().getTrackPublication(Track.Source.Camera);
      if (cam?.track) { if (on) await cam.mute(); else await cam.unmute(); }
      await publishMic();
    },
    async refreshDevices(ask) { const devices = await listDevices(ask); set({ devices }); return devices; },
    close() { finish('ended'); room.disconnect(); },
  };

  room
    .on(RoomEvent.Reconnecting, () => set({ lost: true }))
    .on(RoomEvent.Reconnected, () => set({ lost: false }))
    .on(RoomEvent.Disconnected, () => finish(s.phase === 'connecting' ? 'error' : 'ended'))
    .on(RoomEvent.ConnectionQualityChanged, (q, p) => { if (p.isLocal) set({ weak: q === ConnectionQuality.Poor }); })
    .on(RoomEvent.TrackSubscribed, attachRemote)
    .on(RoomEvent.TrackUnsubscribed, () => set({ hasVideo: [...room.remoteParticipants.values()].some((p) => [...p.trackPublications.values()].some((t) => t.kind === 'video' && t.track)) }))
    .on(RoomEvent.TrackMuted, (pub) => { if (role !== 'host' && pub.kind === 'video') set({ paused: true }); })
    .on(RoomEvent.TrackUnmuted, (pub) => { if (role !== 'host' && pub.kind === 'video') set({ paused: false }); })
    .on(RoomEvent.ParticipantDisconnected, () => { if (role !== 'host') attachRemote(); });

  (async () => {
    try {
      await room.connect(creds.url, creds.token, { autoSubscribe: role !== 'host' });
      if (role === 'host') {
        await publishCamera();
        await publishMic();
        set({ devices: await listDevices(false) });
      } else {
        attachRemote();
      }
      set({ phase: 'live' });
    } catch (e) {
      set({ error: e?.message ?? String(e) });
      finish('error');
    }
  })();
  return actions;
}
