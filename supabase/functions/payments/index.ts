// ELENGI · Paiements en ligne : cartes enregistrées (Stripe) et mobile money (CinetPay).
// Le numéro de carte n'est jamais vu par Elengi Mall : il se saisit sur les pages sécurisées de Stripe, qui ne nous
// renvoie que la marque, les 4 derniers chiffres et la date d'expiration. Une commande n'est marquée payée qu'après
// lecture du paiement chez le prestataire, par la fonction confirm_online_payment réservée au serveur.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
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
const anonKey = () => env('SUPABASE_ANON_KEY') || firstKey(env('SUPABASE_PUBLISHABLE_KEYS'));
const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS'));
const RETURN = env('PAYMENT_RETURN_URL') || 'https://elengi-mall-admin.vercel.app/paiement/retour';
const WEB = (() => { try { return new URL(RETURN).origin; } catch { return 'https://elengi-mall-admin.vercel.app'; } })();
const RETURN_PAGES: Record<string, string> = { abonnement: '/vendeur/abonnement', publicite: '/vendeur/publicite', coins: '/paiement/retour' };
// Commande ouverte depuis un lien de paiement (web) : retour sur la page du lien, sinon page de retour vers l'application
function orderReturn(body: any): { ok: string; cancel: string } | null {
  const m = typeof body?.return_to === 'string' ? /^lien:([0-9a-f]{32})$/.exec(body.return_to) : null;
  if (!m) return null;
  return { ok: `${WEB}/lien/${m[1]}?paiement=`, cancel: `${WEB}/lien/${m[1]}?annule=1&paiement=` };
}
const MOBILE = ['mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'mobile_money'];
const STRIPE_VERSION = '2024-06-20';

class PayError extends Error {
  constructor(message: string, public code = 'refused', public status = 400) { super(message); }
}

// ---------- Stripe (API REST, corps encodé comme un formulaire) ----------
function encode(obj: Record<string, unknown>, prefix = '', out: string[] = []): string {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? encode(x as Record<string, unknown>, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`)));
    else if (typeof v === 'object') encode(v as Record<string, unknown>, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join('&');
}
async function stripe(path: string, params?: Record<string, unknown>, opts: { method?: string; idem?: string } = {}) {
  const key = (stripeSecret()?.value ?? '');
  if (!key) throw new PayError('Le paiement par carte n’est pas encore configuré par Elengi Mall', 'not_configured', 503);
  const method = opts.method ?? (params ? 'POST' : 'GET');
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'Stripe-Version': STRIPE_VERSION };
  if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (opts.idem) headers['Idempotency-Key'] = opts.idem;
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method, headers, body: method === 'POST' ? encode(params ?? {}) : undefined });
  const data = await r.json();
  if (!r.ok) {
    const e = new PayError(data?.error?.message ?? 'Erreur du prestataire de paiement', data?.error?.decline_code ?? data?.error?.code ?? 'stripe_error', r.status);
    (e as any).raw = data?.error;
    throw e;
  }
  return data;
}
const ZERO = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
const minor = (amount: number, cur: string) => (ZERO.has(cur) ? Math.round(amount) : Math.round(amount * 100));
const major = (v: number, cur: string) => (ZERO.has(cur) ? v : v / 100);
const stripeLocale = (l: string) => (['fr', 'en'].includes(l) ? l : 'auto');
const DECLINE: Record<string, string> = {
  insufficient_funds: 'Fonds insuffisants sur la carte.',
  expired_card: 'Cette carte a expiré.',
  incorrect_cvc: 'Le code de sécurité est incorrect.',
  card_declined: 'La banque a refusé le paiement.',
  do_not_honor: 'La banque a refusé le paiement.',
  lost_card: 'La banque a refusé le paiement.',
  stolen_card: 'La banque a refusé le paiement.',
  processing_error: 'Erreur de traitement chez la banque. Réessayez dans un instant.',
  authentication_required: 'Votre banque demande une confirmation : réessayez avec « Nouvelle carte ».',
};
const declineText = (e: PayError) => DECLINE[e.code] ?? e.message;

// ---------- CinetPay ----------
async function cinetpay(path: string, body: Record<string, unknown>) {
  const apikey = env('CINETPAY_API_KEY'), site_id = env('CINETPAY_SITE_ID');
  if (!apikey || !site_id) throw new PayError('Le paiement par mobile money n’est pas encore configuré par Elengi Mall', 'not_configured', 503);
  const r = await fetch(`https://api-checkout.cinetpay.com/v2/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apikey, site_id, ...body }),
  });
  return await r.json().catch(() => ({ code: 'invalid_response' }));
}
const cinetMethod = (m: string | null | undefined) => {
  const v = String(m ?? '').toUpperCase();
  if (v.includes('MPESA')) return 'mpesa';
  if (v.includes('AIRTEL')) return 'airtel_money';
  if (v.includes('AFRI')) return 'afrimoney';
  if (v.startsWith('OM') || v.includes('ORANGE')) return 'orange_money';
  if (v.includes('VISA') || v.includes('CARD') || v.includes('MASTER')) return 'card';
  return 'mobile_money';
};

