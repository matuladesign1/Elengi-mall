'use client';
// Préparation d'un live (Elengi Live Studio, espace vendeur) : titre, description, couverture, catégorie, produits,
// visibilité, programmation, sponsorisation et modération. Tout est enregistré par la base (live_save).
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const db = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const pub = (path) => (path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/live-media/${path}` : null);
const localInput = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

export default function LivePrepare({ store, products, categories, stream }) {
  const [f, setF] = useState(() => ({
    title: stream?.title ?? '', description: stream?.description ?? '', cover: stream?.cover_path ?? null, category: stream?.category_id ?? '',
    visibility: stream?.visibility ?? 'public', when: stream?.scheduled_at ? 'later' : 'now', at: localInput(stream?.scheduled_at),
    picked: (stream?.products ?? []).map((p) => p.id), slow: String(stream?.moderation?.slow_s ?? 0), followersOnly: Boolean(stream?.moderation?.followers_only),
    banned: (stream?.moderation?.banned_words ?? []).join(', '), source: stream?.source ?? 'browser', sponsored: Boolean(stream?.sponsored_request),
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (id) => set('picked', f.picked.includes(id) ? f.picked.filter((x) => x !== id) : [...f.picked, id]);

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true); setErr('');
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    const path = `${store.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await db().storage.from('live-media').upload(path, file, { contentType: file.type });
    if (error) setErr(error.message); else set('cover', path);
    setBusy(false);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const scheduled = f.when === 'later' && f.at ? new Date(f.at).toISOString() : null;
    if (f.when === 'later' && !scheduled) { setErr('Choisissez la date et l’heure du live.'); setBusy(false); return; }
    const { data, error } = await db().rpc('live_save', {
      p_store: store.id, p_title: f.title, p_description: f.description, p_cover: f.cover, p_category: f.category || null, p_visibility: f.visibility,
      p_scheduled_at: scheduled, p_products: f.picked,
      p_moderation: { slow_s: Number(f.slow) || 0, followers_only: f.followersOnly, banned_words: f.banned.split(',').map((w) => w.trim()).filter(Boolean) },
      p_source: f.source, p_sponsored: f.sponsored, p_id: stream?.id ?? null,
    });
    if (error) { setErr(error.message); setBusy(false); return; }
    const id = data?.id ?? stream?.id;
    window.location.href = f.sponsored && !stream?.sponsored_request ? `/vendeur/live/${id}?boost=1` : `/vendeur/live/${id}`;
  }

  const shown = products.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <form onSubmit={save} className="lv-form">
      {err ? <p className="w-warn" role="alert">{err}</p> : null}
      <section className="g-card">
        <div className="g-card-head"><div><h2>Le live</h2><span className="g-sub">Ce que les clients voient dans Elengi Live</span></div></div>
        <label className="lv-field">Titre du live
          <input required minLength={3} maxLength={120} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex. Grande vente de groupes électrogènes" />
        </label>
        <label className="lv-field">Description
          <textarea maxLength={2000} rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Ce que vous allez présenter, les prix du jour, les conditions…" />
        </label>
        <div className="lv-two">
          <label className="lv-field">Catégorie
            <select value={f.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">Choisir…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="lv-field">Visibilité
            <select value={f.visibility} onChange={(e) => set('visibility', e.target.value)}>
              <option value="public">Tout le monde</option>
              <option value="followers">Seulement les abonnés de la boutique</option>
            </select>
          </label>
        </div>
        <div className="lv-cover">
          {f.cover ? <img src={pub(f.cover)} alt="Couverture" /> : <div className="lv-cover-empty">Pas de couverture</div>}
          <label className="m-btn">{f.cover ? 'Changer la couverture' : 'Ajouter une image de couverture'}
            <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} disabled={busy} />
          </label>
        </div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Produits à présenter</h2><span className="g-sub">{f.picked.length} choisi(s) · modifiable pendant le live</span></div></div>
        <input className="lv-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un produit…" />
        {products.length ? (
          <ul className="lv-picks">
            {shown.map((p) => (
              <li key={p.id}>
                <label>
                  <input type="checkbox" checked={f.picked.includes(p.id)} onChange={() => toggle(p.id)} />
                  {p.image ? <img src={p.image} alt="" /> : <span className="lv-noimg" />}
                  <span><b>{p.title}</b><small>{p.price}</small></span>
                  {f.picked.includes(p.id) ? <em>n° {f.picked.indexOf(p.id) + 1}</em> : null}
                </label>
              </li>
            ))}
          </ul>
        ) : <p className="g-note">Aucun produit en ligne : publiez d’abord des produits pour pouvoir les vendre pendant le live.</p>}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Quand et comment</h2></div></div>
        <div className="lv-two">
          <label className="lv-field">Moment
            <select value={f.when} onChange={(e) => set('when', e.target.value)}>
              <option value="now">Maintenant (je lance quand je suis prêt)</option>
              <option value="later">Programmer pour plus tard</option>
            </select>
          </label>
          {f.when === 'later' ? (
            <label className="lv-field">Date et heure
              <input type="datetime-local" value={f.at} onChange={(e) => set('at', e.target.value)} />
            </label>
          ) : null}
        </div>
        <fieldset className="lv-sources">
          <legend>Source vidéo</legend>
          {[
            ['browser', 'Ce navigateur', 'Téléphone, tablette ou ordinateur : caméra intégrée, webcam USB, ou appareil photo professionnel branché par une carte d’acquisition HDMI/USB.'],
            ['encoder', 'Logiciel ou encodeur', 'OBS, vMix, un encodeur matériel ou un appareil photo qui diffuse en RTMP ou WHIP. Elengi Live vous donne l’adresse et la clé.'],
            ['app', 'Application Elengi Mall', 'Depuis votre téléphone, dans Mon Elengi › Espace vendeur › Elengi Live Studio.'],
          ].map(([k, t, d]) => (
            <label key={k} className={f.source === k ? 'on' : ''}>
              <input type="radio" name="source" checked={f.source === k} onChange={() => set('source', k)} />
              <b>{t}</b><span>{d}</span>
            </label>
          ))}
        </fieldset>
        <label className="lv-check"><input type="checkbox" checked={f.sponsored} onChange={(e) => set('sponsored', e.target.checked)} />
          Sponsoriser ce live (Boost Elengi Ads, payé avec votre crédit publicitaire, validé avant diffusion)</label>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Modération</h2><span className="g-sub">Numéros, e-mails et liens sont toujours masqués dans les commentaires</span></div></div>
        <div className="lv-two">
          <label className="lv-field">Délai entre deux commentaires d’une même personne
            <select value={f.slow} onChange={(e) => set('slow', e.target.value)}>
              {[0, 5, 10, 30, 60].map((n) => <option key={n} value={n}>{n ? `${n} secondes` : 'Réglage par défaut'}</option>)}
            </select>
          </label>
          <label className="lv-field">Mots refusés (séparés par des virgules)
            <input value={f.banned} onChange={(e) => set('banned', e.target.value)} placeholder="Ex. arnaque, insulte" />
          </label>
        </div>
        <label className="lv-check"><input type="checkbox" checked={f.followersOnly} onChange={(e) => set('followersOnly', e.target.checked)} />
          Seuls les abonnés de la boutique peuvent commenter</label>
      </section>

      <div className="m-actions">
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Enregistrement…' : stream ? 'Enregistrer' : f.when === 'later' ? 'Programmer le live' : 'Continuer vers le studio'}</button>
      </div>
    </form>
  );
}
