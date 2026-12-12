import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Empty } from '@/components/ui';
import { day, SELLER_TYPES } from '@/lib/format';

export const metadata = { title: 'Vendeurs et KYC' };
const TABS = [['pending', 'En attente'], ['in_review', 'À revérifier'], ['verified', 'Vérifiées'], ['rejected', 'Refusées'], ['suspended', 'Suspendues'], ['draft', 'Brouillons'], ['', 'Toutes']];

export default async function Stores({ searchParams }) {
  const s = await staffPage('sellers.read');
  const sp = await searchParams;
  const statut = sp?.statut ?? 'pending';
  let q = s.supabase.from('stores').select('id, name, city, seller_type, status, created_at, kyc_documents(status)').order('created_at', { ascending: false }).limit(200);
  if (statut) q = q.eq('status', statut);
  const { data: stores } = await q;
  return (
    <>
      <PageHead title="Vendeurs et KYC" sub="Vérifiez l’identité et les documents d’entreprise avant d’ouvrir une boutique au public.">
        {s.can('sellers.verify') && <a className="btn" href="/admin/boutiques/nouveau">+ Ajouter un vendeur</a>}
      </PageHead>
      <Flash searchParams={searchParams} />
      <Tabs base="/admin/boutiques" current={statut} items={TABS} />
      {!stores?.length ? <Empty>Aucune boutique dans cette liste.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Boutique</th><th>Type</th><th>Ville</th><th>Documents</th><th>Statut</th><th>Créée le</th></tr></thead>
          <tbody>{stores.map((b) => {
            const docs = b.kyc_documents ?? [];
            const waiting = docs.filter((d) => d.status === 'pending').length;
            return (
              <tr key={b.id}>
                <td><a href={`/admin/boutiques/${b.id}`}><b>{b.name}</b></a></td>
                <td>{SELLER_TYPES[b.seller_type] ?? b.seller_type}</td>
                <td>{b.city}</td>
                <td>{docs.length} fichier(s){waiting ? <span className="muted"> · {waiting} à examiner</span> : null}</td>
                <td><Status value={b.status} /></td>
                <td className="muted">{day(b.created_at)}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
