// Elengi Mall · Ajout d'un vendeur par l'équipe (console d'administration, bouton « Ajouter un vendeur »)
// POST { email, full_name, phone?, store_name, city, seller_type?, description?, status?: 'draft'|'pending'|'verified',
//        send_email?: boolean, redirect_to?, application_id? }
// Réservé aux comptes qui ont la permission « sellers.verify » (ou super administrateur).
// Compte vendeur : existant (même e-mail) ou nouveau, invité par e-mail ou par un lien à transmettre ;
// la boutique est créée à son nom, avec le rôle vendeur (déclencheur de la base) et une ligne au journal.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const firstKey = (raw: string) => { try { const o = JSON.parse(raw); return String(o.default ?? Object.values(o)[0] ?? ''); } catch { return ''; } };
const anonKey = () => env('SUPABASE_ANON_KEY') || firstKey(env('SUPABASE_PUBLISHABLE_KEYS'));
const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || firstKey(env('SUPABASE_SECRET_KEYS'));
const TYPES = ['manufacturer', 'wholesaler', 'distributor', 'importer', 'retailer', 'artisan', 'company'];
const STATUSES = ['draft', 'pending', 'verified'];
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const slugify = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const caller = createClient(env('SUPABASE_URL'), anonKey(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await caller.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (!u.user) return json({ error: 'Connectez-vous à la console.' }, 401);
  const { data: acc } = await caller.rpc('my_access');
  const roles: string[] = acc?.roles ?? [];
  const perms: string[] = acc?.perms ?? [];
  const active = acc?.profile?.status === 'active';
  if (!active || !(roles.includes('super_admin') || roles.includes('owner') || perms.includes('sellers.verify'))) {
    return json({ error: 'Votre rôle ne permet pas d’ajouter un vendeur.' }, 403);
  }

  const b = await req.json().catch(() => ({}));
  const email = str(b.email, 200).toLowerCase();
  const fullName = str(b.full_name, 120);
  const phone = str(b.phone, 40);
  const storeName = str(b.store_name, 120);
  const city = str(b.city, 80);
  const sellerType = TYPES.includes(b.seller_type) ? b.seller_type : 'retailer';
  const status = STATUSES.includes(b.status) ? b.status : 'pending';
  const description = str(b.description, 2000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: 'Adresse e-mail invalide.' }, 400);
  if (fullName.length < 2) return json({ error: 'Indiquez le nom du responsable.' }, 400);
  if (storeName.length < 2) return json({ error: 'Indiquez le nom de la boutique.' }, 400);
  if (city.length < 2) return json({ error: 'Indiquez la ville.' }, 400);
  if (phone && !/^\+?[\d\s().-]{6,20}$/.test(phone)) return json({ error: 'Numéro de téléphone invalide.' }, 400);
  let redirectTo = str(b.redirect_to, 300);
  if (!/^https:\/\/[a-z0-9.-]+\.vercel\.app\/bienvenue$/.test(redirectTo)) redirectTo = '';

  const admin = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });

  // 1. Compte du vendeur : existant (même e-mail) ou nouveau
  let userId = '';
  let invite: 'existing' | 'email' | 'link' = 'existing';
  let link: string | null = null;
  const { data: known } = await admin.from('user_private').select('user_id').ilike('email', email).limit(1).maybeSingle();
  if (known?.user_id) {
    userId = known.user_id;
    const { data: owned } = await admin.from('stores').select('id, name').eq('owner_id', userId).limit(1).maybeSingle();
    if (owned) return json({ error: `Ce compte a déjà la boutique « ${owned.name} ».`, store_id: owned.id }, 409);
  } else {
    const meta = { full_name: fullName, lang: 'fr' };
    if (b.send_email !== false) {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, ...(redirectTo ? { redirectTo } : {}) });
      if (!error && data.user) { userId = data.user.id; invite = 'email'; }
      else console.error('[admin-sellers] invitation par e-mail :', error?.message);
    }
    if (!userId) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email, options: { data: meta, ...(redirectTo ? { redirectTo } : {}) } });
      if (error || !data.user) return json({ error: `Compte non créé : ${error?.message ?? 'erreur inconnue'}` }, 400);
      userId = data.user.id; invite = 'link'; link = data.properties?.action_link ?? null;
    }
  }

  // 2. Boutique au nom du vendeur (le déclencheur ajoute le membre propriétaire, la fiche privée et le rôle vendeur)
  const now = new Date().toISOString();
  const { data: store, error: se } = await admin.from('stores').insert({
    owner_id: userId, name: storeName, slug: `${slugify(storeName) || 'boutique'}-${Math.random().toString(36).slice(2, 6)}`,
    city, seller_type: sellerType, description: description || null, country_code: 'CD', status, contact_name: fullName,
    ...(status === 'verified' ? { verified_at: now, verified_by: u.user.id } : {}),
  }).select('id, name, status').single();
  if (se || !store) return json({ error: `Boutique non créée : ${se?.message ?? 'erreur inconnue'}` }, 400);

  await admin.from('store_private').update({ email, phone: phone || null, updated_at: now }).eq('store_id', store.id);
  await admin.from('profiles').update({ full_name: fullName }).eq('id', userId).is('full_name', null);
  if (phone) await admin.from('user_private').update({ phone }).eq('user_id', userId).is('phone', null);
  await admin.from('audit_log').insert({
    actor_id: u.user.id, action: 'seller_added_by_staff', entity: 'stores', entity_id: store.id,
    data: { status, invite, existing_account: invite === 'existing' },
  });
  // 3. Candidature envoyée depuis l'application : acceptée et reliée à la boutique (le demandeur est prévenu)
  const appId = str(b.application_id, 40);
  if (/^[0-9a-f-]{36}$/i.test(appId)) {
    const { error: ae } = await admin.from('seller_applications').update({ status: 'approved', store_id: store.id, reviewed_by: u.user.id })
      .eq('id', appId).eq('user_id', userId).in('status', ['pending', 'contacted']);
    if (ae) console.error('[admin-sellers] candidature :', ae.message);
  }
  return json({ store_id: store.id, store_name: store.name, status: store.status, invite, link });
});
