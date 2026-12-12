// Elengi Mall · IA (fonction « ai »)
//   translate       traduit un message d'une conversation (mis en cache dans le message)
//   translate_text  traduit un brouillon pendant la saisie (traduction en direct) ; rien n'est enregistré
//   transcribe      transcrit un message vocal ou une recherche vocale
//   image_search    reconnaît le produit d'une photo → mots-clés et catégorie du catalogue
//   image_ask       « Demander à l'IA » sur une photo : réponse et mots-clés
//   sourcing        Mode IA : besoin de l'acheteur → recherches dans le vrai catalogue → réponse qui ne cite que ces produits
//   assistant       réponse automatique d'une boutique (si elle l'a activée), fondée uniquement sur ses données publiques
//   status          prestataires configurés, pour l'affichage dans l'application
// Prestataires (secrets Supabase), essayés dans cet ordre, le suivant prenant le relais si l'un ne répond pas :
//   GROQ_API_KEY (+ GROQ_MODEL ; texte seulement, le plus rapide), GEMINI_API_KEY ou GOOGLE_GEMINI_API_KEY (+ GEMINI_MODEL),
//   OPENROUTER_API_KEY (+ OPENROUTER_MODEL), DEEPSEEK_API_KEY (+ DEEPSEEK_MODEL), OPENAI_API_KEY (+ OPENAI_MODEL),
//   ANTHROPIC_API_KEY (+ ANTHROPIC_MODEL). Les photos ne vont qu'aux prestataires qui lisent les images.
//   AI_PROVIDER_ORDER (facultatif, ex. « gemini,groq ») change l'ordre.
// Traduction : GOOGLE_TRANSLATE_API_KEY (facultatif), sinon le premier prestataire ci-dessus.
// Messages vocaux : Groq (Whisper, tous formats) ; sinon DeepSeek (WAV ou Ogg Opus) ;
//   sinon TRANSCRIBE_API_KEY (+ TRANSCRIBE_API_URL, TRANSCRIBE_MODEL ; API compatible Whisper) ou OPENAI_API_KEY.
// Sans prestataire, l'action répond 503 « *_not_configured » : l'application l'indique, rien n'est simulé.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const firstKey = (raw: string) => {
  try { const o = JSON.parse(raw); return String(o.default ?? Object.values(o)[0] ?? ''); } catch { return ''; }
};
const anonKey = () => env('SUPABASE_ANON_KEY') || firstKey(env('SUPABASE_PUBLISHABLE_KEYS'));
const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS'));
const admin = () => createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });

const LANGS: Record<string, string> = {
  fr: 'French', en: 'English', ln: 'Lingala', sw: 'Swahili', zh: 'Simplified Chinese',
  ar: 'Arabic', pt: 'Portuguese', es: 'Spanish', tr: 'Turkish', hi: 'Hindi',
};
// Appels payés autorisés par compte et par 24 heures (protège la plateforme des abus)
const QUOTA: Record<string, number> = {
  translate: 600, translate_text: 500, transcribe: 200, image_search: 80, image_ask: 40, sourcing: 100, assistant: 400,
};
const mask = (t: string) =>
  t.replace(/(\+|00)\s?\d([-\s.]?\d){7,13}/g, '[numéro masqué]').replace(/0[-\s.]?[89]\d([-\s.]?\d){7}/g, '[numéro masqué]');

class Fail extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
type Ctx = { uid: string; action: string; units: number; db: SupabaseClient };
type Category = { id: string; slug: string; parent_id: string | null; name: Record<string, string> | null };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(env('SUPABASE_URL'), anonKey(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (!data.user) return json({ error: 'unauthorized' }, 401);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const action = String(body?.action ?? '');
  if (action === 'status') return json(status());
  if (!(action in QUOTA)) return json({ error: 'unknown_action' }, 400);
  const ctx: Ctx = { uid: data.user.id, action, units: 0, db };
  try {
    await checkQuota(ctx);
    return json(await run(ctx, body));
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.code }, e.status);
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[ai:${action}]`, msg);
    if (msg.endsWith('_not_configured')) return json({ error: msg }, 503);
    return json({ error: 'ai_failed' }, 502);
  } finally {
    if (ctx.units > 0) {
      await admin().from('ai_usage').insert({ user_id: ctx.uid, action, units: Math.min(ctx.units, 100) });
    }
  }
});

function status() {
  const on = providers().length > 0;
  return {
    translate: on || !!env('GOOGLE_TRANSLATE_API_KEY'),
    transcribe: !!(groqKey() || deepseekKey() || whisperKey()),
    vision: on, sourcing: on, assistant: on,
    providers: providers(),
  };
}

async function checkQuota(ctx: Ctx) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { data, error } = await admin().from('ai_usage').select('units')
    .eq('user_id', ctx.uid).eq('action', ctx.action).gte('created_at', since).limit(1000);
  if (error) return; // le comptage ne doit pas bloquer le service
  const used = (data ?? []).reduce((n: number, r: { units: number | null }) => n + (r.units ?? 1), 0);
  if (used >= QUOTA[ctx.action]) throw new Fail(429, 'quota_exceeded');
}

function run(ctx: Ctx, b: Record<string, unknown>) {
  switch (ctx.action) {
    case 'translate': return translateMessage(ctx, String(b.message_id ?? ''), String(b.target ?? ''));
    case 'translate_text': return translateDraft(ctx, b);
    case 'transcribe': return transcribe(ctx, b);
    case 'image_search': return imageSearch(ctx, b);
    case 'image_ask': return imageAsk(ctx, b);
    case 'sourcing': return sourcing(ctx, b);
    case 'assistant': return assistant(ctx, String(b.conversation_id ?? ''));
  }
  throw new Fail(400, 'unknown_action');
}

// ---------------------------------------------------------------- Traduction
async function translateMessage(ctx: Ctx, id: string, target: string) {
  if (!LANGS[target]) throw new Fail(400, 'invalid_target');
  // Lecture soumise aux règles d'accès : seules les parties de la conversation obtiennent le message
  const { data: m } = await ctx.db.from('messages').select('id, body, lang, translations').eq('id', id).maybeSingle();
  if (!m) throw new Fail(404, 'not_found');
  const source = m.body || m.translations?.transcript;
  if (!source) throw new Fail(400, 'empty_message');
  if (m.translations?.[target]) return { text: m.translations[target], cached: true };
  if (m.lang === target && m.body) return { text: m.body, same: true };
  const text = await translateText(ctx, source, m.lang, target);
  await admin().from('messages').update({ translations: { ...(m.translations ?? {}), [target]: text } }).eq('id', m.id);
  return { text };
}

async function translateDraft(ctx: Ctx, b: Record<string, unknown>) {
  const text = String(b.text ?? '').trim();
  const target = String(b.target ?? '');
  if (!LANGS[target]) throw new Fail(400, 'invalid_target');
  if (!text) return { text: '' };
  if (text.length > 1500) throw new Fail(400, 'too_long');
  const source = LANGS[String(b.source ?? '')] ? String(b.source) : null;
  if (source === target) return { text, same: true };
  return { text: await translateText(ctx, text, source, target) };
}

// Traductions récentes gardées en mémoire : le même texte n'est pas retraduit
const tCache = new Map<string, string>();
async function translateText(ctx: Ctx, text: string, source: string | null, target: string) {
  const key = `${source ?? ''}>${target}:${text}`;
  const hit = tCache.get(key);
  if (hit) return hit;
  const out = await translateFresh(ctx, text, source, target);
  if (tCache.size > 500) tCache.delete(tCache.keys().next().value as string);
  tCache.set(key, out);
  return out;
}

async function translateFresh(ctx: Ctx, text: string, source: string | null, target: string) {
  const google = env('GOOGLE_TRANSLATE_API_KEY');
  if (google) {
    ctx.units++;
    const r = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${google}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, target, format: 'text', ...(source ? { source } : {}) }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d?.error?.message ?? 'translation_failed');
    return String(d.data.translations[0].translatedText);
  }
  if (providers().length) {
    return await claude(ctx, [{ type: 'text', text }],
      `Translate the user's marketplace chat message ${source ? `from ${LANGS[source]} ` : ''}into ${LANGS[target]}. ` +
      'Keep numbers, prices, units, codes, product names and any [numéro masqué] or [e-mail masqué] markers unchanged. ' +
      'Reply with the translation only, without comments.', 800);
  }
  throw new Error('translation_not_configured');
}

