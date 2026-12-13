// ELENGI · Notifications de Stripe : chaque message est vérifié avec la signature Stripe (STRIPE_WEBHOOK_SECRET)
// puis relu auprès de l'API Stripe avant de confirmer une commande ou d'enregistrer une carte.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';

// Clés Stripe : lues sous leur nom attendu, ou sous un autre nom contenant « STRIPE » si la valeur a la bonne forme
// (sk_/rk_ pour la clé secrète, whsec_ pour le webhook). Espaces et retours à la ligne collés par erreur sont retirés.
// Les journaux ne montrent jamais une valeur : seulement le nom de la variable et son type (test ou live), y compris pour
// une clé Stripe rangée sous un autre nom, qui n'est pas utilisée mais signalée pour être renommée.
const allEnv = (): Record<string, string> => { try { return Deno.env.toObject(); } catch { return {}; } };
function findSecret(preferred: string[], prefixes: string[]) {
  for (const n of preferred) { const v = env(n).trim(); if (v && prefixes.some((p) => v.startsWith(p))) return { name: n, value: v }; }
  const all = Object.entries(allEnv());
  for (const [n, raw] of all) {
    const v = String(raw ?? '').trim();
    if (/STRIPE/i.test(n) && prefixes.some((p) => v.startsWith(p))) return { name: n, value: v };
  }
  return null;
}
const stripeSecret = () => findSecret(['STRIPE_SECRET_KEY', 'STRIPE_SECRET', 'STRIPE_SK', 'STRIPE_API_KEY', 'STRIPE_KEY'], ['sk_', 'rk_']);
const webhookSecret = () => findSecret(['STRIPE_WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SIGNING_SECRET', 'STRIPE_SIGNING_SECRET', 'STRIPE_WEBHOOK_KEY'], ['whsec_']);
const secretKind = (raw: string) => {
  const v = raw.trim(); const m = v.match(/^(sk|rk|pk)_(test|live)_/);
  return m ? `${m[1]}_${m[2]}` : v.startsWith('whsec_') ? 'whsec' : v ? 'autre' : 'vide';
};
try {
  const seen = Object.entries(allEnv()).filter(([n, v]) => /STRIPE/i.test(n) || /^(sk|rk|pk)_(test|live)_|^whsec_/.test(String(v ?? '').trim()))
    .map(([n, v]) => `${n}=${secretKind(String(v ?? ''))}${String(v ?? '') !== String(v ?? '').trim() ? '+espaces' : ''}`);
  console.log(`[stripe] variables vues : ${seen.length ? seen.join(', ') : 'aucune'} ; clé secrète utilisée : ${stripeSecret()?.name ?? 'aucune'} ; secret webhook : ${webhookSecret()?.name ?? 'aucun'}`);
} catch { /* diagnostic seulement */ }
const firstKey = (raw: string) => {
  try { const o = JSON.parse(raw); return String(o.default ?? Object.values(o)[0] ?? ''); } catch { return ''; }
};
const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS'));
const STRIPE_VERSION = '2024-06-20';
const ZERO = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
const major = (v: number, cur: string) => (ZERO.has(cur.toUpperCase()) ? v : v / 100);

async function stripe(path: string, method = 'GET', body = '') {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method, body: method === 'POST' ? body : undefined,
    headers: { Authorization: `Bearer ${(stripeSecret()?.value ?? '')}`, 'Stripe-Version': STRIPE_VERSION, 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message ?? 'Stripe');
  return data;
}

// Signature Stripe : en-tête « t=…,v1=… », HMAC-SHA256 de « t.corps », tolérance de 5 minutes
async function verify(payload: string, header: string | null, secret: string) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, v])) as Record<string, string>;
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && [...s].reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

async function userForCustomer(admin: SupabaseClient, customer: string | null) {
  if (!customer) return null;
  const { data } = await admin.from('payment_customers').select('user_id').eq('stripe_customer', customer).maybeSingle();
  return data?.user_id ?? null;
}

async function saveCard(admin: SupabaseClient, userId: string, pm: any) {
  if (!pm || pm.type !== 'card' || !pm.card) return;
  const c = pm.card;
  if (c.fingerprint) {
    const { data: same } = await admin.from('payment_cards').select('provider_method').eq('user_id', userId).eq('fingerprint', c.fingerprint).maybeSingle();
    if (same) {
      if (same.provider_method !== pm.id) await stripe(`payment_methods/${pm.id}/detach`, 'POST').catch(() => null);
      return;
    }
  }
  const { count } = await admin.from('payment_cards').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  await admin.from('payment_cards').upsert({
    user_id: userId, provider_method: pm.id, brand: c.brand, last4: c.last4, exp_month: c.exp_month, exp_year: c.exp_year,
    funding: c.funding ?? null, country: c.country ?? null, fingerprint: c.fingerprint ?? null, is_default: !count,
  }, { onConflict: 'provider_method' });
}

