// Elengi Mall · Diagnostic des services (fonction « diagnostic »)
// Ne fait rien tant que l'administration n'a pas ajouté la ligne « diagnostic » dans platform_settings ;
// cette ligne est retirée aussitôt, puis un essai réel de chaque service est fait. Les résultats vont dans les
// journaux de la fonction ; aucune clé n'y est écrite, seulement des noms de secrets et des durées.
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const firstKey = (raw: string) => {
  try { const o = JSON.parse(raw); return String(o.default ?? Object.values(o)[0] ?? ''); } catch { return ''; }
};
const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS')), { auth: { persistSession: false } });
const log = (s: string) => console.log(`[diagnostic] ${s}`);

function deepseekKey() {
  if (env('DEEPSEEK_API_KEY')) return env('DEEPSEEK_API_KEY').trim();
  const name = Object.keys(Deno.env.toObject()).find((n) => /DEEP.?SEEK/i.test(n) && /KEY/i.test(n));
  return name ? env(name).trim() : '';
}
const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
function tone() { // 1,5 s de son à 16 kHz, en WAV, comme les messages vocaux de l'application
  const n = 24000, b = new Uint8Array(44 + n * 2), w = new DataView(b.buffer);
  const put = (at: number, s: string) => { for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); w.setUint32(4, 36 + n * 2, true); put(8, 'WAVE'); put(12, 'fmt '); w.setUint32(16, 16, true);
  w.setUint16(20, 1, true); w.setUint16(22, 1, true); w.setUint32(24, 16000, true); w.setUint32(28, 32000, true);
  w.setUint16(32, 2, true); w.setUint16(34, 16, true); put(36, 'data'); w.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) w.setInt16(44 + 2 * i, Math.round(Math.sin((2 * Math.PI * 440 * i) / 16000) * 6000), true);
  return b;
}
async function timed(name: string, f: () => Promise<string>) {
  const t = Date.now();
  try { const out = await f(); log(`${name} : OK en ${Date.now() - t} ms · ${out.slice(0, 140)}`); }
  catch (e) { log(`${name} : ÉCHEC en ${Date.now() - t} ms · ${e instanceof Error ? e.message : String(e)}`); }
}
async function chat(content: unknown, maxTokens = 120) {
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${deepseekKey()}` },
    body: JSON.stringify({ model: env('DEEPSEEK_MODEL') || 'deepseek-flash', max_tokens: maxTokens, thinking: { type: 'disabled' }, stream: false,
      messages: [{ role: 'system', content: 'Reply briefly.' }, { role: 'user', content }] }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
  return `${d.model ?? '?'} → ${String(d.choices?.[0]?.message?.content ?? '').trim()}`;
}

// Jeton LiveKit signé avec le secret du projet (même méthode que la fonction call-token)
async function lkToken(grants: Record<string, unknown>, sub = 'diagnostic') {
  const enc = new TextEncoder();
  const u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const t = Math.floor(Date.now() / 1000);
  const head = u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const claims = u(enc.encode(JSON.stringify({ iss: env('LIVEKIT_API_KEY').trim(), sub, name: 'Diagnostic', nbf: t - 10, exp: t + 600, video: grants })));
  const key = await crypto.subtle.importKey('raw', enc.encode(env('LIVEKIT_API_SECRET').trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${head}.${claims}.${u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${claims}`))))}`;
}
// Essai réel de LiveKit : la clé et le secret ouvrent l'API des salles, et un jeton d'appel est accepté par le serveur
async function livekit() {
  const raw = env('LIVEKIT_URL').trim();
  if (!raw || !env('LIVEKIT_API_KEY') || !env('LIVEKIT_API_SECRET')) { log('livekit : secrets incomplets'); return; }
  let host = '';
  try { host = new URL(raw.replace(/^wss?:/i, 'https:')).host; } catch { log('livekit : LIVEKIT_URL illisible'); return; }
  log(`livekit : adresse en ${raw.split(':')[0]}, serveur LiveKit Cloud ${/\.livekit\.cloud$/i.test(host) ? 'oui' : 'non'}, espaces ${raw !== env('LIVEKIT_URL') ? 'autour (retirés)' : 'aucun'}`);
  log(`livekit : clé ${/^API[A-Za-z0-9]+$/.test(env('LIVEKIT_API_KEY').trim()) ? 'au bon format' : 'format inhabituel'} · espaces clé ${env('LIVEKIT_API_KEY') !== env('LIVEKIT_API_KEY').trim() ? 'oui' : 'non'} · espaces secret ${env('LIVEKIT_API_SECRET') !== env('LIVEKIT_API_SECRET').trim() ? 'oui' : 'non'}`);
  await timed('livekit salles', async () => {
    const r = await fetch(`https://${host}/twirp/livekit.RoomService/ListRooms`, {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${await lkToken({ roomList: true, roomCreate: true })}` }, body: '{}',
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${r.status} ${d?.msg ?? d?.code ?? ''}`);
    return `${(d.rooms ?? []).length} salle(s) ouverte(s)`;
  });
  await timed('livekit création de salle', async () => {
    const r = await fetch(`https://${host}/twirp/livekit.RoomService/CreateRoom`, {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${await lkToken({ roomCreate: true })}` },
      body: JSON.stringify({ name: 'diagnostic-elengi', empty_timeout: 60 }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${r.status} ${d?.msg ?? d?.code ?? ''}`);
    return `salle ${d.name ?? '?'} prête`;
  });
  await timed('livekit jeton d\'appel', async () => {
    const tok = await lkToken({ room: 'diagnostic-elengi', roomJoin: true, canPublish: true, canSubscribe: true }, 'diagnostic-user');
    const r = await fetch(`https://${host}/rtc/validate?access_token=${tok}&auto_subscribe=1&protocol=15`);
    const txt = (await r.text()).slice(0, 80);
    if (!r.ok) throw new Error(`${r.status} ${txt}`);
    return `accepté (${txt.trim() || r.status})`;
  });
  await fetch(`https://${host}/twirp/livekit.RoomService/DeleteRoom`, {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${await lkToken({ roomCreate: true })}` },
    body: JSON.stringify({ room: 'diagnostic-elengi' }),
  }).catch(() => undefined);
}

async function run() {
  const sb = admin();
  const { data } = await sb.from('platform_settings').delete().eq('key', 'diagnostic').select('value');
  if (!data?.length) return false;
  const opts = (data[0].value ?? {}) as { image?: string; names_only?: boolean; livekit?: boolean };
  log(`secrets IA : DeepSeek ${deepseekKey() ? 'présent' : 'absent'} · Gemini ${env('GEMINI_API_KEY') || env('GOOGLE_GEMINI_API_KEY') ? 'présent' : 'absent'} · OpenAI ${env('OPENAI_API_KEY') ? 'présent' : 'absent'} · Anthropic ${env('ANTHROPIC_API_KEY') ? 'présent' : 'absent'}`);
  log(`appels LiveKit : URL ${env('LIVEKIT_URL') ? 'présente' : 'absente'} · clé ${env('LIVEKIT_API_KEY') ? 'présente' : 'absente'} · secret ${env('LIVEKIT_API_SECRET') ? 'présent' : 'absent'}`);
  // Noms (jamais les valeurs) des secrets ajoutés par l'équipe, hors variables fournies par Supabase
  const own = Object.keys(Deno.env.toObject()).filter((n) => !/^(SUPABASE_|SB_|DENO_|EDGE_|PATH$|HOME$|HOSTNAME$|PWD$|LANG$|TZ$|NO_COLOR$|EXECUTION_ID$|VERBOSE$|PORT$)/.test(n)).sort();
  log(`noms des secrets ajoutés : ${own.join(', ') || 'aucun'}`);
  const stripe = Object.keys(Deno.env.toObject()).filter((n) => /STRIPE/i.test(n));
  log(`paiements : secrets Stripe ${stripe.length ? stripe.join(', ') : 'aucun'} · CinetPay ${env('CINETPAY_API_KEY') ? 'présent' : 'absent'}`);
  if (opts.livekit) { await livekit(); return true; }
  if (opts.names_only) return true;
  let img: { type: string; data: string } | null = null;
  if (opts.image) {
    const [bucket, ...rest] = opts.image.split('/');
    const { data: blob } = await sb.storage.from(bucket).download(rest.join('/'));
    if (blob) img = { type: blob.type || 'image/jpeg', data: b64(new Uint8Array(await blob.arrayBuffer())) };
  }
  const TXT = 'Translate into English: « Bonjour, je cherche 50 sacs de ciment livrés à Kinshasa. »';
  const PIC = 'Name the main product in this photo in at most 6 French words.';
  const pic = () => [{ type: 'image_url', image_url: { url: `data:${img!.type};base64,${img!.data}` } }, { type: 'text', text: PIC }];
  // Prestataires au format OpenAI : liste des modèles, puis essais réels
  const compat = async (name: string, base: string, key: string, text: string, vision: string, extra: Record<string, string> = {}) => {
    const h = { 'content-type': 'application/json', Authorization: `Bearer ${key}`, ...extra };
    const go = async (model: string, content: unknown) => {
      const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers: h,
        body: JSON.stringify({ model, max_tokens: 120, messages: [{ role: 'system', content: 'Reply briefly.' }, { role: 'user', content }] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
      return `${d.model ?? model} → ${String(d.choices?.[0]?.message?.content ?? '').trim()}`;
    };
    await timed(`${name} texte (${text})`, () => go(text, TXT));
    if (img && vision) await timed(`${name} photo (${vision})`, () => go(vision, pic()));
  };
  const models = async (base: string, key: string) => {
    const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
    return (d.data ?? []).map((m: { id: string }) => String(m.id)) as string[];
  };

  const groq = env('GROQ_API_KEY').trim();
  if (groq) {
    const base = 'https://api.groq.com/openai/v1';
    let ids: string[] = [];
    try { ids = await models(base, groq); log(`groq modèles : ${ids.sort().join(', ')}`); } catch (e) { log(`groq modèles : ÉCHEC · ${(e as Error).message}`); }
    const text = ids.find((n) => /llama-3\.1-8b-instant/.test(n)) ?? ids.find((n) => /gpt-oss-20b/.test(n)) ?? ids.find((n) => /llama/.test(n)) ?? 'llama-3.1-8b-instant';
    const vision = ids.find((n) => /llama-4-scout/.test(n)) ?? ids.find((n) => /llama-4|vision|maverick/.test(n)) ?? '';
    await compat('groq', base, groq, text, vision);
    const asr = ids.find((n) => /whisper-large-v3-turbo/.test(n)) ?? ids.find((n) => /whisper/.test(n)) ?? 'whisper-large-v3-turbo';
    await timed(`groq vocal (${asr})`, async () => {
      const form = new FormData();
      form.append('file', new Blob([tone()], { type: 'audio/wav' }), 'audio.wav');
      form.append('model', asr);
      const r = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${groq}` }, body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
      return `texte « ${String(d.text ?? '')} »`;
    });
  }

  const orKey = env('OPENROUTER_API_KEY').trim();
  if (orKey) {
    const base = 'https://openrouter.ai/api/v1';
    await timed('openrouter compte', async () => {
      const r = await fetch(`${base}/key`, { headers: { Authorization: `Bearer ${orKey}` } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
      const k = d.data ?? {};
      return `offre gratuite ${k.is_free_tier} · limite ${k.limit} · restant ${k.limit_remaining} · utilisé ${k.usage}`;
    });
    let ids: string[] = [];
    try { ids = await models(base, orKey); } catch (e) { log(`openrouter modèles : ÉCHEC · ${(e as Error).message}`); }
    const free = ids.filter((n) => n.endsWith(':free'));
    log(`openrouter : ${ids.length} modèles, gratuits : ${free.slice(0, 40).join(', ')}`);
    const text = ids.find((n) => n === 'google/gemini-2.5-flash-lite') ?? ids.find((n) => /gemini.*flash-lite/.test(n) && !n.endsWith(':free')) ?? 'openrouter/auto';
    await compat('openrouter', base, orKey, text, text, { 'HTTP-Referer': 'https://elengi-mall-admin.vercel.app', 'X-Title': 'Elengi Mall' });
  }

  const gem = env('GEMINI_API_KEY').trim() || env('GOOGLE_GEMINI_API_KEY').trim();
  if (gem) {
    const go = async (parts: unknown[]) => {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gem },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 300, thinkingConfig: { thinkingLevel: 'minimal' } } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
      return (d.candidates?.[0]?.content?.parts ?? []).filter((x: { thought?: boolean }) => !x.thought).map((x: { text?: string }) => x.text ?? '').join('').trim();
    };
    await timed('gemini texte', () => go([{ text: TXT }]));
    if (img) await timed('gemini photo', () => go([{ inline_data: { mime_type: img!.type, data: img!.data } }, { text: PIC }]));
  }
  if (deepseekKey()) await timed('deepseek texte', () => chat(TXT));
  return true;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  const ran = await run().catch((e) => { log(`erreur : ${e instanceof Error ? e.message : String(e)}`); return true; });
  return new Response(JSON.stringify({ ok: true, ran }), { headers: { 'Content-Type': 'application/json' } });
});