// ---------------------------------------------------------------- Transcription
const whisperKey = () => env('TRANSCRIBE_API_KEY') || env('OPENAI_API_KEY');
async function transcribe(ctx: Ctx, b: Record<string, unknown>) {
  if (!groqKey() && !deepseekKey() && !whisperKey()) throw new Error('transcription_not_configured');
  let file: Blob;
  let msg: { id: string; translations: Record<string, string> | null } | null = null;
  let lang = typeof b.lang === 'string' ? b.lang : null;
  if (b.message_id) {
    const { data: m } = await ctx.db.from('messages').select('id, media_path, translations, lang')
      .eq('id', String(b.message_id)).eq('kind', 'voice').maybeSingle();
    if (!m?.media_path) throw new Fail(404, 'not_found');
    if (m.translations?.transcript) return { text: m.translations.transcript, cached: true };
    const { data: blob } = await ctx.db.storage.from('chat-media').download(m.media_path);
    if (!blob) throw new Fail(404, 'not_found');
    file = blob; msg = m; lang = lang ?? m.lang;
  } else if (typeof b.audio_base64 === 'string' && b.audio_base64.length > 0 && b.audio_base64.length < 12_000_000) {
    file = new Blob([Uint8Array.from(atob(b.audio_base64), (c) => c.charCodeAt(0))], { type: String(b.mime || 'audio/wav') });
  } else throw new Fail(400, 'invalid_audio');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = audioKind(bytes);
  let text = '';
  const tries: (() => Promise<string>)[] = [];
  if (groqKey() && bytes.length <= 24 * 1024 * 1024) tries.push(() => asrWhisper(ctx, file, lang, kind, 'groq'));
  if (deepseekKey() && kind !== 'other') tries.push(() => asrDeepSeek(ctx, bytes, kind));
  if (whisperKey()) tries.push(() => asrWhisper(ctx, file, lang, kind, 'openai'));
  if (!tries.length) throw new Fail(415, 'audio_format_unsupported'); // m4a sans Groq ni Whisper : DeepSeek ne lit que WAV et Ogg Opus
  let lastErr: unknown = null;
  for (const t of tries) {
    try { text = await t(); lastErr = null; break; } catch (e) { lastErr = e; console.error('[ai:transcribe]', e instanceof Error ? e.message : String(e)); }
  }
  if (lastErr) throw lastErr;
  text = mask(text.trim());
  if (msg) await admin().from('messages').update({ translations: { ...(msg.translations ?? {}), transcript: text } }).eq('id', msg.id);
  return { text };
}

const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));
function audioKind(b: Uint8Array): 'wav' | 'ogg' | 'other' {
  if (b.length > 12 && tag(b, 0) === 'RIFF' && tag(b, 8) === 'WAVE') return 'wav';
  if (b.length > 4 && tag(b, 0) === 'OggS') return 'ogg';
  return 'other';
}

