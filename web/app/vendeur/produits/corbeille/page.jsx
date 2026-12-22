// Espace vendeur · produits supprimés, restaurables pendant 30 jours avec le même SKU (migration 0030)
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash, Back } from '@/components/ui';
import { publicUrl } from '@/lib/media';
import { plural } from '@/lib/ads';
import { bulkProducts } from '@/app/actions';

export const metadata = { title: 'Produits supprimés' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/produits/corbeille';

export default async function Trash({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data, error } = await s.supabase.rpc('deleted_products', { p_store: b.id });
  const rows = Array.isArray(data) ? data : [];
  return (
    <>
      <div className="g-head"><div><p className="m-crumb"><a href="/vendeur/produits">Produits</a></p><h1>Produits supprimés</h1><p>Un produit restauré revient en brouillon avec le même SKU. Renvoyez-le en vérification pour le remettre en ligne.</p></div></div>
      <Flash searchParams={searchParams} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <section className="g-card">
        {rows.length ? <div className="ad-list">{rows.map((p) => {
          const left = Math.max(0, Math.ceil((Date.parse(p.until) - Date.now()) / 864e5));
          return (
            <div key={p.id} className="ad-row">{p.image ? <img className="ad-thumb" src={publicUrl('product-media', p.image)} alt="" width={52} height={52} /> : <i className="ad-thumb" style={{ width: 52, height: 52 }} />}
              <span className="ad-row-t"><b>{p.title}</b><small>{p.sku} · encore {plural(left, 'jour')}</small></span>
              <form action={bulkProducts}><Back to={here} /><input type="hidden" name="ids" value={p.id} /><input type="hidden" name="action" value="restore" /><button className="m-btn" type="submit">Restaurer</button></form></div>
          );
        })}</div> : <p className="g-note">Aucun produit supprimé. Les produits supprimés restent ici 30 jours.</p>}
      </section>
    </>
  );
}
