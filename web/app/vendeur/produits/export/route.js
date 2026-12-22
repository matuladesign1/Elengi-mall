// Tous les produits de la boutique en .CSV, avec leur SKU : le fichier se modifie dans Excel et se réimporte tel quel.
import { getSession, myStore } from '@/lib/supabase-server';
import { exportCsv } from '@/lib/product-import';
import { publicUrl } from '@/lib/media';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const s = await getSession();
  const b = s.user ? await myStore(s) : null;
  if (!b) return Response.redirect(new URL('/vendeur', request.url));
  const rows = [];
  for (let from = 0; from < 5000; from += 500) {
    const { data, error } = await s.supabase.from('products').select('*, price_tiers(min_qty, unit_price, seller_unit_price), product_variants(options), product_media(path, sort, kind)').eq('store_id', b.id).neq('status', 'archived').order('created_at').range(from, from + 499);
    if (error) return new Response(error.message, { status: 500 });
    rows.push(...data);
    if (data.length < 500) break;
  }
  const { data: categories } = await s.supabase.from('categories').select('id, name, parent_id, slug');
  const csv = exportCsv(rows, { lang: 'fr', categories: categories ?? [], imageUrl: (p) => publicUrl('product-media', p) });
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="produits-elengi-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
}
