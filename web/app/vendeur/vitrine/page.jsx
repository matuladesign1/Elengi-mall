import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { SERVICES, CUSTOMIZATION, EMPLOYEES, MEDIA_KINDS, TIMEZONES } from '@/lib/format';
import { aiStatus } from '@/lib/ai';
import { publicUrl } from '@/lib/media';
import Uploader from '@/components/Uploader';
import { saveAssistant, saveShowcase, setContactAvatar, addStoreMedia, updateStoreMedia, deleteStoreMedia, saveFaq, deleteFaq } from '@/app/actions';

export const metadata = { title: 'Vitrine de la boutique' };
const here = '/vendeur/vitrine';

export default async function Showcase({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Vitrine de la boutique" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const [{ data: media }, { data: faqs }, { data: langs }, ai] = await Promise.all([
    s.supabase.from('store_media').select('*').eq('store_id', b.id).order('sort'),
    s.supabase.from('store_faqs').select('*').eq('store_id', b.id).order('sort').order('created_at'),
    s.supabase.from('languages').select('code, name').order('sort'),
    aiStatus(s.supabase),
  ]);
  const byKind = Object.fromEntries(Object.keys(MEDIA_KINDS).map((k) => [k, (media ?? []).filter((m) => m.kind === k)]));
  return (
    <>
      <PageHead title="Vitrine de la boutique" sub="Ce que les acheteurs voient sur votre page boutique et dans « À propos de ce fournisseur » de chaque fiche produit." />
      <Flash searchParams={searchParams} />

      <section className="card">
        <h2>Messagerie et assistant IA</h2>
        {ai?.assistant ? (
          <p className="muted">Quand vous n’avez pas écrit dans une conversation depuis 15 minutes, l’assistant répond à l’acheteur dans sa langue, à partir de vos fiches produit, de vos prix par quantité, de votre vitrine, de vos certifications vérifiées et de vos questions fréquentes. Il ne promet ni prix, ni stock, ni délai absents de vos fiches. Chaque réponse porte la mention « Assistant IA » et vous pouvez reprendre la conversation à tout moment.</p>
        ) : (
          <p className="note">{ai ? 'Le service d’IA n’est pas encore activé par l’équipe Elengi Mall : l’assistant ne répond pas tant qu’il reste inactif, même si la case est cochée.' : 'Impossible de vérifier le service d’IA pour le moment. Vos réglages restent enregistrés.'}</p>
        )}
        {b.status !== 'verified' && <p className="note">L’assistant ne répond que pour les boutiques vérifiées par Elengi Mall.</p>}
        <form action={saveAssistant} className="stack">
          <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
          <label className="check"><input type="checkbox" name="ai_assistant" defaultChecked={b.ai_assistant !== false} /> Laisser l’assistant IA répondre aux acheteurs quand je ne suis pas disponible</label>
          <div className="row">
            <label>Langue dans laquelle vous écrivez
              <select name="lang" defaultValue={b.lang ?? 'fr'}>{(langs ?? []).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
            </label>
            <label>Fuseau horaire de la boutique
              <select name="timezone" defaultValue={b.timezone ?? ''}>
                <option value="">Celui du pays de la boutique</option>
                {Object.entries(TIMEZONES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          </div>
          <p className="muted">Les acheteurs voient votre heure locale dans la discussion. Les messages qu’ils écrivent dans une autre langue peuvent être traduits dans la vôtre.</p>
          <div><button className="btn">Enregistrer</button></div>
        </form>
      </section>

      <section className="card">
        <h2>Profil de l’entreprise</h2>
        <form action={saveShowcase} className="stack">
          <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
          <div className="row">
            <label>Province<input name="province" defaultValue={b.province ?? ''} placeholder="Kinshasa, Haut-Katanga…" maxLength={80} /></label>
            <label>Année de création<input name="year_established" type="number" min="1900" max={new Date().getFullYear()} defaultValue={b.year_established ?? ''} /></label>
            <label>Employés
              <select name="employees_range" defaultValue={b.employees_range ?? ''}>
                <option value="">Non précisé</option>
                {EMPLOYEES.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
            <label>Surface de l’usine ou de l’entrepôt (m²)<input name="factory_area_m2" inputMode="numeric" defaultValue={b.factory_area_m2 ?? ''} /></label>
          </div>
          <label>Marchés principaux (séparés par des virgules)<input name="main_markets" defaultValue={(b.main_markets ?? []).join(', ')} placeholder="RD Congo, Angola, Zambie" /></label>
          <fieldset className="checks">
            <legend>Services proposés</legend>
            {Object.entries(SERVICES).map(([k, l]) => (
              <label key={k} className="check"><input type="checkbox" name="services" value={k} defaultChecked={(b.services ?? []).includes(k)} /> {l}</label>
            ))}
          </fieldset>
          <fieldset className="checks">
            <legend>Personnalisation des produits</legend>
            {Object.entries(CUSTOMIZATION).map(([k, l]) => (
              <label key={k} className="check"><input type="checkbox" name="customization" value={k} defaultChecked={(b.customization ?? []).includes(k)} /> {l}</label>
            ))}
          </fieldset>
          <div className="row">
            <label>Personne de contact affichée<input name="contact_name" defaultValue={b.contact_name ?? ''} maxLength={80} placeholder="Ex. : Mme Grace Mbuyi" /></label>
            <label>Fonction<input name="contact_title" defaultValue={b.contact_title ?? ''} maxLength={80} placeholder="Ex. : Responsable des ventes" /></label>
          </div>
          <p className="muted">Les numéros et e-mails ne sont jamais affichés : les acheteurs vous écrivent dans la messagerie Elengi Mall.</p>
          <div><button className="btn">Enregistrer la vitrine</button></div>
        </form>
        <div className="row" style={{ alignItems: 'center', marginTop: 16 }}>
          {b.contact_avatar_path ? <img src={publicUrl('store-assets', b.contact_avatar_path)} alt="Photo du contact" className="thumb" style={{ width: 64, height: 64, borderRadius: 32 }} />
            : <span className="muted">Pas encore de photo du contact.</span>}
          <Uploader bucket="store-assets" folder={b.id} action={setContactAvatar} fields={{ store_id: b.id }} back={here} accept="image/jpeg,image/png,image/webp" label="Photo du contact" />
        </div>
      </section>

      <section className="card">
        <h2>Photos de la vitrine</h2>
        <p className="muted">Bannières en haut de votre boutique, photos de l’entreprise, de l’usine et de vos clients (JPG, PNG ou WebP, 5 Mo maximum). Ajoutez une légende courte pour chaque photo.</p>
        <div style={{ margin: '10px 0 18px' }}>
          <Uploader bucket="store-assets" folder={b.id} action={addStoreMedia} fields={{ store_id: b.id }} back={here} accept="image/jpeg,image/png,image/webp"
            label="Ajouter une photo" choice={{ name: 'kind', label: 'Emplacement', options: MEDIA_KINDS }} />
        </div>
        {Object.entries(MEDIA_KINDS).map(([kind, label]) => (
          <div key={kind} style={{ marginBottom: 16 }}>
            <h3 className="h3">{label} <span className="muted">({byKind[kind].length})</span></h3>
            {!byKind[kind].length ? <p className="muted">Aucune photo.</p> : (
              <div className="media">
                {byKind[kind].map((m) => (
                  <figure key={m.id} style={{ width: kind === 'banner' ? 260 : 150 }}>
                    <img src={publicUrl('store-assets', m.path)} alt={m.caption || label} style={{ width: '100%', height: kind === 'banner' ? 130 : 120 }} />
                    <form action={updateStoreMedia} className="stack" style={{ gap: 6, marginTop: 6 }}>
                      <input type="hidden" name="id" value={m.id} /><input type="hidden" name="kind" value={m.kind} /><Back to={here} />
                      <input name="caption" defaultValue={m.caption ?? ''} placeholder="Légende" maxLength={140} aria-label="Légende" />
                      <button className="btn small ghost">Enregistrer</button>
                    </form>
                    <form action={deleteStoreMedia}><input type="hidden" name="id" value={m.id} /><Back to={here} /><button className="linkish">Retirer</button></form>
                  </figure>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Questions fréquentes</h2>
        <p className="muted">Affichées en bas de chaque fiche produit et sur votre profil d’entreprise : échantillons, marque privée, délais, livraison…</p>
        {(faqs ?? []).map((f, i) => (
          <form key={f.id} action={saveFaq} className="stack faq-edit">
            <input type="hidden" name="id" value={f.id} /><Back to={here} />
            <div className="row">
              <label style={{ flex: '0 0 90px' }}>Ordre<input name="sort" type="number" defaultValue={f.sort} /></label>
              <label>Question {i + 1}<input name="question" defaultValue={f.question} required maxLength={300} /></label>
            </div>
            <label>Réponse<textarea name="answer" defaultValue={f.answer} required maxLength={2000} /></label>
            <div className="row">
              <button className="btn small">Enregistrer</button>
              <button className="btn small danger" formAction={deleteFaq}>Supprimer</button>
            </div>
          </form>
        ))}
        <form action={saveFaq} className="stack" style={{ marginTop: 14 }}>
          <input type="hidden" name="store_id" value={b.id} /><input type="hidden" name="sort" value={(faqs?.length ?? 0) + 1} /><Back to={here} />
          <label>Nouvelle question<input name="question" required maxLength={300} placeholder="Ex. : Proposez-vous des échantillons ?" /></label>
          <label>Réponse<textarea name="answer" required maxLength={2000} placeholder="Ex. : Oui, de 1 à 5 unités, expédiées dès le paiement." /></label>
          <div><button className="btn ghost">Ajouter la question</button></div>
        </form>
      </section>
    </>
  );
}
