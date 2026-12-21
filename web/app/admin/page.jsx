// Console globale · Vue d'ensemble. Deux vues : « L'essentiel » (par défaut) donne ce qu'il faut retenir et les
// quatre graphiques qui comptent ; « Tous les graphiques » garde l'ensemble (?vue=complet).
// Toutes les valeurs viennent de la base (fonction admin_overview) ; rien n'est simulé.
import { getSession } from '@/lib/supabase-server';
import { consoleLang, LOCALE, num, ago } from '@/lib/console-i18n';
import { ORDER_STATUS, PAYMENT_STATUS, PAYMENT_METHOD, label, auditText, countryName } from '@/lib/console-labels';
import { visibleMenu } from '@/lib/console-menu';
import { publicUrl } from '@/lib/media';
import Icon from '@/components/console/Icon';
import PrintButton from '@/components/console/PrintButton';
import { AfricaTiles, AreaCompare, Bars, HBars, OrderSplit, PaymentSplit, Takeaway } from '@/components/console/Charts';
import { Kpi } from '@/components/console/Dash';
import Essentiel from '@/components/console/Essentiel';
import { Flash } from '@/components/ui';
import { adminInsights, formats, isWeekly, shareText } from '@/lib/insights';

export const metadata = { title: 'Console globale' };
export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90, 365];

