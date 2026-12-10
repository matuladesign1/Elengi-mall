// Espace vendeur · Recherche dans la boutique : produits, commandes, demandes de devis et devis (données de la boutique seulement).
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { LOCALE, dateOnly } from '@/lib/console-i18n';
import { ORDER_STATUS, PRODUCT_STATUS, label } from '@/lib/console-labels';
import { LABELS } from '@/lib/format';
import Icon from '@/components/console/Icon';

export const metadata = { title: 'Recherche' };
export const dynamic = 'force-dynamic';
const lang = 'fr';
const fmt = (v, cur) => {
  try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(Number(v) || 0); }
  catch { return `${v} ${cur}`; }
};

function Group({ title, icon, rows, render, empty }) {
  return (
    <section className="g-card g-c6">
      <div className="g-card-head"><div><h2>{title}</h2><span className="g-sub">{rows.length} résultat{rows.length > 1 ? 's' : ''}</span></div></div>
      {rows.length ? (
        <ul className="g-list">{rows.map((r) => (
          <li key={r.id}><span className="g-ico"><Icon name={icon} size={16} /></span>{render(r)}</li>
        ))}</ul>
      ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>{empty}</p>}
    </section>
  );
}

export default async function SellerSearch({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const none = { data: [] };
  const [products, orders, rfqs, quotes] = q.length < 2 ? [none, none, none, none] : await Promise.all([
    s.supabase.from('products').select('id, title, status, price_min, currency').eq('store_id', b.id).or(`title.ilike.${JSON.stringify(like)},sku.ilike.${JSON.stringify(like)}`).order('created_at', { ascending: false }).limit(10),
    s.supabase.from('orders').select('id, number, status, total, currency, created_at').eq('store_id', b.id).ilike('number', like).order('created_at', { ascending: false }).limit(10),
    s.supabase.from('rfqs').select('id, number, status, quantity, destination, created_at').eq('store_id', b.id).or(`number.ilike.${JSON.stringify(like)},destination.ilike.${JSON.stringify(like)}`).order('created_at', { ascending: false }).limit(10),
    s.supabase.from('quotes').select('id, number, status, total, currency, created_at').eq('store_id', b.id).ilike('number', like).order('created_at', { ascending: false }).limit(10),
  ]);

  return (
    <>
      <div className="g-head">
        <div>
          <h1>Recherche dans la boutique</h1>
          <p>Produits par nom ou référence, commandes, demandes de devis et devis par numéro.</p>
        </div>
      </div>
      <form action="/vendeur/recherche" className="m-toolbar" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Ex. ciment, ELS-2026-00412, RFQ-…" aria-label="Rechercher dans la boutique" />
        <button className="m-btn primary" type="submit"><Icon name="search" size={16} />Rechercher</button>
      </form>
      {q.length < 2 ? (
        <p className="g-note">Saisissez au moins deux caractères.</p>
      ) : (
        <div className="g-grid">
          <Group title="Produits" icon="box" rows={products.data ?? []} empty="Aucun produit ne correspond."
            render={(p) => <><span className="g-grow"><b><a href={`/vendeur/produits/${p.id}`}>{p.title}</a></b><small>{label(PRODUCT_STATUS, p.status, lang)}</small></span><span className="g-num">{p.price_min == null ? '—' : fmt(p.price_min, p.currency)}</span></>} />
          <Group title="Commandes" icon="cart" rows={orders.data ?? []} empty="Aucune commande ne correspond."
            render={(o) => <><span className="g-grow"><b><a href="/vendeur/commandes">{o.number}</a></b><small>{label(ORDER_STATUS, o.status, lang)} · {dateOnly(o.created_at, lang)}</small></span><span className="g-num">{fmt(o.total, o.currency)}</span></>} />
          <Group title="Demandes de devis" icon="quote" rows={rfqs.data ?? []} empty="Aucune demande ne correspond."
            render={(r) => <><span className="g-grow"><b><a href="/vendeur/demandes">{r.number}</a></b><small>{LABELS[r.status] ?? r.status} · {r.quantity} → {r.destination}</small></span><span className="g-sub">{dateOnly(r.created_at, lang)}</span></>} />
          <Group title="Devis" icon="file" rows={quotes.data ?? []} empty="Aucun devis ne correspond."
            render={(d) => <><span className="g-grow"><b><a href={`/vendeur/devis/${d.id}`}>{d.number}</a></b><small>{LABELS[d.status] ?? d.status} · {dateOnly(d.created_at, lang)}</small></span><span className="g-num">{d.total == null ? '—' : fmt(d.total, d.currency)}</span></>} />
        </div>
      )}
    </>
  );
}