// DeepSeek accepte au plus 120 s et 8 Mio par envoi : un long WAV est découpé en morceaux de 110 s
function wavParts(b: Uint8Array): Uint8Array[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 12, fmt: Uint8Array | null = null, byteRate = 0, align = 2, start = -1, size = 0;
  while (p + 8 <= b.length) {
    const id = tag(b, p), len = dv.getUint32(p + 4, true);
    if (id === 'fmt ') { fmt = b.slice(p + 8, p + 8 + len); byteRate = dv.getUint32(p + 16, true); align = dv.getUint16(p + 20, true) || 2; }
    if (id === 'data') { start = p + 8; size = len > 0 && start + len <= b.length ? len : b.length - start; break; }
    p += 8 + len + (len & 1);
  }
  if (!fmt || start < 0 || !byteRate) return [b];
  const max = Math.floor(Math.min(byteRate * 110, 7_800_000) / align) * align;
  const parts: Uint8Array[] = [];
  for (let o = 0; o < size; o += max) {
    const data = b.subarray(start + o, start + Math.min(o + max, size));
    if (data.length < byteRate / 2) continue; // moins d'une demi-seconde : rien à transcrire
    const out = new Uint8Array(44 + data.length - 16 + fmt.length);
    const w = new DataView(out.buffer);
    const put = (at: number, s: string) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
    put(0, 'RIFF'); w.setUint32(4, out.length - 8, true); put(8, 'WAVE');
    put(12, 'fmt '); w.setUint32(16, fmt.length, true); out.set(fmt, 20);
    const d = 20 + fmt.length;
    put(d, 'data'); w.setUint32(d + 4, data.length, true); out.set(data, d + 8);
    parts.push(out);
  }
  return parts.length ? parts : [b];
}

async function asrDeepSeek(ctx: Ctx, bytes: Uint8Array, kind: 'wav' | 'ogg') {
  const parts = kind === 'wav' ? wavParts(bytes) : [bytes];
  const texts: string[] = [];
  for (const part of parts) {
    if (part.length > 8 * 1024 * 1024) throw new Fail(413, 'audio_too_long');
    const form = new FormData();
    form.append('file', new Blob([part], { type: kind === 'wav' ? 'audio/wav' : 'audio/ogg' }), kind === 'wav' ? 'audio.wav' : 'audio.ogg');
    ctx.units++;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60_000);
    try {
      const r = await fetch('https://api.deepseek.com/v1/tools/asr', {
        method: 'POST', headers: { Authorization: `Bearer ${deepseekKey()}` }, body: form, signal: ctl.signal,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`deepseek_asr: ${d?.error?.message ?? `http_${r.status}`}`);
      texts.push(String(d.text ?? '').trim());
    } finally { clearTimeout(timer); }
  }
  return texts.filter(Boolean).join(' ');
}

// API de transcription au format Whisper : Groq (whisper-large-v3-turbo) ou OpenAI / TRANSCRIBE_API_URL
async function asrWhisper(ctx: Ctx, file: Blob, lang: string | null, kind: string, via: 'groq' | 'openai') {
  const form = new FormData();
  form.append('file', file, kind === 'wav' ? 'audio.wav' : kind === 'ogg' ? 'audio.ogg' : 'audio.m4a');
  form.append('model', via === 'groq' ? (env('GROQ_TRANSCRIBE_MODEL') || 'whisper-large-v3-turbo') : (env('TRANSCRIBE_MODEL') || 'whisper-1'));
  if (lang && LANGS[lang] && lang !== 'zh') form.append('language', lang);
  ctx.units++;
  const url = via === 'groq' ? 'https://api.groq.com/openai/v1/audio/transcriptions'
    : (env('TRANSCRIBE_API_URL') || 'https://api.openai.com/v1/audio/transcriptions');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60_000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${via === 'groq' ? groqKey() : whisperKey()}` }, body: form, signal: ctl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${via}_asr: ${d?.error?.message ?? `http_${r.status}`}`);
    return String(d.text ?? '');
  } finally { clearTimeout(timer); }
}

// ---------------------------------------------------------------- Photos
let catCache: { at: number; rows: Category[] } | null = null;
async function categories(): Promise<Category[]> {
  if (catCache && Date.now() - catCache.at < 600_000) return catCache.rows;
  const { data } = await admin().from('categories').select('id, slug, parent_id, name').eq('is_active', true).order('sort');
  catCache = { at: Date.now(), rows: (data ?? []) as Category[] };
  return catCache.rows;
}
const catList = (rows: Category[]) => rows.map((c) => `${c.slug}: ${c.name?.fr ?? c.slug}`).join('\n');
const catOut = (c?: Category) => (c ? { id: c.id, slug: c.slug, name: c.name, parent_id: c.parent_id } : null);
const langOf = (v: unknown) => (typeof v === 'string' && LANGS[v] ? v : 'fr');

function imageBlock(b: Record<string, unknown>) {
  const data = String(b.image_base64 ?? '');
  const type = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(String(b.media_type)) ? String(b.media_type) : 'image/jpeg';
  if (!data || data.length > 7_000_000) throw new Fail(400, 'invalid_image');
  return { type: 'image', source: { type: 'base64', media_type: type, data } };
}

async function imageSearch(ctx: Ctx, b: Record<string, unknown>) {
  if (!providers().length) throw new Error('image_search_not_configured');
  const img = imageBlock(b);
  const lang = langOf(b.lang);
  const cats = await categories();
  const out = await claude(ctx, [img, { type: 'text', text: 'Identify the main product in this photo.' }],
    'You identify products in photos for Elengi Mall, a B2B and B2C marketplace serving Central Africa.\n' +
    `Reply ONLY with JSON: {"label": short product name in ${LANGS[lang]}, "query": 2 to 5 French catalogue search words, ` +
    '"keywords": up to 6 more French keywords (type, material, use), "category": the best matching slug from CATEGORIES or null}.\n' +
    'If the photo shows no identifiable product, reply {"label": null, "query": null, "keywords": [], "category": null}.\n' +
    `CATEGORIES:\n${catList(cats)}`, 300);
  const j = parseJson(out) ?? {};
  return {
    label: j.label ? String(j.label) : null,
    query: j.query ? String(j.query) : null,
    keywords: Array.isArray(j.keywords) ? j.keywords.slice(0, 6).map(String) : [],
    category: catOut(cats.find((c) => c.slug === j.category)),
  };
}

