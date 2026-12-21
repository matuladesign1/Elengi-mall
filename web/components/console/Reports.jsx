// Pages de synthèse de la console : chacune lit des données réelles (fonctions admin_* ou tables sous RLS).
import Icon from './Icon';
import { ModuleHead, DataTable, Empty, Stats, UI } from './Module';
import { AfricaTiles, AreaCompare, Bars, Donut, HBars, Legend, OrderSplit, Takeaway } from './Charts';
import Essentiel from './Essentiel';
import { adminInsights, isWeekly, monthlyNote, shareText } from '@/lib/insights';
import { LOCALE, num, usd, ago, dateTime, dateOnly } from '@/lib/console-i18n';
import { ORDER_STATUS, PAYMENT_STATUS, PAYMENT_METHOD, PRODUCT_STATUS, SHIPMENT_STATUS, label, countryName } from '@/lib/console-labels';
import { BADGES } from '@/lib/console-badges';
import { MODULES, MODULE_META } from '@/lib/console-modules';
import { aiStatus } from '@/lib/ai';
import { toggleCountry, requestPayoutRelease, decidePayoutRelease, saveDualThreshold, payWithdrawal, decideWithdrawal, resolvePaymentAttention } from '@/app/actions';
import { accountName, accountNumber } from '@/lib/payout-accounts';
import { APK_URL, IPHONE_URL, liveVersions } from '@/lib/releases';
import { Flash } from '@/components/ui';

const L = (lang, fr, en) => (lang === 'en' ? en : fr);
const monthLabel = (m, lang) => new Intl.DateTimeFormat(LOCALE[lang], { month: 'short', year: '2-digit' }).format(new Date(`${m}-15T12:00:00Z`));
// Une barre par mois : libellé court sous la barre, mois et année dans l'infobulle et le tableau
const monthBars = (rows, key, lang) => (rows ?? []).map((m) => ({ label: new Intl.DateTimeFormat(LOCALE[lang], { month: 'short' }).format(new Date(`${m.month}-15T12:00:00Z`)), full: monthLabel(m.month, lang), value: m[key] }));
const ratio = (a, b) => (Number(b) > 0 ? Number(a) / Number(b) : null);
const pctText = (v, lang) => (v == null ? '—' : `${new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 }).format(v * 100)} %`);
const bytes = (b, lang) => {
  const n = Number(b) || 0;
  const u = ['o', 'Ko', 'Mo', 'Go', 'To'], ue = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = n > 0 ? Math.min(4, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return `${new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 }).format(n / 1024 ** i)} ${(lang === 'en' ? ue : u)[i]}`;
};

function Card({ title, sub, children, span = 12, right, note, lang }) {
  return (
    <div className={`g-card g-c${span}`}>
      {(title || right) && <div className="g-card-head"><div>{title && <h2>{title}</h2>}{sub && <span className="g-sub">{sub}</span>}</div>{right}</div>}
      {children}
      <Takeaway lang={lang}>{note}</Takeaway>
    </div>
  );
}
const Note = ({ children }) => <p className="g-note">{children}</p>;

async function overview(s, days = 30) {
  const { data } = await s.supabase.rpc('admin_overview', { p_days: days });
  return data;
}

// Points à retenir de la vue d'ensemble, avec les libellés de la console
const insights = (o, lang, days) => adminInsights(o, { lang, days, methodLabel: (m) => label(PAYMENT_METHOD, m, lang), countryLabel: (c) => countryName(c.name, lang) });
const MONTHS = (lang) => L(lang, '12 derniers mois ; hachures : mois en cours', 'Last 12 months; striped: month still running');

// ---------- A · Tableau de bord ----------
async function Executive({ s, lang }) {
  const o = await overview(s, 30);
  if (!o) return <Empty lang={lang} error />;
  const e = insights(o, lang, 30);
  const k = o.kpis;
  const paid = Object.entries(o.orders_by_status ?? {}).filter(([st]) => ['paid', 'preparing', 'shipped', 'delivered', 'completed'].includes(st)).reduce((a, [, n]) => a + n, 0);
  const pending = Object.values(o.pending ?? {}).reduce((a, n) => a + (Number(n) || 0), 0);
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Chiffre d’affaires total', 'Total revenue'), value: usd(k.revenue.total, lang), sub: L(lang, `${usd(k.revenue.value, lang)} sur 30 jours`, `${usd(k.revenue.value, lang)} over 30 days`) },
        { label: L(lang, 'Commission de la plateforme', 'Platform commission'), value: usd(k.commission.total, lang), sub: L(lang, `${usd(k.commission.value, lang)} sur 30 jours`, `${usd(k.commission.value, lang)} over 30 days`) },
        { label: L(lang, 'Commandes payées', 'Paid orders'), value: num(paid, lang), sub: L(lang, `${num(k.orders.total, lang)} commandes au total`, `${num(k.orders.total, lang)} orders in total`) },
        { label: L(lang, 'Clients', 'Customers'), value: num(k.customers.total, lang), sub: L(lang, `+${num(k.customers.value, lang)} sur 30 jours`, `+${num(k.customers.value, lang)} over 30 days`) },
        { label: L(lang, 'Boutiques vérifiées', 'Verified stores'), value: `${num(k.stores.verified, lang)} / ${num(k.stores.total, lang)}` },
        { label: L(lang, 'Décisions en attente', 'Pending decisions'), value: num(pending, lang) },
      ]} />
      <div className="e-top"><Essentiel items={e.items} lang={lang} title={L(lang, 'Ce qu’il faut retenir', 'What to remember')} share={shareText({ name: 'Elengi Mall', days: 30, lang, items: e.items })} /></div>
      <section className="g-grid">
        <Card span={6} lang={lang} note={e.notes.monthlyRevenue} title={L(lang, 'Chiffre d’affaires par mois', 'Revenue by month')} sub={`${L(lang, 'En dollars US', 'In US dollars')} · ${MONTHS(lang)}`}>
          <Bars items={monthBars(o.monthly, 'revenue', lang)} locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast />
        </Card>
        <Card span={6} lang={lang} note={e.notes.monthlyCommission} title={L(lang, 'Commission par mois', 'Commission by month')} sub={`${L(lang, 'En dollars US', 'In US dollars')} · ${MONTHS(lang)}`}>
          <Bars items={monthBars(o.monthly, 'commission', lang)} color="var(--c-amber)" locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast />
        </Card>
      </section>
      <Note>{L(lang, 'Vue complète et graphiques détaillés : ', 'Full view and detailed charts: ')}<a href="/admin?vue=complet">{L(lang, 'Vue d’ensemble', 'Global overview')}</a></Note>
    </>
  );
}

async function Analytics({ s, lang }) {
  const o = await overview(s, 365);
  if (!o) return <Empty lang={lang} error />;
  const m = o.monthly ?? [];
  const cols = [
    ['month', L(lang, 'Mois', 'Month'), 'Month', 'text'], ['revenue', 'Ventes (USD)', 'Sales (USD)', 'usd'], ['commission', 'Commission (USD)', 'Commission (USD)', 'usd'],
    ['orders', 'Commandes', 'Orders', 'num'], ['customers', 'Nouveaux clients', 'New customers', 'num'], ['stores', 'Nouvelles boutiques', 'New stores', 'num'], ['transactions', 'Transactions', 'Transactions', 'num'],
  ];
  const { notes } = insights(o, lang, 365);
  const series = [['revenue', L(lang, 'Ventes', 'Sales'), 'var(--c-primary)', true, notes.monthlyRevenue], ['orders', L(lang, 'Commandes', 'Orders'), 'var(--c-blue)', false, notes.monthlyOrders],
    ['customers', L(lang, 'Nouveaux clients', 'New customers'), 'var(--c-cyan)', false, notes.monthlyCustomers], ['transactions', L(lang, 'Transactions', 'Transactions'), 'var(--c-violet)', false, notes.monthlyTransactions]];
  return (
    <>
      <section className="g-grid">
        {series.map(([key, title, color, money, note]) => (
          <Card key={key} span={6} title={title} sub={MONTHS(lang)} lang={lang} note={note}>
            <Bars items={monthBars(m, key, lang)} color={color} locale={LOCALE[lang]} format={(v) => (money ? usd(v, lang) : num(v, lang))} partialLast figures={false} />
          </Card>
        ))}
      </section>
      <h2 className="m-section-title">{L(lang, 'Tableau mensuel', 'Monthly table')}</h2>
      <DataTable cols={cols} rows={m.map((x) => ({ ...x, id: x.month, month: monthLabel(x.month, lang) }))} lang={lang} />
    </>
  );
}

async function BI({ s, lang }) {
  const [o, { data: seg }] = await Promise.all([overview(s, 365), s.can('users.read') ? s.supabase.rpc('admin_customer_segments') : Promise.resolve({ data: null })]);
  if (!o) return <Empty lang={lang} error />;
  const k = o.kpis, os = o.orders_by_status ?? {}, ps = o.payments_by_status ?? {};
  const paidOrders = ['paid', 'preparing', 'shipped', 'delivered', 'completed'].reduce((a, st) => a + (os[st] ?? 0), 0);
  const items = [
    [L(lang, 'Panier moyen', 'Average basket'), paidOrders ? usd(k.revenue.total / paidOrders, lang) : '—', L(lang, 'Ventes payées ÷ commandes payées', 'Paid sales ÷ paid orders')],
    [L(lang, 'Réussite des paiements', 'Payment success'), pctText(ratio(ps.confirmed ?? 0, (ps.confirmed ?? 0) + (ps.failed ?? 0)), lang), L(lang, 'Confirmés ÷ (confirmés + échoués)', 'Confirmed ÷ (confirmed + failed)')],
    [L(lang, 'Commission effective', 'Effective commission'), pctText(ratio(k.commission.total, k.revenue.total), lang), L(lang, 'Commission ÷ ventes payées', 'Commission ÷ paid sales')],
    [L(lang, 'Commandes payées', 'Orders paid'), pctText(ratio(paidOrders, k.orders.total), lang), L(lang, 'Commandes payées ÷ commandes créées', 'Paid orders ÷ created orders')],
    [L(lang, 'Commandes en litige', 'Disputed orders'), pctText(ratio(os.disputed ?? 0, k.orders.total), lang), L(lang, 'En litige ÷ toutes les commandes', 'Disputed ÷ all orders')],
    [L(lang, 'Boutiques vérifiées', 'Verified stores'), pctText(ratio(k.stores.verified, k.stores.total), lang), L(lang, 'Vérifiées ÷ inscrites', 'Verified ÷ registered')],
    [L(lang, 'Produits publiés', 'Published products'), pctText(ratio(k.products.total, k.products.all), lang), L(lang, 'Publiés ÷ créés', 'Published ÷ created')],
  ];
  if (seg) {
    items.push([L(lang, 'Clients ayant acheté', 'Customers who bought'), pctText(ratio(seg.total - seg.never_ordered, seg.total), lang), L(lang, 'Au moins une commande payée', 'At least one paid order')]);
    items.push([L(lang, 'Fidélité', 'Loyalty'), pctText(ratio(seg.repeat + seg.loyal, seg.one_order + seg.repeat + seg.loyal), lang), L(lang, 'Acheteurs revenus au moins une fois', 'Buyers who came back at least once')]);
  }
  return (
    <>
      <Stats items={items.map(([label, value, sub]) => ({ label, value, sub }))} />
      <Note>{L(lang, '« — » : pas encore assez de données pour calculer ce ratio (dénominateur à zéro).', '“—”: not enough data yet to compute this ratio (zero denominator).')}</Note>
    </>
  );
}

async function Realtime({ s, lang }) {
  const [{ data: badges }, { data: lastOrders }, { data: lastPays }] = await Promise.all([
    s.supabase.rpc('admin_badges'),
    s.can('orders.read') ? s.supabase.from('orders').select('id, number, status, total, currency, created_at, stores(name)').order('created_at', { ascending: false }).limit(8) : Promise.resolve({ data: null }),
    s.can('payments.read') ? s.supabase.from('payments').select('id, method, amount, currency, status, created_at, order_id, orders(number)').order('created_at', { ascending: false }).limit(8) : Promise.resolve({ data: null }),
  ]);
  const counters = BADGES.filter(([key]) => badges?.[key] != null).map(([key, href, lbl, tone]) => ({ key, href, n: Number(badges[key]) || 0, label: lbl[lang], tone }));
  return (
    <>
      <p className="m-live"><i aria-hidden="true" />{L(lang, `Mis à jour en direct · ${dateTime(new Date().toISOString(), lang)}`, `Live updates · ${dateTime(new Date().toISOString(), lang)}`)}</p>
      <div className="g-pending" style={{ margin: '12px 0 16px' }}>
        {counters.map((c) => <a key={c.key} href={c.href} className={c.n ? 'hot' : undefined}><b>{num(c.n, lang)}</b><span>{c.label}</span></a>)}
      </div>
      <section className="g-grid">
        {lastOrders && (
          <Card span={6} title={L(lang, 'Dernières commandes', 'Latest orders')}>
            {lastOrders.length ? (
              <ul className="g-list">{lastOrders.map((o) => (
                <li key={o.id}><span className="g-grow"><b><a href={`/admin/m/invoices/${o.id}`}>{o.number}</a></b><small>{o.stores?.name} · {label(ORDER_STATUS, o.status, lang)}</small></span>
                  <span className="g-num">{new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: o.currency }).format(o.total)}</span><small className="g-sub">{ago(o.created_at, lang)}</small></li>
              ))}</ul>
            ) : <p className="g-empty-chart">{L(lang, 'Aucune commande pour l’instant.', 'No orders yet.')}</p>}
          </Card>
        )}
        {lastPays && (
          <Card span={6} title={L(lang, 'Derniers paiements', 'Latest payments')}>
            {lastPays.length ? (
              <ul className="g-list">{lastPays.map((p) => (
                <li key={p.id}><span className="g-grow"><b>{label(PAYMENT_METHOD, p.method, lang)}</b><small>{p.orders?.number ?? '—'} · {label(PAYMENT_STATUS, p.status, lang)}</small></span>
                  <span className="g-num">{new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: p.currency }).format(p.amount)}</span><small className="g-sub">{ago(p.created_at, lang)}</small></li>
              ))}</ul>
            ) : <p className="g-empty-chart">{L(lang, 'Aucun paiement pour l’instant.', 'No payments yet.')}</p>}
          </Card>
        )}
      </section>
    </>
  );
}

