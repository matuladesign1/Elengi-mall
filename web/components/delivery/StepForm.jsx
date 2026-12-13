'use client';
// Étape d'une course Elengi. Pour « livré », la photo de remise est envoyée d'abord dans delivery-proofs/{commande}/,
// puis la base vérifie qu'elle existe avant d'enregistrer l'étape et de payer la course.
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const ext = (f) => ((f.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);

export default function StepForm({ action, back, shipmentId, orderId, status, label, photo = 'none', tone = '' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true); setError('');
    let proof = '';
    const img = fd.get('photo');
    if (img && img.size) {
      if (img.size > 10 * 1024 * 1024) { setError('La photo dépasse 10 Mo.'); setBusy(false); return; }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(img.type)) { setError('Photo au format JPEG, PNG ou WebP.'); setBusy(false); return; }
      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
      proof = `${orderId}/${status}-${crypto.randomUUID()}.${ext(img)}`;
      const { error: e1 } = await supabase.storage.from('delivery-proofs').upload(proof, img, { contentType: img.type, upsert: false });
      if (e1) { setError(e1.message); setBusy(false); return; }
    } else if (photo === 'required') {
      setError('Prenez une photo du colis remis.'); setBusy(false); return;
    }
    const out = new FormData();
    out.append('_back', back); out.append('shipment_id', shipmentId); out.append('status', status);
    out.append('note', String(fd.get('note') ?? '')); out.append('location', String(fd.get('location') ?? ''));
    if (proof) out.append('proof_path', proof);
    await action(out);
  }
  return (
    <form onSubmit={onSubmit} className="m-kv" style={{ display: 'grid', gap: 6, marginTop: 6 }}>
      {photo !== 'none' ? (
        <label>{photo === 'required' ? 'Photo de la remise (obligatoire)' : 'Photo (facultative)'}<br />
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" capture="environment" required={photo === 'required'} /></label>
      ) : null}
      <input name="location" placeholder="Lieu (facultatif)" maxLength={120} />
      <input name="note" placeholder="Note (facultative)" maxLength={300} />
      {error ? <p className="w-warn">{error}</p> : null}
      <button className={`m-btn ${tone}`} type="submit" disabled={busy}>{busy ? 'Envoi…' : label}</button>
    </form>
  );
}