const report = (admin: SupabaseClient, event: string, info: Record<string, unknown> = {}) =>
  admin.rpc('provider_status_report', { p_provider: 'stripe', p_event: event, p_info: info }).then(() => null, () => null);

// Renvoie l'identifiant de la tentative concernée, ou null si le message ne concerne aucune tentative connue
async function settle(admin: SupabaseClient, attemptId: string | undefined, pi: any): Promise<string | null> {
  if (!attemptId) return null;
  const { data: att } = await admin.from('payment_attempts').select('id, payer_id, currency, status').eq('id', attemptId).maybeSingle();
  if (!att) return null;
  if (att.status === 'succeeded') return att.id;
  if (pi.status === 'succeeded') {
    const { data, error } = await admin.rpc('confirm_online_payment', {
      p_attempt: att.id, p_provider_ref: pi.id, p_amount: major(pi.amount_received ?? pi.amount, pi.currency), p_currency: String(pi.currency).toUpperCase(),
      p_method: 'card', p_payload: { id: pi.id, livemode: pi.livemode, status: pi.status, amount_received: pi.amount_received, currency: pi.currency, source: 'webhook' },
    });
    if (error) throw new Error(error.message);
    if (data !== -1) await report(admin, 'verified', { mode: pi.livemode ? 'live' : 'test' });
    if (pi.setup_future_usage && pi.payment_method && typeof pi.payment_method === 'object') await saveCard(admin, att.payer_id, pi.payment_method);
  } else if (pi.status === 'canceled') {
    await admin.rpc('close_online_payment', { p_attempt: att.id, p_status: 'cancelled', p_reason: pi.cancellation_reason ?? null });
  } else if (pi.status === 'requires_payment_method' && pi.last_payment_error) {
    await admin.rpc('close_online_payment', { p_attempt: att.id, p_status: 'failed', p_reason: pi.last_payment_error.message ?? 'Paiement refusé' });
  }
  return att.id;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  const payload = await req.text();
  const admin = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });
  if (!(await verify(payload, req.headers.get('stripe-signature'), (webhookSecret()?.value ?? '')))) {
    // Rien n'est enregistré d'un message non signé, sauf le compteur de refus
    await report(admin, 'webhook_rejected');
    return new Response('signature invalide', { status: 400 });
  }
  const ev = JSON.parse(payload);
  const obj = ev.data?.object ?? {};
  // Journal : un même événement Stripe n'est traité qu'une fois, même s'il est renvoyé
  const { data: log } = await admin.rpc('webhook_begin', {
    p_provider: 'stripe', p_event_id: String(ev.id ?? ''), p_type: String(ev.type ?? ''), p_signature: 'valid', p_livemode: !!ev.livemode,
    p_payload: { id: ev.id, type: ev.type, object: obj.object, object_id: obj.id, attempt_id: obj.metadata?.attempt_id ?? null, created: ev.created },
  });
  await report(admin, 'webhook_ok', { mode: ev.livemode ? 'live' : 'test' });
  if (log?.duplicate) return new Response('ok');
  const finish = (status: string, attempt: string | null = null, error: string | null = null) =>
    log?.id ? admin.rpc('webhook_finish', { p_id: log.id, p_status: status, p_attempt: attempt, p_error: error }) : Promise.resolve(null);
  try {
    let attempt: string | null = null;
    let handled = true;
    switch (ev.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        if (obj.mode === 'setup' && obj.setup_intent) {
          const userId = await userForCustomer(admin, obj.customer);
          const si = await stripe(`setup_intents/${obj.setup_intent}?expand[]=payment_method`);
          if (userId && si.status === 'succeeded') await saveCard(admin, userId, si.payment_method);
        } else if (obj.mode === 'payment' && obj.payment_intent) {
          const pi = await stripe(`payment_intents/${obj.payment_intent}?expand[]=payment_method`);
          attempt = await settle(admin, obj.metadata?.attempt_id ?? pi.metadata?.attempt_id, pi);
        }
        break;
      }
      case 'checkout.session.expired': {
        if (obj.metadata?.attempt_id) {
          await admin.rpc('close_online_payment', { p_attempt: obj.metadata.attempt_id, p_status: 'expired', p_reason: 'Page de paiement expirée' });
          attempt = obj.metadata.attempt_id;
        }
        break;
      }
      case 'payment_intent.succeeded':
      case 'payment_intent.payment_failed':
      case 'payment_intent.canceled': {
        const pi = await stripe(`payment_intents/${obj.id}?expand[]=payment_method`);
        attempt = await settle(admin, pi.metadata?.attempt_id, pi);
        break;
      }
      case 'payment_method.detached': {
        await admin.from('payment_cards').delete().eq('provider_method', obj.id);
        break;
      }
      default:
        handled = false;
    }
    await finish(handled ? 'processed' : 'ignored', attempt);
  } catch (e) {
    // Stripe renverra le message : il sera retraité, le journal garde l'erreur
    await finish('failed', null, (e as Error).message);
    return new Response(`erreur : ${(e as Error).message}`, { status: 500 });
  }
  return new Response('ok');
});
