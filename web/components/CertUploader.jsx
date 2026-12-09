'use client';
// Envoi d'une certification : justificatif privé (lu par l'équipe seulement) et aperçu public facultatif,
// puis enregistrement « en attente » ; elle s'affiche comme vérifiée après examen par l'équipe Elengi Mall.
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const ext = (f) => ((f.name || '').split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);

export default function CertUploader({ storeId, products = [], action, back, productId = '' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const doc = fd.get('document'), img = fd.get('image');
    if (!String(fd.get('name') || '').trim()) { setError('Indiquez le nom de la certification.'); return; }
    if (!doc || !doc.size) { setError('Joignez le justificatif (PDF, JPG ou PNG, 10 Mo maximum).'); return; }
    setBusy(true); setError('');
    const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const docPath = `${storeId}/certs/${crypto.randomUUID()}.${ext(doc)}`;
    const { error: e1 } = await supabase.storage.from('kyc-documents').upload(docPath, doc, { contentType: doc.type, upsert: false });
    if (e1) { setError(e1.message); setBusy(false); return; }
    let imgPath = '';
    if (img && img.size) {
      imgPath = `${storeId}/certs/${crypto.randomUUID()}.${ext(img)}`;
      const { error: e2 } = await supabase.storage.from('store-assets').upload(imgPath, img, { contentType: img.type, upsert: false });
      if (e2) { setError(e2.message); setBusy(false); return; }
    }
    const out = new FormData();
    ['name', 'issuer', 'number', 'valid_until', 'product_id'].forEach((k) => out.append(k, String(fd.get(k) ?? '')));
    out.append('store_id', storeId);
    out.append('document_path', docPath);
    if (imgPath) out.append('image_path', imgPath);
    out.append('_back', back);
    await action(out);
  }

  return (
    <form onSubmit={onSubmit} className="stack">
      <div className="row">
        <label>Nom de la certification<input name="name" required maxLength={120} placeholder="Ex. : ISO 9001, RoHS, GMP, Halal, OCC…" /></label>
        <label>Délivrée par<input name="issuer" maxLength={160} placeholder="Organisme certificateur" /></label>
      </div>
      <div className="row">
        <label>Numéro<input name="number" maxLength={120} /></label>
        <label>Valable jusqu’au<input name="valid_until" type="date" /></label>
        <label>Concerne
          <select name="product_id" defaultValue={productId}>
            <option value="">Toute l’entreprise</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        <label>Justificatif (vu par l’équipe seulement)<input name="document" type="file" accept="application/pdf,image/jpeg,image/png" required /></label>
        <label>Image affichée aux acheteurs (facultatif)<input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      </div>
      {error && <p className="field-err" role="alert">{error}</p>}
      <div><button className="btn" disabled={busy}>{busy ? 'Envoi en cours…' : 'Envoyer pour vérification'}</button></div>
    </form>
  );
}
