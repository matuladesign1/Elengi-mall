import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Back, Empty } from '@/components/ui';
import { date, stars, REPORT_REASONS } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { moderateReview, handleProductReport } from '@/app/actions';

export const metadata = { title: 'Avis et signalements' };

export default async function ReviewsAdmin({ searchParams }) {
  const s = await staffPage('catalog.moderate');
  const sp = (await searchParams) ?? {};
  const tab = sp.statut === 'signalements' ? 'signalements' : '';
  const here = `/admin/avis${tab ? '?statut=signalements' : ''}`;
  const { count: open } = await s.supabase.from('product_reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  const tabs = <Tabs base="/admin/avis" current={tab} items={[['', 'Avis des acheteurs'], ['signalements', 'Produits signalés', open ?? 0]]} />;

  if (tab) {
    const { data: reports } = await s.supabase.from('product_reports').select('id, reason, details, status, created_at, products(id, title, status, stores(name))')
      .order('status').order('created_at', { ascending: false }).limit(200);
    return (
      <>
        <PageHead title="Avis et signalements" sub="Produits signalés par les acheteurs depuis la fiche produit." />
        <Flash searchParams={searchParams} />{tabs}
        {!reports?.length ? <Empty>Aucun produit signalé.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Produit</th><th>Motif</th><th>Statut</th><th>Reçu le</th><th>Action</th></tr></thead>
            <tbody>{reports.map((r) => (
              <tr key={r.id}>
                <td><b>{r.products?.title}</b><div className="muted">{r.products?.stores?.name} · <Status value={r.products?.status} /></div></td>
                <td>{REPORT_REASONS[r.reason] ?? r.reason}{r.details && <div className="muted" style={{ maxWidth: 320 }}>{r.details}</div>}</td>
                <td><Status value={r.status} /></td>
                <td className="muted">{date(r.created_at)}</td>
                <td>
                  <form action={handleProductReport} className="inline">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="product_id" value={r.products?.id ?? ''} /><Back to={here} />
                    <button className="btn small ghost" name="status" value="reviewed">Sans suite</button>
                    <button className="btn small ghost" name="status" value="actioned">Traité</button>
                  </form>
                  {r.products?.status === 'published' && (
                    <form action={handleProductReport} className="inline" style={{ marginTop: 6 }}>
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="product_id" value={r.products.id} /><Back to={here} />
                      <input name="note" placeholder="Raison du retrait (vue par le vendeur)" required />
                      <button className="btn small danger" name="status" value="withdraw">Retirer le produit</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </>
    );
  }

  const { data: rows } = await s.supabase.from('reviews').select('id, rating, comment, photo_paths, status, created_at, seller_reply, products(title), stores(name)')
    .order('created_at', { ascending: false }).limit(200);
  return (
    <>
      <PageHead title="Avis et signalements" sub="Avis publiés après livraison. Masquez seulement les avis injurieux, hors sujet ou contenant des coordonnées ; la note de la boutique est recalculée." />
      <Flash searchParams={searchParams} />{tabs}
      {!rows?.length ? <Empty>Aucun avis pour l’instant.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Note</th><th>Avis</th><th>Produit / boutique</th><th>Statut</th><th>Action</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td className="stars">{stars(r.rating)}</td>
              <td style={{ maxWidth: 380 }}>{r.comment || <span className="muted">Sans commentaire</span>}
                {(r.photo_paths ?? []).length > 0 && <div className="media" style={{ marginTop: 6 }}>{r.photo_paths.map((p) => <a key={p} href={publicUrl('avatars', p)} target="_blank" rel="noopener noreferrer"><img src={publicUrl('avatars', p)} alt="" className="thumb" /></a>)}</div>}
                {r.seller_reply && <div className="muted">Réponse du vendeur : {r.seller_reply}</div>}
                <div className="muted">{date(r.created_at)}</div>
              </td>
              <td>{r.products?.title ?? 'Avis sur la boutique'}<div className="muted">{r.stores?.name}</div></td>
              <td><Status value={r.status} /></td>
              <td><form action={moderateReview} className="inline"><input type="hidden" name="id" value={r.id} /><Back to={here} />
                {r.status === 'published' ? <button className="btn small danger" name="status" value="hidden">Masquer</button>
                  : <button className="btn small ghost" name="status" value="published">Rétablir</button>}
              </form></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
