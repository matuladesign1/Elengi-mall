import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, tr, UNITS } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import Uploader from '@/components/Uploader';
import { updateProduct, addMedia, deleteMedia, addTier, deleteTier, setProductStatus } from '@/app/actions';

export default async function EditProduct({ params, searchParams }) {
  const s = await getSession();
  const { id } = await params;
  const here = `/vendeur/produits/${id}`;
  const { data: p } = await s.supabase.from('products').select('*, product_media(id, path, sort), price_tiers(id, min_qty, unit_price)').eq('id', id).maybeSingle();
  if (!p) notFound();
  const [{ data: cats }, { data: currencies }] = await Promise.all([
    s.supabase.from('categories').select('id, name').eq('is_active', true).order('sort'),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
  ]);
  const media = [...(p.product_media ?? [])].sort((a, b) => a.sort - b.sort);
  const tiers = [...(p.price_tiers ?? [])].sort((a, b) => a.min_qty - b.min_qty);
  const attrs = (p.attributes ?? []).map((a) => `${a.k}: ${a.v}`).join('\n');
  return (
    <>
      <PageHead title={p.title} sub={<a href="/vendeur/produits">← Tous les produits</a>}><Status value={p.status} /></PageHead>
      <Flash searchParams={searchParams} />
      {p.status_note && <p className="note">Message de l’équipe : {p.status_note}</p>}
      <div className="card row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="muted">{p.status === 'pending_review' ? 'En cours de vérification par l’équipe.' : p.status === 'published' ? 'Publié et visible des acheteurs.' : 'Ajoutez photos et prix, puis soumettez le produit.'}</span>
        <form action={setProductStatus} className="inline">
          <input type="hidden" name="id" value={p.id} /><Back to={here} />
          {['draft', 'rejected', 'archived'].includes(p.status) && <button className="btn" name="status" value="pending_review">Soumettre pour publication</button>}
          {p.status !== 'archived' && <button className="btn ghost" name="status" value="archived">Archiver</button>}
        </form>
      </div>
      <div className="grid2">
        <section className="card">
          <h2>Photos</h2>
          {!media.length ? <Empty>Ajoutez au moins une photo nette du produit.</Empty> : (
            <div className="media">{media.map((m) => (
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
        </section>
        <section className="card">
          <h2>Prix par quantité</h2>
          {!tiers.length ? <Empty>Aucun prix : ajoutez au moins un palier.</Empty> : (
            <table><thead><tr><th>À partir de</th><th className="num">Prix unitaire</th><th></th></tr></thead>
              <tbody>{tiers.map((t) => (
                <tr key={t.id}><td>{t.min_qty} {UNITS[p.unit]}</td><td className="num">{money(t.unit_price, p.currency)}</td>
                  <td><form action={deleteTier}><input type="hidden" name="id" value={t.id} /><Back to={here} /><button className="linkish">Retirer</button></form></td></tr>
              ))}</tbody></table>
          )}
          <form action={addTier} className="row" style={{ marginTop: 12 }}>
            <input type="hidden" name="product_id" value={p.id} /><Back to={here} />
            <label>Quantité minimale<input name="min_qty" type="number" min="1" required /></label>
            <label>Prix unitaire ({p.currency})<input name="unit_price" inputMode="decimal" required /></label>
            <button className="btn ghost">Ajouter</button>
          </form>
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
            <label>Référence (SKU)<input name="sku" defaultValue={p.sku ?? ''} /></label>
          </div>
          <label>Description<textarea name="description" defaultValue={p.description ?? ''} rows={5} /></label>
          <label>Caractéristiques (une par ligne, « nom : valeur »)<textarea name="attributes" defaultValue={attrs} rows={4} placeholder={'Classe de résistance : 42.5 R\nConditionnement : sac de 50 kg'} /></label>
          <div className="row">
            <label>Conditions de livraison<input name="shipping_terms" defaultValue={p.shipping_terms ?? ''} /></label>
            <label>Politique de retour<input name="return_policy" defaultValue={p.return_policy ?? ''} /></label>
          </div>
          {p.status === 'published' && <p className="muted">Modifier le titre, la description, la catégorie ou les caractéristiques renvoie le produit en vérification.</p>}
          <div><button className="btn">Enregistrer la fiche</button></div>
        </form>
      </section>
    </>
  );
}