async function Notifications({ s, lang }) {
  const [{ data: badges }, { data: mine }] = await Promise.all([
    s.supabase.rpc('admin_badges'),
    s.supabase.from('notifications').select('id, kind, title, body, read_at, created_at').eq('user_id', s.user.id).order('created_at', { ascending: false }).limit(40),
  ]);
  const counters = BADGES.filter(([key]) => badges?.[key] != null).map(([key, href, lbl, tone]) => ({ key, href, n: Number(badges[key]) || 0, label: lbl[lang], tone }));
  return (
    <>
      <h2 className="m-section-title">{L(lang, 'À traiter par l’équipe', 'Waiting for the team')}</h2>
      <div className="g-pending">{counters.map((c) => <a key={c.key} href={c.href} className={c.n ? 'hot' : undefined}><b>{num(c.n, lang)}</b><span>{c.label}</span></a>)}</div>
      <h2 className="m-section-title">{L(lang, 'Vos notifications', 'Your notifications')}</h2>
      {(mine ?? []).length ? (
        <div className="g-card"><ul className="m-feed">{mine.map((n) => (
          <li key={n.id}><span className="g-thumb"><Icon name="bell" size={15} /></span>
            <span className="g-grow" style={{ flex: 1 }}><b>{n.title}</b>{n.body ? <small style={{ display: 'block', color: 'var(--c-muted)' }}>{n.body}</small> : null}</span>
            <small className="g-sub">{ago(n.created_at, lang)}</small>{!n.read_at && <span className="pill wait">{L(lang, 'Non lue', 'Unread')}</span>}</li>
        ))}</ul></div>
      ) : <Empty lang={lang} />}
    </>
  );
}

// ---------- B · Organisation ----------
async function Org({ s, lang }) {
  const [{ data: countries }, { data: currencies }, { data: languages }, { data: roles }, staff] = await Promise.all([
    s.supabase.from('countries').select('code, enabled, region'), s.supabase.from('currencies').select('code, enabled'), s.supabase.from('languages').select('code, enabled'),
    s.supabase.from('roles').select('key, name, is_staff, sort').order('sort'),
    s.can('users.read') ? s.supabase.rpc('admin_people', { p_kind: 'staff', p_limit: 5000, p_offset: 0 }) : Promise.resolve({ data: null }),
  ]);
  const byRole = {};
  for (const p of staff?.data?.rows ?? []) for (const r of p.roles ?? []) byRole[r] = (byRole[r] ?? 0) + 1;
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Pays ouverts à la vente', 'Countries open for sales'), value: `${num((countries ?? []).filter((c) => c.enabled).length, lang)} / ${num((countries ?? []).length, lang)}` },
        { label: L(lang, 'Devises actives', 'Active currencies'), value: `${num((currencies ?? []).filter((c) => c.enabled).length, lang)} / ${num((currencies ?? []).length, lang)}` },
        { label: L(lang, 'Langues actives', 'Active languages'), value: `${num((languages ?? []).filter((c) => c.enabled).length, lang)} / ${num((languages ?? []).length, lang)}` },
        { label: L(lang, 'Membres de l’équipe', 'Team members'), value: staff?.data ? num(staff.data.count, lang) : '—' },
      ]} />
      <section className="g-grid">
        <Card span={6} title={L(lang, 'Équipe par rôle', 'Team by role')}>
          <HBars items={(roles ?? []).filter((r) => r.is_staff).map((r) => ({ label: countryName(r.name, lang) || r.key, value: byRole[r.key] ?? 0 }))} format={(v) => num(v, lang)} />
        </Card>
        <Card span={6} title={L(lang, 'Pays par région', 'Countries by region')}>
          <HBars items={Object.entries((countries ?? []).reduce((a, c) => ({ ...a, [c.region ?? '?']: (a[c.region ?? '?'] ?? 0) + 1 }), {})).map(([k, v]) => ({ label: k, value: v }))} format={(v) => num(v, lang)} />
        </Card>
      </section>
      <Note>{L(lang, 'Départements, agences et organigramme détaillé : modules en préparation (voir Organisation).', 'Departments, branches and detailed org chart: modules in preparation (see Organization).')}</Note>
    </>
  );
}

async function Company({ s, lang }) {
  const { data } = await s.supabase.from('platform_settings').select('key, value, updated_at').order('key');
  return (
    <>
      {(data ?? []).length ? (
        <div className="g-card">
          <dl className="m-kv">{data.map((r) => (
            <div key={r.key} style={{ display: 'contents' }}><dt><code>{r.key}</code></dt><dd>{typeof r.value === 'object' ? <code>{JSON.stringify(r.value)}</code> : String(r.value)} <small className="g-sub">· {ago(r.updated_at, lang)}</small></dd></div>
          ))}</dl>
        </div>
      ) : <Empty lang={lang} />}
      <Note><a href="/admin/parametres">{L(lang, 'Modifier dans Réglages généraux', 'Edit in General settings')}</a></Note>
    </>
  );
}

async function Regions({ s, lang }) {
  const [o, { data: countries }] = await Promise.all([s.can('dashboard.read') ? overview(s, 30) : Promise.resolve(null), s.supabase.from('countries').select('code, region, enabled')]);
  const stats = {};
  for (const c of countries ?? []) {
    const r = (stats[c.region ?? '?'] ??= { region: c.region ?? '?', countries: 0, open: 0, revenue: 0, customers: 0, stores: 0 });
    r.countries += 1; if (c.enabled) r.open += 1;
  }
  for (const c of o?.by_country ?? []) {
    const r = stats[c.region ?? '?']; if (!r) continue;
    r.revenue += Number(c.revenue) || 0; r.customers += c.customers || 0; r.stores += c.stores || 0;
  }
  const rows = Object.values(stats).map((r) => ({ ...r, id: r.region }));
  return <DataTable lang={lang} rows={rows} cols={[['region', 'Région', 'Region', 'text'], ['countries', 'Pays', 'Countries', 'num'], ['open', 'Ouverts', 'Open', 'num'], ['revenue', 'Ventes (USD)', 'Sales (USD)', 'usd'], ['customers', 'Clients', 'Customers', 'num'], ['stores', 'Boutiques', 'Stores', 'num']]} />;
}

async function Cities({ s, lang }) {
  const [{ data: st }, { data: pr }] = await Promise.all([
    s.supabase.from('stores').select('city, country_code').not('city', 'is', null).limit(5000),
    s.can('users.read') ? s.supabase.from('profiles').select('city, country_code').not('city', 'is', null).limit(5000) : Promise.resolve({ data: [] }),
  ]);
  const map = {};
  const key = (c) => `${(c.city || '').trim().toLowerCase()}|${c.country_code ?? ''}`;
  for (const c of st ?? []) { const k = key(c); (map[k] ??= { city: c.city.trim(), country: c.country_code, stores: 0, customers: 0 }).stores += 1; }
  for (const c of pr ?? []) { const k = key(c); (map[k] ??= { city: c.city.trim(), country: c.country_code, stores: 0, customers: 0 }).customers += 1; }
  const rows = Object.values(map).sort((a, b) => b.stores + b.customers - (a.stores + a.customers)).map((r, i) => ({ ...r, id: i }));
  return rows.length ? <DataTable lang={lang} rows={rows} cols={[['city', 'Ville', 'City', 'text'], ['country', 'Pays', 'Country', 'code'], ['stores', 'Boutiques', 'Stores', 'num'], ['customers', 'Clients', 'Customers', 'num']]} /> : <Empty lang={lang} />;
}

async function Roles({ s, lang, mod }) {
  const ranked = await s.supabase.from('roles').select('key, name, is_staff, sort, rank').order('sort');
  const hierarchy = !ranked.error;
  const [{ data: roles }, { data: rp }, { data: perms }, staff] = await Promise.all([
    hierarchy ? Promise.resolve(ranked) : s.supabase.from('roles').select('key, name, is_staff, sort').order('sort'), s.supabase.from('role_permissions').select('role_key, permission_key'),
    s.supabase.from('permissions').select('key, description').order('key'),
    s.can('users.read') ? s.supabase.rpc('admin_people', { p_kind: 'staff', p_limit: 5000, p_offset: 0 }) : Promise.resolve({ data: null }),
  ]);
  const has = new Set((rp ?? []).map((x) => `${x.role_key}|${x.permission_key}`));
  const staffRoles = (roles ?? []).filter((r) => r.is_staff);
  const count = {};
  for (const p of staff?.data?.rows ?? []) for (const r of p.roles ?? []) count[r] = (count[r] ?? 0) + 1;
  const rname = (r) => countryName(r.name, lang) || r.key;
  if (mod.variant === 'access') {
    return (
      <div className="m-tablewrap"><table className="m-table m-matrix">
        <thead><tr><th>{L(lang, 'Permission', 'Permission')}</th>{staffRoles.map((r) => <th key={r.key}>{rname(r)}</th>)}</tr></thead>
        <tbody>{(perms ?? []).map((p) => (
          <tr key={p.key}><td><code>{p.key}</code>{p.description ? <span className="sub">{p.description}</span> : null}</td>
            {staffRoles.map((r) => <td key={r.key}>{r.key === 'super_admin' || r.key === 'owner' || has.has(`${r.key}|${p.key}`) ? <span className="m-dot" title="✓" /> : <span className="m-dot off" />}</td>)}</tr>
        ))}</tbody>
      </table></div>
    );
  }
  return (
    <>
      <div className="m-tablewrap"><table className="m-table">
        <thead><tr><th>{L(lang, 'Rôle', 'Role')}</th>{hierarchy && <th className="num">{L(lang, 'Niveau', 'Level')}</th>}<th>{L(lang, 'Équipe', 'Staff')}</th><th className="num">{L(lang, 'Personnes', 'People')}</th><th>{L(lang, 'Permissions', 'Permissions')}</th></tr></thead>
        <tbody>{(roles ?? []).map((r) => (
          <tr key={r.key}><td><b>{rname(r)}</b><span className="sub"><code>{r.key}</code></span></td>{hierarchy && <td className="num">{r.rank}</td>}<td>{r.is_staff ? <span className="pill good">{L(lang, 'Oui', 'Yes')}</span> : <span className="pill neutral">{L(lang, 'Non', 'No')}</span>}</td>
            <td className="num">{r.is_staff ? num(count[r.key] ?? 0, lang) : '—'}</td>
            <td>{r.key === 'super_admin' || r.key === 'owner' ? <span className="pill wait">{L(lang, 'Toutes', 'All')}</span> : (rp ?? []).filter((x) => x.role_key === r.key).map((x) => <span key={x.permission_key} className="g-chip-code" style={{ margin: '0 4px 4px 0' }}>{x.permission_key}</span>)}</td></tr>
        ))}</tbody>
      </table></div>
      <Note>{hierarchy
        ? L(lang, 'Règles appliquées par la base : on ne gère que les rôles et les personnes de niveau inférieur au sien, jamais les siens ; chaque attribution est enregistrée dans le journal d’audit. ', 'Rules enforced by the database: you only manage roles and people below your own level, never your own; every grant is recorded in the audit log. ')
        : L(lang, 'Règles appliquées par la base : seul un super administrateur attribue le rôle de super administrateur, personne ne retire ses propres rôles, chaque attribution est enregistrée dans le journal d’audit. ', 'Rules enforced by the database: only a super administrator grants the super administrator role, nobody removes their own roles, every grant is recorded in the audit log. ')}
        <a href="/admin/utilisateurs">{L(lang, 'Attribuer ou retirer un rôle', 'Grant or revoke a role')}</a></Note>
    </>
  );
}

