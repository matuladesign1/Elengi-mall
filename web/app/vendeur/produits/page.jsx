// Espace vendeur · Produits : recherche (titre, SKU, référence), états, booster, supprimer dans tous les états,
// plusieurs à la fois, ajout un par un ou par fichier .CSV, export, corbeille.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash, Status, Back } from '@/components/ui';
import { Pager, hrefWith } from '@/components/console/Module';
import Icon from '@/components/console/Icon';
import BulkBar from '@/components/products/BulkBar';
import { tr, UNITS } from '@/lib/format';
import { priceRange } from '@/components/ads/AdPreview';
import { publicUrl } from '@/lib/media';
import { bulkProducts, createProduct } from '@/app/actions';

export const metadata = { title: 'Produits' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/produits', SIZE = 50;
const TABS = [['', 'Tous'], ['published', 'En ligne'], ['pending_review', 'En vérification'], ['draft', 'Brouillons'], ['rejected', 'Refusés'], ['archived', 'Archivés']];

export default async function SellerProducts({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const status = TABS.some(([k]) => k && k === sp.statut) ? sp.statut : '';
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const page = Math.max(1, Number.parseInt(sp.p, 10) || 1);
  const base = () => { const r = s.supabase.from('products'); return r; };
  let list = base().select('id, title, sku, seller_ref, status, status_note, moq, unit, stock, currency, price_min, price_max, view_count, product_media(path, sort, kind)', { count: 'exact' }).eq('store_id', b.id);
  list = status ? list.eq('status', status) : list.neq('status', 'archived');
  const k = q.replace(/[%"\\]/g, ' ').trim();
  if (k) list = list.or(`title.ilike.${JSON.stringify(`%${k}%`)},sku.ilike.${JSON.stringify(`${k}%`)},seller_ref.ilike.${JSON.stringify(`%${k}%`)}`);
  const [{ data: products, count, error }, { data: cats }, { data: currencies }, { data: boosts }, ...counts] = await Promise.all([
    list.order('updated_at', { ascending: false }).range((page - 1) * SIZE, page * SIZE - 1),
    s.supabase.from('categories').select('id, name, parent_id').eq('is_active', true).order('sort'),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
    s.supabase.from('ad_campaigns').select('id, product_id').eq('store_id', b.id).eq('is_boost', true).in('status', ['active', 'paused', 'pending']),
    ...TABS.filter(([x]) => x).map(([x]) => base().select('id', { count: 'exact', head: true }).eq('store_id', b.id).eq('status', x)),
  ]);
  const live = Object.fromEntries((boosts ?? []).map((x) => [x.product_id, x.id]));
  const n = Object.fromEntries(TABS.filter(([x]) => x).map(([x], i) => [x, counts[i].count ?? 0]));
  const total = Object.entries(n).reduce((a, [x, v]) => a + (x === 'archived' ? 0 : v), 0);
  const params = { statut: status, q };
  const back = hrefWith(here, params, { p: page > 1 ? page : null });
  const isNew = sp.nouveau === '1' || (!total && !n.archived && !q);

  return (
    <>
      <div className="g-head"><div><h1>Produits</h1><p>L’équipe vérifie chaque produit avant la mise en ligne. Le SKU (EMS-…) est donné automatiquement.</p></div>
        <div className="m-actions"><a className="m-btn primary" href={`${here}?nouveau=1#nouveau`}><Icon name="plus" size={16} />Ajouter un produit</a><a className="m-btn" href={`${here}/importer`}><Icon name="upload" size={16} />Importer un fichier .CSV</a>
          <a className="m-btn" href={`${here}/export`}><Icon name="download" size={16} />Exporter</a><a className="m-btn" href={`${here}/corbeille`}><Icon name="trash" size={16} />Supprimés</a></div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {isNew ? (
        <section className="g-card" id="nouveau" style={{ marginBottom: 16 }}>
          <div className="g-card-head"><div><h2>Nouveau produit</h2><span className="g-sub">Photos, prix et options s’ajoutent juste après</span></div></div>
          <form action={createProduct} className="stack">
            <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
            <label>Titre<input name="title" required minLength={3} maxLength={200} placeholder="Ex. : Ciment Portland 42.5 R, sac de 50 kg" /></label>
            <div className="row">
              <label>Catégorie<select name="category_id" required>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select></label>
              <label>Unité de vente<select name="unit" defaultValue="piece">{Object.entries(UNITS).map(([u, l]) => <option key={u} value={u}>{l}</option>)}</select></label>
              <label>Commande minimale<input name="moq" type="number" min="1" defaultValue="1" /></label>
              <label>Devise<select name="currency" defaultValue="USD">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
            </div>
            <div className="m-actions"><button className="m-btn primary">Créer le produit</button><a className="m-btn" href={`${here}/importer`}>Plutôt importer un fichier .CSV</a></div>
          </form>
        </section>
      ) : null}
      <div className="m-toolbar">
        <form action={here} method="get" role="search">{status ? <input type="hidden" name="statut" value={status} /> : null}<input type="search" name="q" defaultValue={q} placeholder="Titre, SKU ou référence" aria-label="Rechercher un produit" /></form>
        <nav className="m-filters" aria-label="États">{TABS.map(([x, l]) => <a key={x} href={hrefWith(here, { q }, { statut: x })} aria-current={status === x ? 'true' : undefined}>{l}{(x ? n[x] : total) ? ` · ${x ? n[x] : total}` : ''}</a>)}</nav>
      </div>
      {!products?.length ? <section className="g-card"><p className="g-note">{q || status ? 'Aucun produit ici.' : 'Vous n’avez pas encore de produit.'}</p></section> : (
        <form action={bulkProducts} id="produits">
          <Back to={back} />
          <BulkBar form="produits" actions={[{ value: 'submit', label: 'Envoyer en vérification' }, { value: 'delete', label: 'Supprimer', icon: 'trash', danger: true, confirm: 'Supprimer {n} ? Restaurable pendant 30 jours. Les commandes déjà passées ne changent pas.' }]} />
          <div className="p-list">{products.map((p) => {
            const img = [...(p.product_media ?? [])].filter((m) => m.kind !== 'video').sort((a, c) => a.sort - c.sort)[0];
            return (
              <article key={p.id} className="p-item">
                <input type="checkbox" name="ids" value={p.id} aria-label={`Choisir ${p.title}`} />
                <a className="p-pic" href={`${here}/${p.id}`} tabIndex={-1} aria-hidden="true">{img ? <img src={publicUrl('product-media', img.path)} alt="" loading="lazy" /> : <Icon name="box" size={22} />}</a>
                <div className="p-t"><a href={`${here}/${p.id}`}><b>{p.title}</b></a><small><code>{p.sku}</code>{p.seller_ref ? ` · ${p.seller_ref}` : ''}</small>{p.status === 'rejected' && p.status_note ? <small className="bad">Équipe : {p.status_note}</small> : null}</div>
                <div className="p-n"><b>{priceRange(p) || <span className="muted">Prix à définir</span>}</b><small>Stock {p.stock} · {p.view_count} vue{p.view_count > 1 ? 's' : ''}</small></div>
                <Status value={p.status} />
                <div className="p-a">{p.status === 'published' ? (live[p.id] ? <a className="m-btn" href={`/vendeur/publicite/${live[p.id]}`}><Icon name="chart" size={15} />Résultats</a> : <a className="m-btn primary" href={`/vendeur/publicite/booster?produit=${p.id}`}><Icon name="trend" size={15} />Booster</a>) : <a className="m-btn" href={`${here}/${p.id}`}>Compléter</a>}</div>
              </article>
            );
          })}</div>
          {count > SIZE ? <Pager lang="fr" base={here} params={params} page={page} count={count} size={SIZE} /> : null}
        </form>
      )}
    </>
  );
}
