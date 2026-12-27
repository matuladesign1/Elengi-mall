// Effets du live Elengi : filtres de visage (lunettes, couronne, oreilles…) et filtres animés (pluie de cœurs, étincelles…).
// Tout le dessin est fait ici, à la main, sur le canevas : aucune image ni aucun modèle d'effet d'une autre marque.
// Suivi du visage : MediaPipe Tasks Vision (Google), licence Apache-2.0 (vérifiée dans le paquet npm 1.5.0, fichier LICENSE),
// chargé à la demande depuis jsDelivr ; modèle face_landmarker de Google, licence Apache-2.0. Gratuit, sans compte.
const MP_VERSION = '1.5.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export const EFFECTS = {
  none: { label: 'Aucun', face: false },
  lunettes: { label: 'Lunettes stars', face: true },
  couronne: { label: 'Couronne', face: true },
  chat: { label: 'Chat', face: true },
  lapin: { label: 'Lapin', face: true },
  coeurs_yeux: { label: 'Yeux cœurs', face: true },
  joues: { label: 'Joues roses', face: true },
  bisous: { label: 'Bisous (ouvrez la bouche)', face: true },
  pluie_coeurs: { label: 'Pluie de cœurs', face: false },
  etincelles: { label: 'Étincelles', face: false },
  confettis: { label: 'Confettis', face: false },
  neige: { label: 'Neige', face: false },
  bulles: { label: 'Bulles', face: false },
};

