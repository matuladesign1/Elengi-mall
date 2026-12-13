// ELENGI · Notifications de CinetPay (mobile money). Le contenu reçu ne sert qu'à connaître la transaction :
// son état réel est toujours relu auprès de l'API CinetPay avant de confirmer quoi que ce soit.
// Si la clé secrète CinetPay (CINETPAY_SECRET_KEY) est présente, le jeton x-token de la notification est contrôlé et le
// résultat noté au journal. Comme rien n'est cru sans relecture chez CinetPay, un jeton absent ou faux ne confirme ni ne
// bloque rien : il est seulement signalé.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const firstKey = (raw: string) => {
  try { const o = JSON.parse(raw); return String(o.default ?? Object.values(o)[0] ?? ''); } catch { return ''; }
};
const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS'));
const cinetMethod = (m: string | null | undefined) => {
  const v = String(m ?? '').toUpperCase();
  if (v.includes('MPESA')) return 'mpesa';
  if (v.includes('AIRTEL')) return 'airtel_money';
  if (v.includes('AFRI')) return 'afrimoney';
  if (v.startsWith('OM') || v.includes('ORANGE')) return 'orange_money';
  if (v.includes('VISA') || v.includes('CARD') || v.includes('MASTER')) return 'card';
  return 'mobile_money';
};
const report = (admin: SupabaseClient, event: string, info: Record<string, unknown> = {}) =>
  admin.rpc('provider_status_report', { p_provider: 'cinetpay', p_event: event, p_info: info }).then(() => null, () => null);

// Jeton CinetPay : HMAC-SHA256, avec la clé secrète, des champs de la notification mis bout à bout dans cet ordre
const TOKEN_FIELDS = ['cpm_site_id', 'cpm_trans_id', 'cpm_trans_date', 'cpm_amount', 'cpm_currency', 'signature', 'payment_method',
  'cel_phone_num', 'cpm_phone_prefixe', 'cpm_language', 'cpm_version', 'cpm_payment_config', 'cpm_page_action', 'cpm_custom',
  'cpm_designation', 'cpm_error_message'];
async function tokenCheck(fields: Record<string, string>, token: string | null): Promise<'valid' | 'invalid' | 'not_configured'> {
  const secret = env('CINETPAY_SECRET_KEY').trim();
  if (!secret) return 'not_configured';
  if (!token) return 'invalid';
  const data = TOKEN_FIELDS.map((k) => fields[k] ?? '').join('');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  const t = token.trim().toLowerCase();
  return t.length === hex.length && [...t].reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0 ? 'valid' : 'invalid';
}

Deno.serve(async (req) => {
  // CinetPay vérifie que l'adresse répond avant d'envoyer les notifications
  if (req.method !== 'POST') return new Response('ok');
  const fields: Record<string, string> = {};
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    const j = await req.json().catch(() => ({}));
    for (const [k, v] of Object.entries(j ?? {})) if (typeof v === 'string' || typeof v === 'number') fields[k] = String(v);
  } else {
    const f = await req.formData().catch(() => null);
    f?.forEach((v, k) => { if (typeof v === 'string') fields[k] = v; });
  }
  const tx = fields.cpm_trans_id ?? '';
  if (!/^[a-f0-9]{32}$/.test(tx)) return new Response('transaction inconnue', { status: 400 });

  const admin = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });
  const { data: att } = await admin.from('payment_attempts').select('id, status').eq('provider', 'cinetpay').eq('provider_ref', tx).maybeSingle();
  if (!att) return new Response('ok');
  const signature = await tokenCheck(fields, req.headers.get('x-token'));
  // Une transaction peut être notifiée plusieurs fois : chaque état reçu est une entrée, les répétitions sont comptées
  const { data: log } = await admin.rpc('webhook_begin', {
    p_provider: 'cinetpay', p_event_id: `${tx}:${fields.cpm_trans_date ?? ''}:${fields.cpm_error_message ?? ''}`.slice(0, 200),
    p_type: 'payment_notification', p_signature: signature, p_livemode: null,
    p_payload: { transaction: tx, method: fields.payment_method ?? null, date: fields.cpm_trans_date ?? null, message: fields.cpm_error_message ?? null },
  });
  const finish = (status: string, error: string | null = null) =>
    log?.id ? admin.rpc('webhook_finish', { p_id: log.id, p_status: status, p_attempt: att.id, p_error: error }) : Promise.resolve(null);
  if (log?.duplicate) return new Response('ok');
  if (att.status === 'succeeded') { await finish('ignored'); return new Response('ok'); }

  try {
    const r = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apikey: env('CINETPAY_API_KEY'), site_id: env('CINETPAY_SITE_ID'), transaction_id: tx }),
    });
    const d = await r.json().catch(() => null);
    if (d?.code === '00' && d?.data?.status === 'ACCEPTED') {
      const { data, error } = await admin.rpc('confirm_online_payment', {
        p_attempt: att.id, p_provider_ref: tx, p_amount: Number(d.data.amount), p_currency: String(d.data.currency).toUpperCase(),
        p_method: cinetMethod(d.data.payment_method),
        p_payload: { code: d.code, status: d.data.status, method: d.data.payment_method, operator_id: d.data.operator_id, date: d.data.payment_date, source: 'notify', token: signature },
      });
      if (error) throw new Error(error.message);
      await report(admin, 'webhook_ok');
      if (data !== -1) await report(admin, 'verified');
      await finish('processed');
    } else if (d?.data?.status === 'REFUSED' || d?.code === '627') {
      await admin.rpc('close_online_payment', { p_attempt: att.id, p_status: 'failed', p_reason: d?.message ?? 'Paiement refusé' });
      await report(admin, 'webhook_ok');
      await finish('processed');
    } else if (!d) {
      // Pas de réponse lisible de CinetPay : la notification reste à reprendre
      await report(admin, 'check_error', { error: 'CinetPay n’a pas répondu à la relecture de la transaction' });
      await finish('failed', 'Relecture CinetPay impossible');
      return new Response('à reprendre', { status: 502 });
    } else {
      // Paiement encore en cours chez l'opérateur : l'entrée reste « reçue », une prochaine notification ou la relance la reprendra
      await report(admin, 'webhook_ok');
    }
  } catch (e) {
    await finish('failed', (e as Error).message);
    return new Response(`erreur : ${(e as Error).message}`, { status: 500 });
  }
  return new Response('ok');
});