// ---------- Sécurité : sessions ----------
async function Sessions({ s, lang, mod }) {
  const { data, error } = await s.supabase.rpc('admin_sessions', { p_limit: 300 });
  if (error || !data) return <Empty lang={lang} error />;
  const sessions = data.sessions ?? [];
  if (mod.variant === 'logins') {
    return <DataTable lang={lang} rows={data.last_sign_ins ?? []} cols={[['full_name', 'Personne', 'Person', 'text', { sub: 'email' }], ['last_sign_in_at', 'Dernière connexion', 'Last sign-in', 'datetime']]} />;
  }
  if (mod.variant === 'ips' || mod.variant === 'devices') {
    const field = mod.variant === 'ips' ? 'ip' : 'user_agent';
    const g = {};
    for (const x of sessions) { const k = x[field] || '—'; const e = (g[k] ??= { id: k, key: k, sessions: 0, people: new Set(), staff: false, last: null }); e.sessions += 1; e.people.add(x.user_id); e.staff ||= x.staff; if (!e.last || x.last_seen > e.last) e.last = x.last_seen; }
    const rows = Object.values(g).map((e) => ({ ...e, people: e.people.size })).sort((a, b) => b.sessions - a.sessions);
    return <DataTable lang={lang} rows={rows} cols={[['key', mod.variant === 'ips' ? 'Adresse IP' : 'Appareil et navigateur', mod.variant === 'ips' ? 'IP address' : 'Device and browser', mod.variant === 'ips' ? 'mono' : 'text', { clip: 90 }], ['sessions', 'Sessions', 'Sessions', 'num'], ['people', 'Personnes', 'People', 'num'], ['staff', 'Équipe', 'Staff', 'bool'], ['last', 'Dernière activité', 'Last activity', 'ago']]} />;
  }
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Sessions ouvertes', 'Open sessions'), value: num(sessions.length, lang) },
        { label: L(lang, 'Comptes avec double authentification', 'Accounts with 2FA'), value: num(data.mfa_users ?? 0, lang) },
        { label: L(lang, 'Équipe sans double authentification', 'Staff without 2FA'), value: num(data.staff_without_mfa ?? 0, lang), sub: L(lang, 'À activer pour chaque membre de l’équipe', 'To enable for every team member') },
      ]} />
      {mod.variant !== 'mfa' && (
        <DataTable lang={lang} rows={[...sessions].sort((a, b) => Number(b.staff) - Number(a.staff))} cols={[['full_name', 'Personne', 'Person', 'text', { sub: 'email' }], ['staff', 'Équipe', 'Staff', 'bool'], ['ip', 'Adresse IP', 'IP', 'mono'], ['user_agent', 'Appareil', 'Device', 'text', { clip: 60 }], ['aal', 'Niveau', 'Level', 'text'], ['last_seen', 'Dernière activité', 'Last activity', 'ago'], ['created_at', 'Ouverte le', 'Opened', 'datetime']]} />
      )}
      {mod.variant === 'mfa' && <Note>{L(lang, 'Chaque personne active la double authentification depuis son compte. Niveau « aal2 » = session confirmée par un second facteur.', 'Each person enables two-factor authentication from their account. Level “aal2” = session confirmed by a second factor.')}</Note>}
    </>
  );
}

// ---------- E · Clients ----------
async function Segments({ s, lang }) {
  const { data: g, error } = await s.supabase.rpc('admin_customer_segments');
  if (error || !g) return <Empty lang={lang} error />;
  const parts = [
    { label: L(lang, 'Jamais acheté', 'Never bought'), value: g.never_ordered }, { label: L(lang, 'Une commande', 'One order'), value: g.one_order },
    { label: L(lang, '2 à 4 commandes', '2 to 4 orders'), value: g.repeat }, { label: L(lang, '5 commandes ou plus', '5+ orders'), value: g.loyal },
  ];
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Clients actifs', 'Active customers'), value: num(g.total, lang) },
        { label: L(lang, 'Entreprises', 'Businesses'), value: num(g.business, lang) }, { label: L(lang, 'Particuliers', 'Individuals'), value: num(g.individual, lang) },
        { label: L(lang, 'Inactifs depuis 90 jours', 'Inactive for 90 days'), value: num(g.inactive_90d, lang), sub: L(lang, 'Ont déjà acheté', 'Have bought before') },
      ]} />
      <section className="g-grid">
        <Card span={6} title={L(lang, 'Clients selon leurs achats payés', 'Customers by paid purchases')}>
          <div className="g-donut-wrap"><Donut items={parts} center={{ value: num(g.total, lang), label: L(lang, 'clients', 'customers') }} /><Legend items={parts} format={(v) => num(v, lang)} /></div>
        </Card>
        <Card span={6} title={L(lang, 'Clients par pays', 'Customers by country')}>
          <HBars items={Object.entries(g.by_country ?? {}).sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ label: c, value: n }))} format={(v) => num(v, lang)} />
        </Card>
      </section>
    </>
  );
}

async function CustomerActivity({ s, lang }) {
  const [o, r, t] = await Promise.all([
    s.can('orders.read') ? s.supabase.from('orders').select('id, number, status, created_at, stores(name)').order('created_at', { ascending: false }).limit(15) : Promise.resolve({ data: [] }),
    s.can('catalog.moderate') ? s.supabase.from('reviews').select('id, rating, comment, created_at, stores(name)').order('created_at', { ascending: false }).limit(15) : Promise.resolve({ data: [] }),
    s.can('support.manage') ? s.supabase.from('support_tickets').select('id, subject, status, created_at').order('created_at', { ascending: false }).limit(15) : Promise.resolve({ data: [] }),
  ]);
  const feed = [
    ...(o.data ?? []).map((x) => ({ id: `o${x.id}`, at: x.created_at, icon: 'cart', title: L(lang, `Commande ${x.number}`, `Order ${x.number}`), sub: `${x.stores?.name ?? ''} · ${label(ORDER_STATUS, x.status, lang)}`, href: `/admin/m/invoices/${x.id}` })),
    ...(r.data ?? []).map((x) => ({ id: `r${x.id}`, at: x.created_at, icon: 'activity', title: L(lang, `Avis ${x.rating}/5`, `Review ${x.rating}/5`), sub: `${x.stores?.name ?? ''}${x.comment ? ` · ${x.comment.slice(0, 80)}` : ''}`, href: '/admin/avis' })),
    ...(t.data ?? []).map((x) => ({ id: `t${x.id}`, at: x.created_at, icon: 'headset', title: x.subject, sub: L(lang, 'Demande d’assistance', 'Support request'), href: `/admin/assistance/${x.id}` })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 40);
  return feed.length ? (
    <div className="g-card"><ul className="m-feed">{feed.map((f) => (
      <li key={f.id}><span className="g-thumb"><Icon name={f.icon} size={15} /></span><span className="g-grow" style={{ flex: 1 }}><b><a href={f.href}>{f.title}</a></b><small style={{ display: 'block', color: 'var(--c-muted)' }}>{f.sub}</small></span><small className="g-sub">{ago(f.at, lang)}</small></li>
    ))}</ul></div>
  ) : <Empty lang={lang} />;
}

// ---------- G · Produits ----------
async function Attributes({ s, lang }) {
  const { data } = await s.supabase.from('products').select('attributes').not('attributes', 'is', null).limit(2000);
  const count = {};
  for (const p of data ?? []) {
    const a = p.attributes;
    const keys = Array.isArray(a) ? a.map((x) => x?.name ?? x?.key).filter(Boolean) : a && typeof a === 'object' ? Object.keys(a) : [];
    for (const k of keys) count[k] = (count[k] ?? 0) + 1;
  }
  const rows = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ id: name, name, n }));
  return rows.length ? <DataTable lang={lang} rows={rows} cols={[['name', 'Caractéristique', 'Specification', 'text'], ['n', 'Produits', 'Products', 'num']]} /> : <Empty lang={lang} />;
}

async function Products({ s, lang }) {
  const statuses = Object.keys(PRODUCT_STATUS);
  const [counts, o, { data: viewed }] = await Promise.all([
    Promise.all(statuses.map((st) => s.supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', st))),
    s.can('dashboard.read') ? overview(s, 30) : Promise.resolve(null),
    s.supabase.from('products').select('id, title, view_count, sold_count, stores(name)').order('view_count', { ascending: false }).limit(10),
  ]);
  const items = statuses.map((st, i) => ({ label: label(PRODUCT_STATUS, st, lang), value: counts[i].count ?? 0 }));
  return (
    <section className="g-grid">
      <Card span={6} title={L(lang, 'Produits par statut', 'Products by status')}>
        <div className="g-donut-wrap"><Donut items={items} center={{ value: num(items.reduce((a, x) => a + x.value, 0), lang), label: L(lang, 'produits', 'products') }} /><Legend items={items} format={(v) => num(v, lang)} /></div>
      </Card>
      <Card span={6} title={L(lang, 'Les plus vus', 'Most viewed')}>
        {(viewed ?? []).some((p) => p.view_count > 0) ? <HBars items={viewed.filter((p) => p.view_count > 0).map((p) => ({ label: p.title, value: p.view_count }))} format={(v) => num(v, lang)} /> : <p className="g-empty-chart">{L(lang, 'Aucune consultation enregistrée.', 'No views recorded.')}</p>}
      </Card>
      {o && (
        <Card span={12} title={L(lang, 'Meilleures ventes', 'Best sellers')}>
          {(o.top_products ?? []).length ? <HBars items={o.top_products.map((p) => ({ label: `${p.title} · ${p.store}`, value: p.revenue }))} format={(v) => usd(v, lang)} /> : <p className="g-empty-chart">{L(lang, 'Le classement apparaîtra après les premières ventes payées.', 'The ranking will appear after the first paid sales.')}</p>}
        </Card>
      )}
    </section>
  );
}

async function Orders({ s, lang }) {
  const o = await overview(s, 365);
  if (!o) return <Empty lang={lang} error />;
  const { notes } = insights(o, lang, 365);
  return (
    <section className="g-grid">
      <Card span={5} lang={lang} note={notes.orders} title={L(lang, 'Commandes par statut', 'Orders by status')} sub={L(lang, 'Depuis le lancement', 'Since launch')}>
        <OrderSplit counts={o.orders_by_status} lang={lang} labelOf={(st) => label(ORDER_STATUS, st, lang)} format={(v) => num(v, lang)} />
      </Card>
      <Card span={7} lang={lang} note={notes.monthlyOrders} title={L(lang, 'Commandes par mois', 'Orders by month')} sub={MONTHS(lang)}>
        <Bars items={monthBars(o.monthly, 'orders', lang)} color="var(--c-blue)" locale={LOCALE[lang]} format={(v) => num(v, lang)} partialLast />
      </Card>
    </section>
  );
}

async function Sales({ s, lang, params }) {
  const days = [7, 30, 90, 365].includes(Number(params.periode)) ? Number(params.periode) : 30;
  const o = await overview(s, days);
  if (!o) return <Empty lang={lang} error />;
  const rows = (o.sales_daily ?? []).map((d) => ({ id: d.day, day: dateOnly(`${d.day}T12:00:00Z`, lang), cur: d.cur, prev: d.prev })).reverse();
  return (
    <>
      <nav className="g-periods" style={{ marginBottom: 12 }}>{[7, 30, 90, 365].map((d) => <a key={d} href={`?periode=${d}`} aria-current={d === days ? 'true' : undefined}>{d === 365 ? L(lang, '12 mois', '12 months') : L(lang, `${d} jours`, `${d} days`)}</a>)}</nav>
      <Card lang={lang} note={insights(o, lang, days).notes.sales} title={isWeekly(days) ? L(lang, 'Ventes payées par semaine', 'Paid sales per week') : L(lang, 'Ventes payées par jour', 'Paid sales per day')} sub={L(lang, 'En dollars US', 'In US dollars')}
        right={<div className="g-legend"><span><i style={{ background: 'var(--c-primary)' }} />{L(lang, 'Période en cours', 'Current period')}</span><span><i style={{ background: 'var(--c-prev)' }} />{L(lang, 'Période précédente', 'Previous period')}</span></div>}>
        <AreaCompare figures={false} points={o.sales_daily ?? []} locale={LOCALE[lang]} format={(v) => usd(v, lang)} labels={{ cur: L(lang, 'Période en cours', 'Current period'), prev: L(lang, 'Période précédente', 'Previous period') }} />
      </Card>
      <div style={{ marginTop: 16 }}><DataTable lang={lang} rows={rows} cols={[['day', 'Jour', 'Day', 'text'], ['cur', 'Ventes', 'Sales', 'usd'], ['prev', 'Même jour, période précédente', 'Same day, previous period', 'usd']]} /></div>
    </>
  );
}

// ---------- I · Finances ----------
async function Finance({ s, lang, mod }) {
  const { data: m, error } = await s.supabase.rpc('admin_finance_monthly', { p_months: 12 });
  if (error || !m) return <Empty lang={lang} error />;
  const sum = (k) => m.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const rows = m.map((x) => ({ ...x, id: x.month, month: monthLabel(x.month, lang) }));
  const allCols = [['month', 'Mois', 'Month', 'text'], ['revenue_usd', 'Ventes', 'Sales', 'usd'], ['commission_usd', 'Commission', 'Commission', 'usd'], ['tax_usd', 'Taxes', 'Taxes', 'usd'],
    ['shipping_usd', 'Livraison', 'Shipping', 'usd'], ['discount_usd', 'Remises', 'Discounts', 'usd'], ['refunds_usd', 'Remboursements', 'Refunds', 'usd'], ['payouts_usd', 'Versé aux vendeurs', 'Paid to sellers', 'usd'],
    ['payments_confirmed', 'Paiements confirmés', 'Confirmed payments', 'num'], ['payments_failed', 'Paiements échoués', 'Failed payments', 'num']];
  if (mod.variant === 'taxes') {
    return (
      <>
        <Stats items={[{ label: L(lang, 'Taxes collectées (12 mois)', 'Taxes collected (12 months)'), value: usd(sum('tax_usd'), lang) }]} />
        <Card lang={lang} note={monthlyNote(m, 'tax_usd', lang, { money: true })} title={L(lang, 'Taxes collectées par mois', 'Taxes collected by month')} sub={MONTHS(lang)}><Bars items={monthBars(m, 'tax_usd', lang)} color="var(--c-violet)" locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast figures={false} /></Card>
        <div style={{ marginTop: 16 }}><DataTable lang={lang} rows={rows} cols={[allCols[0], allCols[1], allCols[3]]} /></div>
      </>
    );
  }
  const cols = mod.variant === 'revenue' ? allCols.slice(0, 3) : allCols;
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Ventes (12 mois)', 'Sales (12 months)'), value: usd(sum('revenue_usd'), lang) },
        { label: L(lang, 'Commission (12 mois)', 'Commission (12 months)'), value: usd(sum('commission_usd'), lang) },
        { label: L(lang, 'Remboursé (12 mois)', 'Refunded (12 months)'), value: usd(sum('refunds_usd'), lang) },
        { label: L(lang, 'Versé aux vendeurs (12 mois)', 'Paid to sellers (12 months)'), value: usd(sum('payouts_usd'), lang) },
      ]} />
      {mod.variant !== 'accounting' && (
        <section className="g-grid">
          <Card span={6} lang={lang} note={monthlyNote(m, 'revenue_usd', lang, { money: true })} title={L(lang, 'Ventes par mois', 'Sales by month')} sub={MONTHS(lang)}><Bars items={monthBars(m, 'revenue_usd', lang)} locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast figures={false} /></Card>
          <Card span={6} lang={lang} note={monthlyNote(m, 'commission_usd', lang, { money: true })} title={L(lang, 'Commission par mois', 'Commission by month')} sub={MONTHS(lang)}><Bars items={monthBars(m, 'commission_usd', lang)} color="var(--c-amber)" locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast figures={false} /></Card>
        </section>
      )}
      <DataTable lang={lang} rows={rows} cols={cols} />
      <Note>{L(lang, 'Montants convertis en dollars US au dernier taux de change enregistré.', 'Amounts converted to US dollars at the latest recorded exchange rate.')}</Note>
    </>
  );
}

