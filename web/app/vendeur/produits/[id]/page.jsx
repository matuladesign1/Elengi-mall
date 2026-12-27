import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import Icon from '@/components/console/Icon';
import ConfirmButton from '@/components/products/ConfirmButton';
import { money, tr, UNITS } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import Uploader from '@/components/Uploader';
import {
  updateProduct, addMedia, deleteMedia, addTier, deleteTier, setProductStatus, saveProductExtras, addVariant, deleteVariant, bulkProducts,
} from '@/app/actions';
import { promoStart, promoStop } from '@/app/live-actions';

export default async function EditProduct({ params, searchParams }) {
  const s = await getSession();
  const { id } = await params;
  const here = `/vendeur/produits/${id}`;
  const { data: p } = await s.supabase.from('products')
    .select('*, product_media(id, path, sort, kind), price_tiers(id, min_qty, unit_price, seller_unit_price), product_variants(id, name, price, stock, sku, created_at)')
    .eq('id', id).maybeSingle();
  if (!p) notFound();
  const [{ data: cats }, { data: currencies }, { data: certs }, { data: boost }] = await Promise.all([
    s.supabase.from('categories').select('id, name').eq('is_active', true).order('sort'),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
    s.supabase.from('certifications').select('id, name, status').eq('product_id', id),
    s.supabase.from('ad_campaigns').select('id').eq('product_id', id).eq('is_boost', true).in('status', ['active', 'paused', 'pending']).limit(1).maybeSingle(),
  ]);
  const { data: promo } = await s.supabase.from('product_promotions').select('id, pct, ends_at, created_at').eq('product_id', id).eq('status', 'active').maybeSingle();
  const media = [...(p.product_media ?? [])].sort((a, b) => a.sort - b.sort);
  const images = media.filter((m) => m.kind !== 'video'), videos = media.filter((m) => m.kind === 'video');
  const tiers = [...(p.price_tiers ?? [])].sort((a, b) => a.min_qty - b.min_qty);
  const variants = [...(p.product_variants ?? [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const attrs = (p.attributes ?? []).map((a) => `${a.k}: ${a.v}`).join('\n');
  const leads = [...(Array.isArray(p.lead_times) ? p.lead_times : []), { min_qty: '', days: '' }, { min_qty: '', days: '' }].slice(0, 5);
  return (
    <>
      <PageHead title={p.title} sub={<><a href="/vendeur/produits">← Tous les produits</a> · SKU <code>{p.sku}</code></>}><Status value={p.status} />
        {p.status === 'published' ? <a className="m-btn primary" href={boost ? `/vendeur/publicite/${boost.id}` : `/vendeur/publicite/booster?produit=${p.id}`}><Icon name={boost ? 'chart' : 'trend'} size={16} />{boost ? 'Résultats du boost' : 'Booster ce produit'}</a> : null}</PageHead>
      <Flash searchParams={searchParams} />
      {p.status_note && <p className="note">Message de l’équipe : {p.status_note}</p>}
      <div className="card row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="muted">{p.status === 'pending_review' ? 'En cours de vérification par l’équipe.' : p.status === 'published' ? `Publié et visible des acheteurs · ${p.view_count} vue(s) · ${p.sold_count} vendu(s).` : 'Ajoutez photos et prix, puis soumettez le produit.'}</span>
        <form action={setProductStatus} className="inline">
          <input type="hidden" name="id" value={p.id} /><Back to={here} />
          {['draft', 'rejected', 'archived'].includes(p.status) && <button className="btn" name="status" value="pending_review">Soumettre pour publication</button>}
          {p.status !== 'archived' && <button className="btn ghost" name="status" value="archived">Archiver</button>}
        </form>
        <form action={bulkProducts} className="inline"><input type="hidden" name="ids" value={p.id} /><input type="hidden" name="action" value="delete" /><input type="hidden" name="_go" value="/vendeur/produits" /><Back to={here} />
          <ConfirmButton className="m-btn danger" icon="trash" text="Supprimer ce produit ? Il disparaît tout de suite de votre boutique, des paniers et de la publicité. Vous pourrez le restaurer pendant 30 jours.">Supprimer</ConfirmButton></form>
      </div>
      {p.status === 'published' ? (
        <section className="card">
          <h2>Promotion</h2>
          {promo ? (
            <form action={promoStop} className="inline"><input type="hidden" name="product_id" value={p.id} /><Back to={here} />
              <span>Remise de {Number(promo.pct)} % en cours jusqu’au {new Date(promo.ends_at).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' })}. Les acheteurs voient l’ancien prix barré.</span>
              <button className="btn ghost">Arrêter la promotion</button></form>
          ) : (
            <form action={promoStart} className="inline"><input type="hidden" name="product_id" value={p.id} /><Back to={here} />
              <label>Remise (%) <input name="pct" type="number" min="1" max="90" step="1" required style={{ width: 80 }} /></label>
              <label>Durée <select name="days" defaultValue="7">{[1, 3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d} jour{d > 1 ? 's' : ''}</option>)}</select></label>
              <button className="btn">Lancer la promotion</button>
              <span className="muted">Tous les prix (paliers et variantes) baissent du pourcentage choisi, puis reviennent automatiquement à la fin.</span></form>
          )}
        </section>
      ) : null}
      <div className="grid2">
        <section className="card">
          <h2>Photos et vidéo</h2>
          {!images.length ? <Empty>Ajoutez au moins une photo nette du produit.</Empty> : (
            <div className="media">{images.map((m) => (
              <figure key={m.id}>
                <img src={publicUrl('product-media', m.path)} alt="" />
                <form action={deleteMedia}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="path" value={m.path} /><Back to={here} />
                  <button className="linkish">Supprimer</button></form>
              </figure>
            ))}</div>
          )}
          <div style={{ marginTop: 12 }}>
            <Uploader bucket="product-media" folder={`${p.store_id}/${p.id}`} action={addMedia} fields={{ product_id: p.id }} back={here} accept="image/jpeg,image/png,image/webp" label="Ajouter une photo" />
          </div>
          <h3 className="h3" style={{ marginTop: 18 }}>Vidéo de présentation</h3>
          {videos.map((m) => (
            <figure key={m.id} style={{ margin: '0 0 8px' }}>
              <video src={publicUrl('product-media', m.path)} controls preload="metadata" style={{ width: '100%', maxWidth: 360, borderRadius: 10, background: '#000' }} />
              <form action={deleteMedia}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="path" value={m.path} /><Back to={here} />
                <button className="linkish">Supprimer la vidéo</button></form>
            </figure>
          ))}
          {!videos.length && (
            <>
              <p className="muted">Une courte vidéo (30 à 60 secondes, MP4 ou MOV, 50 Mo maximum) s’affiche dans l’onglet « Vidéo » de la fiche produit.</p>
              <Uploader bucket="product-media" folder={`${p.store_id}/${p.id}`} action={addMedia} fields={{ product_id: p.id, kind: 'video' }} back={here} accept="video/mp4,video/quicktime,video/webm" label="Ajouter une vidéo" />
            </>
          )}
        </section>
        <section className="card">
          <h2>Prix par quantité</h2>
          {!tiers.length ? <Empty>Aucun prix : ajoutez au moins un palier.</Empty> : (
            <table><thead><tr><th>À partir de</th><th className="num">Vous recevez</th><th className="num">Prix client</th><th></th></tr></thead>
              <tbody>{tiers.map((t) => (
                <tr key={t.id}><td>{t.min_qty} {UNITS[p.unit]}</td><td className="num">{money(t.seller_unit_price ?? t.unit_price, p.currency)}</td>
                  <td className="num">{money(t.unit_price, p.currency)}</td>
                  <td><form action={deleteTier}><input type="hidden" name="id" value={t.id} /><Back to={here} /><button className="linkish">Retirer</button></form></td></tr>
              ))}</tbody></table>
          )}
          <p className="muted">Saisissez le prix que vous voulez recevoir. Le prix client ajoute la commission d’Elengi Mall (5 % en formule Free, 3 % en Premium et Business) ; à la vente, vous recevez exactement votre prix.</p>
          <form action={addTier} className="row" style={{ marginTop: 12 }}>
            <input type="hidden" name="product_id" value={p.id} /><Back to={here} />
            <label>Quantité minimale<input name="min_qty" type="number" min="1" required /></label>
            <label>Votre prix unitaire ({p.currency})<input name="unit_price" inputMode="decimal" required /></label>
            <button className="btn ghost">Ajouter</button>
          </form>
          <h3 className="h3" style={{ marginTop: 18 }}>Options (couleur, taille, conditionnement…)</h3>
          {!variants.length ? <p className="muted">Aucune option : l’acheteur commande le produit tel quel.</p> : (
            <table><thead><tr><th>Option</th><th className="num">Stock</th><th></th></tr></thead>
              <tbody>{variants.map((v) => (
                <tr key={v.id}><td>{v.name}{v.sku && <div className="muted">{v.sku}</div>}</td><td className="num">{v.stock}</td>
                  <td><form action={deleteVariant}><input type="hidden" name="id" value={v.id} /><Back to={here} /><button className="linkish">Retirer</button></form></td></tr>
              ))}</tbody></table>
          )}
          <form action={addVariant} className="row" style={{ marginTop: 12 }}>
            <input type="hidden" name="product_id" value={p.id} /><Back to={here} />
            <label>Nom de l’option<input name="name" required maxLength={80} placeholder="Ex. : Saveur chocolat, 500 g" /></label>
            <label>Stock<input name="stock" type="number" min="0" defaultValue="0" /></label>
            <button className="btn ghost">Ajouter</button>
          </form>
          <p className="muted">Le prix suit toujours les paliers ci-dessus ; l’option choisie apparaît sur la commande.</p>
        </section>
      </div>
      <section className="card">
        <h2>Fiche produit</h2>
        <form action={updateProduct} className="stack">
          <input type="hidden" name="id" value={p.id} /><Back to={here} />
          <label>Titre<input name="title" defaultValue={p.title} required minLength={3} maxLength={200} /></label>
          <div className="row">
            <label>Catégorie<select name="category_id" defaultValue={p.category_id ?? ''}>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select></label>
            <label>Unité<select name="unit" defaultValue={p.unit}>{Object.entries(UNITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Devise<select name="currency" defaultValue={p.currency}>{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
          </div>
          <div className="row">
            <label>Commande minimale<input name="moq" type="number" min="1" defaultValue={p.moq} /></label>
            <label>Stock disponible<input name="stock" type="number" min="0" defaultValue={p.stock} /></label>
            <label>Délai min. (jours)<input name="lead_min_days" type="number" min="0" defaultValue={p.lead_min_days ?? ''} /></label>
            <label>Délai max. (jours)<input name="lead_max_days" type="number" min="0" defaultValue={p.lead_max_days ?? ''} /></label>
            <label>Poids (kg)<input name="weight_kg" inputMode="decimal" defaultValue={p.weight_kg ?? ''} /></label>
            <label>Votre référence (facultatif)<input name="seller_ref" defaultValue={p.seller_ref ?? ''} maxLength={80} placeholder="Code de votre magasin" /></label>
          </div>
          <p className="muted">SKU Elengi Mall : <code>{p.sku}</code>. Il est donné automatiquement et suit le produit sur chaque commande.</p>
          <label>Description (une ligne par point ; commencez par « - » pour une puce, « Nom : texte » pour un point en gras)
            <textarea name="description" defaultValue={p.description ?? ''} rows={6} placeholder={'- Sac de 50 kg : résistance 42,5 R\n- Livraison : Kinshasa et Lubumbashi'} />
          </label>
          <label>Caractéristiques (une par ligne, « nom : valeur »)<textarea name="attributes" defaultValue={attrs} rows={4} placeholder={'Classe de résistance : 42.5 R\nConditionnement : sac de 50 kg'} /></label>
          <div className="row">
            <label>Conditions de livraison<input name="shipping_terms" defaultValue={p.shipping_terms ?? ''} /></label>
            <label>Politique de retour<input name="return_policy" defaultValue={p.return_policy ?? ''} /></label>
          </div>
          {p.status === 'published' && <p className="muted">Modifier le titre, la description, la catégorie ou les caractéristiques renvoie le produit en vérification.</p>}
          <div><button className="btn">Enregistrer la fiche</button></div>
        </form>
      </section>
      <section className="card">
        <h2>Présentation sur la fiche produit</h2>
        <form action={saveProductExtras} className="stack">
          <input type="hidden" name="id" value={p.id} /><Back to={here} />
          <fieldset className="checks">
            <legend>Temps de traitement selon la quantité (laissez « jours » vide pour « À négocier »)</legend>
            {leads.map((l, i) => (
              <div key={i} className="row" style={{ maxWidth: 520 }}>
                <label>À partir de ({UNITS[p.unit]})<input name="lead_qty" type="number" min="1" defaultValue={l.min_qty ?? ''} /></label>
                <label>Jours<input name="lead_days" type="number" min="0" max="365" defaultValue={l.days ?? ''} /></label>
              </div>
            ))}
          </fieldset>
          <label>Avertissement affiché aux acheteurs (facultatif)<textarea name="disclaimer" defaultValue={p.disclaimer ?? ''} maxLength={2000} placeholder="Ex. : Complément alimentaire : ne remplace pas une alimentation variée. Tenir hors de portée des enfants." /></label>
          <label>Personnalisation de ce produit (facultatif)<textarea name="customization_note" defaultValue={p.customization_note ?? ''} maxLength={1000} placeholder="Ex. : Logo imprimé à partir de 500 pièces, emballage à votre marque à partir de 1 000." /></label>
          <label className="check"><input type="checkbox" name="featured" defaultChecked={p.featured} /> Mettre en avant dans « Choix marchand » sur ma boutique</label>
          <div><button className="btn ghost">Enregistrer la présentation</button></div>
        </form>
        <p className="muted" style={{ marginTop: 12 }}>
          Certifications de ce produit : {(certs ?? []).length ? certs.map((c) => `${c.name} (${c.status === 'verified' ? 'vérifiée' : c.status === 'pending' ? 'en attente' : 'refusée'})`).join(', ') : 'aucune'} ·{' '}
          <a href={`/vendeur/certifications?produit=${p.id}`}>Ajouter une certification</a>
        </p>
      </section>
    </>
  );
}
