// Export CSV de la console : mêmes requêtes et mêmes droits que les pages (RLS de la personne connectée).
// Séparateur « ; » en français (ouverture directe dans Excel), « , » en anglais ; encodage UTF-8 avec BOM.
import { getSession } from '@/lib/supabase-server';
import { consoleLang } from '@/lib/console-i18n';
import { getModule } from '@/lib/console-modules';
import { fetchModule, resolvePeople, cellText } from '@/lib/console-data';
import { PAYMENT_METHOD, countryName, label } from '@/lib/console-labels';
import { adminInsights } from '@/lib/insights';

export const dynamic = 'force-dynamic';

const PEOPLE_COLS = [
  ['full_name', 'Nom', 'Name', 'text'], ['email', 'E-mail', 'Email', 'text'], ['roles', 'Rôles', 'Roles', 'list'], ['country_code', 'Pays', 'Country', 'text'],
  ['status', 'Statut', 'Status', 'text'], ['orders', 'Commandes', 'Orders', 'num'], ['spent_usd', 'Dépensé (USD)', 'Spent (USD)', 'num', { digits: 2 }],
  ['stores', 'Boutiques', 'Stores', 'num'], ['last_sign_in_at', 'Dernière connexion', 'Last sign-in', 'datetime'], ['created_at', 'Inscrit le', 'Joined', 'datetime'],
];

