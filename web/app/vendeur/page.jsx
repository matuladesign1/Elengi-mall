import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { date, DOC_TYPES, SELLER_TYPES } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import Uploader from '@/components/Uploader';
import { createStore, updateStore, savePrivate, setStoreLogo, registerKyc, submitStore } from '@/app/actions';

export const metadata = { title: 'Ma boutique' };
const NEXT = {
  draft: 'Complétez vos informations légales et ajoutez vos documents, puis envoyez votre demande de vérification.',
  pending: 'Votre demande est en cours d’examen par l’équipe Elengi Mall. Vous pouvez déjà préparer vos produits.',
  in_review: 'Le nom de votre entreprise a changé : l’équipe le revérifie. Vos produits restent invisibles en attendant.',
  verified: 'Votre boutique est vérifiée : vos produits validés sont visibles dans l’application.',
  rejected: 'Votre demande a été refusée. Corrigez les points indiqués par l’équipe, puis renvoyez-la.',
  suspended: 'Votre boutique est suspendue. Contactez l’équipe Elengi Mall.',
};

function TypeSelect({ value }) {
  return (
    <label>Type d’activité
      <select name="seller_type" defaultValue={value ?? 'wholesaler'}>
        {Object.entries(SELLER_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );
}

export default async function MyStore({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) {
    return (
      <>
        <PageHead title="Ouvrir votre boutique" sub="Vendez aux particuliers et aux entreprises de RD Congo, avec devis, messagerie traduite et paiement sécurisé." />
        <Flash searchParams={searchParams} />
        <section className="card" style={{ maxWidth: 720 }}>
          <form action={createStore} className="stack">
            <Back to="/vendeur" />
            <label>Nom de l’entreprise<input name="name" required minLength={2} maxLength={120} /></label>
            <div className="row"><TypeSelect /><label>Ville<input name="city" required placeholder="Kinshasa, Lubumbashi…" /></label></div>
            <label>Présentation<textarea name="description" placeholder="Ce que vous vendez, vos capacités, vos délais habituels." /></label>
            <div><button className="btn">Créer ma boutique</button></div>
          </form>
        </section>
      </>
    );
  }
  const here = '/vendeur';
  const [{ data: priv }, { data: docs }] = await Promise.all([
    s.supabase.from('store_private').select('*').eq('store_id', b.id).maybeSingle(),
    s.supabase.from('kyc_documents').select('*').eq('store_id', b.id).order('created_at'),
  ]);
  const owner = b.owner_id === s.user.id;
  return (
    <>
      <PageHead title={b.name} sub={NEXT[b.status]}><Status value={b.status} /></PageHead>
      <Flash searchParams={searchParams} />
      {b.status_note && <p className="note">Message de l’équipe Elengi Mall : {b.status_note}</p>}
      {owner && ['draft', 'rejected'].includes(b.status) && (
        <form action={submitStore} className="card row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <input type="hidden" name="id" value={b.id} /><Back to={here} />
          <span>Quand vos informations et documents sont complets, envoyez-les pour vérification.</span>
          <button className="btn">Envoyer ma demande de vérification</button>
        </form>
      )}
      <div className="grid2">
        <section className="card">
          <h2>Profil public</h2>
          <div className="row" style={{ alignItems: 'center', marginBottom: 12 }}>
            {b.logo_path ? <img src={publicUrl('store-assets', b.logo_path)} alt="Logo" className="thumb" style={{ width: 64, height: 64 }} /> : <span className="muted">Pas encore de logo.</span>}
            <Uploader bucket="store-assets" folder={b.id} action={setStoreLogo} fields={{ store_id: b.id }} back={here} label="Changer le logo" />
          </div>
          <form action={updateStore} className="stack">
            <input type="hidden" name="id" value={b.id} /><Back to={here} />
            <label>Nom de l’entreprise<input name="name" defaultValue={b.name} required /></label>
            <div className="row"><TypeSelect value={b.seller_type} /><label>Ville<input name="city" defaultValue={b.city} required /></label></div>
            <label>Présentation<textarea name="description" defaultValue={b.description ?? ''} /></label>
            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="calls_enabled" defaultChecked={b.calls_enabled} style={{ width: 'auto' }} /> Accepter les appels vocaux et vidéo des acheteurs</label>
            {b.status === 'verified' && <p className="muted">Modifier le nom de l’entreprise déclenche une nouvelle vérification.</p>}
            <div><button className="btn">Enregistrer</button></div>
          </form>
        </section>
        <section className="card">
          <h2>Informations légales et reversements</h2>
          <p className="muted">Visibles uniquement par vous et l’équipe Elengi Mall.</p>
          <form action={savePrivate} className="stack">
            <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
            <label>Raison sociale<input name="legal_name" defaultValue={priv?.legal_name ?? ''} /></label>
            <div className="row">
              <label>RCCM<input name="rccm" defaultValue={priv?.rccm ?? ''} /></label>
              <label>Id. nationale<input name="id_nat" defaultValue={priv?.id_nat ?? ''} /></label>
              <label>N° impôt<input name="tax_id" defaultValue={priv?.tax_id ?? ''} /></label>
            </div>
            <div className="row">
              <label>Téléphone<input name="phone" type="tel" defaultValue={priv?.phone ?? ''} /></label>
              <label>E-mail<input name="email" type="email" defaultValue={priv?.email ?? ''} /></label>
            </div>
            <label>Adresse<input name="address" defaultValue={priv?.address ?? ''} /></label>
            <label>Adresse de retour des colis<input name="return_address" defaultValue={priv?.return_address ?? ''} /></label>
            <label>Compte de reversement<input name="payout" defaultValue={priv?.payout_method?.details ?? ''} placeholder="Banque et n° de compte, ou numéro Mobile Money au nom de l’entreprise" /></label>
            <div><button className="btn" disabled={!owner}>Enregistrer</button></div>
          </form>
        </section>
      </div>
      <section className="card">
        <h2>Documents de vérification</h2>
        <p className="muted">RCCM, identification nationale, pièce d’identité du gérant… Formats acceptés : PDF, JPG, PNG (10 Mo maximum).</p>
        {owner && (
          <div style={{ margin: '10px 0 16px' }}>
            <Uploader bucket="kyc-documents" folder={b.id} action={registerKyc} fields={{ store_id: b.id }} back={here}
              accept="application/pdf,image/jpeg,image/png" label="Ajouter un document" choice={{ name: 'doc_type', label: 'Type de document', options: DOC_TYPES }} />
          </div>
        )}
        {!docs?.length ? <Empty>Aucun document envoyé.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Document</th><th>Envoyé le</th><th>Statut</th><th>Remarque</th></tr></thead>
            <tbody>{docs.map((d) => <tr key={d.id}><td>{DOC_TYPES[d.doc_type]}</td><td className="muted">{date(d.created_at)}</td><td><Status value={d.status} /></td><td className="muted">{d.note || '—'}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