async function Methods({ s, lang }) {
  const { data } = await s.supabase.rpc('admin_reconciliation', { p_days: 365 });
  const used = new Map((data ?? []).map((r) => [r.method, r]));
  const rows = Object.keys(PAYMENT_METHOD).map((m) => ({ id: m, method: m, ...(used.get(m) ?? { confirmed: 0, pending: 0, failed: 0, confirmed_usd: 0 }) }))
    .map((r) => ({ ...r, success: ratio(r.confirmed, r.confirmed + r.failed) }));
  return (
    <>
      <DataTable lang={lang} rows={rows} cols={[['method', 'Moyen', 'Method', 'method'], ['confirmed', 'Confirmés (12 mois)', 'Confirmed (12 months)', 'num'], ['pending', 'En attente', 'Pending', 'num'], ['failed', 'Échoués', 'Failed', 'num'], ['success', 'Réussite', 'Success', 'pct'], ['confirmed_usd', 'Encaissé', 'Collected', 'usd']]} />
      <Note>{L(lang, 'Un paiement n’est jamais marqué réussi sans confirmation du prestataire ou, pour un virement, sans la référence bancaire vérifiée par l’équipe.', 'A payment is never marked successful without the provider’s confirmation or, for a bank transfer, the bank reference checked by the team.')} <a href="/admin/parametres">{L(lang, 'Configuration', 'Configuration')}</a></Note>
    </>
  );
}

// ---------- K · Logistique ----------
async function shipmentsData(s) {
  const { data } = await s.supabase.from('shipments').select('id, carrier, status, eta, proof_delivery_path, courier_id, created_at').limit(5000);
  return data ?? [];
}
async function Logistics({ s, lang }) {
  const rows = await shipmentsData(s);
  const today = new Date().toISOString().slice(0, 10);
  const by = Object.fromEntries(Object.keys(SHIPMENT_STATUS).map((k) => [k, 0]));
  for (const r of rows) by[r.status] = (by[r.status] ?? 0) + 1;
  const late = rows.filter((r) => r.eta && r.eta < today && !['delivered', 'returned', 'lost'].includes(r.status)).length;
  const delivered = rows.filter((r) => r.status === 'delivered');
  const items = Object.entries(by).filter(([, n]) => n > 0).map(([k, n]) => ({ label: label(SHIPMENT_STATUS, k, lang), value: n }));
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Envois', 'Shipments'), value: num(rows.length, lang) },
        { label: L(lang, 'En retard sur la date prévue', 'Past their ETA'), value: num(late, lang) },
        { label: L(lang, 'Livrés avec preuve', 'Delivered with proof'), value: `${num(delivered.filter((r) => r.proof_delivery_path).length, lang)} / ${num(delivered.length, lang)}` },
        { label: L(lang, 'Sans livreur affecté', 'Without courier'), value: num(rows.filter((r) => !r.courier_id && !['delivered', 'returned', 'lost'].includes(r.status)).length, lang) },
      ]} />
      <Card title={L(lang, 'Envois par statut', 'Shipments by status')}>
        {items.length ? <div className="g-donut-wrap"><Donut items={items} center={{ value: num(rows.length, lang), label: L(lang, 'envois', 'shipments') }} /><Legend items={items} format={(v) => num(v, lang)} /></div> : <p className="g-empty-chart">{L(lang, 'Aucun envoi pour l’instant.', 'No shipments yet.')}</p>}
      </Card>
    </>
  );
}
async function Carriers({ s, lang }) {
  const rows = await shipmentsData(s);
  const g = {};
  for (const r of rows) { const k = r.carrier || L(lang, 'Non précisé', 'Not specified'); const e = (g[k] ??= { id: k, carrier: k, total: 0, delivered: 0, incidents: 0 }); e.total += 1; if (r.status === 'delivered') e.delivered += 1; if (['delayed', 'lost', 'returned'].includes(r.status)) e.incidents += 1; }
  const list = Object.values(g).sort((a, b) => b.total - a.total);
  return list.length ? <DataTable lang={lang} rows={list} cols={[['carrier', 'Transporteur', 'Carrier', 'text'], ['total', 'Envois', 'Shipments', 'num'], ['delivered', 'Livrés', 'Delivered', 'num'], ['incidents', 'Incidents', 'Incidents', 'num', { warnAbove: 0 }]]} /> : <Empty lang={lang} />;
}

// ---------- L · Marketing ----------
async function Marketing({ s, lang, mod }) {
  const { data: m, error } = await s.supabase.rpc('admin_marketing_stats');
  if (error || !m) return <Empty lang={lang} error />;
  const devices = Object.entries(m.push_devices ?? {}).map(([p, n]) => ({ label: p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : p === 'web' ? 'Web' : p, value: n }));
  if (mod.variant === 'push') {
    return (
      <>
        <Stats items={[{ label: L(lang, 'Appareils inscrits', 'Registered devices'), value: num(devices.reduce((a, d) => a + d.value, 0), lang) }, ...devices.map((d) => ({ label: d.label, value: num(d.value, lang) }))]} />
        <Note>{L(lang, 'Les notifications de commande, de message et d’assistance partent déjà automatiquement. L’envoi de campagnes ciblées arrive avec le prochain module.', 'Order, message and support notifications are already sent automatically. Sending targeted campaigns comes with the next module.')}</Note>
      </>
    );
  }
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Coupons actifs', 'Active coupons'), value: `${num(m.coupons_active, lang)} / ${num(m.coupons, lang)}`, sub: L(lang, `${num(m.coupons_platform, lang)} de la plateforme`, `${num(m.coupons_platform, lang)} platform-wide`) },
        { label: L(lang, 'Coupons récupérés', 'Coupons claimed'), value: num(m.claims, lang), sub: L(lang, `${num(m.claims_used, lang)} utilisés`, `${num(m.claims_used, lang)} used`) },
        { label: L(lang, 'Remises accordées', 'Discounts granted'), value: usd(m.discount_usd, lang) },
        { label: L(lang, 'Campagnes', 'Campaigns'), value: `${num(m.campaigns_active, lang)} / ${num(m.campaigns, lang)}`, sub: L(lang, `${num(m.impressions, lang)} affichages · ${num(m.clicks, lang)} clics`, `${num(m.impressions, lang)} impressions · ${num(m.clicks, lang)} clicks`) },
        { label: L(lang, 'Produits mis en avant', 'Featured products'), value: num(m.featured_products, lang) },
        { label: L(lang, 'Produits sponsorisés', 'Sponsored products'), value: num(m.sponsored_products, lang) },
        { label: L(lang, 'Appareils joignables', 'Reachable devices'), value: num(devices.reduce((a, d) => a + d.value, 0), lang) },
      ]} />
      <div className="m-filters">
        <a href="/admin/m/coupons">{L(lang, 'Coupons', 'Coupons')}</a><a href="/admin/m/campaigns">{L(lang, 'Campagnes', 'Campaigns')}</a>
        <a href="/admin/m/featured">{L(lang, 'Mis en avant', 'Featured')}</a><a href="/admin/m/sponsored">{L(lang, 'Sponsorisés', 'Sponsored')}</a>
      </div>
    </>
  );
}

// ---------- M · Assistance ----------
async function Support({ s, lang }) {
  const { data: g, error } = await s.supabase.rpc('admin_support_stats');
  if (error || !g) return <Empty lang={lang} error />;
  const mins = g.avg_first_reply_minutes;
  const delay = mins == null ? '—' : mins < 60 ? `${mins} min` : mins < 1440 ? `${Math.round(mins / 60)} h` : L(lang, `${Math.round(mins / 1440)} j`, `${Math.round(mins / 1440)} d`);
  const items = Object.entries(g.by_status ?? {}).map(([k, n]) => ({ label: k === 'open' ? L(lang, 'Ouvertes', 'Open') : k === 'pending' ? L(lang, 'En attente du client', 'Waiting on customer') : k === 'closed' ? L(lang, 'Closes', 'Closed') : k, value: n }));
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Demandes', 'Requests'), value: num(g.total, lang), sub: L(lang, `${num(g.last_30d, lang)} sur 30 jours`, `${num(g.last_30d, lang)} over 30 days`) },
        { label: L(lang, 'Délai moyen de première réponse', 'Average first reply time'), value: delay },
        { label: L(lang, 'Répondues', 'Answered'), value: `${num(g.answered, lang)} / ${num(g.total, lang)}` },
        { label: L(lang, 'Venant de vendeurs', 'From sellers'), value: num(g.from_sellers, lang) },
        { label: L(lang, 'Plus ancienne ouverte', 'Oldest open'), value: g.oldest_open ? ago(g.oldest_open, lang) : '—' },
      ]} />
      <section className="g-grid">
        <Card span={5} title={L(lang, 'Par statut', 'By status')}>{items.length ? <div className="g-donut-wrap"><Donut items={items} size={150} /><Legend items={items} format={(v) => num(v, lang)} /></div> : <p className="g-empty-chart">{L(lang, 'Aucune demande pour l’instant.', 'No requests yet.')}</p>}</Card>
        <Card span={7} title={L(lang, 'Agents', 'Agents')}>{(g.agents ?? []).length ? <HBars items={g.agents.map((a) => ({ label: a.full_name || a.id.slice(0, 8), value: a.replies }))} format={(v) => L(lang, `${num(v, lang)} réponses`, `${num(v, lang)} replies`)} /> : <p className="g-empty-chart">{L(lang, 'Aucune réponse envoyée pour l’instant.', 'No replies sent yet.')}</p>}</Card>
      </section>
      <Note><a href="/admin/assistance">{L(lang, 'Répondre aux demandes', 'Answer requests')}</a></Note>
    </>
  );
}

// ---------- N · Sécurité ----------
async function Security({ s, lang }) {
  const [o, { data: ses }] = await Promise.all([s.can('dashboard.read') ? overview(s, 30) : Promise.resolve(null), s.supabase.rpc('admin_sessions', { p_limit: 500 })]);
  const a = o?.alerts ?? {};
  const rows = [
    ['app_errors_24h', L(lang, 'Erreurs de l’application (24 h)', 'App errors (24 h)'), '/admin/m/system-logs'], ['app_errors_fatal_24h', L(lang, 'dont graves', 'of which severe'), '/admin/m/system-logs?f=fatal'],
    ['failed_payments_7d', L(lang, 'Paiements échoués (7 j)', 'Failed payments (7 d)'), '/admin/m/payments-failed'], ['flagged_messages_7d', L(lang, 'Messages à risque (7 j)', 'Risky messages (7 d)'), '/admin/m/suspicious'],
    ['message_reports', L(lang, 'Messages signalés', 'Reported messages'), '/admin/messages?statut=signalements'], ['product_reports', L(lang, 'Produits signalés', 'Reported products'), '/admin/avis?statut=signalements'],
    ['suspended_users', L(lang, 'Comptes suspendus', 'Suspended accounts'), '/admin/m/suspended-accounts'], ['suspended_stores', L(lang, 'Boutiques suspendues', 'Suspended stores'), '/admin/boutiques?statut=suspended'],
  ];
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Sessions ouvertes', 'Open sessions'), value: ses ? num((ses.sessions ?? []).length, lang) : '—' },
        { label: L(lang, 'Comptes avec double authentification', 'Accounts with 2FA'), value: ses ? num(ses.mfa_users ?? 0, lang) : '—' },
        { label: L(lang, 'Équipe sans double authentification', 'Staff without 2FA'), value: ses ? num(ses.staff_without_mfa ?? 0, lang) : '—' },
      ]} />
      {o && (
        <div className="g-card">{rows.map(([k, t, href]) => (
          <a key={k} className={`g-alert ${Number(a[k]) > 0 ? 'bad' : 'ok'}`} href={href}><i><Icon name={Number(a[k]) > 0 ? 'alert' : 'check'} size={15} /></i><span style={{ flex: 1 }}>{t}</span><b className="g-num">{num(a[k] ?? 0, lang)}</b></a>
        ))}</div>
      )}
      <div className="m-filters" style={{ marginTop: 12 }}>
        <a href="/admin/m/sessions">{L(lang, 'Sessions', 'Sessions')}</a><a href="/admin/m/ips">{L(lang, 'Adresses IP', 'IP addresses')}</a><a href="/admin/m/devices">{L(lang, 'Appareils', 'Devices')}</a>
        <a href="/admin/m/mfa">{L(lang, 'Double authentification', 'Two-factor')}</a><a href="/admin/journal">{L(lang, 'Journal d’audit', 'Audit log')}</a>
      </div>
    </>
  );
}

