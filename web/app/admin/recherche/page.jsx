// Recherche globale de la console : commandes, personnes, boutiques et produits (selon les permissions)
import { getSession } from '@/lib/supabase-server';
import { consoleLang, LOCALE, ago } from '@/lib/console-i18n';
import { ORDER_STATUS, PRODUCT_STATUS, VERIFICATION_STATUS, PROFILE_STATUS, label } from '@/lib/console-labels';
import { MENU } from '@/lib/console-menu';
import Icon from '@/components/console/Icon';

export const metadata = { title: 'Recherche' };
export const dynamic = 'force-dynamic';

const T = {
  fr: { title: 'Recherche', sub: 'Commandes, personnes, boutiques, produits et modules de la console.', ph: 'N° de commande, nom, e-mail, boutique, produit…', short: 'Saisissez au moins 2 caractères.', none: 'Aucun résultat.', orders: 'Commandes', users: 'Personnes', stores: 'Boutiques', products: 'Produits', modules: 'Modules de la console' },
  en: { title: 'Search', sub: 'Orders, people, stores, products and console modules.', ph: 'Order no., name, email, store, product…', short: 'Type at least 2 characters.', none: 'No results.', orders: 'Orders', users: 'People', stores: 'Stores', products: 'Products', modules: 'Console modules' },
};

export default async function Search({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const lang = await consoleLang();
  const t = T[lang];
  const s = await getSession();
  const { data } = q.length >= 2 ? await s.supabase.rpc('admin_search', { p_q: q }) : { data: null };
  const low = q.toLowerCase();
  const modules = q.length >= 2 ? MENU.flatMap((sec) => sec.items.filter((i) => (!i.perm || s.can(i.perm)) && (i.fr.toLowerCase().includes(low) || i.en.toLowerCase().includes(low)))
    .map((i) => ({ ...i, section: sec[lang] }))).slice(0, 12) : [];
  const money = (v, c) => { try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: c }).format(v); } catch { return `${v} ${c}`; } };
  const groups = data ? [
    ['orders', 'cart', (data.orders ?? []).map((o) => ({ id: o.id, href: `/admin/m/invoices/${o.id}`, title: o.number, sub: `${o.store} · ${label(ORDER_STATUS, o.status, lang)} · ${money(o.total, o.currency)}`, at: o.created_at }))],
    ['users', 'user', (data.users ?? []).map((u) => ({ id: u.id, href: `/admin/utilisateurs?q=${encodeURIComponent(u.email ?? '')}`, title: u.full_name || u.email, sub: `${u.email ?? ''} · ${label(PROFILE_STATUS, u.status, lang)}`, at: u.created_at }))],
    ['stores', 'store', (data.stores ?? []).map((st) => ({ id: st.id, href: `/admin/boutiques/${st.id}`, title: st.name, sub: `${[st.city, st.country_code].filter(Boolean).join(', ')} · ${label(VERIFICATION_STATUS, st.status, lang)}`, at: st.created_at }))],
    ['products', 'box', (data.products ?? []).map((p) => ({ id: p.id, href: `/p/${p.id}`, title: p.title, sub: `${p.store} · ${label(PRODUCT_STATUS, p.status, lang)}` }))],
  ].filter(([, , items]) => items.length) : [];
  return (
    <>
      <div className="m-head"><div><h1>{t.title}</h1><p className="m-desc">{t.sub}</p></div></div>
      <form action="/admin/recherche" method="get" role="search" className="m-toolbar">
        <input type="search" name="q" defaultValue={q} placeholder={t.ph} aria-label={t.ph} autoFocus style={{ flex: 1, maxWidth: 560 }} />
        <button className="m-btn primary" type="submit"><Icon name="search" size={16} />{t.title}</button>
      </form>
      {q.length < 2 ? <p className="g-note">{t.short}</p> : (groups.length || modules.length) ? (
        <section className="g-grid">
          {groups.map(([key, icon, items]) => (
            <div key={key} className="g-card g-c6">
              <div className="g-card-head"><h2>{t[key]}</h2><span className="g-sub">{items.length}</span></div>
              <ul className="g-list">{items.map((it) => (
                <li key={it.id}><span className="g-thumb"><Icon name={icon} size={15} /></span><span className="g-grow"><b><a href={it.href}>{it.title}</a></b><small>{it.sub}</small></span>{it.at && <small className="g-sub">{ago(it.at, lang)}</small>}</li>
              ))}</ul>
            </div>
          ))}
          {modules.length > 0 && (
            <div className="g-card g-c6">
              <div className="g-card-head"><h2>{t.modules}</h2><span className="g-sub">{modules.length}</span></div>
              <ul className="g-list">{modules.map((m) => <li key={m.href + m.fr}><span className="g-grow"><b><a href={m.href}>{m[lang]}</a></b><small>{m.section}</small></span></li>)}</ul>
            </div>
          )}
        </section>
      ) : <div className="m-tablewrap"><div className="m-empty"><b>{t.none}</b></div></div>}
    </>
  );
}
