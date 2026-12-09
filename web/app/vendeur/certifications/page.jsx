import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { date, day } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import CertUploader from '@/components/CertUploader';
import { addCertification, deleteCertification } from '@/app/actions';

export const metadata = { title: 'Certifications' };
const here = '/vendeur/certifications';

export default async function Certifications({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Certifications" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const sp = (await searchParams) ?? {};
  const [{ data: certs }, { data: products }] = await Promise.all([
    s.supabase.from('certifications').select('*, products(title)').eq('store_id', b.id).order('created_at', { ascending: false }),
    s.supabase.from('products').select('id, title').eq('store_id', b.id).neq('status', 'archived').order('title'),
  ]);
  const owner = b.owner_id === s.user.id;
  return (
    <>
      <PageHead title="Certifications" sub="Normes, licences et attestations de vos produits ou de votre entreprise. Elles s’affichent avec le badge « Certifications vérifiées » une fois contrôlées par l’équipe Elengi Mall." />
      <Flash searchParams={searchParams} />
      {owner ? (
        <section className="card">
          <h2>Ajouter une certification</h2>
          <CertUploader storeId={b.id} products={products ?? []} action={addCertification} back={here} productId={sp.produit ?? ''} />
        </section>
      ) : <p className="note">Seul le propriétaire de la boutique peut envoyer des certifications.</p>}
      {!certs?.length ? <Empty>Aucune certification envoyée.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Certification</th><th>Concerne</th><th>Validité</th><th>Statut</th><th>Envoyée le</th><th></th></tr></thead>
          <tbody>{certs.map((c) => (
            <tr key={c.id}>
              <td>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  {c.image_path && <img src={publicUrl('store-assets', c.image_path)} alt="" className="thumb" />}
                  <div><b>{c.name}</b>{(c.issuer || c.number) && <div className="muted">{[c.issuer, c.number].filter(Boolean).join(' · ')}</div>}</div>
                </div>
                {c.note && <div className="muted">Équipe : {c.note}</div>}
              </td>
              <td>{c.products?.title ?? 'Toute l’entreprise'}</td>
              <td className="muted">{c.valid_until ? `Jusqu’au ${day(c.valid_until)}` : '—'}</td>
              <td><Status value={c.status} /></td>
              <td className="muted">{date(c.created_at)}</td>
              <td>{owner && <form action={deleteCertification}><input type="hidden" name="id" value={c.id} /><Back to={here} /><button className="linkish">Retirer</button></form>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
