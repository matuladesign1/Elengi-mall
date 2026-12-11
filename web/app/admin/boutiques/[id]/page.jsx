import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { date, DOC_TYPES, SELLER_TYPES } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { setStoreStatus, reviewKyc, setTrademark } from '@/app/actions';
import { accountName, accountNumber, accountReady } from '@/lib/payout-accounts';

export default async function StoreDetail({ params, searchParams }) {
  const s = await staffPage('sellers.read');
  const { id } = await params;
  const here = `/admin/boutiques/${id}`;
  const { data: b } = await s.supabase.from('stores').select('*').eq('id', id).maybeSingle();
  if (!b) notFound();
  const [{ data: priv }, { data: docs }, { data: owner }, { data: contact }, { count: products }, { data: accounts }] = await Promise.all([
    s.supabase.from('store_private').select('*').eq('store_id', id).maybeSingle(),
    s.supabase.from('kyc_documents').select('*').eq('store_id', id).order('created_at'),
    s.supabase.from('profiles').select('full_name, status, created_at').eq('id', b.owner_id).maybeSingle(),
    s.supabase.from('user_private').select('email, phone').eq('user_id', b.owner_id).maybeSingle(),
    s.supabase.from('products').select('id', { count: 'exact', head: true }).eq('store_id', id),
    s.can('payments.read')
      ? s.supabase.from('payout_accounts').select('id, kind, holder, bank_name, account_number, operator, phone, currency, status, active_from').eq('store_id', id).eq('status', 'active').order('created_at')
      : Promise.resolve({ data: null }),
  ]);
  const links = {};
  for (const d of docs ?? []) {
    const { data } = await s.supabase.storage.from('kyc-documents').createSignedUrl(d.file_path, 600);
    links[d.id] = data?.signedUrl;
  }
  const canVerify = s.can('sellers.verify');
  return (
    <>
      <PageHead title={b.name} sub={`${SELLER_TYPES[b.seller_type] ?? b.seller_type} · ${b.city} · ${products ?? 0} produit(s)`}>
        <Status value={b.status} />
      </PageHead>
      <Flash searchParams={searchParams} />
      {b.status_note && <p className="note">Note de l’équipe : {b.status_note}</p>}
      <div className="grid2">
        <section className="card">
          <h2>Entreprise</h2>
          {b.logo_path && <img src={publicUrl('store-assets', b.logo_path)} alt="" className="thumb" style={{ width: 72, height: 72, marginBottom: 12 }} />}
          <dl className="kv">
            <dt>Raison sociale</dt><dd>{priv?.legal_name || '—'}</dd>
            <dt>RCCM</dt><dd>{priv?.rccm || '—'}</dd>
            <dt>Id. nationale</dt><dd>{priv?.id_nat || '—'}</dd>
            <dt>N° impôt</dt><dd>{priv?.tax_id || '—'}</dd>
            <dt>Adresse</dt><dd>{priv?.address || '—'}</dd>
            <dt>Contact boutique</dt><dd>{[priv?.phone, priv?.email].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Comptes de reversement</dt>
            <dd>
              {accounts == null ? <span className="muted">Visible par l’équipe finance</span>
                : accounts.length ? accounts.map((a) => (
                  <span key={a.id} style={{ display: 'block' }}>
                    {accountName(a)} {accountNumber(a)} · {a.holder}{a.currency ? ` · ${a.currency}` : ''}{accountReady(a) ? '' : ' · en délai de sécurité'}
                  </span>
                )) : '—'}
              {priv?.payout_method?.details ? <span className="muted" style={{ display: 'block' }}>Ancienne saisie libre (non utilisée pour les retraits) : {priv.payout_method.details}</span> : null}
            </dd>
            <dt>Description</dt><dd>{b.description || '—'}</dd>
          </dl>
        </section>
        <section className="card">
          <h2>Propriétaire</h2>
          <dl className="kv">
            <dt>Nom</dt><dd>{owner?.full_name || '—'}</dd>
            <dt>Compte</dt><dd>{contact?.email || '—'}{contact?.phone ? ` · ${contact.phone}` : ''}</dd>
            <dt>Inscrit le</dt><dd>{date(owner?.created_at)}</dd>
            <dt>Vérifiée le</dt><dd>{date(b.verified_at)}</dd>
          </dl>
          {canVerify && (
            <form action={setStoreStatus} className="stack" style={{ marginTop: 16 }}>
              <input type="hidden" name="id" value={b.id} /><Back to={here} />
              <div className="row">
                <label>Décision
                  <select name="status" defaultValue={b.status === 'verified' ? 'verified' : 'verified'}>
                    <option value="verified">Vérifier et ouvrir la boutique</option>
                    <option value="rejected">Refuser (le vendeur peut corriger et renvoyer)</option>
                    <option value="suspended">Suspendre</option>
                    <option value="in_review">Remettre en examen</option>
                  </select>
                </label>
              </div>
              <label>Message au vendeur<textarea name="note" placeholder="Ex. : RCCM illisible, merci d’envoyer une copie nette." /></label>
              <button className="btn">Enregistrer la décision</button>
            </form>
          )}
        </section>
      </div>
      {canVerify && (
        <section className="card row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ marginBottom: 4 }}>Marque déposée</h2>
            <p className="muted" style={{ margin: 0 }}>{b.trademark_verified ? 'Affichée sur la fiche du fournisseur : « Marque déposée ».' : 'À cocher seulement après avoir vu le certificat d’enregistrement de la marque (OAPI, OMPI ou autorité nationale).'}</p>
          </div>
          <form action={setTrademark} className="inline">
            <input type="hidden" name="id" value={b.id} /><input type="hidden" name="value" value={String(!b.trademark_verified)} /><Back to={here} />
            <button className={`btn small${b.trademark_verified ? ' danger' : ''}`}>{b.trademark_verified ? 'Retirer la mention' : 'Confirmer la marque déposée'}</button>
          </form>
        </section>
      )}
      <section className="card">
        <h2>Documents KYC</h2>
        {!docs?.length ? <Empty>Le vendeur n’a encore envoyé aucun document.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Document</th><th>Envoyé le</th><th>Statut</th><th>Fichier</th>{canVerify && <th>Examen</th>}</tr></thead>
            <tbody>{docs.map((d) => (
              <tr key={d.id}>
                <td>{DOC_TYPES[d.doc_type] ?? d.doc_type}{d.note && <div className="muted">{d.note}</div>}</td>
                <td className="muted">{date(d.created_at)}</td>
                <td><Status value={d.status} /></td>
                <td>{links[d.id] ? <a href={links[d.id]} target="_blank" rel="noopener noreferrer">Ouvrir (10 min)</a> : '—'}</td>
                {canVerify && (
                  <td>
                    <form action={reviewKyc} className="inline">
                      <input type="hidden" name="id" value={d.id} /><Back to={here} />
                      <input name="note" placeholder="Remarque" />
                      <button className="btn small" name="status" value="approved">Approuver</button>
                      <button className="btn small danger" name="status" value="rejected">Refuser</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
