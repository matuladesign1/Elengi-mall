import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Back, Empty } from '@/components/ui';
import { money, day, tr, UNITS } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { moderateProduct } from '@/app/actions';

export const metadata = { title: 'Modération produits' };
const TABS = [['pending_review', 'À modérer'], ['published', 'Publiés'], ['rejected', 'Refusés'], ['draft', 'Brouillons'], ['archived', 'Archivés']];

export default async function Products({ searchParams }) {
  const s = await staffPage('catalog.moderate');
  const sp = await searchParams;
  const statut = sp?.statut ?? 'pending_review';
  const here = `/admin/produits?statut=${statut}`;
  const { data: rows } = await s.supabase.from('products')
    .select('id, title, description, status, status_note, moq, unit, currency, price_min, price_max, created_at, stores(name, status), categories(name), product_media(path, sort)')
    .eq('status', statut).order('created_at', { ascending: statut === 'pending_review' }).limit(100);
  return (
    <>
      <PageHead title="Modération produits" sub="Un produit n’apparaît dans l’application qu’après validation, et seulement si sa boutique est vérifiée." />
      <Flash searchParams={searchParams} />
      <Tabs base="/admin/produits" current={statut} items={TABS} />
      {!rows?.length ? <Empty>Rien à afficher ici.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th></th><th>Produit</th><th>Boutique</th><th className="num">Prix</th><th>MOQ</th><th>Déposé le</th><th>Décision</th></tr></thead>
          <tbody>{rows.map((p) => {
            const img = [...(p.product_media ?? [])].sort((a, b) => a.sort - b.sort)[0];
            return (
              <tr key={p.id}>
                <td>{img ? <img className="thumb" src={publicUrl('product-media', img.path)} alt="" /> : <span className="thumb" style={{ display: 'inline-block' }} />}</td>
                <td><b>{p.title}</b><div className="muted">{tr(p.categories?.name) || 'Sans catégorie'}</div>
                  {p.description && <div className="muted" style={{ maxWidth: 360 }}>{p.description.slice(0, 160)}</div>}</td>
                <td>{p.stores?.name} <Status value={p.stores?.status} /></td>
                <td className="num">{p.price_min == null ? '—' : `${money(p.price_min, p.currency)} – ${money(p.price_max, p.currency)}`}</td>
                <td>{p.moq} {UNITS[p.unit] ?? p.unit}</td>
                <td className="muted">{day(p.created_at)}</td>
                <td>
                  {p.status === 'published' ? <Status value="published" /> : (
                    <form action={moderateProduct} className="inline">
                      <input type="hidden" name="id" value={p.id} /><Back to={here} />
                      <button className="btn small" name="status" value="published">Publier</button>
                      <input name="note" placeholder="Raison si refus" defaultValue={p.status_note ?? ''} />
                      <button className="btn small danger" name="status" value="rejected">Refuser</button>
                    </form>
                  )}
                  {p.status === 'published' && (
                    <form action={moderateProduct} className="inline" style={{ marginTop: 6 }}>
                      <input type="hidden" name="id" value={p.id} /><Back to={here} />
                      <input name="note" placeholder="Raison du retrait" required />
                      <button className="btn small danger" name="status" value="rejected">Retirer</button>
                    </form>
                  )}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