// ---------- O · Rapports, P · International ----------
async function Countries({ s, lang, mod }) {
  const o = await overview(s, 30);
  if (!o) return <Empty lang={lang} error />;
  let list = o.by_country ?? [];
  if (mod.variant === 'africa') list = list.filter((c) => c.region !== 'world' && c.region !== 'asia');
  if (mod.variant === 'world') list = list.filter((c) => c.region === 'world' || c.region === 'asia');
  const rows = list.map((c) => ({ ...c, id: c.code, cname: countryName(c.name, lang) }));
  const metric = list.some((c) => Number(c.revenue) > 0) ? 'revenue' : 'customers';
  return (
    <>
      {mod.variant !== 'world' && (
        <Card lang={lang} note={insights(o, lang, 30).notes.countries} title={L(lang, 'Afrique', 'Africa')} sub={L(lang, 'Intensité selon le chiffre d’affaires, sinon selon les clients. Bordure : pays ouvert à la vente.', 'Shaded by revenue, otherwise by customers. Outline: country open for sales.')}>
          <div style={{ maxWidth: 620 }}><AfricaTiles data={Object.fromEntries(list.filter((c) => c.region !== 'world' && c.region !== 'asia').map((c) => [c.code, { value: Number(c[metric]) || 0, enabled: c.enabled, title: `${countryName(c.name, lang)} — ${usd(c.revenue, lang)}` }]))} /></div>
        </Card>
      )}
      <div style={{ marginTop: 16 }}>
        <DataTable lang={lang} rows={rows} cols={[['code', 'Code', 'Code', 'code'], ['cname', 'Pays', 'Country', 'text'], ['enabled', 'Ouvert', 'Open', 'bool'], ['revenue', 'Ventes (USD)', 'Sales (USD)', 'usd'], ['orders', 'Commandes', 'Orders', 'num'], ['customers', 'Clients', 'Customers', 'num'], ['stores', 'Boutiques', 'Stores', 'num']]} />
      </div>
    </>
  );
}

async function Exports({ s, lang, mod }) {
  if (mod.variant === 'reports') {
    const reports = ['report-sales', 'report-revenue', 'seller-performance', 'report-customers', 'report-products', 'report-orders', 'accounting', 'logistics-reports', 'report-marketing', 'staff-activity', 'report-countries', 'exports'];
    return <div className="g-pending">{reports.filter((k) => MODULE_META[k] && s.can(MODULE_META[k].perm)).map((k) => <a key={k} href={`/admin/m/${k}`}><b style={{ fontSize: 15 }}>{MODULE_META[k][lang]}</b><span>{MODULES[k]?.desc?.[lang] ?? ''}</span></a>)}</div>;
  }
  const rows = Object.entries(MODULE_META)
    .filter(([k, m]) => { const x = MODULES[k]; return x && ['table', 'people', 'rpc', 'rows'].includes(x.kind) && s.can(m.perm); })
    .map(([k, m]) => ({ id: k, name: m[lang], section: m.section[lang], k }));
  return (
    <>
      {s.can('dashboard.read') && <p><a className="m-btn primary" href="/admin/export?type=overview&periode=30"><Icon name="download" size={16} />{L(lang, 'Synthèse de la vue d’ensemble (CSV)', 'Overview summary (CSV)')}</a></p>}
      <DataTable lang={lang} rows={rows} cols={[['section', 'Section', 'Section', 'text'], ['name', 'Données', 'Data', 'link', { href: (r) => `/admin/m/${r.k}` }]]}
        rowAction={(r) => <a className="m-btn" href={`/admin/export?m=${r.k}`}><Icon name="download" size={15} />CSV</a>} />
      <Note>{L(lang, 'Le fichier CSV s’ouvre dans Excel ou Google Sheets (jusqu’à 5 000 lignes par export). Pour un PDF, ouvrez la page puis « Imprimer ou PDF ».', 'The CSV file opens in Excel or Google Sheets (up to 5,000 rows per export). For a PDF, open the page then “Print or PDF”.')}</Note>
    </>
  );
}

async function Currencies({ s, lang }) {
  const [{ data: cur }, { data: rates }] = await Promise.all([
    s.supabase.from('currencies').select('code, name, decimals, enabled').order('code'),
    s.supabase.from('exchange_rates').select('base, quote, rate, source, fetched_at').order('fetched_at', { ascending: false }).limit(300),
  ]);
  const latest = new Map();
  for (const r of rates ?? []) { const k = `${r.base}/${r.quote}`; if (!latest.has(k)) latest.set(k, r); }
  return (
    <>
      <DataTable lang={lang} rows={(cur ?? []).map((c) => ({ ...c, id: c.code }))} cols={[['code', 'Code', 'Code', 'mono'], ['name', 'Devise', 'Currency', 'jsonname'], ['decimals', 'Décimales', 'Decimals', 'num'], ['enabled', 'Active', 'Enabled', 'bool']]} />
      <h2 className="m-section-title">{L(lang, 'Derniers taux de change', 'Latest exchange rates')}</h2>
      {latest.size ? <DataTable lang={lang} rows={[...latest.values()].map((r) => ({ ...r, id: `${r.base}/${r.quote}`, pair: `${r.base} → ${r.quote}` }))} cols={[['pair', 'Paire', 'Pair', 'mono'], ['rate', 'Taux', 'Rate', 'num', { digits: 6 }], ['source', 'Source', 'Source', 'text'], ['fetched_at', 'Enregistré', 'Recorded', 'datetime']]} /> : <Empty lang={lang} />}
      <Note><a href="/admin/parametres">{L(lang, 'Enregistrer un nouveau taux', 'Record a new rate')}</a></Note>
    </>
  );
}

async function Timezones({ s, lang }) {
  const { data } = await s.supabase.from('stores').select('timezone').limit(5000);
  const g = {};
  for (const r of data ?? []) { const k = r.timezone || L(lang, 'Non précisé', 'Not specified'); g[k] = (g[k] ?? 0) + 1; }
  return (
    <>
      <Stats items={[{ label: L(lang, 'Fuseau de la plateforme', 'Platform time zone'), value: 'Africa/Kinshasa', sub: 'UTC+01:00' }]} />
      <Card title={L(lang, 'Boutiques par fuseau horaire', 'Stores by time zone')}>{Object.keys(g).length ? <HBars items={Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v }))} format={(v) => num(v, lang)} /> : <p className="g-empty-chart">{L(lang, 'Aucune boutique.', 'No stores.')}</p>}</Card>
    </>
  );
}

async function Localization({ s, lang }) {
  const [{ data: langs }, { data: cur }, { data: countries }] = await Promise.all([
    s.supabase.from('languages').select('code, name, enabled').order('sort'), s.supabase.from('currencies').select('code, enabled'),
    s.supabase.from('countries').select('code, name, currency, enabled').eq('enabled', true).order('code'),
  ]);
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Langues', 'Languages'), value: (langs ?? []).filter((l) => l.enabled).map((l) => l.code.toUpperCase()).join(' · ') || '—', sub: L(lang, 'Traduction automatique des messages entre ces langues', 'Automatic message translation between these languages') },
        { label: L(lang, 'Devises actives', 'Active currencies'), value: num((cur ?? []).filter((c) => c.enabled).length, lang) },
        { label: L(lang, 'Pays ouverts', 'Open countries'), value: num((countries ?? []).length, lang) },
      ]} />
      <DataTable lang={lang} rows={(countries ?? []).map((c) => ({ ...c, id: c.code }))} cols={[['code', 'Pays', 'Country', 'code'], ['name', 'Nom', 'Name', 'jsonname'], ['currency', 'Devise affichée par défaut', 'Default currency', 'mono']]} />
    </>
  );
}

function Pages({ lang }) {
  const pages = [
    ['/', L(lang, 'Accueil du site', 'Website home')], ['/p/<id>', L(lang, 'Fiche produit partagée', 'Shared product page')], ['/b/<id>', L(lang, 'Vitrine de boutique partagée', 'Shared storefront')],
    ['/connexion', L(lang, 'Connexion à l’espace vendeur et à la console', 'Sign-in to seller space and console')], ['/conditions', L(lang, 'Conditions d’utilisation', 'Terms of use')],
    ['/confidentialite', L(lang, 'Politique de confidentialité', 'Privacy policy')], ['/suppression-compte', L(lang, 'Suppression du compte', 'Account deletion')], ['/vendeur', L(lang, 'Espace vendeur', 'Seller space')],
  ];
  return (
    <>
      <DataTable lang={lang} rows={pages.map(([path, name]) => ({ id: path, path, name }))} cols={[['path', 'Adresse', 'Path', 'link', { href: (r) => (r.path.includes('<') ? null : r.path), external: true }], ['name', 'Page', 'Page', 'text']]} />
      <Note>{L(lang, 'Les textes juridiques doivent être relus par un juriste et compléter l’identité légale de l’entreprise.', 'Legal texts must be reviewed by a lawyer and include the company’s legal identity.')}</Note>
    </>
  );
}

async function Storage({ s, lang }) {
  const { data, error } = await s.supabase.rpc('admin_storage_stats');
  if (error || !data) return <Empty lang={lang} error />;
  const b = data.buckets ?? [];
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Fichiers', 'Files'), value: num(b.reduce((a, x) => a + Number(x.files), 0), lang) },
        { label: L(lang, 'Espace utilisé', 'Space used'), value: bytes(b.reduce((a, x) => a + Number(x.bytes), 0), lang) },
      ]} />
      <DataTable lang={lang} rows={b.map((x) => ({ ...x, id: x.bucket, size: bytes(x.bytes, lang) }))} cols={[['bucket', 'Espace', 'Bucket', 'mono'], ['public', 'Public', 'Public', 'bool'], ['files', 'Fichiers', 'Files', 'num'], ['size', 'Taille', 'Size', 'text'], ['last_upload', 'Dernier envoi', 'Last upload', 'ago']]} />
      <h2 className="m-section-title">{L(lang, 'Derniers fichiers envoyés', 'Latest uploads')}</h2>
      <DataTable lang={lang} rows={(data.recent ?? []).map((x, i) => ({ ...x, id: i, size: bytes(x.bytes, lang) }))} cols={[['bucket', 'Espace', 'Bucket', 'mono'], ['name', 'Fichier', 'File', 'mono'], ['mime', 'Type', 'Type', 'text'], ['size', 'Taille', 'Size', 'text'], ['created_at', 'Envoyé', 'Uploaded', 'ago']]} />
    </>
  );
}

function Identity({ lang }) {
  const colors = [['#D5053F', L(lang, 'Rouge framboise (logo)', 'Raspberry red (logo)')], ['#A10230', L(lang, 'Framboise foncé', 'Deep raspberry')], ['#DB5278', L(lang, 'Rose', 'Rose')], ['#000000', L(lang, 'Encre', 'Ink')], ['#F6F4F5', L(lang, 'Papier', 'Paper')]];
  return (
    <>
      <section className="g-grid">
        <Card span={4} title={L(lang, 'Logo', 'Logo')}>
          <img src="/icon.png" alt="Elengi Mall" width="120" height="120" style={{ borderRadius: 24 }} />
          <Note>{L(lang, 'Logo fourni par Elengi Mall, utilisé tel quel (aucune modification).', 'Logo supplied by Elengi Mall, used as is (no changes).')}</Note>
        </Card>
        <Card span={8} title={L(lang, 'Couleurs', 'Colors')} sub={L(lang, 'Extraites du logo, utilisées dans l’application, le site et la console', 'Taken from the logo, used in the app, the website and the console')}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{colors.map(([c, n]) => <span key={c} className="m-swatch"><i style={{ background: c, border: '1px solid var(--c-line)' }} /><span><b>{n}</b><br /><code>{c}</code></span></span>)}</div>
          <dl className="m-kv" style={{ marginTop: 16 }}>
            <dt>{L(lang, 'Nom', 'Name')}</dt><dd>Elengi Mall</dd>
            <dt>{L(lang, 'Polices', 'Typefaces')}</dt><dd>Saira ({L(lang, 'titres', 'headings')}) · Figtree ({L(lang, 'textes', 'body')})</dd>
          </dl>
        </Card>
      </section>
    </>
  );
}