const T = {
  fr: {
    title: 'Vue d’ensemble', sub: 'Données réelles de la plateforme, recalculées à chaque visite.', export: 'Exporter (CSV)', print: 'Imprimer ou PDF',
    period: (d) => (d === 365 ? '12 mois' : `${d} jours`), periodLong: (d) => (d === 365 ? 'les 12 derniers mois' : `les ${d} derniers jours`),
    hello: (n) => (n ? `Bonjour, ${n}` : 'Bonjour'), heroSub: (d) => `L’activité d’Elengi Mall sur ${d}`,
    viewLabel: 'Affichage', viewKey: 'L’essentiel', viewAll: 'Tous les graphiques', periodLabel: 'Période', keyPoints: 'Ce qu’il faut retenir', seeAll: 'Voir tous les graphiques',
    heroOrders: 'Commandes', heroRevenue: 'Ventes payées', heroCustomers: 'Nouveaux clients',
    kpi: {
      revenue: 'Chiffre d’affaires', orders: 'Commandes', customers: 'Clients', sellers: 'Vendeurs', stores: 'Boutiques', products: 'Produits publiés',
      transactions: 'Transactions', commission: 'Commission de la plateforme', withdrawals: 'Versements à libérer', employees: 'Équipe active',
    },
    onPeriod: (v, d) => `${v} sur ${d}`, since: 'depuis le lancement', verified: (n) => `${n} vérifiée${n > 1 ? 's' : ''}`, all: (n) => `${n} au total`,
    held: (n, a) => `${n} bloqué${n > 1 ? 's' : ''} en séquestre (${a})`, toRelease: (n) => `${n} versement${n > 1 ? 's' : ''}`,
    seen7: (n) => `${n} connecté${n > 1 ? 's' : ''} ces 7 jours`, new: 'nouveau', vsPrev: 'vs période précédente',
    sales: 'Ventes payées', salesSub: (w) => `Période en cours et période précédente, par ${w ? 'semaine' : 'jour'}, en dollars US`, cur: 'Période en cours', prev: 'Période précédente',
    ordersByStatus: 'Commandes par statut', ordersTotal: 'commandes', noOrders: 'Aucune commande pour l’instant.',
    monthlyRevenue: 'Chiffre d’affaires par mois', monthlyCommission: 'Commission par mois', monthsSub: '12 derniers mois, en dollars US ; hachures : mois en cours',
    monthlyOrders: 'Commandes par mois', monthlyCustomers: 'Nouveaux clients par mois', monthlyStores: 'Nouvelles boutiques par mois', months12: '12 derniers mois ; hachures : mois en cours',
    map: 'Ventes et présence par pays', mapSub: 'Afrique : intensité selon le chiffre d’affaires, sinon selon les clients. Bordure : pays ouvert à la vente.',
    mapOpen: 'Ouvert à la vente', mapActive: 'Activité', mapKnown: 'Configuré, sans activité', mapOff: 'Pas encore configuré',
    countries: 'Classement des pays', world: 'Reste du monde', worldNone: (n) => `${n} pays configurés, aucune activité pour l’instant.`,
    colCountry: 'Pays', colRevenue: 'Ventes', colOrders: 'Cmd', colCustomers: 'Clients', colStores: 'Boutiques', noCountry: 'Aucune activité par pays pour l’instant.',
    paymentsByStatus: 'Paiements par statut', payments: 'paiements', noPayments: 'Aucun paiement enregistré.', methods: 'Moyens de paiement utilisés', noMethods: 'Aucun paiement enregistré.',
    security: 'Alertes de sécurité', topProducts: 'Produits les plus vendus', topSellers: 'Meilleurs vendeurs', noTop: 'Le classement apparaîtra après les premières ventes payées.',
    sold: (n) => `${n} vendu${n > 1 ? 's' : ''}`, ordersN: (n) => `${n} commande${n > 1 ? 's' : ''}`,
    pending: 'Validations en attente', activity: 'Activité récente', noActivity: 'Aucune action enregistrée.', auditAll: 'Journal complet',
    pend: {
      stores: 'Boutiques à vérifier', kyc: 'Documents KYC', products: 'Produits à modérer', certifications: 'Certifications', payments: 'Paiements en attente',
      payouts: 'Versements à libérer', refunds: 'Remboursements', disputes: 'Litiges ouverts', tickets: 'Assistance sans réponse',
    },
    alerts: {
      flagged_messages_7d: 'Messages à risque (7 j)', message_reports: 'Messages signalés', product_reports: 'Produits signalés',
      app_errors_24h: 'Erreurs de l’application (24 h)', app_errors_fatal_24h: 'dont graves', failed_payments_7d: 'Paiements échoués (7 j)',
      suspended_users: 'Comptes suspendus', suspended_stores: 'Boutiques suspendues', sessions_24h: 'Sessions actives (24 h)',
    },
    allClear: 'Aucune alerte', noAccess: 'Votre rôle ne donne pas accès au tableau de bord global. Voici vos espaces :',
  },
  en: {
    locale: 'en-US', title: 'Global overview', sub: 'Live platform data, recalculated on every visit.', export: 'Export (CSV)', print: 'Print or PDF',
    period: (d) => (d === 365 ? '12 months' : `${d} days`), periodLong: (d) => (d === 365 ? 'the last 12 months' : `the last ${d} days`),
    hello: (n) => (n ? `Hello, ${n}` : 'Hello'), heroSub: (d) => `Elengi Mall’s activity over ${d}`,
    viewLabel: 'View', viewKey: 'Key points', viewAll: 'All charts', periodLabel: 'Period', keyPoints: 'What to remember', seeAll: 'See all charts',
    heroOrders: 'Orders', heroRevenue: 'Paid sales', heroCustomers: 'New customers',
    kpi: {
      revenue: 'Total revenue', orders: 'Orders', customers: 'Customers', sellers: 'Sellers', stores: 'Stores', products: 'Published products',
      transactions: 'Transactions', commission: 'Platform commission', withdrawals: 'Payouts to release', employees: 'Active team',
    },
    onPeriod: (v, d) => `${v} over ${d}`, since: 'since launch', verified: (n) => `${n} verified`, all: (n) => `${n} in total`,
    held: (n, a) => `${n} held in escrow (${a})`, toRelease: (n) => `${n} payout${n === 1 ? '' : 's'}`,
    seen7: (n) => `${n} signed in over 7 days`, new: 'new', vsPrev: 'vs previous period',
    sales: 'Paid sales', salesSub: (w) => `Current and previous period, per ${w ? 'week' : 'day'}, in US dollars`, cur: 'Current period', prev: 'Previous period',
    ordersByStatus: 'Orders by status', ordersTotal: 'orders', noOrders: 'No orders yet.',
    monthlyRevenue: 'Revenue by month', monthlyCommission: 'Commission by month', monthsSub: 'Last 12 months, in US dollars; striped: month still running',
    monthlyOrders: 'Orders by month', monthlyCustomers: 'New customers by month', monthlyStores: 'New stores by month', months12: 'Last 12 months; striped: month still running',
    map: 'Sales and presence by country', mapSub: 'Africa: shaded by revenue, otherwise by customers. Outline: country open for sales.',
    mapOpen: 'Open for sales', mapActive: 'Activity', mapKnown: 'Set up, no activity', mapOff: 'Not set up yet',
    countries: 'Country ranking', world: 'Rest of the world', worldNone: (n) => `${n} countries set up, no activity yet.`,
    colCountry: 'Country', colRevenue: 'Sales', colOrders: 'Orders', colCustomers: 'Customers', colStores: 'Stores', noCountry: 'No activity by country yet.',
    paymentsByStatus: 'Payments by status', payments: 'payments', noPayments: 'No payments recorded.', methods: 'Payment methods used', noMethods: 'No payments recorded.',
    security: 'Security alerts', topProducts: 'Best-selling products', topSellers: 'Top sellers', noTop: 'The ranking will appear after the first paid sales.',
    sold: (n) => `${n} sold`, ordersN: (n) => `${n} order${n === 1 ? '' : 's'}`,
    pending: 'Pending approvals', activity: 'Recent activity', noActivity: 'No actions recorded.', auditAll: 'Full log',
    pend: {
      stores: 'Stores to verify', kyc: 'KYC documents', products: 'Products to review', certifications: 'Certifications', payments: 'Pending payments',
      payouts: 'Payouts to release', refunds: 'Refunds', disputes: 'Open disputes', tickets: 'Unanswered support',
    },
    alerts: {
      flagged_messages_7d: 'Risky messages (7 d)', message_reports: 'Reported messages', product_reports: 'Reported products',
      app_errors_24h: 'App errors (24 h)', app_errors_fatal_24h: 'of which severe', failed_payments_7d: 'Failed payments (7 d)',
      suspended_users: 'Suspended accounts', suspended_stores: 'Suspended stores', sessions_24h: 'Active sessions (24 h)',
    },
    allClear: 'No alerts', noAccess: 'Your role does not include the global dashboard. Here are your areas:',
  },
};

