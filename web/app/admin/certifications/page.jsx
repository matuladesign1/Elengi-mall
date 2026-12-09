import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Back, Empty } from '@/components/ui';
import { date, day } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { reviewCertification } from '@/app/actions';

export const metadata = { title: 'Certifications' };

export default async function Certifications({ searchParams }) {
  const s = await staffPage('sellers.verify');
  const sp = (await searchParams) ?? {};
  const status = ['verified', 'rejected'].includes(sp.statut) ? sp.statut : 'pending';
  const here = `/admin/certifications${status === 'pending' ? '' : `?statut=${status}`}`;
  const [{ data: rows }, { count: pending }] = await Promise.all([
    s.supabase.from('certifications').select('*, stores(id, name), products(id, title)').eq('status', status).order('created_at', { ascending: status === 'pending' }).limit(200),
    s.supabase.from('certifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const links = {};
  for (const c of rows ?? []) {
    const { data } = await s.supabase.storage.from('kyc-documents').createSignedUrl(c.document_path, 600);
    links[c.id] = data?.signedUrl;
  }
  return (
    <>
      <PageHead title="Certifications" sub="Comparez le justificatif avec le nom, l’organisme, le numéro et la validité déclarés. Une certification vérifiée s’affiche aux acheteurs avec le badge bleu." />
      <Flash searchParams={searchParams} />
      <Tabs base="/admin/certifications" current={status === 'pending' ? '' : status} items={[['', 'À vérifier', pending ?? 0], ['verified', 'Vérifiées'], ['rejected', 'Refusées']]} />
      {!rows?.length ? <Empty>Aucune certification dans cette liste.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Certification</th><th>Boutique</th><th>Concerne</th><th>Validité</th><th>Justificatif</th><th>Décision</th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id}>
              <td>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  {c.image_path && <a href={publicUrl('store-assets', c.image_path)} target="_blank" rel="noopener noreferrer"><img src={publicUrl('store-assets', c.image_path)} alt="" className="thumb" /></a>}
                  <div><b>{c.name}</b><div className="muted">{[c.issuer, c.number].filter(Boolean).join(' · ') || 'Organisme et numéro non précisés'}</div></div>
                </div>
                <div className="muted">Envoyée le {date(c.created_at)}</div>
              </td>
              <td><a href={`/admin/boutiques/${c.stores?.id}`}>{c.stores?.name}</a></td>
              <td>{c.products?.title ?? 'Toute l’entreprise'}</td>
              <td className="muted">{c.valid_until ? day(c.valid_until) : '—'}</td>
              <td>{links[c.id] ? <a href={links[c.id]} target="_blank" rel="noopener noreferrer">Ouvrir (10 min)</a> : '—'}</td>
              <td>
                {status !== 'pending' && <div style={{ marginBottom: 6 }}><Status value={c.status} />{c.note && <div className="muted">{c.note}</div>}</div>}
                <form action={reviewCertification} className="inline">
                  <input type="hidden" name="id" value={c.id} /><Back to={here} />
                  <input name="note" placeholder="Message au vendeur" defaultValue={c.note ?? ''} />
                  {c.status !== 'verified' && <button className="btn small" name="status" value="verified">Vérifier</button>}
                  {c.status !== 'rejected' && <button className="btn small danger" name="status" value="rejected">Refuser</button>}
                </form>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
