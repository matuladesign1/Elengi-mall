// Console globale · modules /admin/m/<clé> (voir lib/console-modules.js) et factures /admin/m/invoices/<id>
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { consoleLang, LOCALE, dateOnly } from '@/lib/console-i18n';
import { getModule } from '@/lib/console-modules';
import { fetchModule, resolvePeople, PAGE_SIZE } from '@/lib/console-data';
import { ORDER_STATUS, label } from '@/lib/console-labels';
import { ModuleHead, Toolbar, DataTable, Empty, Pager, Planned, Forbidden, hrefWith } from '@/components/console/Module';
import Report, { rowActionFor } from '@/components/console/Reports';
import PrintButton from '@/components/console/PrintButton';
import { Flash } from '@/components/ui';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const mod = getModule(slug?.[0]);
  return { title: slug?.[0] === 'invoices' && slug[1] ? 'Facture' : mod ? mod.fr : 'Module' };
}

export default async function ModulePage({ params, searchParams }) {
  const { slug } = await params;
  const sp = (await searchParams) ?? {};
  const lang = await consoleLang();
  const s = await getSession();

  if (slug[0] === 'invoices' && slug[1]) return <Invoice id={slug[1]} s={s} lang={lang} />;

  const mod = getModule(slug[0]);
  if (!mod || slug.length > 1) notFound();
  if (mod.kind === 'redirect') redirect(mod.href);
  if (mod.perm && !s.can(mod.perm)) return <Forbidden mod={mod} lang={lang} />;
  if (mod.kind === 'planned') return <Planned mod={mod} lang={lang} />;
  if (mod.kind === 'report') return <Report mod={mod} lang={lang} s={s} params={sp} />;

  const base = `/admin/m/${mod.key}`;
  const page = Math.max(1, Number.parseInt(sp.p, 10) || 1);
  const q = typeof sp.q === 'string' ? sp.q : '';
  const f = typeof sp.f === 'string' ? sp.f : undefined;
  const keep = { q: q || undefined, f };
  const { rows, count, error } = await fetchModule(s.supabase, mod, { q, f, page });
  const cols = mod.kind === 'people' ? PEOPLE_COLS : mod.cols;
  const names = await resolvePeople(s.supabase, cols, rows);
  const back = hrefWith(base, { ...keep, p: page > 1 ? page : undefined }, {});
  const searchable = mod.kind === 'people' || (mod.kind === 'rpc' && !!mod.searchArg) || !!mod.search?.length;

  return (
    <>
      <ModuleHead mod={mod} lang={lang}>
        {mod.links?.map((l) => <a key={l.href} className="m-btn" href={l.href}>{l[lang]}</a>)}
      </ModuleHead>
      <Flash searchParams={sp} />
      <Toolbar mod={mod} lang={lang} base={base} params={keep} searchable={searchable}
        exportHref={hrefWith('/admin/export', { m: mod.key, q: q || undefined, f }, {})} />
      {rows.length ? (
        <>
          <DataTable cols={cols} rows={rows} lang={lang} names={names} rowAction={rowActionFor(mod, lang, back)} />
          <Pager lang={lang} base={base} params={keep} page={page} count={count} size={mod.pageSize ?? PAGE_SIZE} />
        </>
      ) : <Empty lang={lang} error={!!error} filtered={!!q || (f && f !== 'all')} />}
    </>
  );
}

// Colonnes communes des listes de personnes (fonction admin_people)
const PEOPLE_COLS = [
  ['full_name', 'Nom', 'Name', 'text', { sub: 'email' }],
  ['roles', 'Rôles', 'Roles', 'list'],
  ['country_code', 'Pays', 'Country', 'code'],
  ['status', 'Statut', 'Status', 'status', { map: { active: { fr: 'Actif', en: 'Active', tone: 'good' }, suspended: { fr: 'Suspendu', en: 'Suspended', tone: 'bad' } } }],
  ['orders', 'Commandes', 'Orders', 'num'],
  ['spent_usd', 'Dépensé', 'Spent', 'usd'],
  ['stores', 'Boutiques', 'Stores', 'num'],
  ['last_sign_in_at', 'Dernière connexion', 'Last sign-in', 'ago'],
  ['created_at', 'Inscrit le', 'Joined', 'date'],
];

