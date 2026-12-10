// ELENGI · Suppression du compte depuis l'application (exigence App Store et Google Play).
// Efface les données personnelles ; les pièces comptables (commandes, paiements) restent, anonymisées.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data } = await admin.auth.getUser(auth.replace('Bearer ', ''));
  const me = data.user;
  if (!me) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  if (body.confirm !== 'DELETE') return json({ error: 'confirmation_required' }, 400);

  await admin.from('profiles').update({ full_name: null, avatar_path: null, city: null, company_name: null, status: 'deleted' }).eq('id', me.id);
  await admin.from('user_private').update({
    email: null, phone: null, company_role: null, company_address: null, tax_info: {},
    sourcing_frequency: null, sourcing_budget: null, notification_prefs: {},
  }).eq('user_id', me.id);
  for (const table of ['addresses', 'cart_items', 'favorites', 'store_follows', 'search_history', 'push_tokens', 'conversation_tags', 'ai_usage']) {
    await admin.from(table).delete().eq('user_id', me.id);
  }
  await admin.from('product_views').delete().eq('viewer', me.id);
  // Coupons réclamés mais jamais utilisés ; ceux d'une commande restent attachés à la pièce comptable.
  await admin.from('coupon_claims').delete().eq('user_id', me.id).is('order_id', null);
  await admin.from('app_feedback').update({ user_id: null }).eq('user_id', me.id);
  await admin.from('app_errors').update({ user_id: null }).eq('user_id', me.id);
  await admin.from('stores').update({ status: 'suspended', status_note: 'Compte du propriétaire supprimé' }).eq('owner_id', me.id);
  const { data: files } = await admin.storage.from('avatars').list(me.id);
  if (files?.length) await admin.storage.from('avatars').remove(files.map((f) => `${me.id}/${f.name}`));
  const { error } = await admin.auth.admin.deleteUser(me.id, true);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
});