// ---------- Mises à jour : ce qui est en ligne sur Android, iPhone et la console ----------
async function App({ s, lang }) {
  const [{ data: v }, { data: fb }, live] = await Promise.all([
    s.supabase.rpc('admin_app_versions'),
    s.can('support.manage') ? s.supabase.from('app_feedback').select('id, rating, comment, app_version, platform, created_at').order('created_at', { ascending: false }).limit(20) : Promise.resolve({ data: null }),
    liveVersions(),
  ]);
  const { android, iphone, releases, commit } = live;
  const late = iphone.state === 'late';
  const day = (d) => (d ? new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long' }).format(new Date(d)) : '');
  const cards = [
    { key: 'android', icon: 'phone', name: 'Android', version: android ? android.version : '—', tone: android ? 'good' : 'wait', state: android ? L(lang, 'En ligne', 'Live') : L(lang, 'Information indisponible', 'Not available'),
      text: android ? L(lang, `Publiée le ${day(android.date)}, numéro ${android.build}, ${bytes(android.size, lang)}.`, `Published on ${day(android.date)}, build ${android.build}, ${bytes(android.size, lang)}.`) : L(lang, 'GitHub ne répond pas pour le moment. Rechargez la page dans quelques minutes.', 'GitHub is not answering right now. Reload the page in a few minutes.'),
      href: APK_URL, action: L(lang, 'Télécharger l’application', 'Download the app') },
    { key: 'iphone', icon: 'globe', name: L(lang, 'iPhone (application web)', 'iPhone (web app)'), version: iphone.version ?? (late ? L(lang, 'Avant 5.4', 'Before 5.4') : '—'), tone: late ? 'bad' : iphone.state === 'ok' ? 'good' : 'wait',
      state: late ? L(lang, 'En retard', 'Behind') : iphone.state === 'ok' ? L(lang, 'À jour', 'Up to date') : L(lang, 'Information indisponible', 'Not available'),
      text: late ? L(lang, 'Les utilisateurs d’iPhone n’ont pas la dernière version. Dans Vercel, projet elengi-mall-app, ouvrez le dernier déploiement puis « Promote to Production ».', 'iPhone users do not have the latest version. In Vercel, project elengi-mall-app, open the latest deployment, then “Promote to Production”.')
        : iphone.state === 'ok' ? L(lang, `Même version qu’Android${iphone.date ? `, en ligne depuis le ${day(iphone.date)}` : ''}.`, `Same version as Android${iphone.date ? `, live since ${day(iphone.date)}` : ''}.`) : L(lang, 'L’application web ne répond pas pour le moment.', 'The web app is not answering right now.'),
      href: IPHONE_URL, action: L(lang, 'Ouvrir l’application web', 'Open the web app') },
    { key: 'console', icon: 'grid', name: L(lang, 'Consoles (équipe et vendeurs)', 'Consoles (team and sellers)'), version: commit ?? L(lang, 'Locale', 'Local'), tone: 'good', state: L(lang, 'Vous l’utilisez', 'You are using it'),
      text: L(lang, 'Mises à jour en même temps que le site : rien à installer.', 'Updated together with the website: nothing to install.') },
  ];
  const last = releases.slice(0, 8);
  return (
    <>
      <div className="v-cards">
        {cards.map((c) => (
          <article key={c.key} className="g-card">
            <div className="g-kpi-top"><span className="g-kpi-label">{c.name}</span><span className="g-kpi-icon"><Icon name={c.icon} size={17} /></span></div>
            <p className="v-num">{c.version} <span className={`pill ${c.tone}`}>{c.state}</span></p>
            <p className="v-text">{c.text}</p>
            {c.href && <a className="g-link" href={c.href} target="_blank" rel="noreferrer">{c.action}</a>}
          </article>
        ))}
      </div>
      <section className="g-grid">
        <Card span={7} lang={lang} title={L(lang, 'Téléchargements Android par version', 'Android downloads by version')} sub={L(lang, 'Un même téléphone peut télécharger plusieurs fois', 'The same phone can download more than once')}
          note={android ? L(lang, `La version ${android.version} (${android.build}) compte ${num(android.downloads, lang)} téléchargement${android.downloads > 1 ? 's' : ''} depuis le ${day(android.date)}.`, `Version ${android.version} (${android.build}) has ${num(android.downloads, lang)} download${android.downloads === 1 ? '' : 's'} since ${day(android.date)}.`) : null}>
          {last.length ? <HBars items={last.map((r) => ({ label: `${r.version} (${r.build}) · ${day(r.date)}`, value: r.downloads }))} format={(x) => num(x, lang)} /> : <p className="g-empty-chart">{L(lang, 'Information indisponible pour le moment.', 'Not available right now.')}</p>}
        </Card>
        <Card span={5} title={L(lang, 'Avis des utilisateurs', 'User ratings')}>
          {v?.rating ? <p className="v-num">{new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 }).format(v.rating)} / 5</p> : null}
          <p className="v-text">{Number(v?.ratings) > 0 ? L(lang, `Moyenne de ${num(v.ratings, lang)} avis envoyés depuis l’application.`, `Average of ${num(v.ratings, lang)} ratings sent from the app.`) : L(lang, 'Aucun avis reçu pour l’instant.', 'No ratings yet.')}</p>
        </Card>
      </section>
      <h2 className="m-section-title">{L(lang, 'Versions vues sur les téléphones', 'Versions seen on phones')}</h2>
      {(v?.versions ?? []).length ? <DataTable lang={lang} rows={v.versions.map((x, i) => ({ ...x, id: i }))} cols={[['app_version', 'Version', 'Version', 'mono'], ['platform', 'Système', 'Platform', 'text'], ['errors', 'Erreurs', 'Errors', 'num'], ['fatal', 'Graves', 'Severe', 'num', { warnAbove: 0 }], ['feedback', 'Avis', 'Feedback', 'num'], ['last_seen', 'Vue', 'Seen', 'ago']]} /> : <Empty lang={lang} />}
      {fb && (
        <>
          <h2 className="m-section-title">{L(lang, 'Derniers avis sur l’application', 'Latest app feedback')}</h2>
          {fb.length ? <DataTable lang={lang} rows={fb} cols={[['rating', 'Note', 'Rating', 'num'], ['comment', 'Commentaire', 'Comment', 'text', { clip: 140 }], ['app_version', 'Version', 'Version', 'mono'], ['created_at', 'Reçu', 'Received', 'ago']]} /> : <Empty lang={lang} />}
        </>
      )}
    </>
  );
}

async function Integrations({ s, lang }) {
  const [ai, { count: push }] = await Promise.all([aiStatus(s.supabase), s.supabase.from('push_tokens').select('user_id', { count: 'exact', head: true })]);
  const ok = (b) => (b ? <span className="pill good">{L(lang, 'Branché', 'Connected')}</span> : <span className="pill wait">{L(lang, 'À configurer', 'To set up')}</span>);
  const rows = [
    ['Supabase', L(lang, 'Base de données, comptes, fichiers, temps réel', 'Database, accounts, files, realtime'), true],
    ['Vercel', L(lang, 'Hébergement du site et de la console', 'Website and console hosting'), true],
    ['GitHub', L(lang, 'Code source et publication de l’application Android', 'Source code and Android app publishing'), true],
    ['Expo', L(lang, 'Application Android et iPhone, notifications push', 'Android and iPhone app, push notifications'), true],
    [L(lang, 'IA (Anthropic)', 'AI (Anthropic)'), L(lang, 'Assistant des boutiques, mode IA, traduction', 'Store assistant, AI mode, translation'), !!ai?.assistant],
    [L(lang, 'Transcription vocale', 'Voice transcription'), L(lang, 'Recherche et messages vocaux en texte', 'Voice search and voice messages to text'), !!ai?.transcribe],
    [L(lang, 'Prestataire Mobile Money / carte', 'Mobile Money / card provider'), L(lang, 'Aucun branché : les virements sont confirmés par l’équipe avec leur référence bancaire', 'None connected: transfers are confirmed by the team with their bank reference'), false],
    [L(lang, 'SMS', 'SMS'), L(lang, 'Aucun prestataire branché', 'No provider connected'), false],
  ];
  return (
    <>
      <div className="m-tablewrap"><table className="m-table">
        <thead><tr><th>{L(lang, 'Service', 'Service')}</th><th>{L(lang, 'Rôle', 'Role')}</th><th>{L(lang, 'État', 'State')}</th></tr></thead>
        <tbody>{rows.map(([n, r, b]) => <tr key={n}><td><b>{n}</b></td><td>{r}</td><td>{ok(b)}</td></tr>)}</tbody>
      </table></div>
      <Note>{L(lang, `Appareils inscrits aux notifications : ${num(push ?? 0, lang)}. Les clés des services se règlent dans les secrets Supabase, jamais dans le code.`, `Devices registered for notifications: ${num(push ?? 0, lang)}. Service keys are set in Supabase secrets, never in code.`)}</Note>
    </>
  );
}

async function Database({ s, lang }) {
  const { data, error } = await s.supabase.rpc('admin_database_stats');
  if (error || !data) return <Empty lang={lang} error />;
  return (
    <>
      <Stats items={[
        { label: L(lang, 'Taille de la base', 'Database size'), value: bytes(data.database_bytes, lang) },
        { label: L(lang, 'Tables', 'Tables'), value: num((data.tables ?? []).length, lang) },
        { label: L(lang, 'Connexions en cours', 'Open connections'), value: num(data.connections, lang) },
        { label: 'PostgreSQL', value: String(data.version ?? '').split(' ')[1] ?? '—' },
      ]} />
      <DataTable lang={lang} rows={(data.tables ?? []).map((t) => ({ ...t, id: t.name, size: bytes(t.bytes, lang), rows: Math.max(0, t.rows_estimate) }))} cols={[['name', 'Table', 'Table', 'mono'], ['rows', 'Lignes (estimation)', 'Rows (estimate)', 'num'], ['size', 'Taille', 'Size', 'text']]} />
    </>
  );
}

// ---------- Finances : retraits des vendeurs et versements (double validation, migrations 0016, 0017 et 0019) ----------
// Équivalent USD calculé comme private.to_usd : taux direct, sinon taux inverse, sinon inconnu (null)
function toUsd(amount, cur, rates) {
  const a = Number(amount);
  if (cur === 'USD') return a;
  const d = rates.find((r) => r.base === cur && r.quote === 'USD');
  if (d) return a * Number(d.rate);
  const i = rates.find((r) => r.base === 'USD' && r.quote === cur);
  return i && Number(i.rate) ? a / Number(i.rate) : null;
}
const RELEASE_RULE = {
  dual: { fr: 'Seconde validation', en: 'Second approval', tone: 'wait' },
  single: { fr: 'Validation simple', en: 'Single approval', tone: 'neutral' },
};
const RELEASE_DECISION = {
  approved: { fr: 'Validé par une seconde personne', en: 'Approved by a second person', tone: 'good' },
  single: { fr: 'Versé sous le seuil', en: 'Released under the threshold', tone: 'neutral' },
  rejected: { fr: 'Refusé', en: 'Rejected', tone: 'bad' },
};
// Coordonnées complètes du compte à créditer : l'équipe finance en a besoin pour faire le virement
function accountFields(a) {
  if (!a) return { account: null, holder: null };
  const parts = [accountName(a), accountNumber(a, true), a.kind === 'bank' && a.swift ? `SWIFT ${a.swift}` : null].filter(Boolean);
  return { account: parts.join(' · '), holder: a.holder };
}

// En-tête d'une demande : boutique, montant et règle de validation
function WHead({ r, lang, sub }) {
  return (
    <div className="w-item-head">
      <div><b><a href={`/admin/boutiques/${r.store_id}`}>{r.store}</a></b><small>{sub}</small></div>
      <div className="w-item-amt">
        <b>{money(r.amount, r.currency, lang)}</b>
        <small>{r.currency !== 'USD' ? (r.usd != null ? `≈ ${usd(r.usd, lang)} · ` : L(lang, 'Taux inconnu · ', 'Unknown rate · ')) : ''}<span className={`pill ${RELEASE_RULE[r.rule].tone}`}>{RELEASE_RULE[r.rule][lang]}</span></small>
      </div>
    </div>
  );
}
// Coordonnées complètes du compte à créditer, pour faire le virement sans recopier ailleurs
function Dest({ a, lang, reference }) {
  if (!a) return <p className="w-warn">{L(lang, 'Compte introuvable : contactez le vendeur.', 'Account not found: contact the seller.')}</p>;
  const bank = a.kind === 'bank';
  return (
    <dl className="w-dest">
      <dt>{bank ? L(lang, 'Banque', 'Bank') : L(lang, 'Opérateur', 'Operator')}</dt><dd>{accountName(a)}{bank && a.swift ? <> · SWIFT <code>{a.swift}</code></> : null}</dd>
      <dt>{bank ? L(lang, 'Compte', 'Account') : L(lang, 'Numéro', 'Number')}</dt><dd><code className="w-code">{accountNumber(a, true)}</code></dd>
      <dt>{L(lang, 'Titulaire', 'Holder')}</dt><dd>{a.holder}</dd>
      {reference ? <><dt>{L(lang, 'Référence', 'Reference')}</dt><dd><code className="w-code">{reference}</code></dd></> : null}
    </dl>
  );
}

