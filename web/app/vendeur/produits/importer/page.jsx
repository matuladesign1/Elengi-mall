// Espace vendeur · importer des produits depuis un fichier .CSV (migration 0030)
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import ImportProducts from '@/components/products/ImportProducts';

export const metadata = { title: 'Importer des produits' };
export const dynamic = 'force-dynamic';

export default async function Import() {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: cats }, { data: cur }, { data: history }] = await Promise.all([
    s.supabase.from('categories').select('id, parent_id, name, slug').eq('is_active', true).order('sort'),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code', { ascending: false }),
    s.supabase.from('product_imports').select('id, number, created_at, created_count, updated_count, refused_count').eq('store_id', b.id).order('created_at', { ascending: false }).limit(5),
  ]);
  return (
    <>
      <div className="g-head"><div><p className="m-crumb"><a href="/vendeur/produits">Produits</a></p><h1>Importer des produits</h1><p>Ajoutez ou mettez à jour tous vos produits d’un coup, avec leurs prix, options et photos.</p></div></div>
      <ImportProducts storeId={b.id} categories={cats ?? []} currencies={(cur ?? []).map((c) => c.code)} history={history ?? []} />
    </>
  );
}
