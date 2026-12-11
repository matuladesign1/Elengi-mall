// ELENGI · Notifications de CinetPay (mobile money). Le contenu reçu ne sert qu'à connaître la transaction :
// son état réel est toujours relu auprès de l'API CinetPay avant de confirmer la commande.
import { createClient } from 'npm:@supabase/supabase-js@2';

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

Deno.serve(async (req) => {
  // CinetPay vérifie que l'adresse répond avant d'envoyer les notifications
  if (req.method !== 'POST') return new Response('ok');
  let tx = '';
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('application/json')) tx = String((await req.json().catch(() => ({})))?.cpm_trans_id ?? '');
  else tx = String((await req.formData().catch(() => null))?.get('cpm_trans_id') ?? '');
  if (!/^[a-f0-9]{32}$/.test(tx)) return new Response('transaction inconnue', { status: 400 });

  const admin = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });
  const { data: att } = await admin.from('payment_attempts').select('id, status').eq('provider', 'cinetpay').eq('provider_ref', tx).maybeSingle();
  if (!att || att.status === 'succeeded') return new Response('ok');

  const r = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apikey: env('CINETPAY_API_KEY'), site_id: env('CINETPAY_SITE_ID'), transaction_id: tx }),
  });
  const d = await r.json().catch(() => null);
  if (d?.code === '00' && d?.data?.status === 'ACCEPTED') {
    const { error } = await admin.rpc('confirm_online_payment', {
      p_attempt: att.id, p_provider_ref: tx, p_amount: Number(d.data.amount), p_currency: String(d.data.currency).toUpperCase(),
      p_method: cinetMethod(d.data.payment_method),
      p_payload: { code: d.code, status: d.data.status, method: d.data.payment_method, operator_id: d.data.operator_id, date: d.data.payment_date, source: 'notify' },
    });
    if (error) return new Response(`erreur : ${error.message}`, { status: 500 });
  } else if (d?.data?.status === 'REFUSED' || d?.code === '627') {
    await admin.rpc('close_online_payment', { p_attempt: att.id, p_status: 'failed', p_reason: d?.message ?? 'Paiement refusé' });
  }
  return new Response('ok');
});
