'use client';
// Importer des produits depuis un fichier .CSV : choix du fichier, contrôle, envoi avec les photos, résultat.
// Même règles que l'application (lib/product-import.js). SKU EMS-… et numéro IMP-… sont donnés par la base.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import Icon from '@/components/console/Icon';
import { COLUMNS, MAX_ROWS, buildRows, decodeBytes, errorsCsv, guessMapping, parseCsv, runImport, templateCsv } from '@/lib/product-import';
import { fmtMoney } from '@/lib/finance';
import { plural } from '@/lib/ads';

const sb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
function save(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function ImportProducts({ storeId, categories, currencies, history = [] }) {
  const [file, setFile] = useState(null);
  const [map, setMap] = useState({});
  const [category, setCategory] = useState('');
  const [currency, setCurrency] = useState(currencies[0] ?? 'USD');
  const [show, setShow] = useState('all');
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const [work, setWork] = useState(null);
  const [result, setResult] = useState(null);
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const input = useRef(null);

  useEffect(() => {
    if (!work) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [work]);

  const rows = useMemo(() => (file ? buildRows(file.rows, map, { sep: file.sep, categories, category: category || null, currency, currencies, lang: 'fr' }) : []), [file, map, categories, category, currency, currencies]);
  const bad = rows.filter((r) => r.errors.length), ok = rows.filter((r) => !r.errors.length), weak = ok.filter((r) => r.warnings.length);
  const list = show === 'errors' ? bad : show === 'warnings' ? weak : rows;
  const tree = categories.filter((c) => !c.parent_id).map((t) => ({ t, subs: categories.filter((c) => c.parent_id === t.id) }));

  async function read(f) {
    if (!f) return;
    setErr('');
    if (f.size > 8_000_000) { setErr('Fichier trop lourd (8 Mo au plus).'); return; }
    try {
      const { sep, rows: all } = parseCsv(decodeBytes(new Uint8Array(await f.arrayBuffer())));
      if (all.length < 2) { setErr('Ce fichier ne contient aucun produit.'); return; }
      setFile({ name: f.name, sep, header: all[0].cells, rows: all.slice(1, 1 + MAX_ROWS), cut: Math.max(0, all.length - 1 - MAX_ROWS) });
      setMap(guessMapping(all[0].cells)); setShow('all'); setResult(null); setSent(null);
    } catch (e) {
      setErr(e?.message === 'XLSX' ? 'C’est un fichier Excel. Dans Excel, choisissez « Enregistrer sous », puis « CSV UTF-8 (délimité par des virgules) », et importez ce nouveau fichier.' : 'Fichier illisible.');
    }
  }
  async function send(again) {
    stop.current = false; setSent(null);
    const db = sb();
    const { data: { session } } = await db.auth.getSession();
    const r = await runImport({
      rows: again ? again.rest : rows, file: file?.name ?? '', importId: again?.importId ?? null, number: again?.number ?? null, onProgress: setWork, stopped: () => stop.current,
      rpc: async (p) => { const { data, error } = await db.rpc('import_products', { p_store: storeId, ...p }); if (error) throw new Error(error.message); return data; },
      photo: async (id, url, sort) => {
        const res = await fetch('/api/photo-import', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ product_id: id, url, sort }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error ?? 'Photo refusée');
      },
    });
    setWork(null);
    setResult(again ? { ...r, created: again.created + r.created, updated: again.updated + r.updated, products: [...again.products, ...r.products], errors: [...again.errors, ...r.errors], photos: again.photos + r.photos, photoErrors: [...again.photoErrors, ...r.photoErrors] } : r);
  }
  async function submit() {
    setBusy(true); setErr('');
    const ids = result.products.filter((p) => p.action === 'created').map((p) => p.id), all = { submitted: 0, skipped: [] };
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb().rpc('submit_products', { p_ids: ids.slice(i, i + 100) });
      if (error) { setErr(error.message); break; }
      all.submitted += data.submitted; all.skipped.push(...(data.skipped ?? []));
    }
    setSent(all); setBusy(false);
  }
  const reset = () => { setFile(null); setResult(null); setSent(null); setErr(''); setMap({}); setCategory(''); };
  const Err = err ? <p className="w-warn" role="alert">{err}</p> : null;

  if (work) {
    const pct = work.total ? Math.round((work.done / work.total) * 100) : 0;
    return (
      <section className="g-card i-work" aria-live="polite">
        <strong>{pct} %</strong><b>{work.step === 'photos' ? 'Ajout des photos' : 'Ajout des produits'}</b>
        <div className="g-bar"><span style={{ width: `${pct}%` }} /></div><small>{work.done} / {work.total} · gardez cette page ouverte jusqu’à la fin</small>
        <button type="button" className="m-btn" onClick={() => { stop.current = true; }}>Arrêter</button>
      </section>
    );
  }

  if (result) {
    const n = result.created + result.updated;
    return (
      <div className="i-col">
        <section className="g-card">
          <div className="g-card-head"><div><h2>{n ? `${plural(n, 'produit')} ${n > 1 ? 'enregistrés' : 'enregistré'}` : 'Aucun produit ajouté'}</h2>{result.number ? <span className="g-sub">Import n° {result.number}</span> : null}</div></div>
          <div className="ad-kpis"><Fig v={result.created} l="nouveaux" /><Fig v={result.updated} l="mis à jour" /><Fig v={result.errors.length} l="refusés" bad={result.errors.length} /><Fig v={result.photos} l="photos ajoutées" /></div>
          {result.rest.length ? <div className="g-note"><p><b>Il reste {plural(result.rest.length, 'ligne')} à envoyer.</b> {result.failure ?? ''}</p><button type="button" className="m-btn primary" onClick={() => send(result)}><Icon name="refresh" size={15} />Reprendre l’import</button></div> : null}
          {result.created ? (sent ? (
            <div><p><b>{plural(sent.submitted, 'produit')} en vérification.</b></p>
              {sent.skipped.length ? <ul className="i-list">{sent.skipped.slice(0, 50).map((x) => <li key={x.id}><a href={`/vendeur/produits/${x.id}`}>{x.title}</a><small>Il manque : {x.missing.join(', ')}</small></li>)}</ul> : null}</div>
          ) : <div><p className="g-note">Les nouveaux produits sont en brouillon. Envoyez ceux qui sont complets : l’équipe les vérifie avant la mise en ligne.</p><button type="button" className="m-btn primary" onClick={submit} disabled={busy}>{busy ? 'Envoi…' : 'Envoyer en vérification'}</button></div>) : null}
          {Err}
        </section>
        {result.errors.length ? (
          <section className="g-card"><div className="g-card-head"><div><h2>Lignes refusées ({result.errors.length})</h2></div><button type="button" className="m-btn" onClick={() => save('lignes-a-corriger.csv', errorsCsv(result.errors))}><Icon name="download" size={15} />Télécharger la liste</button></div>
            <ul className="i-list">{result.errors.slice(0, 50).map((e, i) => <li key={i}><b>Ligne {e.line} · {e.title || '—'}</b><small className="bad">{e.error}</small></li>)}</ul></section>
        ) : null}
        {result.photoErrors.length ? <section className="g-card"><div className="g-card-head"><div><h2>Photos à ajouter à la main ({result.photoErrors.length})</h2></div></div><ul className="i-list">{result.photoErrors.slice(0, 30).map((e, i) => <li key={i}><b>{e.title}</b><small>{e.error}</small></li>)}</ul></section> : null}
        {result.products.length ? <section className="g-card"><div className="g-card-head"><div><h2>SKU attribués</h2></div></div><ul className="i-list two">{result.products.slice(0, 100).map((p) => <li key={p.id}><a href={`/vendeur/produits/${p.id}`}>{p.title}</a><code>{p.sku}</code></li>)}</ul></section> : null}
        <div className="m-actions"><a className="m-btn primary" href="/vendeur/produits">Voir mes produits</a><button type="button" className="m-btn" onClick={reset}>Importer un autre fichier</button></div>
      </div>
    );
  }

  if (!file) {
    return (
      <div className="ad-wrap">
        <div className="ad-main">
          <label className={`i-drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files?.[0]); }}>
            <input ref={input} type="file" accept=".csv,.txt,.tsv,text/csv" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
            <span className="ad-opt-ic"><Icon name="upload" size={24} /></span><b>Choisir un fichier .CSV</b><small>ou glissez-le ici · jusqu’à {MAX_ROWS} produits à la fois, depuis Excel, Google Sheets ou une autre boutique</small>
          </label>
          {Err}
          <section className="g-card">
            <div className="g-card-head"><div><h2>Comment ça marche</h2></div></div>
            <ul className="i-list"><li><b>Seul le titre est obligatoire</b><small>Les autres colonnes peuvent rester vides et être complétées ensuite.</small></li>
              <li><b>Le SKU est automatique</b><small>Elengi Mall donne un numéro EMS-… à chaque produit. Votre code devient « votre référence ».</small></li>
              <li><b>Les photos par lien</b><small>Mettez les liens https des photos, séparés par une barre |. Sinon, ajoutez-les après.</small></li>
              <li><b>Mettre à jour en masse</b><small>Exportez vos produits, changez prix ou stock dans Excel, puis importez le même fichier : le SKU retrouve chaque produit.</small></li></ul>
          </section>
        </div>
        <aside className="ad-side">
          <section className="g-card"><div className="g-card-head"><div><h2>Pour commencer</h2></div></div>
            <div className="i-btns"><button type="button" className="m-btn" onClick={() => save('modele-produits-elengi.csv', templateCsv('fr'))}><Icon name="file" size={16} />Télécharger le modèle</button><a className="m-btn" href="/vendeur/produits/export"><Icon name="download" size={16} />Exporter mes produits</a></div></section>
          {history.length ? <section className="g-card"><div className="g-card-head"><div><h2>Derniers imports</h2></div></div><ul className="i-list">{history.map((h) => <li key={h.id}><b>{h.number}</b><small>{new Date(h.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kinshasa' })} · {h.created_count} {h.created_count > 1 ? 'nouveaux' : 'nouveau'}{h.updated_count ? `, ${h.updated_count} mis à jour` : ''}{h.refused_count ? `, ${plural(h.refused_count, 'refusé')}` : ''}</small></li>)}</ul></section> : null}
        </aside>
      </div>
    );
  }

  return (
    <div className="ad-wrap">
      <div className="ad-main">
        <section className="g-card">
          <div className="g-card-head"><div><h2>Contrôle du fichier</h2><span className="g-sub">{file.name}</span></div><button type="button" className="m-btn" onClick={reset}>Changer de fichier</button></div>
          <div className="ad-kpis"><Fig v={ok.length - weak.length} l="complets" /><Fig v={weak.length} l="à compléter ensuite" /><Fig v={bad.length} l="à corriger" bad={bad.length} /></div>
          {file.cut ? <p className="w-warn">{file.cut} lignes en trop : importez-les ensuite dans un autre fichier.</p> : null}
          {map.title == null ? <p className="w-warn">Indiquez la colonne qui contient le titre des produits.</p> : null}
        </section>
        <section className="g-card">
          <div className="g-card-head"><div><h2>Aperçu</h2></div>
            <div className="ad-seg">{[['all', `Tous · ${rows.length}`], ...(bad.length ? [['errors', `À corriger · ${bad.length}`]] : []), ...(weak.length ? [['warnings', `À compléter · ${weak.length}`]] : [])].map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} aria-selected={show === k} onClick={() => setShow(k)}>{l}</button>)}</div></div>
          <ul className="i-rows">{list.slice(0, 100).map((r) => (
            <li key={r.line} className={r.errors.length ? 'bad' : r.warnings.length ? 'wait' : 'good'}><Icon name={r.errors.length ? 'x' : r.warnings.length ? 'alert' : 'check'} size={16} />
              <span><b>{r.title || `Ligne ${r.line}`}</b>{r.errors.length ? <small className="bad">{r.errors.join(' · ')}</small> : r.warnings.length ? <small>{r.warnings.join(' · ')}</small> : null}{r.update ? <small>Mise à jour de {r.data.sku}</small> : null}</span>
              <em>{r.data.prices?.[0] ? fmtMoney(r.data.prices[0].p, r.data.currency ?? currency) : ''}</em></li>
          ))}</ul>
          {list.length > 100 ? <p className="g-note">et {list.length - 100} autres lignes</p> : null}
        </section>
      </div>
      <aside className="ad-side">
        <section className="g-card">
          <button type="button" className="m-btn primary ad-go" disabled={!ok.length || map.title == null} onClick={() => send()}><Icon name="upload" size={17} />Importer {plural(ok.length, 'produit')}</button>
          {bad.length ? <p className="ad-fine">{plural(bad.length, 'ligne')} à corriger ne {bad.length > 1 ? 'seront pas envoyées' : 'sera pas envoyée'}.</p> : null}
        </section>
        <section className="g-card"><div className="g-card-head"><div><h2>Réglages</h2></div></div>
          <div className="i-form">
            <label>Catégorie quand celle du fichier est vide ou inconnue<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Aucune</option>{tree.map(({ t, subs }) => <optgroup key={t.id} label={t.name?.fr}><option value={t.id}>{t.name?.fr}</option>{subs.map((c) => <option key={c.id} value={c.id}>{c.name?.fr}</option>)}</optgroup>)}</select></label>
            {map.price != null && map.currency == null ? <label>Devise des prix<select value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></label> : null}
          </div></section>
        <section className="g-card"><div className="g-card-head"><div><h2>Colonnes</h2><span className="g-sub">Reconnues automatiquement</span></div></div>
          <div className="i-form">{COLUMNS.map((c) => (
            <label key={c.key} className="row">{c.fr}{c.required ? ' *' : ''}
              <select value={map[c.key] ?? ''} onChange={(e) => { const v = e.target.value; setMap((m) => { const x = { ...m }; if (v === '') delete x[c.key]; else { for (const k of Object.keys(x)) if (x[k] === Number(v)) delete x[k]; x[c.key] = Number(v); } return x; }); }}><option value="">Aucune</option>{file.header.map((h, i) => <option key={i} value={i}>{h || `Colonne ${i + 1}`}</option>)}</select></label>
          ))}</div></section>
      </aside>
    </div>
  );
}
const Fig = ({ v, l, bad }) => <div className={bad ? 'bad' : undefined}><b>{v}</b><small>{l}</small></div>;