let landmarkerPromise = null;
function loadLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = await import(/* webpackIgnore: true */ `${MP_BASE}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      const opts = (delegate) => ({ baseOptions: { modelAssetPath: MP_MODEL, delegate }, runningMode: 'VIDEO', numFaces: 2 });
      try { return await vision.FaceLandmarker.createFromOptions(files, opts('GPU')); } catch { return vision.FaceLandmarker.createFromOptions(files, opts('CPU')); }
    })().catch((e) => { landmarkerPromise = null; throw e; });
  }
  return landmarkerPromise;
}

// ---------- petits dessins ----------
function heart(ctx, x, y, size, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 40, size / 40);
  const g = ctx.createRadialGradient(-8, -10, 2, 0, 0, 34);
  g.addColorStop(0, '#FFC2D0'); g.addColorStop(0.45, color); g.addColorStop(1, '#8E0620');
  ctx.fillStyle = g; ctx.beginPath();
  ctx.moveTo(0, 14); ctx.bezierCurveTo(-30, -6, -22, -30, -6, -26); ctx.bezierCurveTo(-1, -25, 0, -20, 0, -17);
  ctx.bezierCurveTo(0, -20, 1, -25, 6, -26); ctx.bezierCurveTo(22, -30, 30, -6, 0, 14); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(-10, -16, 5, 3, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function sparkle(ctx, x, y, r, a) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#FFF6C8'; ctx.translate(x, y); ctx.beginPath();
  for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.28 : r; const an = (i / 8) * Math.PI * 2; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
const P = (lm, i, w, h) => ({ x: lm[i].x * w, y: lm[i].y * h });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- effets de visage (repères MediaPipe : 33/263 coins des yeux, 10 front, 152 menton, 234/454 tempes, 13/14 lèvres) ----------
function drawFace(ctx, lm, w, h, name, t, state) {
  const eR = P(lm, 33, w, h), eL = P(lm, 263, w, h), top = P(lm, 10, w, h), chin = P(lm, 152, w, h);
  const tR = P(lm, 234, w, h), tL = P(lm, 454, w, h), nose = P(lm, 1, w, h);
  const ang = Math.atan2(eL.y - eR.y, eL.x - eR.x);
  const faceW = dist(tR, tL); const faceH = dist(top, chin);
  const mid = { x: (eR.x + eL.x) / 2, y: (eR.y + eL.y) / 2 };
  ctx.save();
  if (name === 'lunettes') {
    ctx.translate(mid.x, mid.y); ctx.rotate(ang);
    const lw = faceW * 0.3, lh = faceW * 0.2, gap = dist(eR, eL) * 0.5;
    for (const sx of [-1, 1]) {
      const g = ctx.createLinearGradient(0, -lh, 0, lh); g.addColorStop(0, '#2a1145'); g.addColorStop(0.5, '#6a1b9a'); g.addColorStop(1, '#ff2d95');
      ctx.fillStyle = g; ctx.strokeStyle = '#FFD34D'; ctx.lineWidth = faceW * 0.022;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(sx * gap - lw / 2 + sx * lw * 0.08, -lh / 2, lw, lh, lh * 0.45); else ctx.ellipse(sx * gap + sx * lw * 0.08, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(sx * gap - lw * 0.15, -lh * 0.18, lw * 0.14, lh * 0.1, -0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#FFD34D'; ctx.lineWidth = faceW * 0.03; ctx.beginPath(); ctx.moveTo(-gap * 0.35, -lh * 0.1); ctx.quadraticCurveTo(0, -lh * 0.35, gap * 0.35, -lh * 0.1); ctx.stroke();
    sparkle(ctx, gap + lw * 0.45, -lh * 0.6, faceW * 0.06, 0.6 + 0.4 * Math.sin(t / 200));
  } else if (name === 'couronne') {
    ctx.translate(top.x, top.y - faceH * 0.08); ctx.rotate(ang);
    const cw = faceW * 0.9, ch = faceH * 0.38;
    const g = ctx.createLinearGradient(0, -ch, 0, 0); g.addColorStop(0, '#FFF3B0'); g.addColorStop(0.5, '#F5C542'); g.addColorStop(1, '#B8790E');
    ctx.fillStyle = g; ctx.strokeStyle = '#7A4A00'; ctx.lineWidth = faceW * 0.012;
    ctx.beginPath(); ctx.moveTo(-cw / 2, 0);
    const pts = [[-0.5, -0.55], [-0.3, -0.25], [-0.15, -0.8], [0, -0.3], [0.15, -0.8], [0.3, -0.25], [0.5, -0.55]];
    for (const [px, py] of pts) ctx.lineTo(px * cw, py * ch);
    ctx.lineTo(cw / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    [[-0.32, -0.12, '#FF2D55'], [0, -0.12, '#4DD2FF'], [0.32, -0.12, '#22C55E']].forEach(([px, py, c]) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(px * cw, py * ch, faceW * 0.035, 0, Math.PI * 2); ctx.fill(); });
    for (let i = 0; i < 3; i++) sparkle(ctx, (Math.sin(t / 400 + i * 2) * 0.5) * cw, -ch * (0.6 + 0.3 * Math.cos(t / 300 + i)), faceW * 0.05, 0.5 + 0.5 * Math.sin(t / 150 + i));
  } else if (name === 'chat' || name === 'lapin') {
    ctx.save(); ctx.translate(top.x, top.y); ctx.rotate(ang);
    const ew = faceW * (name === 'chat' ? 0.28 : 0.18), eh = faceH * (name === 'chat' ? 0.38 : 0.75);
    for (const sx of [-1, 1]) {
      ctx.save(); ctx.translate(sx * faceW * 0.27, -faceH * 0.05); ctx.rotate(sx * (name === 'chat' ? 0.35 : 0.12 + 0.05 * Math.sin(t / 300)));
      ctx.fillStyle = name === 'chat' ? '#3b2a20' : '#f4f1ee';
      ctx.beginPath();
      if (name === 'chat') { ctx.moveTo(-ew / 2, 0); ctx.lineTo(0, -eh); ctx.lineTo(ew / 2, 0); } else ctx.ellipse(0, -eh / 2, ew / 2, eh / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9ab8'; ctx.beginPath();
      if (name === 'chat') { ctx.moveTo(-ew / 4, -eh * 0.1); ctx.lineTo(0, -eh * 0.75); ctx.lineTo(ew / 4, -eh * 0.1); } else ctx.ellipse(0, -eh / 2, ew / 4, eh / 2.6, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    }
    ctx.restore();
    // nez et moustaches
    ctx.translate(nose.x, nose.y); ctx.rotate(ang);
    ctx.fillStyle = name === 'chat' ? '#2b1a12' : '#ff7aa8'; ctx.beginPath(); ctx.ellipse(0, 0, faceW * 0.05, faceW * 0.035, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,15,0.85)'; ctx.lineWidth = faceW * 0.008;
    for (const sx of [-1, 1]) for (const dy of [-0.02, 0.02, 0.06]) { ctx.beginPath(); ctx.moveTo(sx * faceW * 0.07, faceW * dy); ctx.lineTo(sx * faceW * 0.32, faceW * (dy * 2.2 - 0.02)); ctx.stroke(); }
  } else if (name === 'coeurs_yeux') {
    const r = lm[468] ? P(lm, 468, w, h) : eR, l = lm[473] ? P(lm, 473, w, h) : eL;
    const s = faceW * (0.2 + 0.03 * Math.sin(t / 140));
    heart(ctx, r.x, r.y, s, '#FF2F5B'); heart(ctx, l.x, l.y, s, '#FF2F5B');
  } else if (name === 'joues') {
    for (const i of [205, 425]) {
      const c = P(lm, i, w, h); const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, faceW * 0.14);
      g.addColorStop(0, 'rgba(255,105,150,0.55)'); g.addColorStop(1, 'rgba(255,105,150,0)'); ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y, faceW * 0.14, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 4; i++) sparkle(ctx, tR.x + (tL.x - tR.x) * (0.1 + 0.27 * i), top.y + faceH * (0.1 + 0.05 * Math.sin(t / 250 + i)), faceW * 0.04, 0.4 + 0.5 * Math.abs(Math.sin(t / 200 + i)));
  } else if (name === 'bisous') {
    const up = P(lm, 13, w, h), lo = P(lm, 14, w, h);
    const open = dist(up, lo) / faceH;
    if (open > 0.06 && t - (state.lastKiss ?? 0) > 180) { state.lastKiss = t; state.parts.push({ x: (up.x + lo.x) / 2, y: (up.y + lo.y) / 2, vx: (Math.random() - 0.5) * 2, vy: -2 - Math.random() * 2, s: faceW * (0.08 + Math.random() * 0.08), life: 0, c: ['#FF2F5B', '#FF6AB0', '#FF9A3D'][Math.floor(Math.random() * 3)] }); }
  }
  ctx.restore();
}

// ---------- effets animés sur toute l'image ----------
function stepParticles(ctx, w, h, name, state, t) {
  const want = { pluie_coeurs: 22, etincelles: 26, confettis: 60, neige: 70, bulles: 24 }[name] ?? 0;
  while (state.ambient.length < want) {
    state.ambient.push({ x: Math.random() * w, y: name === 'bulles' ? h + Math.random() * h : -Math.random() * h, s: 6 + Math.random() * 16, v: 0.6 + Math.random() * 1.8,
      ph: Math.random() * 6.28, c: ['#FF2D55', '#FFD34D', '#22C55E', '#4DD2FF', '#B04BFF', '#FF6A00'][Math.floor(Math.random() * 6)] });
  }
  for (const p of state.ambient) {
    if (name === 'bulles') { p.y -= p.v * 1.4; p.x += Math.sin(t / 600 + p.ph) * 0.6; if (p.y < -30) { p.y = h + 20; p.x = Math.random() * w; } }
    else { p.y += p.v * (name === 'neige' ? 0.8 : 1.6); p.x += Math.sin(t / 700 + p.ph) * (name === 'neige' ? 0.8 : 0.5); if (p.y > h + 30) { p.y = -20; p.x = Math.random() * w; } }
    const k = w / 400;
    if (name === 'pluie_coeurs') heart(ctx, p.x, p.y, p.s * 1.8 * k, p.c === '#FFD34D' ? '#FF6AB0' : '#FF2F5B');
    else if (name === 'etincelles') sparkle(ctx, p.x, p.y, p.s * 0.9 * k, 0.3 + 0.7 * Math.abs(Math.sin(t / 250 + p.ph)));
    else if (name === 'confettis') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t / 300 + p.ph); ctx.fillStyle = p.c; ctx.fillRect(-p.s * 0.4 * k, -p.s * 0.15 * k, p.s * 0.8 * k, p.s * 0.3 * k); ctx.restore(); }
    else if (name === 'neige') { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.22 * k, 0, Math.PI * 2); ctx.fill(); }
    else if (name === 'bulles') { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.9 * k, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = 'rgba(180,220,255,0.18)'; ctx.fill(); }
  }
  // cœurs lancés par les bisous
  state.parts = state.parts.filter((p) => p.life < 60);
  for (const p of state.parts) { p.life++; p.x += p.vx; p.y += p.vy; p.vy -= 0.02; ctx.save(); ctx.globalAlpha = 1 - p.life / 60; heart(ctx, p.x, p.y, p.s * (1 + p.life / 80), p.c); ctx.restore(); }
}

// Dessine l'effet choisi sur l'image déjà filtrée. Le suivi du visage tourne une image sur deux pour ménager le téléphone.
export function createEffectRunner() {
  const state = { ambient: [], parts: [], lm: [], frame: 0, lastName: 'none', landmarker: null, loading: false };
  return {
    draw(ctx, video, w, h, name) {
      if (!name || name === 'none') { state.ambient = []; return; }
      if (name !== state.lastName) { state.ambient = []; state.lastName = name; }
      const t = performance.now();
      const fx = EFFECTS[name];
      if (fx?.face) {
        if (!state.landmarker && !state.loading) { state.loading = true; loadLandmarker().then((l) => { state.landmarker = l; }).catch(() => undefined).finally(() => { state.loading = false; }); }
        if (state.landmarker && state.frame++ % 2 === 0) {
          try { state.lm = state.landmarker.detectForVideo(video, t)?.faceLandmarks ?? []; } catch { /* image pas prête */ }
        }
        for (const lm of state.lm) drawFace(ctx, lm, w, h, name, t, state);
      }
      stepParticles(ctx, w, h, name, state, t);
    },
  };
}