async function imageAsk(ctx: Ctx, b: Record<string, unknown>) {
  if (!providers().length) throw new Error('image_ask_not_configured');
  const img = imageBlock(b);
  const lang = langOf(b.lang);
  const question = String(b.question ?? '').trim().slice(0, 500);
  const out = await claude(ctx,
    [img, { type: 'text', text: question || 'What is this product and what should I check before buying it in quantity?' }],
    'You are the sourcing assistant of Elengi Mall, a marketplace connecting buyers in Central Africa with verified suppliers.\n' +
    `The buyer sent a photo${question ? ' and a question' : ''}. Answer in ${LANGS[lang]}, at most 120 words of plain text ` +
    '(short dash lists allowed): what the product is, the main specifications or variants to check, and 2 or 3 questions worth asking suppliers. ' +
    'Never state prices, never name suppliers, never invent facts about this specific item.\n' +
    `Reply ONLY with JSON: {"answer": "...", "label": short product name in ${LANGS[lang]}, "query": 2 to 5 French catalogue search words}.`, 700);
  const j = parseJson(out);
  if (!j?.answer) return { answer: out.slice(0, 1500), label: null, query: null };
  return { answer: String(j.answer), label: j.label ? String(j.label) : null, query: j.query ? String(j.query) : null };
}

// ---------------------------------------------------------------- Mode IA (sourcing)
type Product = {
  id: string; store_id: string; title: string; currency: string; unit: string; moq: number;
  price_min: number | null; price_max: number | null; lead_min_days: number | null; lead_max_days: number | null; sold_count: number;
};

async function sourcing(ctx: Ctx, b: Record<string, unknown>) {
  if (!providers().length) throw new Error('sourcing_not_configured');
  const need = String(b.query ?? '').trim().slice(0, 600);
  if (need.length < 2) throw new Fail(400, 'empty_query');
  const lang = langOf(b.lang);
  const history = (Array.isArray(b.history) ? b.history : []).slice(-6) as { role?: string; text?: string }[];
  const cats = await categories();

  // 1. Le besoin devient des recherches dans le catalogue
  const dialog = [...history.map((h) => `${h.role === 'assistant' ? 'Assistant' : 'Buyer'}: ${String(h.text ?? '').slice(0, 400)}`), `Buyer: ${need}`].join('\n');
  const plan = parseJson(await claude(ctx, [{ type: 'text', text: dialog }],
    'You turn a buyer\'s sourcing request on Elengi Mall (B2B and B2C marketplace, Central Africa) into catalogue searches.\n' +
    'Reply ONLY with JSON: {"queries": 1 to 3 short French keyword searches (1 to 4 words each, most specific first), ' +
    '"category": the best matching slug from CATEGORIES or null, "max_moq": an integer only if the buyer states a small or maximum quantity, else null, ' +
    `"summary": one short sentence in ${LANGS[lang]} restating the need}.\nCATEGORIES:\n${catList(cats)}`, 400)) ?? {};
  const queries = (Array.isArray(plan.queries) ? plan.queries : [need]).map((q: unknown) => String(q).trim()).filter(Boolean).slice(0, 3);
  if (!queries.length) queries.push(need.slice(0, 60));
  const cat = cats.find((c) => c.slug === plan.category);
  const maxMoq = Number(plan.max_moq) > 0 ? Math.floor(Number(plan.max_moq)) : null;

  // 2. Recherche réelle : produits publiés de boutiques vérifiées, comme dans l'application
  const found = new Map<string, Product>();
  const search = async (q: string, category: string | null) => {
    const { data } = await ctx.db.rpc('feed_products', { p_query: q, p_category: category, p_sort: 'relevance', p_max_moq: maxMoq, p_limit: 8 });
    for (const p of (data ?? []) as Product[]) if (!found.has(p.id) && found.size < 12) found.set(p.id, p);
  };
  for (const q of queries) await search(q, cat?.id ?? null);
  if (!found.size && cat) for (const q of queries) await search(q, null);
  const products = [...found.values()];
  const base = { summary: plan.summary ? String(plan.summary) : null, queries, category: catOut(cat), max_moq: maxMoq };
  if (!products.length) return { ...base, answer: null, products: [], picks: [] };

  // 3. Fournisseurs et paliers de prix réels, puis une réponse qui ne cite que cette liste
  const storeIds = [...new Set(products.map((p) => p.store_id))];
  const [{ data: stores }, { data: tiers }] = await Promise.all([
    ctx.db.from('stores').select('id, name, country_code, city, seller_type, rating, rating_count').in('id', storeIds),
    ctx.db.from('price_tiers').select('product_id, min_qty, unit_price').in('product_id', products.map((p) => p.id)).order('min_qty'),
  ]);
  const byStore = new Map((stores ?? []).map((s: { id: string }) => [s.id, s]));
  const listing = products.map((p, i) => {
    const s = byStore.get(p.store_id) as Record<string, unknown> | undefined;
    const tp = (tiers ?? []).filter((x: { product_id: string }) => x.product_id === p.id)
      .map((x: { min_qty: number; unit_price: number }) => `${x.min_qty}+ : ${x.unit_price} ${p.currency}`).join('; ');
    const where = [s?.city, s?.country_code].filter(Boolean).join(', ');
    const rating = s?.rating_count ? `, rated ${s.rating}/5 (${s.rating_count} reviews)` : '';
    const lead = p.lead_min_days != null || p.lead_max_days != null ? `${p.lead_min_days ?? '?'}-${p.lead_max_days ?? '?'} days` : 'not stated';
    return `[${i + 1}] ${p.title} | ${p.price_min ?? '?'}-${p.price_max ?? '?'} ${p.currency} per ${p.unit}${tp ? ` (tiers ${tp})` : ''}` +
      ` | MOQ ${p.moq} ${p.unit} | lead time ${lead} | sold ${p.sold_count}` +
      ` | supplier ${s?.name ?? '?'} (${s?.seller_type ?? 'seller'}, ${where}${rating})`;
  }).join('\n');
  const out = parseJson(await claude(ctx, [{ type: 'text', text: `Buyer need: ${need}\n\nPRODUCTS (real catalogue data):\n${listing}` }],
    'You are the sourcing assistant of Elengi Mall. Using ONLY the PRODUCTS list, help the buyer choose. ' +
    `Answer in ${LANGS[lang]}, at most 110 words of plain text: point to the 2 to 4 best matches by their [number] with price, MOQ and supplier location, ` +
    'and say what to confirm with the supplier (specifications, lead time, delivery). Never invent products, prices, discounts, stock, ' +
    'certifications or delivery promises that are not in the list. If none fits well, say so and suggest sending a quote request.\n' +
    'Reply ONLY with JSON: {"answer": "...", "picks": [numbers of the recommended products, best first]}.', 600));
  const picks = (Array.isArray(out?.picks) ? out.picks : []).map((n: unknown) => products[Number(n) - 1]?.id).filter(Boolean);
  return { ...base, answer: out?.answer ? String(out.answer) : null, products: products.map((p) => p.id), picks };
}