// ---------- Cartes enregistrées ----------
async function customerFor(admin: SupabaseClient, me: User) {
  const { data } = await admin.from('payment_customers').select('stripe_customer').eq('user_id', me.id).maybeSingle();
  if (data?.stripe_customer) return data.stripe_customer as string;
  const c = await stripe('customers', { email: me.email ?? undefined, metadata: { user_id: me.id } }, { idem: `customer-${me.id}` });
  await admin.from('payment_customers').upsert({ user_id: me.id, stripe_customer: c.id });
  return c.id as string;
}
export async function saveCard(admin: SupabaseClient, userId: string, pm: any) {
  if (!pm || pm.type !== 'card' || !pm.card) return null;
  const c = pm.card;
  const { data: same } = await admin.from('payment_cards').select('id').eq('user_id', userId).eq('fingerprint', c.fingerprint ?? '').maybeSingle();
  if (same && c.fingerprint) {
    // Même carte déjà enregistrée : on garde l'ancienne et on retire le doublon chez Stripe
    const { data: old } = await admin.from('payment_cards').select('provider_method').eq('id', same.id).single();
    if (old?.provider_method !== pm.id) await stripe(`payment_methods/${pm.id}/detach`, {}).catch(() => null);
    return same.id;
  }
  const { count } = await admin.from('payment_cards').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  const { data: row } = await admin.from('payment_cards').upsert({
    user_id: userId, provider_method: pm.id, brand: c.brand, last4: c.last4, exp_month: c.exp_month, exp_year: c.exp_year,
    funding: c.funding ?? null, country: c.country ?? null, fingerprint: c.fingerprint ?? null, is_default: !count,
  }, { onConflict: 'provider_method' }).select('id').single();
  return row?.id ?? null;
}

// ---------- Confirmation après lecture chez le prestataire ----------
async function confirm(admin: SupabaseClient, attemptId: string, ref: string, amount: number, currency: string, method: string, payload: unknown) {
  const { data, error } = await admin.rpc('confirm_online_payment', {
    p_attempt: attemptId, p_provider_ref: ref, p_amount: amount, p_currency: currency.toUpperCase(), p_method: method, p_payload: payload,
  });
  if (error) throw new PayError(error.message, 'confirm_failed', 500);
  // Un vrai paiement relu chez le prestataire vient d'être confirmé : le connecteur est vérifié de bout en bout
  const provider = /^(pi|cs|ch)_/.test(ref) ? 'stripe' : 'cinetpay';
  if (data !== -1) await report(admin, provider, 'verified', { mode: provider === 'stripe' ? ((payload as any)?.livemode === true ? 'live' : (payload as any)?.livemode === false ? 'test' : stripeMode()) : null });
  return data === -1 ? 'attention' : 'succeeded';
}
const close = (admin: SupabaseClient, id: string, status: string, reason?: string) =>
  admin.rpc('close_online_payment', { p_attempt: id, p_status: status, p_reason: reason ?? null });
