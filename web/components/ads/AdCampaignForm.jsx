'use client';
// Formulaire de campagne Elengi Ads : les champs suivent l'emplacement choisi (produit, boutique ou bannière) et le mode
// de facturation (clic, 1 000 affichages ou forfait). L'image d'une bannière est envoyée dans le dossier de la boutique,
// puis la base contrôle tout (tarif minimum, budget, dates, produit publié) avant d'enregistrer.
import { useMemo, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const BILL = { cpc: 'Au clic (CPC)', cpm: 'Pour 1 000 affichages (CPM)', daily: 'Forfait par jour', weekly: 'Forfait par semaine', monthly: 'Forfait par mois' };
const PERIOD = { daily: 1, weekly: 7, monthly: 30 };
const money = (v, c = 'USD') => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c, maximumFractionDigits: 4 }).format(Number(v) || 0);
const ext = (f) => ((f.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
const local = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 60 * 60 * 1000);  // heure de Kinshasa
  return d.toISOString().slice(0, 16);
};

export default function AdCampaignForm({ storeId, placements, products, categories, action, back, campaign = null, available = 0 }) {
  const [placementKey, setPlacementKey] = useState(campaign?.placement_key ?? placements[0]?.key ?? '');
  const pl = placements.find((p) => p.key === placementKey);
  const [billing, setBilling] = useState(campaign?.billing ?? pl?.billing?.[0] ?? '');
  const [starts, setStarts] = useState(local(campaign?.starts_at) || local(new Date().toISOString()));
  const [ends, setEnds] = useState(local(campaign?.ends_at) || local(new Date(Date.now() + 7 * 864e5).toISOString()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const flat = ['daily', 'weekly', 'monthly'].includes(billing);
  const bills = pl?.billing ?? [];
  const bill = bills.includes(billing) ? billing : bills[0];

  const flatTotal = useMemo(() => {
    if (!pl || !flat) return null;
    const rate = Number({ daily: pl.rate_daily, weekly: pl.rate_weekly, monthly: pl.rate_monthly }[bill]);
    const days = Math.ceil((new Date(`${ends}:00+01:00`) - new Date(`${starts}:00+01:00`)) / 864e5);
    if (!rate || !(days > 0)) return null;
    return { rate, periods: Math.ceil(days / PERIOD[bill]), total: rate * Math.ceil(days / PERIOD[bill]) };
  }, [pl, bill, flat, starts, ends]);

  async function onSubmit(e) {
    e.preventDefault();
    const submitter = e.nativeEvent.submitter;
    const fd = new FormData(e.currentTarget);
    setBusy(true); setError('');
    let imagePath = campaign?.image_path ?? '';
    const img = fd.get('image');
    if (pl?.format === 'banner' && img && img.size) {
      if (img.size > 5 * 1024 * 1024) { setError('L’image dépasse 5 Mo.'); setBusy(false); return; }
      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
      imagePath = `${storeId}/ads/${crypto.randomUUID()}.${ext(img)}`;
      const { error: e1 } = await supabase.storage.from('store-assets').upload(imagePath, img, { contentType: img.type, upsert: false });
      if (e1) { setError(e1.message); setBusy(false); return; }
    }
    const out = new FormData();
    ['name', 'placement', 'billing', 'starts_at', 'ends_at', 'bid', 'budget', 'daily_budget', 'product_id', 'category_id', 'keywords', 'title']
      .forEach((k) => out.append(k, String(fd.get(k) ?? '')));
    out.append('store_id', storeId);
    if (campaign?.id) out.append('id', campaign.id);
    if (imagePath) out.append('image_path', imagePath);
    out.append('submit', submitter?.value === 'submit' ? '1' : '0');
    out.append('_back', back);
    await action(out);
  }

  if (!placements.length) return <p className="g-note">Aucun emplacement publicitaire n’est ouvert pour l’instant.</p>;
  return (
    <form onSubmit={onSubmit} className="m-kv" style={{ display: 'grid', gap: 10 }}>
      <label>Nom de la campagne (pour vous)<br /><input name="name" maxLength={120} defaultValue={campaign?.name ?? ''} placeholder="Ex. : Promo groupes électrogènes" /></label>
      <label>Emplacement<br />
        <select name="placement" value={placementKey} onChange={(e) => { setPlacementKey(e.target.value); setBilling(placements.find((p) => p.key === e.target.value)?.billing?.[0] ?? ''); }}>
          {placements.map((p) => <option key={p.key} value={p.key}>{p.name?.fr}</option>)}
        </select>
        {pl?.description ? <><br /><small>{pl.description}</small></> : null}
      </label>
      <label>Facturation<br />
        <select name="billing" value={bill} onChange={(e) => setBilling(e.target.value)}>
          {bills.map((b) => <option key={b} value={b}>{BILL[b]}</option>)}
        </select>
      </label>
      {pl?.format === 'product' && (
        <label>Produit à promouvoir<br />
          <select name="product_id" defaultValue={campaign?.product_id ?? ''} required>
            <option value="">Choisir un produit publié</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
      )}
      {pl?.format === 'banner' && (
        <>
          <label>Titre de la bannière<br /><input name="title" maxLength={80} required defaultValue={campaign?.title ?? ''} /></label>
          <label>Lien vers un produit (facultatif, sinon votre boutique)<br />
            <select name="product_id" defaultValue={campaign?.product_id ?? ''}>
              <option value="">Ma boutique</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </label>
          <label>Image de la bannière (JPG, PNG ou WebP, 5 Mo au plus, format large conseillé){campaign?.image_path ? ' : laissez vide pour garder l’image actuelle' : ''}<br />
            <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required={!campaign?.image_path} /></label>
        </>
      )}
      {(pl?.needs_category || pl?.key === 'category') && (
        <label>Catégorie{pl?.needs_category ? '' : ' (facultatif : sinon celle du produit)'}<br />
          <select name="category_id" defaultValue={campaign?.category_id ?? ''} required={!!pl?.needs_category}>
            <option value="">{pl?.needs_category ? 'Choisir une catégorie' : 'Catégorie du produit'}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name?.fr ?? c.slug}</option>)}
          </select>
        </label>
      )}
      {pl?.needs_query && (
        <label>Mots-clés (séparés par des virgules ; vide = recherche dans le titre et la description du produit)<br />
          <textarea name="keywords" rows={2} defaultValue={(campaign?.keywords ?? []).join(', ')} placeholder="groupe électrogène, générateur" /></label>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <label>Début (heure de Kinshasa)<br /><input name="starts_at" type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} required /></label>
        <label>Fin<br /><input name="ends_at" type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} required /></label>
      </div>
      {flat ? (
        <p className="g-note">{flatTotal
          ? `Forfait : ${money(flatTotal.rate, pl.currency)} × ${flatTotal.periods} = ${money(flatTotal.total, pl.currency)}. Chaque jour de diffusion est facturé ; si vous arrêtez avant la fin, le reste revient à votre crédit.`
          : 'Choisissez les dates pour voir le prix du forfait.'}</p>
      ) : (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <label>{bill === 'cpc' ? 'Prix maximum par clic' : 'Prix pour 1 000 affichages'} ({pl?.currency})<br />
            <input name="bid" inputMode="decimal" required defaultValue={campaign?.bid ?? (bill === 'cpc' ? pl?.min_cpc : pl?.min_cpm) ?? ''} />
            <br /><small>Minimum {money(bill === 'cpc' ? pl?.min_cpc : pl?.min_cpm, pl?.currency)}. Plus il est haut, plus l’annonce est montrée.</small></label>
          <label>Budget total<br /><input name="budget" inputMode="decimal" required defaultValue={campaign?.budget ?? ''} /></label>
          <label>Budget par jour (facultatif)<br /><input name="daily_budget" inputMode="decimal" defaultValue={campaign?.daily_budget ?? ''} /></label>
        </div>
      )}
      <p className="g-note">Crédit disponible : {money(available, pl?.currency)}. Le budget est réservé à l’envoi ; l’annonce porte toujours la mention « Sponsorisé » et n’est diffusée qu’après validation par l’équipe Elengi Mall.</p>
      {error && <p className="w-warn" role="alert">{error}</p>}
      <div className="m-actions">
        <button className="m-btn primary" type="submit" value="submit" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer à la validation'}</button>
        <button className="m-btn" type="submit" value="draft" disabled={busy}>Enregistrer le brouillon</button>
      </div>
    </form>
  );
}