// ---------------------------------------------------------------- Assistant des boutiques
async function productFacts(sb: SupabaseClient, id: string, storeId: string) {
  const { data: p } = await sb.from('products')
    .select('id, title, description, currency, unit, moq, price_min, price_max, stock, lead_min_days, lead_max_days, lead_times, weight_kg, dimensions_cm, shipping_terms, return_policy, attributes, customization_note, status, store_id')
    .eq('id', id).maybeSingle();
  if (!p || p.store_id !== storeId || p.status !== 'published') return null;
  const [{ data: tiers }, { data: variants }] = await Promise.all([
    sb.from('price_tiers').select('min_qty, unit_price').eq('product_id', id).order('min_qty'),
    sb.from('product_variants').select('name, options, price, stock').eq('product_id', id).limit(30),
  ]);
  const { store_id: _store, status: _status, ...rest } = p;
  return { ...rest, description: String(p.description ?? '').slice(0, 1500), price_tiers: tiers ?? [], variants: variants ?? [] };
}

async function assistant(ctx: Ctx, convId: string) {
  if (!providers().length) throw new Error('assistant_not_configured');
  const { data: conv } = await ctx.db.from('conversations').select('id, buyer_id, store_id, product_id').eq('id', convId).maybeSingle();
  if (!conv) throw new Fail(404, 'not_found');
  if (conv.buyer_id !== ctx.uid) return { skipped: 'not_buyer' };
  const sb = admin();
  const { data: store } = await sb.from('stores')
    .select('id, name, seller_type, description, country_code, province, city, year_established, employees_range, factory_area_m2, main_markets, services, customization, trademark_verified, status, rating, rating_count, ai_assistant, lang, timezone')
    .eq('id', conv.store_id).maybeSingle();
  if (!store || store.status !== 'verified' || !store.ai_assistant) return { skipped: 'disabled' };

  const { data: rows } = await sb.from('messages').select('id, sender_id, kind, body, translations, product_id, ai_generated, created_at')
    .eq('conversation_id', convId).order('created_at', { ascending: false }).limit(16);
  type Msg = {
    id: string; sender_id: string | null; kind: string; body: string | null; translations: Record<string, string> | null;
    product_id: string | null; ai_generated: boolean; created_at: string;
  };
  const list = (rows ?? []) as Msg[];
  const last = list[0];
  if (!last || last.sender_id !== ctx.uid) return { skipped: 'no_question' };
  const question = last.body || last.translations?.transcript;
  if (!question || !['text', 'voice', 'rfq'].includes(last.kind)) return { skipped: 'no_text' };
  // Le vendeur a écrit il y a moins de 15 minutes : il répond lui-même
  if (list.some((m) => m.sender_id && m.sender_id !== conv.buyer_id && Date.now() - Date.parse(m.created_at) < 15 * 60_000)) {
    return { skipped: 'seller_active' };
  }
  const { count } = await sb.from('messages').select('id', { count: 'exact', head: true })
    .eq('conversation_id', convId).eq('ai_generated', true).gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 30) return { skipped: 'limit' };

  const productId = list.find((m) => m.product_id)?.product_id ?? conv.product_id;
  const [{ data: faqs }, { data: certs }, product, { data: others }, { data: buyer }] = await Promise.all([
    sb.from('store_faqs').select('question, answer').eq('store_id', store.id).order('sort').limit(20),
    sb.from('certifications').select('name, issuer, valid_until, product_id').eq('store_id', store.id).eq('status', 'verified').limit(20),
    productId ? productFacts(sb, productId, store.id) : Promise.resolve(null),
    sb.from('products').select('id, title, price_min, price_max, currency, unit, moq').eq('store_id', store.id).eq('status', 'published')
      .order('sold_count', { ascending: false }).limit(8),
    sb.from('profiles').select('lang').eq('id', ctx.uid).maybeSingle(),
  ]);
  const lang = langOf(buyer?.lang);
  const { ai_assistant: _ai, status: _st, ...storeFacts } = store;
  const facts = { store: storeFacts, faq: faqs ?? [], verified_certifications: certs ?? [], product_discussed: product, other_products: others ?? [] };
  const who = (m: Msg) =>
    m.sender_id === conv.buyer_id ? 'Buyer' : m.ai_generated ? 'Assistant' : m.sender_id ? 'Seller' : 'System';
  const said = (m: Msg) =>
    m.kind === 'text' || m.kind === 'rfq' || m.kind === 'quote' || m.kind === 'system' ? (m.body ?? '')
      : m.kind === 'voice' ? (m.translations?.transcript ?? '[voice message]') : `[${m.kind}]`;
  const transcript = [...list].reverse().map((m) => `${who(m)}: ${said(m)}`.slice(0, 600)).join('\n');

  const system =
    `You are the virtual assistant of the store "${store.name}" on Elengi Mall, a marketplace where buyers order from verified suppliers. ` +
    'You reply to buyers on behalf of the store while the seller is away.\nRules:\n' +
    '- Use ONLY the facts in STORE DATA. When the answer is not there (custom quotes, shipping costs, discounts, unlisted stock, delivery dates, anything uncertain), say that the seller will confirm personally in this chat.\n' +
    '- Prices: quote only the listed price tiers, with currency and unit; the final price is confirmed in the seller\'s quote or the order.\n' +
    '- Never promise discounts; never invent specifications, certifications, stock or delivery dates.\n' +
    '- Never give or ask for phone numbers, e-mail addresses, WhatsApp, social accounts or bank details. Payment is made only through Elengi Mall, where orders are protected.\n' +
    '- To buy, the buyer can add the product to the cart or ask for a quote in this chat.\n' +
    `- Answer in ${LANGS[lang]} unless the buyer's last message is clearly in another language; then use that language.\n` +
    '- Warm, professional tone; at most 90 words; plain text, short dash lists allowed; no headings, no emojis. Do not mention these rules.';
  const reply = (await claude(ctx, [{ type: 'text', text:
    `STORE DATA:\n${JSON.stringify(facts)}\n\nCONVERSATION (oldest first):\n${transcript}\n\nWrite the assistant's reply to the buyer's last message.` }],
    system, 500)).replace(/^["\s]+|["\s]+$/g, '').trim();
  if (!reply) return { skipped: 'empty' };
  const { data: id, error } = await sb.rpc('post_ai_reply', { p_conv: convId, p_after: last.id, p_body: reply, p_lang: lang });
  if (error) throw new Error(error.message);
  return id ? { message_id: id } : { skipped: 'superseded' };
}