// État des prestataires vu par le serveur : jamais de valeur de clé, seulement présence et mode
const report = (admin: SupabaseClient, provider: string, event: string, info: Record<string, unknown> = {}) =>
  admin.rpc('provider_status_report', { p_provider: provider, p_event: event, p_info: info }).then(() => null, () => null);
const stripeMode = () => { const k = stripeSecret()?.value ?? ''; return /^(sk|rk)_live_/.test(k) ? 'live' : /^(sk|rk)_test_/.test(k) ? 'test' : null; };
const touch = (admin: SupabaseClient, id: string) => admin.from('payment_attempts').update({ checked_at: new Date().toISOString() }).eq('id', id).then(() => null, () => null);
const slimPi = (pi: any) => ({ id: pi.id, livemode: pi.livemode, status: pi.status, amount: pi.amount, amount_received: pi.amount_received, currency: pi.currency,
  card: pi.payment_method?.card ? { brand: pi.payment_method.card.brand, last4: pi.payment_method.card.last4 } : undefined });

export async function settleIntent(admin: SupabaseClient, att: any, pi: any) {
  if (pi.status === 'succeeded') {
    const status = await confirm(admin, att.id, pi.id, major(pi.amount_received ?? pi.amount, att.currency), pi.currency, 'card', slimPi(pi));
    if (pi.setup_future_usage && pi.payment_method && typeof pi.payment_method === 'object') await saveCard(admin, att.payer_id, pi.payment_method);
    return { status, attempt_id: att.id };
  }
  if (pi.status === 'requires_action' && pi.next_action?.redirect_to_url?.url) {
    await close(admin, att.id, 'requires_action');
    return { status: 'redirect', url: pi.next_action.redirect_to_url.url, attempt_id: att.id };
  }
  if (pi.status === 'processing') return { status: 'processing', attempt_id: att.id };
  if (pi.status === 'canceled') { await close(admin, att.id, 'cancelled'); return { status: 'cancelled', attempt_id: att.id }; }
  const reason = pi.last_payment_error?.message ?? 'Paiement non abouti';
  await close(admin, att.id, 'failed', reason);
  return { status: 'failed', error: DECLINE[pi.last_payment_error?.decline_code] ?? reason, attempt_id: att.id };
}

async function check(admin: SupabaseClient, att: any) {
  if (att.status === 'succeeded') return { status: 'succeeded', attempt_id: att.id };
  if (!att.provider_ref) return { status: att.status, attempt_id: att.id };
  await touch(admin, att.id);
  if (att.provider === 'stripe') {
    if (att.provider_ref.startsWith('cs_')) {
      const s = await stripe(`checkout/sessions/${att.provider_ref}?expand[]=payment_intent.payment_method`);
      if (s.payment_status === 'paid' && s.payment_intent) return await settleIntent(admin, att, s.payment_intent);
      if (s.status === 'expired') { await close(admin, att.id, 'expired'); return { status: 'expired', attempt_id: att.id }; }
      return { status: 'pending', attempt_id: att.id };
    }
    const pi = await stripe(`payment_intents/${att.provider_ref}?expand[]=payment_method`);
    return await settleIntent(admin, att, pi);
  }
  const d = await cinetpay('payment/check', { transaction_id: att.provider_ref });
  if (d?.code === '00' && d?.data?.status === 'ACCEPTED') {
    const status = await confirm(admin, att.id, att.provider_ref, Number(d.data.amount), String(d.data.currency), cinetMethod(d.data.payment_method),
      { code: d.code, status: d.data.status, method: d.data.payment_method, operator_id: d.data.operator_id, date: d.data.payment_date });
    return { status, attempt_id: att.id };
  }
  if (d?.data?.status === 'REFUSED' || d?.code === '627') {
    await close(admin, att.id, 'failed', d?.message ?? 'Paiement refusé');
    return { status: 'failed', error: 'Le paiement mobile money a été refusé ou annulé.', attempt_id: att.id };
  }
  return { status: 'pending', attempt_id: att.id };
}

