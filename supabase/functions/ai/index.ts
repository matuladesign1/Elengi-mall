// ELENGI · IA : traduction des messages, transcription vocale, recherche par photo.
// Prestataires configurables (secrets Supabase) : GOOGLE_TRANSLATE_API_KEY ou ANTHROPIC_API_KEY (traduction),
// TRANSCRIBE_API_KEY (+ TRANSCRIBE_API_URL, TRANSCRIBE_MODEL ; API compatible Whisper), ANTHROPIC_API_KEY (photo).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const LANGS: Record<string, string> = { fr: 'French', en: 'English', ln: 'Lingala', sw: 'Swahili' };
const mask = (t: string) =>
  t.replace(/(\+|00)\s?\d([-\s.]?\d){7,13}/g, '[numéro masqué]').replace(/0[-\s.]?[89]\d([-\s.]?\d){7}/g, '[numéro masqué]');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
  const { data } = await db.auth.getUser(auth.replace('Bearer ', ''));
  if (!data.user) return json({ error: 'unauthorized' }, 401);
  try {
    const body = await req.json();
    if (body.action === 'translate') return await translateMessage(db, body.message_id, body.target);
    if (body.action === 'transcribe') return await transcribe(db, body);
    if (body.action === 'image_search') return await imageSearch(body.image_base64, body.media_type, body.lang);
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: msg }, msg.endsWith('_not_configured') ? 503 : 502);
  }
});

const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));

async function translateMessage(db: SupabaseClient, id: string, target: string) {
  if (!LANGS[target]) return json({ error: 'invalid_target' }, 400);
  // La lecture passe par les règles d'accès : seules les parties de la conversation obtiennent le message.
  const { data: m } = await db.from('messages').select('id, body, lang, translations').eq('id', id).maybeSingle();
  if (!m) return json({ error: 'not_found' }, 404);
  const source = m.body || m.translations?.transcript;
  if (!source) return json({ error: 'empty_message' }, 400);
  if (m.translations?.[target]) return json({ text: m.translations[target], cached: true });
  if (m.lang === target && m.body) return json({ text: m.body, same: true });
  const text = await translateText(source, m.lang, target);
  await admin().from('messages').update({ translations: { ...(m.translations ?? {}), [target]: text } }).eq('id', m.id);
  return json({ text });
}

async function translateText(text: string, source: string | null, target: string) {
  if (env('GOOGLE_TRANSLATE_API_KEY')) {
    const r = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${env('GOOGLE_TRANSLATE_API_KEY')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, target, format: 'text', ...(source && LANGS[source] ? { source } : {}) }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d?.error?.message ?? 'translation_failed');
    return d.data.translations[0].translatedText as string;
  }
  if (env('ANTHROPIC_API_KEY')) {
    return await claude([{ type: 'text', text }],
      `Translate this marketplace chat message into ${LANGS[target]}. Keep numbers, prices, units, product names and any [numéro masqué] or [e-mail masqué] markers unchanged. Reply with the translation only.`);
  }
  throw new Error('translation_not_configured');
}

async function transcribe(db: SupabaseClient, body: { message_id?: string; audio_base64?: string; mime?: string; lang?: string }) {
  const key = env('TRANSCRIBE_API_KEY');
  if (!key) throw new Error('transcription_not_configured');
  let file: Blob; let msg: { id: string; translations: Record<string, string> } | null = null;
  if (body.message_id) {
    const { data: m } = await db.from('messages').select('id, media_path, translations, lang').eq('id', body.message_id).eq('kind', 'voice').maybeSingle();
    if (!m?.media_path) return json({ error: 'not_found' }, 404);
    if (m.translations?.transcript) return json({ text: m.translations.transcript, cached: true });
    const { data: blob } = await db.storage.from('chat-media').download(m.media_path);
    if (!blob) return json({ error: 'not_found' }, 404);
    file = blob; msg = m; body.lang ??= m.lang;
  } else if (body.audio_base64 && body.audio_base64.length < 8_000_000) {
    file = new Blob([Uint8Array.from(atob(body.audio_base64), (c) => c.charCodeAt(0))], { type: body.mime || 'audio/m4a' });
  } else return json({ error: 'invalid_audio' }, 400);
  const form = new FormData();
  form.append('file', file, 'audio.m4a');
  form.append('model', env('TRANSCRIBE_MODEL') || 'whisper-1');
  if (body.lang && LANGS[body.lang]) form.append('language', body.lang);
  const r = await fetch(env('TRANSCRIBE_API_URL') || 'https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message ?? 'transcription_failed');
  const text = mask(String(d.text ?? '').trim());
  if (msg) await admin().from('messages').update({ translations: { ...(msg.translations ?? {}), transcript: text } }).eq('id', msg.id);
  return json({ text });
}

async function imageSearch(b64: string, mediaType = 'image/jpeg', lang = 'fr') {
  if (!env('ANTHROPIC_API_KEY')) throw new Error('image_search_not_configured');
  if (!b64 || b64.length > 6_000_000) return json({ error: 'invalid_image' }, 400);
  const out = await claude([
    { type: 'image', source: { type: 'base64', media_type: mediaType, data: b64 } },
    { type: 'text', text: 'What product is this?' },
  ], `You help buyers of a B2B marketplace in Central Africa find products from a photo. Reply only with JSON {"query":"3 to 6 search words in French","label":"short product name in ${LANGS[lang] ?? 'French'}"}.`, 200);
  const found = out.match(/\{[\s\S]*\}/);
  return json(found ? JSON.parse(found[0]) : { query: out });
}

async function claude(content: unknown[], system: string, maxTokens = 1024) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env('ANTHROPIC_MODEL') || 'claude-haiku-5-5', max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message ?? 'ai_failed');
  return (d.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
}
