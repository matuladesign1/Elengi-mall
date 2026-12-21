// Ajoute à un produit une photo désignée par un lien (import CSV, sur le site et dans l'application).
// L'accès se fait avec le jeton du vendeur : les règles de la base et du stockage décident s'il peut modifier ce produit.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { directLink, fetchImage } from '@/lib/remote-image';

export const runtime = 'nodejs';
export const maxDuration = 40;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const json = (body, status = 200) => Response.json(body, { status, headers: CORS });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEDIA = 12;

export async function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }

export async function POST(request) {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return json({ error: 'Connexion requise' }, 401);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const db = createClient(base, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json({ error: 'Connexion requise' }, 401);
  const body = await request.json().catch(() => ({}));
  if (!UUID.test(String(body.product_id ?? '')) || typeof body.url !== 'string' || body.url.length > 2000) return json({ error: 'Demande incomplète' }, 400);

  const { data: p } = await db.from('products').select('id, store_id, product_media(path, sort)').eq('id', body.product_id).maybeSingle();
  if (!p) return json({ error: 'Produit introuvable' }, 404);
  const media = p.product_media ?? [];
  // Photo déjà sur ce produit (fichier exporté puis réimporté) : rien à refaire
  const own = `${base}/storage/v1/object/public/product-media/`;
  if (body.url.startsWith(own) && media.some((m) => body.url === own + m.path)) return json({ ok: true, skipped: true });
  if (media.length >= MAX_MEDIA) return json({ error: `${MAX_MEDIA} photos au plus par produit` }, 409);

  let img;
  try { img = await fetchImage(directLink(body.url)); } catch (e) { return json({ error: e?.message ?? 'Photo illisible' }, 422); }
  const path = `${p.store_id}/${p.id}/${randomUUID()}.${img.ext}`;
  const { error: up } = await db.storage.from('product-media').upload(path, img.body, { contentType: img.mime, upsert: false });
  if (up) return json({ error: /row-level|unauthorized|policy/i.test(up.message) ? 'Ce produit n’est pas dans votre boutique' : up.message }, 403);
  const sort = Number.isInteger(body.sort) ? Math.min(Math.max(body.sort, 0), 999999) : Math.max(0, ...media.map((m) => m.sort ?? 0)) + 1;
  const { error } = await db.from('product_media').insert({ product_id: p.id, path, kind: 'image', sort });
  if (error) { await db.storage.from('product-media').remove([path]); return json({ error: error.message }, 403); }
  return json({ ok: true, path });
}
