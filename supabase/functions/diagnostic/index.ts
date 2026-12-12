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

async function run() {
  const sb = admin();
  const { data } = await sb.from('platform_settings').delete().eq('key', 'diagnostic').select('value');
  if (!data?.length) return false;
  const opts = (data[0].value ?? {}) as { image?: string };
  log(`secrets IA : DeepSeek ${deepseekKey() ? 'présent' : 'absent'} · Gemini ${env('GEMINI_API_KEY') || env('GOOGLE_GEMINI_API_KEY') ? 'présent' : 'absent'} · OpenAI ${env('OPENAI_API_KEY') ? 'présent' : 'absent'} · Anthropic ${env('ANTHROPIC_API_KEY') ? 'présent' : 'absent'}`);
  log(`appels LiveKit : URL ${env('LIVEKIT_URL') ? 'présente' : 'absente'} · clé ${env('LIVEKIT_API_KEY') ? 'présente' : 'absente'} · secret ${env('LIVEKIT_API_SECRET') ? 'présent' : 'absent'}`);
  const stripe = Object.keys(Deno.env.toObject()).filter((n) => /STRIPE/i.test(n));
  log(`paiements : secrets Stripe ${stripe.length ? stripe.join(', ') : 'aucun'} · CinetPay ${env('CINETPAY_API_KEY') ? 'présent' : 'absent'}`);
  if (!deepseekKey()) return true;
  await timed('texte', () => chat('Translate into English: « Bonjour, je cherche 50 sacs de ciment livrés à Kinshasa. »'));
  if (opts.image) {
    const [bucket, ...rest] = opts.image.split('/');
    const { data: blob } = await sb.storage.from(bucket).download(rest.join('/'));
    if (blob) {
      const type = blob.type || 'image/jpeg';
      const data64 = b64(new Uint8Array(await blob.arrayBuffer()));
      await timed('photo', () => chat([
        { type: 'image_url', image_url: { url: `data:${type};base64,${data64}` } },
        { type: 'text', text: 'Name the main product in this photo in at most 6 French words.' },
      ]));
    } else log('photo : image introuvable');
  }
  await timed('vocal', async () => {
    const form = new FormData();
    form.append('file', new Blob([tone()], { type: 'audio/wav' }), 'audio.wav');
    const r = await fetch('https://api.deepseek.com/v1/tools/asr', { method: 'POST', headers: { Authorization: `Bearer ${deepseekKey()}` }, body: form });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
    return `durée ${d.duration_ms ?? '?'} ms, texte « ${String(d.text ?? '')} »`;
  });
  return true;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  const ran = await run().catch((e) => { log(`erreur : ${e instanceof Error ? e.message : String(e)}`); return true; });
  return new Response(JSON.stringify({ ok: true, ran }), { headers: { 'Content-Type': 'application/json' } });
});