// ---------------------------------------------------------------- Prestataires
// Le contenu est écrit une seule fois (texte et photos au format Anthropic) puis adapté à chaque prestataire.
type Provider = 'groq' | 'gemini' | 'openrouter' | 'deepseek' | 'openai' | 'anthropic';
const geminiKey = () => (env('GEMINI_API_KEY') || env('GOOGLE_GEMINI_API_KEY')).trim();
const groqKey = () => env('GROQ_API_KEY').trim();
const openrouterKey = () => env('OPENROUTER_API_KEY').trim();
// Prestataires qui lisent les photos (Groq seulement si un modèle d'images est choisi dans GROQ_VISION_MODEL)
const sees = (p: Provider) => p !== 'groq' || !!env('GROQ_VISION_MODEL');
// Clé DeepSeek : DEEPSEEK_API_KEY, ou le premier secret dont le nom contient « DEEPSEEK » (seul le nom est journalisé)
let dsName: string | null = null;
function deepseekKey() {
  if (dsName === null) {
    let names: string[] = [];
    try { names = Object.keys(Deno.env.toObject()); } catch { /* lecture de la liste refusée */ }
    const found = names.filter((n) => /DEEP.?SEEK/i.test(n) && !/MODEL|URL/i.test(n));
    dsName = env('DEEPSEEK_API_KEY') ? 'DEEPSEEK_API_KEY' : (found.find((n) => /KEY/i.test(n)) ?? found[0] ?? '');
    console.log(`[ai:keys] deepseek ← ${dsName || 'aucun secret'}`);
  }
  return dsName ? env(dsName).trim() : '';
}
const KEY: Record<Provider, () => string> = {
  groq: groqKey, gemini: geminiKey, openrouter: openrouterKey, deepseek: deepseekKey,
  openai: () => env('OPENAI_API_KEY'), anthropic: () => env('ANTHROPIC_API_KEY'),
};
type Part = { type: string; text?: string; source?: { media_type: string; data: string } };

function providers(): Provider[] {
  const wanted = (env('AI_PROVIDER_ORDER') || '').split(',').map((x) => x.trim().toLowerCase());
  const order = [...wanted, 'groq', 'gemini', 'openrouter', 'deepseek', 'openai', 'anthropic'].filter((x, i, a) => x in KEY && a.indexOf(x) === i) as Provider[];
  return order.filter((p) => !!KEY[p]());
}

// Délai maximal par appel (20 s), pour passer au prestataire suivant au lieu de bloquer l'application
async function post(url: string, headers: Record<string, string>, body: unknown, ms = 20_000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message ?? `http_${r.status}`);
    return d;
  } finally { clearTimeout(timer); }
}

// Modèle choisi automatiquement quand celui par défaut n'est plus proposé par le prestataire (gardé en mémoire)
const picked: Partial<Record<Provider, string>> = {};
const modelGone = (m: string) => /invalid argument|no longer available|not found|does not exist|deprecated|not supported|model_not_found|http_404/i.test(m);
const version = (n: string) => Number((n.match(/(\d+(?:\.\d+)?)/) ?? [])[1] ?? 0);

async function listModels(p: Provider): Promise<string[]> {
  if (p === 'groq') {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${groqKey()}` } });
    const d = await r.json().catch(() => ({}));
    return (d.data ?? []).map((m: { id: string }) => String(m.id)).filter((n: string) => /gpt-oss|llama|qwen/.test(n) && !/guard|safeguard/.test(n));
  }
  if (p === 'openrouter') return ['google/gemini-2.5-flash-lite', 'google/gemini-2.5-flash', 'openrouter/auto'];
  if (p === 'deepseek') {
    const r = await fetch('https://api.deepseek.com/models', { headers: { Authorization: `Bearer ${deepseekKey()}` } });
    const d = await r.json().catch(() => ({}));
    return (d.data ?? []).map((m: { id: string }) => String(m.id));
  }
  if (p === 'openai') {
    const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}` } });
    const d = await r.json().catch(() => ({}));
    return (d.data ?? []).map((m: { id: string }) => String(m.id))
      .filter((n: string) => /^gpt-\d/.test(n) && !/audio|realtime|search|transcribe|tts|image|codex|instruct|\d{4}-\d{2}-\d{2}/.test(n));
  }
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': geminiKey() } });
  const d = await r.json().catch(() => ({}));
  return (d.models ?? [])
    .filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: { name: string }) => String(m.name).replace(/^models\//, ''))
    .filter((n: string) => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|exp|preview|thinking/.test(n));
}

// Le plus récent des modèles rapides : « mini » chez OpenAI, « flash-lite » (puis « flash ») chez Google
async function pickModel(p: Provider) {
  const names = await listModels(p);
  const fast = names.filter((n) => (p === 'groq' ? /gpt-oss-20b|instant/.test(n) : p === 'openrouter' ? /lite/.test(n)
    : p === 'deepseek' ? /flash/.test(n) : p === 'openai' ? /-mini$/.test(n) : /lite/.test(n)));
  const pool = (fast.length ? fast : names).sort((a, b) => version(b) - version(a));
  if (!pool.length) throw new Error(`${p}_no_model`);
  picked[p] = pool[0];
  console.log(`[ai:model] ${p} → ${pool[0]}`);
  return pool[0];
}