// Moyens réellement utilisables : clés présentes ET moyen coché dans Console → Paramètres
async function providerConfig(admin: SupabaseClient) {
  const { data } = await admin.rpc('public_settings');
  const accepted: string[] = Array.isArray(data?.accepted_payment_methods) ? data.accepted_payment_methods : [];
  await report(admin, 'stripe', 'config', { key_present: !!stripeSecret(), webhook_secret_present: !!webhookSecret(), mode: stripeMode() });
  await report(admin, 'cinetpay', 'config', { key_present: !!(env('CINETPAY_API_KEY') && env('CINETPAY_SITE_ID')), webhook_secret_present: !!env('CINETPAY_SECRET_KEY') });
  return {
    card: !!(stripeSecret()?.value ?? '') && accepted.includes('card'),
    mobile: !!(env('CINETPAY_API_KEY') && env('CINETPAY_SITE_ID')) && accepted.some((m) => MOBILE.includes(m)),
    stripe_ready: !!(stripeSecret()?.value ?? '') && !!(webhookSecret()?.value ?? ''),
    cinetpay_ready: !!(env('CINETPAY_API_KEY') && env('CINETPAY_SITE_ID')),
    accepted, return_url: RETURN,
  };
}

// ---------- Facture d'abonnement ou recharge publicitaire ----------
async function payPurpose(admin: SupabaseClient, db: SupabaseClient, me: User, body: any, lang: string) {
  // coins : achat d'Elengi Coins (migration 0034) ; les pièces ne sont créditées qu'à la confirmation du prestataire
  const purpose = body.purpose === 'subscription' ? 'subscription' : body.purpose === 'ads_topup' ? 'ads_topup' : body.purpose === 'coins' ? 'coins' : null;
  if (!purpose || typeof body.id !== 'string') throw new PayError('Facture inconnue');
  const channel = body.channel === 'card' ? 'card' : body.channel === 'mobile' ? 'mobile' : null;
  if (!channel) throw new PayError('Choisissez la carte ou le mobile money');
  const back = `${WEB}${RETURN_PAGES[body.return_to] ?? (purpose === 'subscription' ? '/vendeur/abonnement' : purpose === 'coins' ? '/paiement/retour' : '/vendeur/publicite')}`;
  const { data: att, error } = await db.rpc('start_purpose_payment', { p_purpose: purpose, p_id: body.id, p_provider: channel === 'card' ? 'stripe' : 'cinetpay' });
  if (error) throw new PayError(error.message);
  const currency = String(att.currency);
  const label = `Elengi Mall · ${(att.numbers ?? []).join(', ')}`;
  if (channel === 'card') {
    const customer = await customerFor(admin, me);
    const s = await stripe('checkout/sessions', {
      mode: 'payment', customer, payment_method_types: ['card'], locale: stripeLocale(lang),
      line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: minor(Number(att.amount), currency), product_data: { name: label } } }],
      payment_intent_data: { description: label, metadata: { attempt_id: att.id, purpose } },
      metadata: { attempt_id: att.id, purpose },
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${back}?paiement=${att.id}`, cancel_url: `${back}?paiement=${att.id}&annule=1`,
    }, { idem: `checkout-${att.id}` });
    await admin.from('payment_attempts').update({ provider_ref: s.id }).eq('id', att.id);
    await close(admin, att.id, 'requires_action');
    return { status: 'redirect', url: s.url, attempt_id: att.id };
  }
  const tx = String(att.id).replaceAll('-', '');
  const { data: prof } = await admin.from('profiles').select('full_name').eq('id', me.id).maybeSingle();
  const [first, ...rest] = String(prof?.full_name ?? 'Client Elengi').split(' ');
  const d = await cinetpay('payment', {
    transaction_id: tx, amount: Number(att.amount), currency,
    description: label.replace(/[#/$_&·]/g, ' '),
    notify_url: `${env('SUPABASE_URL')}/functions/v1/cinetpay-notify`,
    return_url: `${back}?paiement=${att.id}`,
    channels: 'MOBILE_MONEY', lang: lang === 'en' ? 'en' : 'fr', metadata: att.id,
    customer_name: rest.join(' ') || first, customer_surname: first,
    ...(typeof body.phone === 'string' && /^\+?[0-9 ]{9,16}$/.test(body.phone) ? { customer_phone_number: body.phone.replace(/\s/g, '') } : {}),
  });
  if (d?.code !== '201' || !d?.data?.payment_url) {
    await close(admin, att.id, 'failed', d?.description ?? d?.message ?? 'Initialisation refusée');
    await report(admin, 'cinetpay', 'check_error', { error: String(d?.description ?? d?.message ?? d?.code ?? 'Initialisation refusée') });
    throw new PayError(d?.description ?? 'Le paiement mobile money n’a pas pu démarrer. Réessayez dans un instant.', 'cinetpay', 502);
  }
  await admin.from('payment_attempts').update({ provider_ref: tx }).eq('id', att.id);
  await close(admin, att.id, 'requires_action');
  return { status: 'redirect', url: d.data.payment_url, attempt_id: att.id };
}

// ---------- Relance : relit chez le prestataire les paiements restés ouverts ----------
async function reconcile(admin: SupabaseClient, me: User) {
  const { data: allowed } = await admin.rpc('can_manage_payments', { p_user: me.id });
  if (allowed !== true) throw new PayError('Permission refusée', 'forbidden', 403);
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: rows } = await admin.from('payment_attempts').select('*').in('status', ['pending', 'requires_action'])
    .not('provider_ref', 'is', null).gte('created_at', since).order('created_at', { ascending: true }).limit(40);
  const out = { checked: 0, confirmed: 0, closed: 0, still_pending: 0, errors: 0, details: [] as unknown[] };
  for (const att of rows ?? []) {
    out.checked++;
    try {
      const r: any = await check(admin, att);
      if (r.status === 'succeeded' || r.status === 'attention') out.confirmed++;
      else if (['failed', 'cancelled', 'expired'].includes(r.status)) out.closed++;
      else out.still_pending++;
      out.details.push({ attempt_id: att.id, provider: att.provider, result: r.status });
    } catch (e) {
      out.errors++;
      out.details.push({ attempt_id: att.id, provider: att.provider, error: String((e as Error).message).slice(0, 200) });
    }
  }
  // Contrôle des clés Stripe : une lecture du solde suffit, rien n'est payé ni modifié
  if (stripeSecret()) {
    try { await stripe('balance'); await report(admin, 'stripe', 'check_ok', { mode: stripeMode() }); }
    catch (e) { await report(admin, 'stripe', 'check_error', { error: String((e as Error).message) }); }
  }
  await admin.rpc('reconciliation_run_record', { p_by: me.id, p_result: out });
  return out;
}

// ---------- Point d'entrée ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const admin = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });
  const { data: u } = await admin.auth.getUser(auth.replace('Bearer ', ''));
  const me = u.user;
  if (!me) return json({ error: 'Connexion requise' }, 401);
  const db = createClient(env('SUPABASE_URL'), anonKey(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const lang = typeof body.lang === 'string' ? body.lang : 'fr';

  try {
    switch (body.action) {
      case 'config':
        return json(await providerConfig(admin));

      case 'card_add': {
        const customer = await customerFor(admin, me);
        const s = await stripe('checkout/sessions', {
          mode: 'setup', customer, payment_method_types: ['card'], locale: stripeLocale(lang),
          success_url: `${RETURN}?etat=carte&session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${RETURN}?etat=annule`,
          metadata: { user_id: me.id, purpose: 'save_card' }, setup_intent_data: { metadata: { user_id: me.id } },
        });
        return json({ status: 'redirect', url: s.url, return_url: RETURN });
      }

      case 'card_sync': {
        if (typeof body.session_id !== 'string' || !body.session_id.startsWith('cs_')) throw new PayError('Session inconnue');
        const customer = await customerFor(admin, me);
        const s = await stripe(`checkout/sessions/${body.session_id}?expand[]=setup_intent.payment_method`);
        if (s.customer !== customer) throw new PayError('Cette session ne vous appartient pas', 'forbidden', 403);
        if (s.status !== 'complete' || !s.setup_intent?.payment_method) return json({ status: 'pending' });
        const id = await saveCard(admin, me.id, s.setup_intent.payment_method);
        return json({ status: 'saved', card_id: id });
      }

      case 'card_remove': {
        const { data: card } = await admin.from('payment_cards').select('id, provider_method, is_default').eq('id', body.card_id).eq('user_id', me.id).maybeSingle();
        if (!card) throw new PayError('Carte introuvable', 'not_found', 404);
        await stripe(`payment_methods/${card.provider_method}/detach`, {}).catch((e) => { if (e.code !== 'resource_missing') throw e; });
        await admin.from('payment_cards').delete().eq('id', card.id);
        if (card.is_default) {
          const { data: next } = await admin.from('payment_cards').select('id').eq('user_id', me.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
          if (next) await admin.from('payment_cards').update({ is_default: true }).eq('id', next.id);
        }
        return json({ status: 'removed' });
      }

      case 'card_default': {
        const { data: card } = await admin.from('payment_cards').select('id').eq('id', body.card_id).eq('user_id', me.id).maybeSingle();
        if (!card) throw new PayError('Carte introuvable', 'not_found', 404);
        await admin.from('payment_cards').update({ is_default: false }).eq('user_id', me.id).eq('is_default', true);
        await admin.from('payment_cards').update({ is_default: true }).eq('id', card.id);
        return json({ status: 'saved' });
      }

      case 'pay_card': {
        const { data: att, error } = await db.rpc('start_online_payment', { p_orders: body.orders, p_provider: 'stripe' });
        if (error) throw new PayError(error.message);
        const back = orderReturn(body);
        const attempt = { ...att, payer_id: me.id, provider: 'stripe' };
        const customer = await customerFor(admin, me);
        const currency = String(att.currency);
        const amount = minor(Number(att.amount), currency);
        const description = `Elengi Mall · ${(att.numbers ?? []).join(', ')}`;
        if (body.card_id) {
          const { data: card } = await admin.from('payment_cards').select('provider_method').eq('id', body.card_id).eq('user_id', me.id).maybeSingle();
          if (!card) { await close(admin, att.id, 'cancelled', 'Carte introuvable'); throw new PayError('Carte introuvable', 'not_found', 404); }
          let pi;
          try {
            pi = await stripe('payment_intents', {
              amount, currency: currency.toLowerCase(), customer, payment_method: card.provider_method, confirm: true, expand: ['payment_method'],
              payment_method_types: ['card'], description, return_url: `${RETURN}?etat=ok&attempt=${att.id}`,
              metadata: { attempt_id: att.id, orders: (att.numbers ?? []).join(',') },
            }, { idem: `pay-${att.id}` });
          } catch (e) {
            const err = e as PayError;
            const pid = (err as any).raw?.payment_intent?.id;
            if (pid) await admin.from('payment_attempts').update({ provider_ref: pid }).eq('id', att.id);
            await close(admin, att.id, 'failed', err.message);
            return json({ status: 'failed', error: declineText(err), attempt_id: att.id });
          }
          await admin.from('payment_attempts').update({ provider_ref: pi.id }).eq('id', att.id);
          return json(await settleIntent(admin, attempt, pi));
        }
        const s = await stripe('checkout/sessions', {
          mode: 'payment', customer, payment_method_types: ['card'], locale: stripeLocale(lang),
          line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amount, product_data: { name: description } } }],
          payment_intent_data: { description, metadata: { attempt_id: att.id }, ...(body.save ? { setup_future_usage: 'on_session' } : {}) },
          metadata: { attempt_id: att.id },
          expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
          success_url: back ? `${back.ok}${att.id}` : `${RETURN}?etat=ok&attempt=${att.id}`,
          cancel_url: back ? `${back.cancel}${att.id}` : `${RETURN}?etat=annule&attempt=${att.id}`,
        }, { idem: `checkout-${att.id}` });
        await admin.from('payment_attempts').update({ provider_ref: s.id }).eq('id', att.id);
        await close(admin, att.id, 'requires_action');
        return json({ status: 'redirect', url: s.url, attempt_id: att.id, return_url: RETURN });
      }

      case 'pay_mobile': {
        const { data: att, error } = await db.rpc('start_online_payment', { p_orders: body.orders, p_provider: 'cinetpay' });
        if (error) throw new PayError(error.message);
        const back = orderReturn(body);
        const tx = String(att.id).replaceAll('-', '');
        const { data: prof } = await admin.from('profiles').select('full_name').eq('id', me.id).maybeSingle();
        const [first, ...rest] = String(prof?.full_name ?? 'Client Elengi').split(' ');
        const d = await cinetpay('payment', {
          transaction_id: tx, amount: Number(att.amount), currency: att.currency,
          description: `Elengi Mall ${(att.numbers ?? []).join(' ')}`.replace(/[#/$_&]/g, ' '),
          notify_url: `${env('SUPABASE_URL')}/functions/v1/cinetpay-notify`,
          return_url: back ? `${back.ok}${att.id}` : `${RETURN}?etat=ok&attempt=${att.id}`,
          channels: 'MOBILE_MONEY', lang: lang === 'en' ? 'en' : 'fr', metadata: att.id,
          customer_name: rest.join(' ') || first, customer_surname: first,
          ...(typeof body.phone === 'string' && /^\+?[0-9 ]{9,16}$/.test(body.phone) ? { customer_phone_number: body.phone.replace(/\s/g, '') } : {}),
        });
        if (d?.code !== '201' || !d?.data?.payment_url) {
          await close(admin, att.id, 'failed', d?.description ?? d?.message ?? 'Initialisation refusée');
          throw new PayError(d?.description ?? 'Le paiement mobile money n’a pas pu démarrer. Réessayez dans un instant.', 'cinetpay', 502);
        }
        await admin.from('payment_attempts').update({ provider_ref: tx }).eq('id', att.id);
        await close(admin, att.id, 'requires_action');
        return json({ status: 'redirect', url: d.data.payment_url, attempt_id: att.id, return_url: RETURN });
      }

      case 'pay_purpose':
        return json(await payPurpose(admin, db, me, body, lang));

      case 'reconcile':
        return json(await reconcile(admin, me));

      case 'check': {
        const { data: att } = await admin.from('payment_attempts').select('*').eq('id', body.attempt_id).eq('payer_id', me.id).maybeSingle();
        if (!att) throw new PayError('Paiement introuvable', 'not_found', 404);
        return json(await check(admin, att));
      }

      case 'balances': {
        const { data: acc } = await db.rpc('my_access');
        const roles: string[] = acc?.roles ?? [], perms: string[] = acc?.perms ?? [];
        if (!(roles.includes('owner') || roles.includes('super_admin') || perms.includes('payments.read'))) throw new PayError('Permission refusée', 'forbidden', 403);
        const out: Record<string, unknown> = { ...(await providerConfig(admin)), stripe: null };
        if ((stripeSecret()?.value ?? '')) {
          const b = await stripe('balance');
          out.stripe = {
            available: (b.available ?? []).map((x: any) => ({ amount: major(x.amount, x.currency.toUpperCase()), currency: x.currency.toUpperCase() })),
            pending: (b.pending ?? []).map((x: any) => ({ amount: major(x.amount, x.currency.toUpperCase()), currency: x.currency.toUpperCase() })),
          };
        }
        return json(out);
      }

      default:
        return json({ error: 'Action inconnue' }, 400);
    }
  } catch (e) {
    const err = e as PayError;
    return json({ error: err.message ?? String(e), code: err.code ?? 'error' }, err.status && err.status < 500 ? err.status : 500);
  }
});