function csv(headers, lines, sep) {
  const esc = (v) => {
    const s = String(v ?? '');
    // Neutralise les formules (=, +, -, @) à l'ouverture dans un tableur
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
    return /["\n\r;,]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `﻿${[headers, ...lines].map((l) => l.map(esc).join(sep)).join('\r\n')}\r\n`;
}

function file(body, name) {
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="elengi-${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
const deny = (status, msg) => new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function GET(req) {
  const url = new URL(req.url);
  const s = await getSession();
  if (!s.user || !s.staff) return deny(401, 'Connexion requise.');
  const lang = await consoleLang();
  const sep = lang === 'en' ? ',' : ';';
  const H = (fr, en) => (lang === 'en' ? en : fr);

  // ---------- Exports d'un module ----------
  const key = url.searchParams.get('m');
  if (key) {
    const mod = getModule(key);
    if (!mod || !['table', 'people', 'rpc', 'rows'].includes(mod.kind)) return deny(404, 'Export inconnu.');
    if (mod.perm && !s.can(mod.perm)) return deny(403, 'Votre rôle ne donne pas accès à ces données.');
    const { rows, error } = await fetchModule(s.supabase, mod, { q: url.searchParams.get('q') ?? '', f: url.searchParams.get('f') ?? undefined, all: true });
    if (error) return deny(400, 'Lecture impossible.');
    const cols = mod.kind === 'people' ? PEOPLE_COLS : mod.cols;
    const names = await resolvePeople(s.supabase, cols, rows);
    return file(csv(cols.map((c) => (lang === 'en' ? c[2] : c[1])), rows.map((r) => cols.map((c) => cellText(c, r, lang, names))), sep), key);
  }

  // ---------- Exports de synthèse ----------
  const type = url.searchParams.get('type');
  const days = [7, 30, 90, 365].includes(Number(url.searchParams.get('periode'))) ? Number(url.searchParams.get('periode')) : 30;

  if (type === 'finance') {
    if (!s.can('payments.read')) return deny(403, 'Votre rôle ne donne pas accès à ces données.');
    const { data } = await s.supabase.rpc('admin_finance_monthly', { p_months: 12 });
    const keys = ['month', 'revenue_usd', 'commission_usd', 'tax_usd', 'shipping_usd', 'discount_usd', 'refunds_usd', 'payouts_usd', 'payments_confirmed', 'payments_failed'];
    const head = [H('Mois', 'Month'), H('Ventes (USD)', 'Sales (USD)'), 'Commission (USD)', H('Taxes (USD)', 'Taxes (USD)'), H('Livraison (USD)', 'Shipping (USD)'), H('Remises (USD)', 'Discounts (USD)'), H('Remboursements (USD)', 'Refunds (USD)'), H('Versé aux vendeurs (USD)', 'Paid to sellers (USD)'), H('Paiements confirmés', 'Confirmed payments'), H('Paiements échoués', 'Failed payments')];
    return file(csv(head, (data ?? []).map((r) => keys.map((k) => r[k])), sep), 'finances');
  }

  if (!s.can('dashboard.read')) return deny(403, 'Votre rôle ne donne pas accès à ces données.');
  const { data: o, error } = await s.supabase.rpc('admin_overview', { p_days: type === 'analytics' ? 365 : days });
  if (error || !o) return deny(400, 'Lecture impossible.');

  if (type === 'sales') {
    return file(csv([H('Jour', 'Day'), H('Ventes (USD)', 'Sales (USD)'), H('Même jour, période précédente (USD)', 'Same day, previous period (USD)')], (o.sales_daily ?? []).map((d) => [d.day, d.cur, d.prev]), sep), `ventes-${days}j`);
  }
  if (type === 'analytics') {
    return file(csv([H('Mois', 'Month'), H('Ventes (USD)', 'Sales (USD)'), 'Commission (USD)', H('Commandes', 'Orders'), H('Nouveaux clients', 'New customers'), H('Nouvelles boutiques', 'New stores'), 'Transactions'],
      (o.monthly ?? []).map((m) => [m.month, m.revenue, m.commission, m.orders, m.customers, m.stores, m.transactions]), sep), 'analyses-mensuelles');
  }
  if (type === 'countries') {
    return file(csv([H('Code', 'Code'), H('Pays', 'Country'), H('Région', 'Region'), H('Ouvert', 'Open'), H('Ventes (USD)', 'Sales (USD)'), H('Commandes', 'Orders'), H('Clients', 'Customers'), H('Boutiques', 'Stores')],
      (o.by_country ?? []).map((c) => [c.code, countryName(c.name, lang), c.region, c.enabled ? H('Oui', 'Yes') : H('Non', 'No'), c.revenue, c.orders, c.customers, c.stores]), sep), 'pays');
  }
  // Vue d'ensemble : un indicateur par ligne, puis les points à retenir
  const k = o.kpis;
  const { items } = adminInsights(o, { lang, days, methodLabel: (m) => label(PAYMENT_METHOD, m, lang), countryLabel: (c) => countryName(c.name, lang) });
  const lines = [
    [H('Période', 'Period'), `${o.period.days} ${H('jours', 'days')}`, '', ''],
    [H('Chiffre d’affaires (USD)', 'Revenue (USD)'), k.revenue.total, k.revenue.value, k.revenue.prev],
    [H('Commandes', 'Orders'), k.orders.total, k.orders.value, k.orders.prev],
    [H('Clients', 'Customers'), k.customers.total, k.customers.value, k.customers.prev],
    [H('Vendeurs', 'Sellers'), k.sellers.total, k.sellers.value, k.sellers.prev],
    [H('Boutiques', 'Stores'), k.stores.total, k.stores.value, k.stores.prev],
    [H('Produits publiés', 'Published products'), k.products.total, k.products.value, k.products.prev],
    ['Transactions', k.transactions.total, k.transactions.value, k.transactions.prev],
    [H('Commission (USD)', 'Commission (USD)'), k.commission.total, k.commission.value, k.commission.prev],
    [H('Versements à libérer (USD)', 'Payouts to release (USD)'), k.withdrawals.amount, '', ''],
    [H('Équipe active', 'Active team'), k.employees.total, '', ''],
    ...Object.entries(o.pending ?? {}).map(([kk, n]) => [`${H('En attente', 'Pending')} : ${kk}`, n, '', '']),
    ['', '', '', ''],
    [H('Ce qu’il faut retenir', 'What to remember'), '', '', ''],
    ...items.map((x) => [x.title, x.text, '', '']),
  ];
  return file(csv([H('Indicateur', 'Indicator'), H('Total', 'Total'), H('Période en cours', 'Current period'), H('Période précédente', 'Previous period')], lines, sep), `vue-ensemble-${days}j`);
}
