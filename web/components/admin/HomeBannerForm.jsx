'use client';
// Annonce Elengi Mall de l'accueil : l'image est envoyée dans store-assets/home/…, puis la console enregistre l'annonce.
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const KINDS = { mode: 'Filtre de l’accueil', category: 'Catégorie (identifiant)', store: 'Boutique (identifiant)', product: 'Produit (identifiant)', live: 'Elengi Live (identifiant du live, vide = tous)', search: 'Recherche (mots)', url: 'Page web (https://…)' };
const MODES = { all: 'Tous', sale: 'PROMO', best_offers: 'Meilleures offres', best_sellers: 'Meilleures ventes', new: 'Nouveautés', popular: 'Populaires', live: 'En direct', verified: 'Fournisseurs vérifiés', fast_shipping: 'Livraison rapide', local: 'Près de moi' };
const local = (iso) => (iso ? new Date(new Date(iso).getTime() + 3600e3).toISOString().slice(0, 16) : '');
const pub = (p) => (p ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/store-assets/${p}` : '');

export default function HomeBannerForm({ banner = null, action, back, disabled }) {
  const [kind, setKind] = useState(banner?.link_kind ?? 'mode');
  const [title, setTitle] = useState(banner?.title ?? '');
  const [sub, setSub] = useState(banner?.subtitle ?? '');
  const [cta, setCta] = useState(banner?.cta_label ?? '');
  const [bg, setBg] = useState(banner?.bg_color ?? '#5B2BC2');
  const [img, setImg] = useState(pub(banner?.image_path));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true); setError('');
    let path = banner?.image_path ?? '';
    const f = fd.get('image');
    if (f && f.size) {
      if (f.size > 5 * 1024 * 1024) { setError('L’image dépasse 5 Mo.'); setBusy(false); return; }
      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
      path = `home/${crypto.randomUUID()}.${(f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)}`;
      const { error: up } = await supabase.storage.from('store-assets').upload(path, f, { contentType: f.type, upsert: false });
      if (up) { setError(up.message); setBusy(false); return; }
    }
    const out = new FormData();
    ['title', 'subtitle', 'cta_label', 'bg_color', 'link_kind', 'link_value', 'sort', 'starts_at', 'ends_at', 'is_active'].forEach((k) => { const v = fd.get(k); if (v != null) out.append(k, String(v)); });
    if (banner?.id) out.append('id', banner.id);
    if (path) out.append('image_path', path);
    out.append('_back', back);
    await action(out);
  }
  return (
    <form onSubmit={onSubmit} className="m-kv" style={{ display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0,1fr) 200px', alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <label>Titre<br /><input name="title" maxLength={80} required value={title} onChange={(e) => setTitle(e.target.value)} disabled={disabled} /></label>
        <label>Description (facultatif)<br /><input name="subtitle" maxLength={160} value={sub} onChange={(e) => setSub(e.target.value)} disabled={disabled} /></label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <label>Texte du bouton<br /><input name="cta_label" maxLength={24} value={cta} onChange={(e) => setCta(e.target.value)} placeholder="En savoir plus" disabled={disabled} /></label>
          <label>Couleur<br /><input name="bg_color" type="color" value={bg} onChange={(e) => setBg(e.target.value)} disabled={disabled} /></label>
          <label>Ordre<br /><input name="sort" type="number" defaultValue={banner?.sort ?? 0} style={{ width: 70 }} disabled={disabled} /></label>
        </div>
        <label>Image (JPG, PNG ou WebP, 5 Mo au plus){banner?.image_path ? ' : vide = garder l’image' : ''}<br />
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={(e) => { const x = e.target.files?.[0]; if (x) setImg(URL.createObjectURL(x)); }} /></label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <label>Ouvre<br /><select name="link_kind" value={kind} onChange={(e) => setKind(e.target.value)} disabled={disabled}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {kind === 'mode' ? (
            <label>Filtre<br /><select name="link_value" defaultValue={banner?.link_value ?? 'sale'} disabled={disabled}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          ) : (
            <label>Valeur<br /><input name="link_value" defaultValue={banner?.link_value ?? ''} required={kind !== 'live'} disabled={disabled} /></label>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <label>Début (heure de Kinshasa, facultatif)<br /><input name="starts_at" type="datetime-local" defaultValue={local(banner?.starts_at)} disabled={disabled} /></label>
          <label>Fin (facultatif)<br /><input name="ends_at" type="datetime-local" defaultValue={local(banner?.ends_at)} disabled={disabled} /></label>
          <label style={{ alignSelf: 'end' }}><input type="checkbox" name="is_active" defaultChecked={banner ? banner.is_active : true} disabled={disabled} /> Affichée</label>
        </div>
        {error && <p className="w-warn" role="alert">{error}</p>}
        {!disabled && <div className="m-actions"><button className="m-btn primary" type="submit" disabled={busy}>{busy ? 'Envoi…' : banner ? 'Enregistrer' : 'Ajouter l’annonce'}</button></div>}
      </div>
      <div style={{ width: 190, height: 308, borderRadius: 14, overflow: 'hidden', background: `linear-gradient(${bg}, #F4EEFF)`, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <span style={{ position: 'absolute', left: 8, top: 8, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.35)', padding: '1px 5px', borderRadius: 4 }}>Elengi Mall</span>
        <b style={{ color: '#fff', textAlign: 'center', padding: '26px 10px 0', fontSize: 15 }}>{title || 'Titre'}</b>
        {sub ? <span style={{ color: 'rgba(255,255,255,.92)', textAlign: 'center', fontSize: 11.5, padding: '4px 10px 0' }}>{sub}</span> : null}
        <div style={{ flex: 1, margin: '10px 10px 0', borderRadius: 12, overflow: 'hidden', background: 'rgba(255,255,255,.35)' }}>{img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}</div>
        <div style={{ textAlign: 'center', padding: 12 }}><span style={{ display: 'inline-block', background: bg, color: '#fff', fontWeight: 800, borderRadius: 999, padding: '8px 18px', fontSize: 13 }}>{cta || 'En savoir plus'}</span></div>
      </div>
    </form>
  );
}