const PEND_LINKS = {
  stores: '/admin/boutiques?statut=pending', kyc: '/admin/m/kyc', products: '/admin/produits?statut=pending_review', certifications: '/admin/certifications',
  payments: '/admin/paiements', payouts: '/admin/m/withdrawal-approvals', refunds: '/admin/m/refunds', disputes: '/admin/litiges', tickets: '/admin/assistance',
};
const ALERTS = [
  ['app_errors_24h', 'bad', '/admin/m/system-logs', 'alert'],
  ['failed_payments_7d', 'bad', '/admin/m/payments-failed', 'card'],
  ['flagged_messages_7d', 'warn', '/admin/messages?statut=signalements', 'shield'],
  ['message_reports', 'warn', '/admin/messages?statut=signalements', 'shield'],
  ['product_reports', 'warn', '/admin/avis?statut=signalements', 'box'],
  ['suspended_users', 'warn', '/admin/m/suspended-accounts', 'user'],
  ['suspended_stores', 'warn', '/admin/boutiques?statut=suspended', 'store'],
  ['sessions_24h', 'ok', '/admin/m/sessions', 'lock'],
];

const monthLabel = (m, lang) => new Intl.DateTimeFormat(LOCALE[lang], { month: 'short' }).format(new Date(`${m}-15T12:00:00Z`));
const monthLong = (m, lang) => new Intl.DateTimeFormat(LOCALE[lang], { month: 'long', year: 'numeric' }).format(new Date(`${m}-15T12:00:00Z`));

