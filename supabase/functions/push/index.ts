// ELENGI · Envoi des notifications vers la barre des téléphones (Firebase Cloud Messaging, API v1).
// Appelée par la base (pg_net) avec l'identifiant d'un envoi en attente : { id }.
// Elle ne fait rien d'autre que livrer un envoi déjà préparé par la base, une seule fois,
// donc un appel venant d'ailleurs ne peut rien envoyer.
// Secret à placer dans Supabase (Edge Functions > Secrets) : FCM_SERVICE_ACCOUNT, le fichier JSON
// du compte de service Firebase (collé tel quel, ou encodé en base64).
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

// Lit le compte de service sous FCM_SERVICE_ACCOUNT (ou un autre nom proche), collé tel quel,
// entre guillemets ou en base64. Le diagnostic ne donne que des noms de secrets, jamais leur contenu.
function parseAccount(raw: string): ServiceAccount | null | 'invalid' {
  const t = raw.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
  if (!t) return null;
  const tries = [t];
  try { tries.push(atob(t)); } catch { /* pas du base64 */ }
  for (const text of tries) {
    try {
      let sa = JSON.parse(text);
      if (typeof sa === 'string') sa = JSON.parse(sa);
      if (sa?.project_id && sa?.client_email && sa?.private_key) return sa;
    } catch { /* essai suivant */ }
  }
  return 'invalid';
}
let diag: { reason: string; names: string[]; shape?: unknown } = { reason: 'missing', names: [] };
// Forme du contenu (noms des champs et longueur seulement), pour aider à corriger un secret mal collé
function shapeOf(raw: string) {
  const t = raw.trim();
  let keys: string[] | null = null;
  for (const text of [t, (() => { try { return atob(t); } catch { return ''; } })()]) {
    try { const j = JSON.parse(text); if (j && typeof j === 'object') { keys = Object.keys(j).slice(0, 12); break; } } catch { /* suivant */ }
  }
  return { length: t.length, starts_with_brace: t.startsWith('{'), json_keys: keys };
}
function serviceAccount(): ServiceAccount | null {
  const all = Deno.env.toObject();
  const names = Object.keys(all);
  const preferred = ['FCM_SERVICE_ACCOUNT', 'FIREBASE_SERVICE_ACCOUNT'];
  const near = names.filter((n) => /FCM|FIREBASE|SERVICE_ACCOUNT|GOOGLE_SERVICE/i.test(n) && !preferred.includes(n));
  diag = { reason: 'missing', names: [...preferred.filter((n) => n in all), ...near] };
  for (const n of [...preferred, ...near, ...names]) {
    const v = all[n];
    if (!v || (!preferred.includes(n) && !near.includes(n) && !v.includes('service_account'))) continue;
    const sa = parseAccount(v);
    if (sa && sa !== 'invalid') { diag = { reason: 'ok', names: [n] }; return sa; }
    if (sa === 'invalid' && (preferred.includes(n) || near.includes(n))) { diag.reason = 'invalid'; diag.shape ??= shapeOf(v); }
  }
  return null;
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// Jeton d'accès Google, gardé tant qu'il est valable
let cached: { token: string; exp: number } | null = null;
async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 60) return cached.token;
  const pem = sa.private_key.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`google_oauth_${res.status}: ${body.error_description ?? body.error ?? ''}`);
  cached = { token: body.access_token, exp: now + Number(body.expires_in ?? 3600) };
  return cached.token;
}

// Canal Android selon le type : réglable par l'utilisateur dans les réglages du téléphone
const channelOf = (kind: string) =>
  kind.startsWith('message') ? 'messages'
  : kind.startsWith('call') ? 'calls'
  : kind.startsWith('security') ? 'security'
  : kind.startsWith('search') ? 'search'
  : /^(order_payment_due|payment)/.test(kind) ? 'payments'
  : /^(order|shipment|dispute|refund)/.test(kind) ? 'orders'
  : 'general';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const input = await req.json().catch(() => ({}));
  const sa = serviceAccount();
  if (input?.action === 'status') return json({ configured: !!sa, reason: diag.reason, names: diag.names, shape: diag.shape ?? null });
  const id = typeof input?.id === 'string' && /^[0-9a-f-]{36}$/i.test(input.id) ? input.id : null;
  if (!id) return json({ error: 'id' }, 400);

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data: job, error } = await admin.rpc('push_claim', { p_id: id });
  if (error) return json({ error: error.message }, 500);
  if (!job) return json({ skipped: true });

  const done = (devices: number, err: string | null, dead: string[] = []) =>
    admin.rpc('push_done', { p_id: id, p_devices: devices, p_error: err, p_dead_tokens: dead });
  if (!sa) { await done(0, 'FCM_SERVICE_ACCOUNT manquant'); return json({ configured: false }); }

  let token: string;
  try { token = await accessToken(sa); } catch (e) { await done(0, String((e as Error).message)); return json({ error: 'oauth' }, 502); }

  const kind = String(job.kind ?? 'general');
  const data = { ...(job.data ?? {}), kind };
  const tag = data.conversation_id ? `conv-${data.conversation_id}` : data.call_id ? `call-${data.call_id}` : String(job.id);
  let sent = 0;
  const dead: string[] = [];
  const errors: string[] = [];
  await Promise.all((job.tokens ?? []).map(async (t: { token: string; platform: string }) => {
    // Message « données » : l'application (expo-notifications) l'affiche elle-même dans la barre,
    // même fermée, et garde les données pour ouvrir le bon écran au toucher.
    const message: Record<string, unknown> = {
      token: t.token,
      data: {
        title: String(job.title ?? 'Elengi Mall'), message: String(job.body ?? ''), body: JSON.stringify(data),
        channelId: channelOf(kind), tag, color: '#D5053F', badge: String(job.badge ?? 0),
        ...(data.conversation_id ? { threadIdentifier: `conv-${data.conversation_id}` } : {}),
      },
      android: { priority: 'HIGH', ttl: kind.startsWith('call') ? '45s' : '86400s' },
    };
    if (t.platform === 'ios') {
      message.apns = { headers: { 'apns-priority': '10' }, payload: { aps: { alert: { title: job.title, body: job.body }, sound: 'default', 'thread-id': tag } } };
    }
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    if (res.ok) { sent++; return; }
    const body = await res.json().catch(() => ({}));
    const status = body?.error?.status ?? '';
    const code = (body?.error?.details ?? []).map((d: any) => d.errorCode).join(',');
    if (status === 'NOT_FOUND' || code.includes('UNREGISTERED') || (status === 'INVALID_ARGUMENT' && /registration token/i.test(body?.error?.message ?? ''))) {
      dead.push(t.token);
    } else {
      errors.push(`${res.status} ${status} ${code} ${body?.error?.message ?? ''}`.trim());
    }
  }));
  await done(sent, errors.length ? errors[0] : null, dead);
  return json({ sent, dead: dead.length, errors: errors.length });
});