async function Withdrawals({ s, lang, mod }) {
  const back = `/admin/m/${mod.key}`;
  const PO = 'amount, currency, store_id, stores(name), orders(number)';
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [setting, ready, pending, history, rates, reqs, day] = await Promise.all([
    s.supabase.from('platform_settings').select('value').eq('key', 'payout_dual_approval_usd').maybeSingle(),
    s.supabase.from('payouts').select(`id, created_at, ${PO}`).eq('status', 'releasable').order('created_at').limit(200),
    s.supabase.from('payout_releases').select(`id, payout_id, reference, requested_by, requested_at, payouts(${PO})`).eq('status', 'pending').order('requested_at').limit(200),
    s.supabase.from('payout_releases').select(`id, reference, requested_by, decided_by, decided_at, status, note, payouts(${PO})`).neq('status', 'pending').order('decided_at', { ascending: false }).limit(50),
    s.supabase.from('latest_exchange_rates').select('base, quote, rate'),
    s.supabase.from('withdrawal_requests').select('id, store_id, amount, currency, status, requested_at, requested_by, paid_reference, paid_by, paid_at, note, payout_ids, stores(name), payout_accounts(kind, holder, bank_name, account_number, swift, operator, phone)')
      .in('status', ['requested', 'awaiting_approval']).order('requested_at').limit(200),
    s.supabase.from('payout_releases').select('requested_by, decided_by, payouts(amount, currency, store_id)').eq('status', 'approved').gte('decided_at', since).limit(2000),
  ]);
  if (ready.error || pending.error || reqs.error) return <Empty lang={lang} error />;
  const limit = typeof setting.data?.value === 'number' ? setting.data.value : 1000;
  const fx = rates.data ?? [];
  const pend = pending.data ?? [];
  const hist = history.data ?? [];
  const open = reqs.data ?? [];
  // Cumul libéré par une seule personne sur 24 heures, par boutique (même règle que private.single_released_usd)
  const single = {};
  for (const r of day.data ?? []) {
    if (r.decided_by !== r.requested_by || !r.payouts) continue;
    const v = toUsd(r.payouts.amount, r.payouts.currency, fx);
    single[r.payouts.store_id] = (single[r.payouts.store_id] ?? 0) + (v ?? 0);
  }
  const ruleFor = (usdValue, storeId) => (usdValue == null || usdValue + (single[storeId] ?? 0) >= limit ? 'dual' : 'single');
  const ids = [...new Set([...pend, ...hist, ...open].flatMap((r) => [r.requested_by, r.decided_by, r.paid_by]).filter(Boolean))];
  const { data: people } = ids.length ? await s.supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  const who = (id) => (!id ? '' : id === s.user.id ? L(lang, 'Vous', 'You') : names[id] || L(lang, 'Membre de l’équipe', 'Team member'));
  const flat = (r, po) => ({ order: po?.orders?.number, store: po?.stores?.name, amount: po?.amount, currency: po?.currency, usd: po ? toUsd(po.amount, po.currency, fx) : null });
  const reserved = new Set(open.flatMap((w) => w.payout_ids ?? []));
  const waiting = new Set(pend.map((r) => r.payout_id));
  const toApprove = pend.map((r) => ({ ...r, ...flat(r, r.payouts), requester: who(r.requested_by) }));
  const toRelease = (ready.data ?? []).filter((p) => !waiting.has(p.id) && !reserved.has(p.id)).map((p) => {
    const row = { ...p, ...flat(p, p) };
    return { ...row, rule: ruleFor(row.usd, p.store_id) };
  });
  const done = hist.map((r) => ({
    ...r, ...flat(r, r.payouts), requester: who(r.requested_by), decider: who(r.decided_by),
    decision: r.status === 'approved' && r.decided_by === r.requested_by ? 'single' : r.status,
  }));
  const wRow = (w) => {
    const usdValue = toUsd(w.amount, w.currency, fx);
    return { ...w, store: w.stores?.name, orders: (w.payout_ids ?? []).length, usd: usdValue, rule: ruleFor(usdValue, w.store_id), payer: who(w.paid_by), ...accountFields(w.payout_accounts) };
  };
  const wToPay = open.filter((w) => w.status === 'requested').map(wRow);
  const wToApprove = open.filter((w) => w.status === 'awaiting_approval').map(wRow);
  const fmtLimit = new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(limit);
  const ORDER = ['order', 'Commande', 'Order', 'text', { sub: 'store' }];
  const STORE = ['store', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.store_id}` }];
  const AMOUNT = ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }];
  const USD = ['usd', 'Équivalent USD', 'USD equivalent', 'usd', { empty: { fr: 'Taux inconnu', en: 'Unknown rate' } }];
  const ACCOUNT = ['account', 'Compte à créditer', 'Account to credit', 'text', { sub: 'holder' }];
  const refField = (lbl) => (
    <input type="text" name="reference" className="m-ref" required minLength={4} maxLength={120} placeholder={lbl} aria-label={lbl} />
  );

  return (
    <>
      <Stats items={[
        { label: L(lang, 'Retraits demandés à payer', 'Requested withdrawals to pay'), value: num(wToPay.length, lang), sub: L(lang, 'Demandés par les vendeurs', 'Requested by sellers') },
        { label: L(lang, 'En attente d’une seconde personne', 'Waiting for a second person'), value: num(wToApprove.length + toApprove.length, lang) },
        { label: L(lang, 'Versements individuels prêts', 'Individual payouts ready'), value: num(toRelease.length, lang) },
        { label: L(lang, 'Seuil de double validation', 'Dual approval threshold'), value: fmtLimit, sub: L(lang, 'Cumulé sur 24 h pour chaque boutique', 'Added up over 24 h for each store') },
      ]} />
      <div className="g-grid">
        <Card title={L(lang, 'Retraits demandés par les vendeurs', 'Withdrawals requested by sellers')}
          sub={L(lang, 'Faites le virement vers le compte indiqué, puis saisissez sa référence. Sous le seuil, le retrait est marqué payé et le vendeur prévenu ; au-delà, une seconde personne valide.', 'Make the transfer to the account shown, then enter its reference. Under the threshold the withdrawal is marked paid and the seller notified; above it, a second person approves.')}>
          {wToPay.length ? (
            <ul className="w-list">
              {wToPay.map((r) => (
                <li key={r.id} className="w-item">
                  <WHead r={r} lang={lang} sub={L(lang, `${num(r.orders, lang)} commande${r.orders > 1 ? 's' : ''} · demandé ${ago(r.requested_at, lang)}`, `${num(r.orders, lang)} order${r.orders > 1 ? 's' : ''} · requested ${ago(r.requested_at, lang)}`)} />
                  <Dest a={r.payout_accounts} lang={lang} />
                  {r.note && <p className="w-warn"><Icon name="alert" size={14} /> {L(lang, 'Dernier paiement refusé', 'Last payment rejected')} : {r.note}</p>}
                  <form action={payWithdrawal} className="w-pay">
                    <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} />
                    {refField(L(lang, 'Référence du virement effectué', 'Reference of the transfer made'))}
                    <button className={`m-btn${r.rule === 'single' ? ' primary' : ''}`} type="submit">{r.rule === 'dual' ? L(lang, 'Enregistrer et demander la validation', 'Save and request approval') : L(lang, 'Marquer payé', 'Mark paid')}</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : <p className="g-note">{L(lang, 'Aucune demande de retrait à payer. Les vendeurs demandent leurs retraits depuis Finances → Reversements de leur espace.', 'No withdrawal request to pay. Sellers request withdrawals from Finance → Payouts in their space.')}</p>}
        </Card>
        <Card title={L(lang, 'En attente d’une seconde validation', 'Waiting for a second approval')}
          sub={L(lang, 'Vérifiez la référence sur le relevé bancaire ou Mobile Money avant de valider. La personne qui a fait le virement ne peut pas le valider.', 'Check the reference on the bank or mobile money statement before approving. The person who made the transfer cannot approve it.')}>
          {wToApprove.length || toApprove.length ? (
            <>
              {wToApprove.length > 0 && (
                <ul className="w-list">
                  {wToApprove.map((r) => (
                    <li key={r.id} className="w-item">
                      <WHead r={r} lang={lang} sub={L(lang, `Viré par ${r.payer} ${ago(r.paid_at, lang)}`, `Transferred by ${r.payer} ${ago(r.paid_at, lang)}`)} />
                      <Dest a={r.payout_accounts} lang={lang} reference={r.paid_reference} />
                      {r.paid_by === s.user.id ? (
                        <p className="g-note" style={{ margin: 0 }}>{L(lang, 'Vous avez fait ce virement : une autre personne doit le valider.', 'You made this transfer: another person must approve it.')}</p>
                      ) : (
                        <div className="w-pay">
                          <form action={decideWithdrawal} className="m-inline">
                            <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="approve" />
                            <button className="m-btn primary" type="submit">{L(lang, 'Valider le retrait', 'Approve withdrawal')}</button>
                          </form>
                          <form action={decideWithdrawal} className="w-pay w-grow">
                            <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="reject" />
                            <input type="text" name="note" required maxLength={500} placeholder={L(lang, 'Raison du refus (référence introuvable…)', 'Reason for rejection (reference not found…)')} aria-label={L(lang, 'Raison du refus', 'Reason for rejection')} />
                            <button className="m-btn" type="submit">{L(lang, 'Refuser', 'Reject')}</button>
                          </form>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {toApprove.length > 0 && (
                <div style={{ marginTop: wToApprove.length ? 12 : 0 }}>
                  <DataTable lang={lang} rows={toApprove}
                    cols={[ORDER, AMOUNT, USD, ['reference', 'Référence du virement', 'Transfer reference', 'mono'], ['requester', 'Demandé par', 'Requested by', 'text'], ['requested_at', 'Demandé', 'Requested', 'ago']]}
                    rowAction={(r) => (r.requested_by === s.user.id ? (
                      <span className="sub">{L(lang, 'Une autre personne doit valider', 'Another person must approve')}</span>
                    ) : (
                      <div className="m-actions">
                        <form action={decidePayoutRelease} className="m-inline">
                          <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="approve" />
                          <button className="m-btn primary" type="submit">{L(lang, 'Valider le versement', 'Approve payout')}</button>
                        </form>
                        <form action={decidePayoutRelease} className="m-inline">
                          <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="reject" />
                          <input type="text" name="note" required maxLength={500} placeholder={L(lang, 'Raison du refus', 'Reason for rejection')} aria-label={L(lang, 'Raison du refus', 'Reason for rejection')} />
                          <button className="m-btn" type="submit">{L(lang, 'Refuser', 'Reject')}</button>
                        </form>
                      </div>
                    ))} />
                </div>
              )}
            </>
          ) : <p className="g-note">{L(lang, 'Rien n’attend de validation.', 'Nothing is waiting for approval.')}</p>}
        </Card>
        <Card title={L(lang, 'Versements individuels prêts', 'Individual payouts ready')}
          sub={L(lang, 'Montants libérables que le vendeur n’a pas encore demandés. Faites le virement, puis saisissez sa référence.', 'Releasable amounts the seller has not requested yet. Make the transfer, then enter its reference.')}>
          {toRelease.length ? (
            <DataTable lang={lang} rows={toRelease}
              cols={[ORDER, AMOUNT, USD, ['rule', 'Validation', 'Approval', 'status', { map: RELEASE_RULE }], ['created_at', 'Créé le', 'Created', 'date']]}
              rowAction={(r) => (
                <form action={requestPayoutRelease} className="m-inline">
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} />
                  {refField(L(lang, 'Référence du virement', 'Transfer reference'))}
                  <button className="m-btn" type="submit">{r.rule === 'dual' ? L(lang, 'Demander la validation', 'Request approval') : L(lang, 'Marquer versé', 'Mark released')}</button>
                </form>
              )} />
          ) : <p className="g-note">{L(lang, 'Aucun versement libérable hors des demandes des vendeurs. Un montant devient libérable une fois la commande livrée.', 'No releasable payout outside seller requests. An amount becomes releasable once the order is delivered.')}</p>}
        </Card>
        <Card title={L(lang, 'Historique des décisions', 'Decision history')} sub={L(lang, 'Les 50 dernières, aussi enregistrées dans le journal d’audit. Retraits payés : Finances → Retraits des vendeurs.', 'The latest 50, also recorded in the audit log. Paid withdrawals: Finance → Seller withdrawals.')}>
          {done.length ? (
            <DataTable lang={lang} rows={done}
              cols={[ORDER, AMOUNT, ['reference', 'Référence', 'Reference', 'mono'], ['decision', 'Décision', 'Decision', 'status', { map: RELEASE_DECISION }], ['requester', 'Demandé par', 'Requested by', 'text'], ['decider', 'Décidé par', 'Decided by', 'text'], ['note', 'Motif', 'Reason', 'text', { clip: 60 }], ['decided_at', 'Le', 'On', 'datetime']]} />
          ) : <p className="g-note">{L(lang, 'Aucune décision pour l’instant.', 'No decision yet.')}</p>}
        </Card>
        {s.can('settings.manage') && (
          <Card title={L(lang, 'Seuil de double validation', 'Dual approval threshold')}
            sub={L(lang, 'À partir de ce montant (équivalent USD, cumulé sur 24 heures pour chaque boutique avec les versements déjà validés par une seule personne), une seconde personne doit valider. Zéro : tous les retraits. Chaque changement est enregistré dans le journal d’audit.', 'From this amount (USD equivalent, added up over 24 hours for each store with the payouts already approved by a single person), a second person must approve. Zero: every withdrawal. Every change is recorded in the audit log.')}>
            <form action={saveDualThreshold} className="m-inline">
              <input type="hidden" name="_back" value={back} />
              <input type="text" name="threshold" inputMode="decimal" required defaultValue={String(limit)} aria-label={L(lang, 'Seuil en USD', 'Threshold in USD')} />
              <button className="m-btn" type="submit">{L(lang, 'Enregistrer le seuil', 'Save threshold')}</button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}

// ---------- Finances : trésorerie (migration 0019) ----------
const money = (v, cur, lang) => {
  try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(Number(v) || 0); }
  catch { return `${v} ${cur}`; }
};
const balanceText = (list, lang) => (list?.length ? list.map((b) => money(b.amount, b.currency, lang)).join(' · ') : money(0, 'USD', lang));

async function Treasury({ s, lang, mod, params }) {
  const days = [7, 30, 90, 365].includes(Number(params.periode)) ? Number(params.periode) : 30;
  const back = `/admin/m/${mod.key}?periode=${days}`;
  const [{ data: t, error }, prov, attn] = await Promise.all([
    s.supabase.rpc('admin_treasury', { p_days: days }),
    s.supabase.functions.invoke('payments', { body: { action: 'balances', lang } }).catch(() => ({ data: null })),
    s.supabase.from('payment_attempts').select('id, provider, method, amount, currency, attention, order_ids, payer_id, updated_at')
      .not('attention', 'is', null).is('attention_resolved_at', null).order('updated_at', { ascending: false }).limit(50),
  ]);
  if (error || !t) return <Empty lang={lang} error />;
  const p = prov?.data && !prov.data.error ? prov.data : null;
  const owed = Number(t.owed_held_usd) + Number(t.owed_releasable_usd);
  const period = days === 365 ? L(lang, '12 mois', '12 months') : L(lang, `${days} jours`, `${days} days`);
  const PROVIDER = { stripe: 'Stripe', cinetpay: 'CinetPay' };
  const collected = (t.collected ?? []).map((r, i) => ({ ...r, id: `${r.method}-${r.provider ?? 'x'}-${i}`, provider: PROVIDER[r.provider] ?? r.provider ?? L(lang, 'Équipe (virement vérifié)', 'Team (checked transfer)') }));
  const checks = (attn.data ?? []).map((a) => ({ ...a, provider: PROVIDER[a.provider] ?? a.provider, orders_n: (a.order_ids ?? []).length }));
  const payerIds = [...new Set(checks.map((a) => a.payer_id).filter(Boolean))];
  const { data: payers } = payerIds.length ? await s.supabase.from('profiles').select('id, full_name, company_name').in('id', payerIds) : { data: [] };
  const payerNames = Object.fromEntries((payers ?? []).map((x) => [x.id, x.full_name || x.company_name || '']));
  const manage = s.can('payments.manage');
  const W = t.withdrawals ?? {};
  const O = t.online ?? {};
  return (
    <>
      <nav className="g-periods" style={{ marginBottom: 12 }}>{[7, 30, 90, 365].map((d) => <a key={d} href={`?periode=${d}`} aria-current={d === days ? 'true' : undefined}>{d === 365 ? L(lang, '12 mois', '12 months') : L(lang, `${d} jours`, `${d} days`)}</a>)}</nav>
      <Stats items={[
        { label: L(lang, `Encaissé (${period})`, `Collected (${period})`), value: usd(t.collected_usd, lang), sub: L(lang, 'Paiements confirmés', 'Confirmed payments') },
        { label: L(lang, `Commission gagnée (${period})`, `Commission earned (${period})`), value: usd(t.commission_earned_usd, lang), sub: L(lang, `Sur les ventes reversées · ${usd(t.commission_usd, lang)} sur les commandes payées`, `On paid-out sales · ${usd(t.commission_usd, lang)} on paid orders`) },
        { label: L(lang, 'Dû aux vendeurs aujourd’hui', 'Owed to sellers today'), value: usd(owed, lang), sub: L(lang, `${usd(t.owed_held_usd, lang)} en séquestre · ${usd(t.owed_releasable_usd, lang)} disponibles`, `${usd(t.owed_held_usd, lang)} held · ${usd(t.owed_releasable_usd, lang)} available`) },
        { label: L(lang, `Versé aux vendeurs (${period})`, `Paid to sellers (${period})`), value: usd(t.released_usd, lang), sub: L(lang, `Remboursé aux acheteurs : ${usd(t.refunded_usd, lang)}`, `Refunded to buyers: ${usd(t.refunded_usd, lang)}`) },
      ]} />
      {Number(t.owed_unknown) > 0 && (
        <div className="g-banner" role="note"><Icon name="alert" size={18} /><span>{L(lang, `${num(t.owed_unknown, lang)} versement(s) dans une devise sans taux de change enregistré ne sont pas comptés dans les totaux en USD.`, `${num(t.owed_unknown, lang)} payout(s) in a currency without a recorded exchange rate are not counted in the USD totals.`)}</span><a className="m-btn" href="/admin/m/currencies">{L(lang, 'Taux de change', 'Exchange rates')}</a></div>
      )}
      <section className="g-grid">
        <Card span={6} title={L(lang, 'Où se trouve l’argent', 'Where the money is')} sub={L(lang, 'L’argent encaissé arrive chez le prestataire, puis sur le compte bancaire d’Elengi Mall', 'Collected money lands at the provider, then in Elengi Mall’s bank account')}>
          <ul className="g-list">
            <li>
              <span className={`g-ico ${p?.stripe_ready ? 'ok' : 'warn'}`}><Icon name="card" size={16} /></span>
              <span className="g-grow">
                <b>{L(lang, 'Cartes bancaires · Stripe', 'Bank cards · Stripe')}</b>
                <small>{p?.stripe ? L(lang, `Disponible ${balanceText(p.stripe.available, lang)} · en cours ${balanceText(p.stripe.pending, lang)}`, `Available ${balanceText(p.stripe.available, lang)} · pending ${balanceText(p.stripe.pending, lang)}`)
                  : p ? L(lang, 'Pas encore configuré : ajoutez les clés Stripe dans les secrets Supabase', 'Not configured yet: add the Stripe keys to the Supabase secrets')
                    : L(lang, 'État indisponible : la fonction de paiement ne répond pas', 'Status unavailable: the payment function is not answering')}</small>
              </span>
              {p?.stripe && <a className="g-link" href="https://dashboard.stripe.com/balance" target="_blank" rel="noreferrer">{L(lang, 'Virements Stripe', 'Stripe payouts')}</a>}
            </li>
            <li>
              <span className={`g-ico ${p?.cinetpay_ready ? 'ok' : 'warn'}`}><Icon name="phone" size={16} /></span>
              <span className="g-grow">
                <b>{L(lang, 'Mobile money · CinetPay', 'Mobile money · CinetPay')}</b>
                <small>{p?.cinetpay_ready ? L(lang, 'Solde marchand à retirer depuis le tableau de bord CinetPay', 'Merchant balance to withdraw from the CinetPay dashboard')
                  : p ? L(lang, 'Pas encore configuré : ajoutez la clé et le site CinetPay dans les secrets Supabase', 'Not configured yet: add the CinetPay key and site to the Supabase secrets')
                    : L(lang, 'État indisponible', 'Status unavailable')}</small>
              </span>
              {p?.cinetpay_ready && <a className="g-link" href="https://app.cinetpay.com" target="_blank" rel="noreferrer">CinetPay</a>}
            </li>
            <li>
              <span className="g-ico ok"><Icon name="bank" size={16} /></span>
              <span className="g-grow"><b>{L(lang, 'Virements bancaires', 'Bank transfers')}</b><small>{L(lang, 'Directement sur le compte d’Elengi Mall, confirmés un par un par l’équipe', 'Straight into Elengi Mall’s account, confirmed one by one by the team')}</small></span>
              <a className="g-link" href="/admin/paiements">{L(lang, 'À confirmer', 'To confirm')}</a>
            </li>
          </ul>
          <Note>{L(lang, 'Ce qui revient à Elengi Mall est la commission ; le reste appartient aux vendeurs et leur est reversé à leur demande.', 'What belongs to Elengi Mall is the commission; the rest belongs to sellers and is paid out when they ask.')}</Note>
        </Card>
        <Card span={6} title={L(lang, 'Retraits et paiements en ligne', 'Withdrawals and online payments')} right={<a className="g-link" href="/admin/m/withdrawal-approvals">{L(lang, 'Traiter les retraits', 'Handle withdrawals')}</a>}>
          <div className="g-pending">
            <a href="/admin/m/withdrawal-approvals" className={Number(W.requested) ? 'hot' : undefined}><b>{num(W.requested ?? 0, lang)}</b><span>{L(lang, 'retraits à payer', 'withdrawals to pay')}</span></a>
            <a href="/admin/m/withdrawal-approvals" className={Number(W.awaiting_approval) ? 'hot' : undefined}><b>{num(W.awaiting_approval ?? 0, lang)}</b><span>{L(lang, 'à valider par une seconde personne', 'to approve by a second person')}</span></a>
            <a href="/admin/m/withdrawals"><b>{usd(W.open_usd ?? 0, lang)}</b><span>{L(lang, 'demandés, pas encore payés', 'requested, not paid yet')}</span></a>
            <a href="/admin/m/payment-logs"><b>{num(O.succeeded ?? 0, lang)}</b><span>{L(lang, `paiements en ligne réussis (${period})`, `successful online payments (${period})`)}</span></a>
            <a href="/admin/m/payment-logs"><b>{num(O.failed ?? 0, lang)}</b><span>{L(lang, 'échoués ou expirés', 'failed or expired')}</span></a>
            <a href="#verifier" className={Number(O.attention) ? 'hot' : undefined}><b>{num(O.attention ?? 0, lang)}</b><span>{L(lang, 'à vérifier', 'to check')}</span></a>
          </div>
        </Card>
      </section>
      <section className="g-grid">
        <Card span={7} lang={lang} note={monthlyNote(t.monthly, 'collected', lang, { money: true })} title={L(lang, 'Encaissé par mois', 'Collected by month')} sub={`${L(lang, 'En dollars US', 'In US dollars')} · ${MONTHS(lang)}`}>
          {(t.monthly ?? []).length ? <Bars items={monthBars(t.monthly, 'collected', lang)} locale={LOCALE[lang]} format={(v) => usd(v, lang)} partialLast={t.monthly.at(-1).month === new Date().toISOString().slice(0, 7)} />
            : <p className="g-empty-chart">{L(lang, 'Aucun paiement confirmé sur 12 mois.', 'No confirmed payment in 12 months.')}</p>}
        </Card>
        <Card span={5} title={L(lang, `Encaissé par moyen (${period})`, `Collected by method (${period})`)}>
          {collected.length ? (
            <DataTable lang={lang} rows={collected} cols={[['method', 'Moyen', 'Method', 'method', { }], ['provider', 'Par', 'Via', 'text'], ['n', 'Paiements', 'Payments', 'num'], ['usd', 'Montant', 'Amount', 'usd', { empty: { fr: 'Taux inconnu', en: 'Unknown rate' } }]]} />
          ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>{L(lang, 'Aucun paiement confirmé sur la période.', 'No confirmed payment in this period.')}</p>}
        </Card>
      </section>
      <div id="verifier">
        <Card title={L(lang, 'Paiements en ligne à vérifier', 'Online payments to check')}
          sub={L(lang, 'Montant reçu différent de l’attendu, ou paiement arrivé pour une commande déjà payée ou annulée. Vérifiez chez le prestataire, remboursez si besoin, puis notez ce qui a été fait.', 'Amount received differs from the expected one, or a payment arrived for an order already paid or cancelled. Check with the provider, refund if needed, then note what was done.')}>
          {checks.length ? (
            <DataTable lang={lang} rows={checks} names={payerNames}
              cols={[['provider', 'Prestataire', 'Provider', 'text'], ['amount', 'Attendu', 'Expected', 'money', { cur: 'currency' }], ['orders_n', 'Commandes', 'Orders', 'num'], ['attention', 'À vérifier', 'To check', 'text'], ['payer_id', 'Payeur', 'Payer', 'person'], ['updated_at', 'Le', 'On', 'ago']]}
              rowAction={manage ? (r) => (
                <form action={resolvePaymentAttention} className="m-inline">
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} />
                  <input type="text" name="note" required minLength={4} maxLength={500} placeholder={L(lang, 'Ce qui a été fait', 'What was done')} aria-label={L(lang, 'Ce qui a été fait', 'What was done')} />
                  <button className="m-btn" type="submit">{L(lang, 'Marquer vérifié', 'Mark checked')}</button>
                </form>
              ) : undefined} />
          ) : <p className="g-note">{L(lang, 'Aucun paiement en ligne à vérifier.', 'No online payment to check.')}</p>}
        </Card>
      </div>
    </>
  );
}

const REPORTS = {
  executive: Executive, analytics: Analytics, bi: BI, realtime: Realtime, notifications: Notifications, org: Org, company: Company, regions: Regions, cities: Cities,
  roles: Roles, sessions: Sessions, segments: Segments, 'customer-activity': CustomerActivity, attributes: Attributes, products: Products, orders: Orders, sales: Sales,
  finance: Finance, methods: Methods, logistics: Logistics, carriers: Carriers, marketing: Marketing, support: Support, security: Security, countries: Countries,
  exports: Exports, currencies: Currencies, timezones: Timezones, localization: Localization, pages: Pages, storage: Storage, identity: Identity, app: App,
  integrations: Integrations, database: Database, withdrawals: Withdrawals, treasury: Treasury,
};

export default async function Report({ mod, lang, s, params }) {
  const R = REPORTS[mod.report];
  const exportable = { analytics: 'analytics', sales: 'sales', finance: 'finance', countries: 'countries' }[mod.report];
  return (
    <>
      <ModuleHead mod={mod} lang={lang}>
        {exportable && <a className="m-btn" href={`/admin/export?type=${exportable}&periode=${params.periode ?? 30}`}><Icon name="download" size={16} />{UI[lang].export}</a>}
      </ModuleHead>
      <Flash searchParams={params} />
      {R ? <R s={s} lang={lang} mod={mod} params={params} /> : <Empty lang={lang} />}
    </>
  );
}

// Actions de ligne utilisées par certains modules
export function rowActionFor(mod, lang, back) {
  if (mod.action === 'toggleCountry') {
    return (r) => (
      <form action={toggleCountry} className="m-inline">
        <input type="hidden" name="_back" value={back} /><input type="hidden" name="code" value={r.code} /><input type="hidden" name="enabled" value={r.enabled ? 'false' : 'true'} />
        <button className="m-btn" type="submit">{r.enabled ? UI[lang].disable : UI[lang].enable}</button>
      </form>
    );
  }
  return null;
}