async function withModel(p: Provider, fixed: string, fallback: string, call: (model: string) => Promise<string>) {
  if (fixed) return await call(fixed);
  try {
    return await call(picked[p] ?? fallback);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!modelGone(msg)) throw e;
    return await call(await pickModel(p));
  }
}

// Format OpenAI commun : texte seul en une chaîne, photos en image_url
const userContent = (content: Part[]) => content.some((c) => c.type === 'image' && c.source)
  ? content.map((c) => c.type === 'image' && c.source
    ? { type: 'image_url', image_url: { url: `data:${c.source.media_type};base64,${c.source.data}` } }
    : { type: 'text', text: c.text ?? '' })
  : content.map((c) => c.text ?? '').join('\n\n');

// Groq : très rapide, texte seulement ; gpt-oss réfléchit peu (reasoning_effort low) et ne renvoie que la réponse
async function callGroq(content: Part[], system: string, maxTokens: number) {
  const images = content.some((c) => c.type === 'image');
  const fixed = images ? env('GROQ_VISION_MODEL') : env('GROQ_MODEL');
  return await withModel('groq', fixed, 'openai/gpt-oss-20b', async (model) => {
    const oss = /gpt-oss/.test(model);
    const d = await post('https://api.groq.com/openai/v1/chat/completions', { Authorization: `Bearer ${groqKey()}` }, {
      model, max_completion_tokens: oss ? Math.max(maxTokens * 2, 1200) : maxTokens,
      ...(oss ? { reasoning_effort: 'low', include_reasoning: false } : {}),
      messages: [{ role: 'system', content: system }, { role: 'user', content: userContent(content) }],
    }, 15_000);
    return String(d.choices?.[0]?.message?.content ?? '').trim();
  });
}

// OpenRouter : un modèle Gemini rapide par défaut, qui lit aussi les photos
async function callOpenRouter(content: Part[], system: string, maxTokens: number) {
  return await withModel('openrouter', env('OPENROUTER_MODEL'), 'google/gemini-2.5-flash-lite', async (model) => {
    const d = await post('https://openrouter.ai/api/v1/chat/completions', {
      Authorization: `Bearer ${openrouterKey()}`, 'HTTP-Referer': 'https://elengi-mall-admin.vercel.app', 'X-Title': 'Elengi Mall',
    }, { model, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: userContent(content) }] });
    return String(d.choices?.[0]?.message?.content ?? '').trim();
  });
}

// DeepSeek (format OpenAI) : réflexion désactivée pour répondre vite ; les photos passent en image_url
async function callDeepSeek(content: Part[], system: string, maxTokens: number) {
  const images = content.some((c) => c.type === 'image' && c.source);
  const user = images
    ? content.map((c) => c.type === 'image' && c.source
      ? { type: 'image_url', image_url: { url: `data:${c.source.media_type};base64,${c.source.data}` } }
      : { type: 'text', text: c.text ?? '' })
    : content.map((c) => c.text ?? '').join('\n\n');
  return await withModel('deepseek', env('DEEPSEEK_MODEL'), 'deepseek-flash', async (model) => {
    const d = await post('https://api.deepseek.com/chat/completions', { Authorization: `Bearer ${deepseekKey()}` }, {
      model, max_tokens: maxTokens, thinking: { type: 'disabled' }, stream: false,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }, images ? 25_000 : 20_000);
    return String(d.choices?.[0]?.message?.content ?? '').trim();
  });
}

async function callOpenAI(content: Part[], system: string, maxTokens: number) {
  const parts = content.map((c) => c.type === 'image' && c.source
    ? { type: 'image_url', image_url: { url: `data:${c.source.media_type};base64,${c.source.data}` } }
    : { type: 'text', text: c.text ?? '' });
  return await withModel('openai', env('OPENAI_MODEL'), 'gpt-4o-mini', async (model) => {
    const reasoning = /^(gpt-5|o\d)/.test(model);
    const d = await post('https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${env('OPENAI_API_KEY')}` }, {
      model, max_completion_tokens: reasoning ? Math.max(maxTokens * 2, 1500) : maxTokens,
      ...(reasoning ? { reasoning_effort: 'minimal' } : {}),
      messages: [{ role: 'system', content: system }, { role: 'user', content: parts }],
    });
    return String(d.choices?.[0]?.message?.content ?? '').trim();
  });
}

async function callAnthropic(content: Part[], system: string, maxTokens: number) {
  const d = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' }, {
    model: env('ANTHROPIC_MODEL') || 'claude-haiku-5-5', max_tokens: maxTokens, system, messages: [{ role: 'user', content }],
  });
  return (d.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
}

// Réglages de réflexion essayés du plus rapide au plus lent ; celui que le modèle accepte est gardé en mémoire
const THINK: (Record<string, unknown> | null)[] = [{ thinkingBudget: 0 }, { thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, null];
const thinkOk: Record<string, number> = {};
const badArgument = (m: string) => /invalid argument|thinking|budget|level|http_400/i.test(m);

async function callGemini(content: Part[], system: string, maxTokens: number) {
  const parts = content.map((c) => c.type === 'image' && c.source
    ? { inline_data: { mime_type: c.source.media_type, data: c.source.data } } : { text: c.text ?? '' });
  return await withModel('gemini', env('GEMINI_MODEL'), 'gemini-flash-lite-latest', async (model) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    // deno-lint-ignore no-explicit-any
    let d: any = null;
    for (let i = thinkOk[model] ?? 0; i < THINK.length; i++) {
      const thinkingConfig = THINK[i];
      try {
        d = await post(url, { 'x-goog-api-key': geminiKey() }, {
          system_instruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }],
          generationConfig: { maxOutputTokens: Math.max(maxTokens, 1024), ...(thinkingConfig ? { thinkingConfig } : {}) },
        }, 15_000);
        if (thinkOk[model] !== i) { thinkOk[model] = i; console.log(`[ai:gemini] ${model} thinking ${JSON.stringify(thinkingConfig)}`); }
        break;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!thinkingConfig || !badArgument(msg)) throw e;
      }
    }
    return (d?.candidates?.[0]?.content?.parts ?? []).filter((x: { thought?: boolean }) => !x.thought)
      .map((x: { text?: string }) => x.text ?? '').join('').trim();
  });
}