// ---------- Facture (ou bon de commande si non payée), à partir des montants enregistrés ----------
async function Invoice({ id, s, lang }) {
  if (!s.can('orders.read')) notFound();
  const { data: o } = await s.supabase.from('orders')
    .select('id, number, status, currency, subtotal, discount_amount, shipping_fee, tax_amount, total, commission_amount, created_at, paid_at, buyer_id, store_id, shipping_address, stores(name, city, country_code), order_items(id, description, quantity, unit_price, line_total)')
    .eq('id', id).maybeSingle();
  if (!o) notFound();
  const [{ data: buyer }, { data: legal }] = await Promise.all([
    s.supabase.from('profiles').select('full_name, company_name').eq('id', o.buyer_id).maybeSingle(),
    s.can('sellers.read') ? s.supabase.from('store_private').select('legal_name, tax_id, rccm, id_nat, address, email, phone').eq('store_id', o.store_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const fmt = (v) => new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: o.currency }).format(Number(v) || 0);
  const t = lang === 'en'
    ? { inv: 'Invoice', po: 'Order form (not paid)', seller: 'Seller', buyer: 'Buyer', ship: 'Delivery address', item: 'Item', qty: 'Qty', unit: 'Unit price', amount: 'Amount', sub: 'Subtotal', disc: 'Discount', shipf: 'Shipping', tax: 'Taxes', total: 'Total', date: 'Date', paid: 'Paid on', status: 'Status', back: 'All invoices', note: 'Amounts as recorded by Elengi Mall at the time of the order.' }
    : { inv: 'Facture', po: 'Bon de commande (non payé)', seller: 'Vendeur', buyer: 'Acheteur', ship: 'Adresse de livraison', item: 'Article', qty: 'Qté', unit: 'Prix unitaire', amount: 'Montant', sub: 'Sous-total', disc: 'Remise', shipf: 'Livraison', tax: 'Taxes', total: 'Total', date: 'Date', paid: 'Payée le', status: 'Statut', back: 'Toutes les factures', note: 'Montants tels qu’enregistrés par Elengi Mall au moment de la commande.' };
  const a = o.shipping_address ?? {};
  const title = `${o.paid_at ? t.inv : t.po} ${o.number}`;
  return (
    <>
      <ModuleHead mod={{ section: { fr: 'Commandes', en: 'Orders' }, fr: title, en: title }} lang={lang}>
        <a className="m-btn" href="/admin/m/invoices">{t.back}</a>
        <PrintButton label={lang === 'en' ? 'Print or PDF' : 'Imprimer ou PDF'} />
      </ModuleHead>
      <article className="g-card" style={{ maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <p className="lockup" style={{ display: 'flex', gap: 10, alignItems: 'center', margin: 0 }}><img src="/icon.png" alt="" width="40" height="40" style={{ borderRadius: 10 }} /><b style={{ fontSize: 18 }}>Elengi Mall</b></p>
          <dl className="m-kv" style={{ gridTemplateColumns: 'auto auto' }}>
            <dt>{t.date}</dt><dd>{dateOnly(o.created_at, lang)}</dd>
            {o.paid_at && <><dt>{t.paid}</dt><dd>{dateOnly(o.paid_at, lang)}</dd></>}
            <dt>{t.status}</dt><dd><span className={`pill ${ORDER_STATUS[o.status]?.tone ?? 'neutral'}`}>{label(ORDER_STATUS, o.status, lang)}</span></dd>
          </dl>
        </div>
        <div className="m-two" style={{ margin: '18px 0' }}>
          <div><h3 style={{ fontSize: 13, color: 'var(--c-muted)' }}>{t.seller}</h3><p style={{ margin: '4px 0 0' }}><b>{legal?.legal_name || o.stores?.name}</b><br />
            {[legal?.address, o.stores?.city, o.stores?.country_code].filter(Boolean).join(', ')}
            {legal?.rccm ? <><br />RCCM : {legal.rccm}</> : null}{legal?.id_nat ? <><br />ID Nat. : {legal.id_nat}</> : null}{legal?.tax_id ? <><br />NIF : {legal.tax_id}</> : null}</p></div>
          <div><h3 style={{ fontSize: 13, color: 'var(--c-muted)' }}>{t.buyer}</h3><p style={{ margin: '4px 0 0' }}><b>{buyer?.company_name || buyer?.full_name || '—'}</b>{buyer?.company_name && buyer?.full_name ? <><br />{buyer.full_name}</> : null}</p>
            <h3 style={{ fontSize: 13, color: 'var(--c-muted)', marginTop: 10 }}>{t.ship}</h3><p style={{ margin: '4px 0 0' }}>{[a.full_name, a.street, a.commune, a.city, a.country_code].filter(Boolean).join(', ') || '—'}</p></div>
        </div>
        <DataTable lang={lang} rows={(o.order_items ?? []).map((i) => ({ ...i, _cur: o.currency, line_total: i.line_total ?? i.quantity * i.unit_price }))}
          cols={[['description', t.item, t.item, 'text'], ['quantity', t.qty, t.qty, 'num'], ['unit_price', t.unit, t.unit, 'money', { cur: '_cur' }], ['line_total', t.amount, t.amount, 'money', { cur: '_cur' }]]} />
        <dl className="m-kv" style={{ gridTemplateColumns: '1fr auto', maxWidth: 360, marginLeft: 'auto', marginTop: 16 }}>
          <dt>{t.sub}</dt><dd style={{ textAlign: 'right' }}>{fmt(o.subtotal)}</dd>
          {Number(o.discount_amount) > 0 && <><dt>{t.disc}</dt><dd style={{ textAlign: 'right' }}>− {fmt(o.discount_amount)}</dd></>}
          {Number(o.shipping_fee) > 0 && <><dt>{t.shipf}</dt><dd style={{ textAlign: 'right' }}>{fmt(o.shipping_fee)}</dd></>}
          {Number(o.tax_amount) > 0 && <><dt>{t.tax}</dt><dd style={{ textAlign: 'right' }}>{fmt(o.tax_amount)}</dd></>}
          <dt><b>{t.total}</b></dt><dd style={{ textAlign: 'right' }}><b style={{ fontSize: 17 }}>{fmt(o.total)}</b></dd>
        </dl>
        <p className="g-note">{t.note}</p>
      </article>
    </>
  );
}
