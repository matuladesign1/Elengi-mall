import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, tr, UNITS } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { createProduct } from '@/app/actions';

export const metadata = { title: 'Produits' };

export default async function SellerProducts({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: products }, { data: cats }, { data: currencies }] = await Promise.all([
    s.supabase.from('products').select('id, title, status, status_note, moq, unit, stock, currency, price_min, price_max, product_media(path, sort)').eq('store_id', b.id).order('created_at', { ascending: false }),
    s.supabase.from('categories').select('id, name, parent_id').eq('is_active', true).order('sort'),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
  ]);
  return (
    <>
      <PageHead title="Produits" sub="Chaque produit est vérifié par l’équipe avant publication. Les prix se fixent par palier de quantité." />
      <Flash searchParams={searchParams} />
      <section className="card">
        <h2>Nouveau produit</h2>
        <form action={createProduct} className="stack">
          <input type="hidden" name="store_id" value={b.id} /><Back to="/vendeur/produits" />
          <label>Titre<input name="title" required minLength={3} maxLength={200} placeholder="Ex. : Ciment Portland 42.5 R, sac de 50 kg" /></label>
          <div className="row">
            <label>Catégorie<select name="category_id" required>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select></label>
            <label>Unité de vente<select name="unit" defaultValue="piece">{Object.entries(UNITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Commande minimale<input name="moq" type="number" min="1" defaultValue="1" /></label>
            <label>Devise<select name="currency" defaultValue="USD">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
          </div>
          <div><button className="btn">Créer le produit</button></div>
        </form>
      </section>
      {!products?.length ? <Empty>Vous n’avez pas encore de produit.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th></th><th>Produit</th><th className="num">Prix</th><th>MOQ</th><th className="num">Stock</th><th>Statut</th></tr></thead>
          <tbody>{products.map((p) => {
            const img = [...(p.product_media ?? [])].sort((a, c) => a.sort - c.sort)[0];
            return (
              <tr key={p.id}>
                <td>{img ? <img className="thumb" src={publicUrl('product-media', img.path)} alt="" /> : <span className="thumb" style={{ display: 'inline-block' }} />}</td>
                <td><a href={`/vendeur/produits/${p.id}`}><b>{p.title}</b></a>{p.status_note && <div className="muted">Équipe : {p.status_note}</div>}</td>
                <td className="num">{p.price_min == null ? <span className="muted">à définir</span> : `${money(p.price_min, p.currency)} – ${money(p.price_max, p.currency)}`}</td>
                <td>{p.moq} {UNITS[p.unit]}</td><td className="num">{p.stock}</td><td><Status value={p.status} /></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