export default async function Overview({ searchParams }) {
  const sp = await searchParams;
  const lang = await consoleLang();
  const t = T[lang];
  const s = await getSession();
  const days = PERIODS.includes(Number(sp?.periode)) ? Number(sp.periode) : 30;
  const full = sp?.vue === 'complet';
  const link = (d, all) => `/admin?periode=${d}${all ? '&vue=complet' : ''}`;

  const [{ data: o, error }, { data: activity }] = await Promise.all([
    s.supabase.rpc('admin_overview', { p_days: days }),
    s.can('audit.read') || s.can('dashboard.read') ? s.supabase.rpc('admin_recent_activity', { p_limit: 10 }) : Promise.resolve({ data: [] }),
  ]);

  if (error || !o) {
    const sections = visibleMenu(s.can);
    return (
      <>
        <div className="g-head"><div><h1>{t.title}</h1><p>{t.noAccess}</p></div></div>
        <div className="g-pending">
          {sections.map((sec) => (
            <a key={sec.key} href={sec.items[0]?.href ?? '/admin'}><b style={{ fontSize: 16 }}>{sec[lang]}</b><span>{sec.items.length}</span></a>
          ))}
        </div>
      </>
    );
  }

  const k = o.kpis;
  const P = t.period(days);
  const money = formats(lang).usd; // sans centimes à partir de 100 : on lit un ordre de grandeur, le détail est dans les finances
  const name = (s.profile?.full_name || '').split(' ')[0];
  const pendingEntries = Object.entries(o.pending ?? {}).filter(([key]) => t.pend[key]);
  const pendingTotal = pendingEntries.reduce((a, [, n]) => a + (Number(n) || 0), 0);

  const methodItems = Object.entries(o.payments_by_method ?? {}).sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ label: label(PAYMENT_METHOD, m, lang), value: n }));
  const monthly = o.monthly ?? [];
  const mBars = (key, fmt) => monthly.map((m) => ({ label: monthLabel(m.month, lang), value: m[key], title: `${monthLong(m.month, lang)} : ${fmt(m[key])}` }));
  const e = adminInsights(o, { lang, days, methodLabel: (m) => label(PAYMENT_METHOD, m, lang), countryLabel: (c) => countryName(c.name, lang) });
  const say = (key) => <Takeaway lang={lang}>{e.notes[key]}</Takeaway>;
  const n = (v) => num(v, lang);

  const countries = o.by_country ?? [];
  const metric = countries.some((c) => Number(c.revenue) > 0) ? 'revenue' : 'customers';
  const africa = Object.fromEntries(countries.filter((c) => c.region !== 'world' && c.region !== 'asia').map((c) => [c.code, {
    value: Number(c[metric]) || 0, enabled: c.enabled,
    title: `${countryName(c.name, lang)} — ${t.colRevenue} : ${money(c.revenue)} · ${t.colOrders} : ${c.orders} · ${t.colCustomers} : ${c.customers} · ${t.colStores} : ${c.stores}${c.enabled ? ` · ${t.mapOpen}` : ''}`,
  }]));
  const active = countries.filter((c) => Number(c.revenue) > 0 || c.orders > 0 || c.customers > 0 || c.stores > 0);
  const worldIdle = countries.filter((c) => (c.region === 'world' || c.region === 'asia') && !active.includes(c)).length;

  const alerts = ALERTS.map(([key, level, href, icon]) => ({ key, level, href, icon, n: Number(o.alerts?.[key]) || 0 }));

  return (
    <>
      <div className="g-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.sub}</p>
        </div>
        <div className="m-actions">
          <nav className="g-periods" aria-label={t.viewLabel}>
            <a href={link(days, false)} aria-current={full ? undefined : 'true'}>{t.viewKey}</a>
            <a href={link(days, true)} aria-current={full ? 'true' : undefined}>{t.viewAll}</a>
          </nav>
          <nav className="g-periods" aria-label={t.periodLabel}>
            {PERIODS.map((d) => <a key={d} href={link(d, full)} aria-current={d === days ? 'true' : undefined}>{t.period(d)}</a>)}
          </nav>
          <a className="m-btn" href={`/admin/export?type=overview&periode=${days}`}><Icon name="download" size={16} />{t.export}</a>
          <PrintButton label={t.print} />
        </div>
      </div>
      <Flash searchParams={sp} />

      <section className="e-top">
        <div className="g-welcome">
          <div className="e-say">
            <h2>{t.hello(name)}. {t.heroSub(t.periodLong(days))}</h2>
            <p>{e.headline.lead} <span>{e.headline.tail}</span></p>
          </div>
          <div className="g-welcome-stats">
            <div><i><Icon name="wallet" size={19} /></i><span><b>{money(k.revenue.value)}</b>{t.heroRevenue}</span></div>
            <div><i><Icon name="cart" size={19} /></i><span><b>{num(k.orders.value, lang)}</b>{t.heroOrders}</span></div>
            <div><i><Icon name="users" size={19} /></i><span><b>{num(k.customers.value, lang)}</b>{t.heroCustomers}</span></div>
          </div>
          <svg className="g-orbit" width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="#fff" strokeWidth="2" />
            <circle cx="110" cy="110" r="70" fill="none" stroke="#fff" strokeWidth="2" />
            <circle cx="110" cy="110" r="40" fill="none" stroke="#fff" strokeWidth="2" />
          </svg>
        </div>
        <Essentiel items={e.items} lang={lang} title={t.keyPoints} share={shareText({ name: 'Elengi Mall', days, lang, items: e.items })} />
      </section>

      <section className={`g-kpis${full ? '' : ' four'}`} aria-label={t.keyPoints}>
        <Kpi id="rev" icon="wallet" title={t.kpi.revenue} value={money(k.revenue.total)} k={k.revenue} t={t} href="/admin/m/report-revenue"
          foot={t.onPeriod(money(k.revenue.value), P)} />
        <Kpi id="ord" icon="cart" title={t.kpi.orders} value={num(k.orders.total, lang)} k={k.orders} t={t} href="/admin/commandes"
          foot={t.onPeriod(num(k.orders.value, lang), P)} />
        <Kpi id="cus" icon="users" title={t.kpi.customers} value={num(k.customers.total, lang)} k={k.customers} t={t} href="/admin/m/customers"
          foot={t.onPeriod(`+${num(k.customers.value, lang)}`, P)} />
        <Kpi id="com" icon="chart" title={t.kpi.commission} value={money(k.commission.total)} k={k.commission} t={t} href="/admin/m/commissions"
          foot={t.onPeriod(money(k.commission.value), P)} />
        {full && <>
        <Kpi id="sel" icon="briefcase" title={t.kpi.sellers} value={num(k.sellers.total, lang)} k={k.sellers} t={t} href="/admin/m/sellers"
          foot={t.onPeriod(`+${num(k.sellers.value, lang)}`, P)} />
        <Kpi id="sto" icon="store" title={t.kpi.stores} value={num(k.stores.total, lang)} k={k.stores} t={t} href="/admin/boutiques"
          foot={`${t.verified(k.stores.verified)} · ${t.onPeriod(`+${num(k.stores.value, lang)}`, P)}`} />
        <Kpi id="pro" icon="box" title={t.kpi.products} value={num(k.products.total, lang)} k={k.products} t={t} href="/admin/produits"
          foot={`${t.all(num(k.products.all, lang))} · ${t.onPeriod(`+${num(k.products.value, lang)}`, P)}`} />
        <Kpi id="trx" icon="card" title={t.kpi.transactions} value={num(k.transactions.total, lang)} k={k.transactions} t={t} href="/admin/m/transactions"
          foot={t.onPeriod(num(k.transactions.value, lang), P)} />
        <Kpi id="wd" icon="layers" title={t.kpi.withdrawals} value={money(k.withdrawals.amount)} t={t} href="/admin/m/withdrawal-approvals"
          bar={(Number(k.withdrawals.amount) + Number(k.withdrawals.held_amount)) > 0 ? Number(k.withdrawals.amount) / (Number(k.withdrawals.amount) + Number(k.withdrawals.held_amount)) : 0}
          foot={`${t.toRelease(k.withdrawals.count)} · ${t.held(k.withdrawals.held_count, money(k.withdrawals.held_amount))}`} />
        <Kpi id="emp" icon="shield" title={t.kpi.employees} value={num(k.employees.total, lang)} t={t} href="/admin/m/employees"
          bar={k.employees.total ? k.employees.active_7d / k.employees.total : 0} foot={t.seen7(k.employees.active_7d)} />
        </>}
      </section>

      <section className="g-grid">
        <div className="g-card g-c8">
          <div className="g-card-head">
            <div><h2>{t.sales}</h2><span className="g-sub">{t.salesSub(isWeekly(days))}</span></div>
            <div className="g-legend"><span><i style={{ background: 'var(--c-primary)' }} />{t.cur}</span><span><i style={{ background: 'var(--c-prev)' }} />{t.prev}</span></div>
          </div>
          <AreaCompare points={o.sales_daily ?? []} locale={LOCALE[lang]} format={money} labels={{ cur: t.cur, prev: t.prev }} />
          {say('sales')}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>{t.ordersByStatus}</h2><span className="g-sub">{t.since}</span></div></div>
          <OrderSplit counts={o.orders_by_status} lang={lang} labelOf={(st) => label(ORDER_STATUS, st, lang)} format={n} />
          {say('orders')}
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c8">
          <div className="g-card-head"><div><h2>{t.monthlyRevenue}</h2><span className="g-sub">{t.monthsSub}</span></div></div>
          <Bars items={mBars('revenue', money)} locale={LOCALE[lang]} format={money} partialLast />
          {say('monthlyRevenue')}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>{t.paymentsByStatus}</h2><span className="g-sub">{t.since}</span></div></div>
          <PaymentSplit counts={o.payments_by_status} lang={lang} labelOf={(st) => label(PAYMENT_STATUS, st, lang)} format={n} />
          {say('payments')}
        </div>
      </section>

      {full && <>
      <section className="g-grid">
        <div className="g-card g-c12">
          <div className="g-card-head"><div><h2>{t.map}</h2><span className="g-sub">{t.mapSub}</span></div></div>
          <div className="g-map-wrap">
            <div>
              <AfricaTiles data={africa} ariaLabel={t.map} />
              <div className="g-map-key">
                <span><i style={{ background: 'var(--c-primary)' }} />{t.mapActive}</span>
                <span><i style={{ background: 'var(--c-raise)', boxShadow: 'inset 0 0 0 2px var(--c-primary-2)' }} />{t.mapOpen}</span>
                <span><i style={{ background: 'var(--c-raise)' }} />{t.mapKnown}</span>
                <span><i style={{ background: 'var(--c-surface-2)' }} />{t.mapOff}</span>
              </div>
            </div>
            <div>
              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>{t.countries}</h3>
              {active.length ? (
                <div className="m-tablewrap" style={{ boxShadow: 'none' }}>
                  <table className="m-table">
                    <thead><tr><th>{t.colCountry}</th><th className="num">{t.colRevenue}</th><th className="num">{t.colOrders}</th><th className="num">{t.colCustomers}</th><th className="num">{t.colStores}</th></tr></thead>
                    <tbody>
                      {active.slice(0, 10).map((c) => (
                        <tr key={c.code}>
                          <td><span className="g-chip-code">{c.code}</span> {countryName(c.name, lang)}</td>
                          <td className="num">{money(c.revenue)}</td><td className="num">{num(c.orders, lang)}</td>
                          <td className="num">{num(c.customers, lang)}</td><td className="num">{num(c.stores, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>{t.noCountry}</p>}
              <p className="g-note"><b>{t.world} : </b>{t.worldNone(worldIdle)}</p>
            </div>
          </div>
          {say('countries')}
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c6">
          <div className="g-card-head"><div><h2>{t.monthlyCommission}</h2><span className="g-sub">{t.monthsSub}</span></div></div>
          <Bars items={mBars('commission', money)} color="var(--c-amber)" locale={LOCALE[lang]} format={money} partialLast />
          {say('monthlyCommission')}
        </div>
        <div className="g-card g-c6">
          <div className="g-card-head"><div><h2>{t.monthlyOrders}</h2><span className="g-sub">{t.months12}</span></div></div>
          <Bars items={mBars('orders', n)} color="var(--c-blue)" locale={LOCALE[lang]} format={n} partialLast />
          {say('monthlyOrders')}
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c6">
          <div className="g-card-head"><div><h2>{t.monthlyCustomers}</h2><span className="g-sub">{t.months12}</span></div></div>
          <Bars items={mBars('customers', n)} color="var(--c-cyan)" locale={LOCALE[lang]} format={n} partialLast />
          {say('monthlyCustomers')}
        </div>
        <div className="g-card g-c6">
          <div className="g-card-head"><div><h2>{t.monthlyStores}</h2><span className="g-sub">{t.months12}</span></div></div>
          <Bars items={mBars('stores', n)} color="var(--c-violet)" locale={LOCALE[lang]} format={n} partialLast />
          {say('monthlyStores')}
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c6">
          <div className="g-card-head"><div><h2>{t.methods}</h2><span className="g-sub">{t.since}</span></div></div>
          {methodItems.length ? <><HBars items={methodItems} format={n} />{say('methods')}</> : <p className="g-empty-chart">{t.noMethods}</p>}
        </div>
        <div className="g-card g-c6">
          <div className="g-card-head"><h2>{t.security}</h2>{alerts.every((a) => !a.n || a.level === 'ok') && <span className="pill good">{t.allClear}</span>}</div>
          {alerts.map((a) => (
            <a key={a.key} className={`g-alert ${a.n ? a.level : 'ok'}`} href={a.href}>
              <i><Icon name={a.icon} size={15} /></i>
              <span className="g-grow" style={{ flex: 1 }}>
                {t.alerts[a.key]}
                {a.key === 'app_errors_24h' && Number(o.alerts?.app_errors_fatal_24h) > 0 && <small>{`${t.alerts.app_errors_fatal_24h} : ${num(o.alerts.app_errors_fatal_24h, lang)}`}</small>}
              </span>
              <b className="g-num">{num(a.n, lang)}</b>
            </a>
          ))}
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c6">
          <div className="g-card-head"><h2>{t.topProducts}</h2></div>
          {(o.top_products ?? []).length ? (
            <ul className="g-list">
              {o.top_products.map((p) => (
                <li key={p.id}>
                  {p.image ? <img className="g-thumb" src={publicUrl('product-media', p.image)} alt="" width="38" height="38" /> : <span className="g-thumb"><Icon name="box" size={16} /></span>}
                  <span className="g-grow"><b><a href={`/p/${p.id}`} target="_blank" rel="noreferrer">{p.title}</a></b><small>{p.store} · {t.sold(num(p.sold, lang))}</small></span>
                  <span className="g-num">{money(p.revenue)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="g-empty-chart">{t.noTop}</p>}
          {say('products')}
        </div>
        <div className="g-card g-c6">
          <div className="g-card-head"><h2>{t.topSellers}</h2></div>
          {(o.top_sellers ?? []).length ? (
            <ul className="g-list">
              {o.top_sellers.map((st) => (
                <li key={st.id}>
                  <span className="g-thumb"><Icon name="store" size={16} /></span>
                  <span className="g-grow"><b><a href={`/admin/boutiques/${st.id}`}>{st.name}</a></b><small>{st.country_code ?? '—'} · {t.ordersN(num(st.orders, lang))}</small></span>
                  <span className="g-num">{money(st.revenue)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="g-empty-chart">{t.noTop}</p>}
          {say('sellers')}
        </div>
      </section>
      </>}

      <section className="g-grid">
        <div className={`g-card ${full ? 'g-c6' : 'g-c12'}`}>
          <div className="g-card-head"><h2>{t.pending}</h2><span className="g-sub">{num(pendingTotal, lang)}</span></div>
          <div className="g-pending">
            {pendingEntries.map(([key, n]) => (
              <a key={key} href={PEND_LINKS[key]} className={n > 0 ? 'hot' : undefined}><b>{num(n, lang)}</b><span>{t.pend[key]}</span></a>
            ))}
          </div>
        </div>
        {full && <div className="g-card g-c6">
          <div className="g-card-head"><h2>{t.activity}</h2>{s.can('audit.read') && <a className="g-sub" href="/admin/journal">{t.auditAll}</a>}</div>
          {(activity ?? []).length ? (
            <ul className="g-list">
              {activity.map((a) => (
                <li key={a.id}>
                  <span className="g-thumb"><Icon name="activity" size={16} /></span>
                  <span className="g-grow"><b>{auditText(a, lang)}</b><small>{a.actor ?? (lang === 'en' ? 'System' : 'Système')}</small></span>
                  <small className="g-sub" title={new Date(a.created_at).toISOString()}>{ago(a.created_at, lang)}</small>
                </li>
              ))}
            </ul>
          ) : <p className="g-empty-chart">{t.noActivity}</p>}
        </div>}
      </section>
      {!full && <p className="e-more"><a className="m-btn" href={link(days, true)}><Icon name="chart" size={16} />{t.seeAll}</a></p>}
    </>
  );
}