const CALL: Record<Provider, (c: Part[], s: string, m: number) => Promise<string>> = {
  groq: callGroq, gemini: callGemini, openrouter: callOpenRouter, deepseek: callDeepSeek, openai: callOpenAI, anthropic: callAnthropic,
};

// Prestataire hors service (crédit épuisé, clé refusée, surcharge) : mis de côté 10 minutes
const down: Partial<Record<Provider, number>> = {};
const isDown = (p: Provider) => (down[p] ?? 0) > Date.now();
const lasting = (m: string) => /insufficient|requires more|credit|balance|quota|billing|invalid.*key|api key|unauthorized|permission|http_401|http_403|high demand|overloaded|http_429|http_503/i.test(m);
// Limite par minute (offre gratuite de Gemini) : mis de côté seulement le temps indiqué, pas 10 minutes
const retryIn = (m: string) => {
  if (!/per minute|rate.?limit|retry in|http_429/i.test(m)) return 0;
  const s = Number((m.match(/retry in ([\d.]+)\s*s/i) ?? [])[1] ?? 15);
  return Math.min(Math.max(s, 2), 60) * 1000;
};

// Premier prestataire disponible ; s'il ne répond pas en 5 secondes, le suivant est lancé en parallèle
// et la première bonne réponse est retenue. En cas d'erreur, le suivant prend le relais aussitôt.
async function claude(ctx: Ctx, content: unknown[], system: string, maxTokens = 1024) {
  const images = (content as Part[]).some((c) => c.type === 'image');
  const all = providers().filter((p) => !images || sees(p));
  if (!all.length) throw new Error('ai_not_configured');
  const list = all.filter((p) => !isDown(p));
  const queue = list.length ? list : all;
  return await new Promise<string>((resolve, reject) => {
    let next = 0, running = 0, done = false, last = 'ai_failed';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const launch = () => {
      if (done || next >= queue.length) { if (!running && !done) { done = true; reject(new Error(last)); } return; }
      const p = queue[next++];
      running++; ctx.units++;
      clearTimeout(timer);
      timer = setTimeout(launch, 5_000);
      CALL[p](content as Part[], system, maxTokens).then((out) => {
        running--;
        if (done) return;
        if (out) {
          done = true; clearTimeout(timer); delete down[p];
          if (ctx.action === 'selftest') console.log(`[ai:selftest] réponse de ${p}`);
          resolve(out); return;
        }
        last = `${p}: empty`; launch();
      }, (e) => {
        running--;
        last = `${p}: ${e instanceof Error ? e.message : String(e)}`;
        console.error('[ai:provider]', last);
        const wait = retryIn(last);
        if (wait) down[p] = Date.now() + wait;
        else if (lasting(last)) down[p] = Date.now() + 600_000;
        if (!done) launch();
      });
    };
    launch();
  });
}

// deno-lint-ignore no-explicit-any
function parseJson(s: string): any {
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// Au démarrage : prestataires disponibles, dans les journaux (jamais les clés)
console.log(`[ai:keys] prestataires : ${providers().join(', ') || 'aucun'}`);

// Essai réel demandé par l'administration (ligne « ai_selftest » de platform_settings, retirée aussitôt) :
// traduction, Mode IA, photo et vocal passent par le vrai code ; résultats et durées dans les journaux.
async function selfTest() {
  const sb = admin();
  const { data } = await sb.from('platform_settings').delete().eq('key', 'ai_selftest').select('value');
  if (!data?.length) return;
  const v = (data[0].value ?? {}) as { image?: string };
  const ctx: Ctx = { uid: '00000000-0000-0000-0000-000000000000', action: 'selftest', units: 0, db: sb };
  const step = async (name: string, f: () => Promise<unknown>) => {
    const t = Date.now();
    try { const out = await f(); console.log(`[ai:selftest] ${name} OK en ${Date.now() - t} ms · ${JSON.stringify(out).slice(0, 220)}`); }
    catch (e) { console.log(`[ai:selftest] ${name} ÉCHEC en ${Date.now() - t} ms · ${e instanceof Error ? e.message : String(e)}`); }
  };
  const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  await step('traduction', () => translateFresh(ctx, 'Bonjour, je cherche 50 sacs de ciment livrés à Kinshasa.', 'fr', 'en'));
  await step('mode IA', () => claude(ctx, [{ type: 'text', text: 'Je cherche des panneaux solaires de 300 W pour une boutique.' }],
    'Reply ONLY with JSON: {"queries": 1 to 3 short French catalogue searches}.', 200));
  if (v.image) {
    const [bucket, ...rest] = v.image.split('/');
    const { data: blob } = await sb.storage.from(bucket).download(rest.join('/'));
    if (blob) await step('photo', async () => imageSearch(ctx, { image_base64: b64(new Uint8Array(await blob.arrayBuffer())), media_type: blob.type || 'image/jpeg', lang: 'fr' }));
  }
  const n = 24000, wav = new Uint8Array(44 + n * 2), w = new DataView(wav.buffer);
  const put = (at: number, s: string) => { for (let i = 0; i < 4; i++) wav[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); w.setUint32(4, 36 + n * 2, true); put(8, 'WAVE'); put(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true);
  w.setUint16(22, 1, true); w.setUint32(24, 16000, true); w.setUint32(28, 32000, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true);
  put(36, 'data'); w.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) w.setInt16(44 + 2 * i, Math.round(Math.sin((2 * Math.PI * 440 * i) / 16000) * 6000), true);
  await step('vocal', () => transcribe(ctx, { audio_base64: b64(wav), mime: 'audio/wav', lang: 'fr' }));
}
const selfTestRun = selfTest().catch((e) => console.error('[ai:selftest]', e instanceof Error ? e.message : String(e)));
// deno-lint-ignore no-explicit-any
(globalThis as any).EdgeRuntime?.waitUntil?.(selfTestRun);
