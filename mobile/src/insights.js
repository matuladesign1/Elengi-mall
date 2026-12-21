// L'essentiel des graphiques : ce qu'il faut retenir, calculé sur les mêmes données qu'eux
// (fonctions admin_overview et seller_overview). Fonctions pures, sans accès à la base, vérifiées par
// insights.test.mjs. Rien n'est estimé : quand il y a trop peu de données pour conclure, la phrase le dit.
// Même fichier dans web/lib (consoles) et mobile/src (espace vendeur de l'application) : le test le vérifie.

const LOC = { fr: 'fr-FR', en: 'en-US' };
const N = (v) => Number(v) || 0;
const total = (list, key) => (list ?? []).reduce((a, x) => a + N(key ? x?.[key] : x), 0);
const NB = '\u00a0';

export const PAID = ['paid', 'preparing', 'shipped', 'delivered', 'completed'];
// En dessous de ces volumes, un pourcentage ou une tendance n'a pas de sens
const MIN_PAYMENTS = 5;
const MIN_ORDERS = 5;
const MIN_ACTIVE_DAYS = 3;
const MIN_VIEWS = 30;

export function formats(lang) {
  const loc = LOC[lang] ?? LOC.fr;
  const en = lang === 'en';
  const at = (d) => new Date(`${d}T12:00:00Z`);
  const df = (opts) => new Intl.DateTimeFormat(loc, { ...opts, timeZone: 'UTC' });
  return {
    en,
    num: (v) => new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(N(v)),
    dec: (v, d = 1) => new Intl.NumberFormat(loc, { maximumFractionDigits: d }).format(N(v)),
    usd: (v) => {
      const cents = Math.abs(N(v)) < 100 && N(v) % 1 !== 0 ? 2 : 0;
      return new Intl.NumberFormat(loc, { style: 'currency', currency: 'USD', minimumFractionDigits: cents, maximumFractionDigits: cents }).format(N(v));
    },
    // Une part non nulle ne s'affiche jamais « 0 % », une part incomplète jamais « 100 % »
    pct: (r, d = 0) => {
      const x = N(r) * 100;
      const shown = d === 0 && x > 0 && x < 1 ? 1 : d === 0 && x > 99 && x < 100 ? 99 : x;
      return `${new Intl.NumberFormat(loc, { maximumFractionDigits: d }).format(shown)}${en ? '' : NB}%`;
    },
    day: (d) => df({ weekday: 'long', day: 'numeric', month: 'long' }).format(at(d)),
    // Écrit à la main : le moteur JavaScript d'Android ne connaît pas formatRange
    range: (a, b) => {
      const d = (x) => Number(x.slice(8)), m = (x) => df({ month: 'long' }).format(at(x)), one = (x) => (en ? `${m(x)} ${d(x)}` : `${d(x)} ${m(x)}`);
      if (a.slice(0, 7) !== b.slice(0, 7)) return `${one(a)} – ${one(b)}`;
      return en ? `${m(a)} ${d(a)}–${d(b)}` : `${d(a)}–${d(b)} ${m(a)}`;
    },
    month: (m) => df({ month: 'long' }).format(at(`${m}-15`)),
    period: (days) => (days === 365 ? (en ? '12 months' : '12 mois') : `${days} ${en ? 'days' : 'jours'}`),
  };
}

// Évolution entre deux périodes. Moins de 3 % d'écart : stable.
export function trend(cur, prev) {
  const c = N(cur), p = N(prev);
  if (!c && !p) return { dir: 'none', ratio: null };
  if (!p) return { dir: 'new', ratio: null };
  if (!c) return { dir: 'stop', ratio: -1 };
  const ratio = (c - p) / p;
  return { dir: Math.abs(ratio) < 0.03 ? 'flat' : ratio > 0 ? 'up' : 'down', ratio };
}
const TREND_TONE = { up: 'good', new: 'good', flat: 'info', none: 'info', stop: 'bad' };
const trendTone = (t) => TREND_TONE[t.dir] ?? (t.ratio <= -0.1 ? 'bad' : 'warn');
const many = (n, one, more) => (N(n) >= 2 ? more : one); // en français, 1,5 reste au singulier
const list = (parts, en) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${en ? 'and' : 'et'} ${parts.at(-1)}`);

// ---------- Phrases communes ----------

// Ventes de la période face à la précédente
function salesItem(k, days, f, href) {
  const t = trend(k.value, k.prev);
  const P = f.period(days);
  const c = f.usd(k.value), p = f.usd(k.prev);
  const item = (title, text) => ({ key: 'sales', icon: 'wallet', href, tone: trendTone(t), title, text });
  if (t.dir === 'none') {
    return N(k.total) > 0
      ? { ...item(f.en ? `No paid sales over ${P}` : `Aucune vente payée sur ${P}`, f.en ? `${f.usd(k.total)} since launch.` : `${f.usd(k.total)} depuis le lancement.`), tone: 'warn' }
      : item(f.en ? 'No paid sales yet' : 'Pas encore de vente payée', f.en ? 'The curves will start with the first confirmed payment.' : 'Les courbes démarreront au premier paiement confirmé.');
  }
  if (t.dir === 'new') return item(f.en ? `${c} in paid sales over ${P}` : `${c} de ventes payées sur ${P}`, f.en ? 'There were none in the previous period.' : 'Il n’y en avait aucune sur la période précédente.');
  if (t.dir === 'stop') return item(f.en ? `No paid sales over ${P}` : `Aucune vente payée sur ${P}`, f.en ? `The previous period had ${p}.` : `La période précédente en comptait ${p}.`);
  const text = f.en ? `${c} over ${P}, against ${p} in the previous period.` : `${c} sur ${P}, contre ${p} sur la période précédente.`;
  if (t.dir === 'flat') return item(f.en ? 'Sales are stable' : 'Ventes stables', text);
  const up = t.dir === 'up';
  // Au-delà de +200 %, le pourcentage impressionne plus qu'il n'informe : les deux montants suffisent
  if (up && t.ratio > 2) return item(f.en ? 'Sales more than tripled' : 'Ventes plus que triplées', text);
  const share = f.pct(Math.abs(t.ratio));
  return item(f.en ? `Sales ${up ? 'up' : 'down'} ${share}` : `Ventes en ${up ? 'hausse' : 'baisse'} de ${share}`, text);
}

// Sur plus de 120 jours, les points quotidiens se chevauchent : une valeur par semaine, la dernière finissant
// aujourd'hui. Les jours en trop au début rejoignent la première semaine, pour ne perdre aucune vente.
const WEEKLY_FROM = 120;
export const isWeekly = (n) => n > WEEKLY_FROM;
export function byWeek(points) {
  const out = [];
  for (let end = points.length; end > 0; end -= 7) {
    const start = end < 14 ? 0 : end - 7;
    const week = points.slice(start, end);
    out.unshift({ day: week[0].day, to: week.at(-1).day, cur: total(week, 'cur'), prev: total(week, 'prev') });
    if (!start) break;
  }
  return out;
}

// Rythme des ventes par jour : meilleur jour, jours actifs, moyenne
export function dailyFacts(daily) {
  const points = (daily ?? []).map((d) => ({ day: d.day, v: N(d.cur) }));
  const active = points.filter((p) => p.v > 0);
  const best = active.reduce((a, p) => (!a || p.v > a.v ? p : a), null);
  const sum = total(points, 'v');
  return { days: points.length, active: active.length, best, sum, avg: points.length ? sum / points.length : 0 };
}
export function dailyNote(daily, lang) {
  const f = formats(lang), d = dailyFacts(daily);
  if (!d.active) return f.en ? 'No paid sales over the period.' : 'Aucune vente payée sur la période.';
  const week = isWeekly(d.days) ? byWeek(daily).reduce((a, w) => (!a || w.cur > a.cur ? w : a), null) : null;
  const best = week
    ? (f.en ? `Best week: ${f.range(week.day, week.to)} (${f.usd(week.cur)}).` : `Meilleure semaine : ${f.range(week.day, week.to)} (${f.usd(week.cur)}).`)
    : (f.en ? `Best day: ${f.day(d.best.day)} (${f.usd(d.best.v)}).` : `Meilleur jour : ${f.day(d.best.day)} (${f.usd(d.best.v)}).`);
  if (d.active < MIN_ACTIVE_DAYS) {
    return f.en ? `${best} Sales on ${d.active} day${d.active > 1 ? 's' : ''} only: too few to read a trend.` : `${best} Des ventes sur ${d.active} ${many(d.active, 'seul jour', 'jours')} : trop peu pour lire une tendance.`;
  }
  return f.en
    ? `${best} Sales on ${d.active} days out of ${d.days}, ${f.usd(d.avg)} per day on average.`
    : `${best} Des ventes ${d.active} jours sur ${d.days}, soit ${f.usd(d.avg)} par jour en moyenne.`;
}

// Série mensuelle : meilleur mois terminé et mois en cours (jamais comparé comme un mois complet)
export function monthlyNote(monthly, key, lang, { money = false, now = new Date() } = {}) {
  const f = formats(lang), rows = monthly ?? [];
  const show = (v) => (money ? f.usd(v) : f.num(v));
  if (!rows.length || !total(rows, key)) return f.en ? 'Nothing recorded over the last 12 months.' : 'Rien d’enregistré sur les 12 derniers mois.';
  const current = now.toISOString().slice(0, 7);
  const last = rows.at(-1);
  const partial = last?.month === current;
  const done = partial ? rows.slice(0, -1) : rows;
  const best = done.filter((r) => N(r[key]) > 0).reduce((a, r) => (!a || N(r[key]) > N(a[key]) ? r : a), null);
  const parts = [];
  if (best) parts.push(f.en ? `Best full month: ${f.month(best.month)} (${show(best[key])}).` : `Meilleur mois complet : ${f.month(best.month)} (${show(best[key])}).`);
  if (partial) {
    const day = now.getUTCDate();
    parts.push(f.en ? `${f.month(last.month)}, still running: ${show(last[key])} in ${day} day${day > 1 ? 's' : ''}.` : `${f.month(last.month).replace(/^./, (c) => c.toUpperCase())}, en cours : ${show(last[key])} en ${day} ${many(day, 'jour', 'jours')}.`);
  }
  return parts.join(' ');
}

// Répartition des commandes (depuis le lancement)
export function orderFacts(by) {
  const all = total(Object.values(by ?? {}));
  const paid = PAID.reduce((a, s) => a + N(by?.[s]), 0);
  return { all, paid, waiting: N(by?.pending_payment), disputed: N(by?.disputed), cancelled: N(by?.cancelled) + N(by?.refunded) };
}
export function ordersNote(by, lang) {
  const f = formats(lang), o = orderFacts(by);
  if (!o.all) return f.en ? 'No orders yet.' : 'Aucune commande pour l’instant.';
  const head = f.en ? `${f.num(o.paid)} of ${f.num(o.all)} orders are paid` : `${f.num(o.paid)} ${many(o.paid, 'commande payée', 'commandes payées')} sur ${f.num(o.all)}`;
  const share = o.all >= MIN_ORDERS ? ` (${f.pct(o.paid / o.all)})` : '';
  const more = [
    o.waiting && (f.en ? `${f.num(o.waiting)} awaiting payment` : `${f.num(o.waiting)} en attente de paiement`),
    o.disputed && (f.en ? `${f.num(o.disputed)} disputed` : `${f.num(o.disputed)} en litige`),
    o.cancelled && (f.en ? `${f.num(o.cancelled)} cancelled or refunded` : `${f.num(o.cancelled)} ${many(o.cancelled, 'annulée ou remboursée', 'annulées ou remboursées')}`),
  ].filter(Boolean);
  return `${head}${share}${more.length ? `${f.en ? '; ' : ' ; '}${list(more, f.en)}` : ''}.`;
}
function ordersItem(by, f, href, disputesHref) {
  const o = orderFacts(by);
  if (!o.all) return null;
  const text = ordersNote(by, f.en ? 'en' : 'fr');
  if (o.disputed) return { key: 'orders', icon: 'alert', href: disputesHref ?? href, tone: 'bad', title: f.en ? `${f.num(o.disputed)} order${o.disputed > 1 ? 's' : ''} in dispute` : `${f.num(o.disputed)} ${many(o.disputed, 'commande', 'commandes')} en litige`, text };
  if (o.waiting) {
    const high = o.all >= MIN_ORDERS && o.waiting / o.all >= 0.2;
    return { key: 'orders', icon: 'cart', href, tone: high ? 'warn' : 'info', title: f.en ? `${f.num(o.waiting)} order${o.waiting > 1 ? 's' : ''} awaiting payment` : `${f.num(o.waiting)} ${many(o.waiting, 'commande attend son paiement', 'commandes attendent leur paiement')}`, text };
  }
  return { key: 'orders', icon: 'cart', href, tone: 'good', title: f.en ? 'No order is waiting for payment' : 'Aucune commande n’attend son paiement', text };
}

// Paiements : réussite (confirmés ÷ confirmés + échoués) et moyen le plus utilisé
export function paymentFacts(status, methods) {
  const ok = N(status?.confirmed), ko = N(status?.failed);
  const all = total(Object.values(methods ?? {}));
  const [top, n] = Object.entries(methods ?? {}).sort((a, b) => N(b[1]) - N(a[1]))[0] ?? [];
  return { ok, ko, rate: ok + ko >= MIN_PAYMENTS ? ok / (ok + ko) : null, top, topShare: all >= MIN_PAYMENTS ? N(n) / all : null, all };
}
export function paymentsNote(status, methods, lang, methodLabel = (m) => m) {
  const f = formats(lang), p = paymentFacts(status, methods);
  if (!p.ok && !p.ko) return p.all ? (f.en ? 'No payment confirmed yet.' : 'Aucun paiement confirmé pour l’instant.') : (f.en ? 'No payments recorded.' : 'Aucun paiement enregistré.');
  const base = f.en ? `${f.num(p.ok)} confirmed, ${f.num(p.ko)} failed` : `${f.num(p.ok)} ${many(p.ok, 'confirmé', 'confirmés')}, ${f.num(p.ko)} ${many(p.ko, 'échoué', 'échoués')}`;
  if (p.rate == null) return f.en ? `${base}: too few to give a success rate.` : `${base} : trop peu pour donner un taux de réussite.`;
  const top = p.topShare != null ? (f.en ? ` ${methodLabel(p.top)} is the most used (${f.pct(p.topShare)}).` : ` ${methodLabel(p.top)} est le moyen le plus utilisé (${f.pct(p.topShare)}).`) : '';
  return `${base}.${top}`;
}
export function methodsNote(methods, lang, methodLabel = (m) => m) {
  const f = formats(lang), p = paymentFacts({}, methods);
  if (!p.all) return f.en ? 'No payments recorded.' : 'Aucun paiement enregistré.';
  if (p.topShare == null) return f.en ? `${f.num(p.all)} payments so far: too few to compare methods.` : `${f.num(p.all)} ${many(p.all, 'paiement', 'paiements')} pour l’instant : trop peu pour comparer.`;
  return f.en ? `${methodLabel(p.top)} makes ${f.pct(p.topShare)} of payments.` : `${methodLabel(p.top)} représente ${f.pct(p.topShare)} des paiements.`;
}

// Part de la première boutique dans les ventes payées
export function concentration(sellers, revenue) {
  const rows = (sellers ?? []).filter((s) => N(s.revenue) > 0);
  const all = N(revenue);
  if (!rows.length || !(all > 0)) return null;
  return { first: rows[0], share: Math.min(1, N(rows[0].revenue) / all), top3: Math.min(1, total(rows.slice(0, 3), 'revenue') / all), n: rows.length };
}
export function sellersNote(sellers, revenue, lang) {
  const f = formats(lang), c = concentration(sellers, revenue);
  if (!c) return null;
  if (c.n === 1) return f.en ? `${c.first.name} is the only store with paid sales.` : `${c.first.name} est la seule boutique avec des ventes payées.`;
  const one = f.en ? `${c.first.name} makes ${f.pct(c.share)} of all paid sales.` : `${c.first.name} fait ${f.pct(c.share)} des ventes payées.`;
  if (c.n < 4) return one;
  return `${one} ${f.en ? `The top 3 make ${f.pct(c.top3)}.` : `Les 3 premières boutiques en font ${f.pct(c.top3)}.`}`;
}
export function productsNote(products, lang) {
  const f = formats(lang), p = (products ?? [])[0];
  if (!p) return null;
  return f.en ? `Number one: ${p.title}, ${f.num(p.sold)} sold${p.revenue == null ? '' : ` (${f.usd(p.revenue)})`}.`
    : `Numéro un : ${p.title}, ${f.num(p.sold)} ${many(p.sold, 'vendu', 'vendus')}${p.revenue == null ? '' : ` (${f.usd(p.revenue)})`}.`;
}
export function countriesNote(countries, revenue, lang, nameOf = (c) => c.code) {
  const f = formats(lang);
  const rows = countries ?? [];
  const active = rows.filter((c) => N(c.revenue) > 0 || N(c.orders) > 0 || N(c.customers) > 0 || N(c.stores) > 0);
  if (!active.length) return f.en ? 'No activity by country yet.' : 'Aucune activité par pays pour l’instant.';
  const byMoney = N(revenue) > 0 && active.some((c) => N(c.revenue) > 0);
  const key = byMoney ? 'revenue' : 'customers';
  const first = [...active].sort((a, b) => N(b[key]) - N(a[key]))[0];
  const base = byMoney ? N(revenue) : total(active, 'customers');
  const count = f.en ? `${f.num(active.length)} countr${active.length > 1 ? 'ies' : 'y'} with activity out of ${f.num(rows.length)}.` : `${f.num(active.length)} pays avec de l’activité sur ${f.num(rows.length)}.`;
  if (!base) return count;
  const share = f.pct(Math.min(1, N(first[key]) / base));
  return f.en ? `${nameOf(first)} makes ${share} of ${byMoney ? 'sales' : 'customers'}. ${count}` : `${nameOf(first)} : ${share} des ${byMoney ? 'ventes' : 'clients'}. ${count}`;
}
export function commissionNote(monthly, lang) {
  const f = formats(lang), rev = total(monthly, 'revenue'), com = total(monthly, 'commission');
  if (!rev) return f.en ? 'No commission over the last 12 months.' : 'Aucune commission sur les 12 derniers mois.';
  return f.en ? `${f.usd(com)} over 12 months, ${f.pct(com / rev, 1)} of paid sales.` : `${f.usd(com)} sur 12 mois, soit ${f.pct(com / rev, 1)} des ventes payées.`;
}

// Points à traiter, du plus nombreux au moins nombreux
function todoItem(pending, names, f, href, who) {
  const rows = Object.entries(names).map(([key, [frOne, frMore, enOne, enMore]]) => ({ n: N(pending?.[key]), one: f.en ? enOne : frOne, more: f.en ? enMore : frMore })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const n = total(rows, 'n');
  if (!n) return { key: 'todo', icon: 'check', href, tone: 'good', title: f.en ? 'Nothing is waiting' : 'Rien n’est en attente', text: who.none };
  const shown = rows.slice(0, 3).map((r) => `${f.num(r.n)} ${many(r.n, r.one, r.more)}`);
  const rest = n - total(rows.slice(0, 3), 'n');
  const parts = rest > 0 ? [...shown, f.en ? `${f.num(rest)} other${rest > 1 ? 's' : ''}` : `${f.num(rest)} ${many(rest, 'autre', 'autres')}`] : shown;
  return { key: 'todo', icon: 'clock', href, tone: 'warn', title: who.title(n), text: `${list(parts, f.en).replace(/^./, (c) => c.toUpperCase())}.` };
}

function countItem(key, icon, k, days, f, href, words) {
  const t = trend(k.value, k.prev), P = f.period(days);
  if (t.dir === 'none') return null;
  const c = f.num(k.value), p = f.num(k.prev);
  const tail = N(k.total) ? (f.en ? ` ${f.num(k.total)} in total.` : ` ${f.num(k.total)} au total.`) : '';
  return {
    key, icon, href, tone: t.dir === 'down' || t.dir === 'stop' ? 'warn' : t.dir === 'flat' ? 'info' : 'good',
    title: `${c} ${many(k.value, words.one, words.more)}`,
    text: `${f.en ? `Over ${P}, against ${p} in the previous period.` : `Sur ${P}, contre ${p} sur la période précédente.`}${tail}`,
  };
}

// Ventes d'abord, puis ce qui demande de l'attention, puis ce qui va bien
const RANK = { bad: 0, warn: 1, good: 2, info: 3 };
function arrange(items, max) {
  const [first, ...rest] = items.filter(Boolean);
  if (!first) return [];
  return [first, ...rest.map((x, i) => [x, i]).sort((a, b) => RANK[a[0].tone] - RANK[b[0].tone] || a[1] - b[1]).map(([x]) => x)].slice(0, max);
}
function headline(items, f) {
  const watch = items.filter((x) => x.tone === 'bad' || x.tone === 'warn').length;
  return {
    lead: `${items[0]?.title ?? ''}.`,
    tail: watch ? (f.en ? `${watch} point${watch > 1 ? 's' : ''} to watch.` : `${watch} ${many(watch, 'point', 'points')} à surveiller.`) : (f.en ? 'Nothing to worry about.' : 'Aucun point d’alerte.'),
  };
}

// ---------- Console d'administration ----------
const ADMIN_TODO = {
  stores: ['boutique à vérifier', 'boutiques à vérifier', 'store to verify', 'stores to verify'],
  kyc: ['document KYC', 'documents KYC', 'KYC document', 'KYC documents'],
  products: ['produit à modérer', 'produits à modérer', 'product to review', 'products to review'],
  certifications: ['certification', 'certifications', 'certification', 'certifications'],
  payments: ['paiement à confirmer', 'paiements à confirmer', 'payment to confirm', 'payments to confirm'],
  payouts: ['versement à libérer', 'versements à libérer', 'payout to release', 'payouts to release'],
  refunds: ['remboursement', 'remboursements', 'refund', 'refunds'],
  disputes: ['litige', 'litiges', 'dispute', 'disputes'],
  tickets: ['demande d’assistance', 'demandes d’assistance', 'support request', 'support requests'],
};

export function adminInsights(o, { lang = 'fr', days = 30, methodLabel, countryLabel, now } = {}) {
  const f = formats(lang), k = o.kpis;
  const pay = paymentFacts(o.payments_by_status, o.payments_by_method);
  const con = concentration(o.top_sellers, k.revenue.total);
  const fatal = N(o.alerts?.app_errors_fatal_24h);
  const d = dailyFacts(o.sales_daily);
  const items = arrange([
    salesItem(k.revenue, days, f, '/admin/m/report-sales'),
    fatal ? { key: 'errors', icon: 'alert', href: '/admin/m/system-logs?f=fatal', tone: 'bad', title: f.en ? `${f.num(fatal)} severe app error${fatal > 1 ? 's' : ''}` : `${f.num(fatal)} ${many(fatal, 'erreur grave', 'erreurs graves')} dans l’application`, text: f.en ? 'Reported by phones over the last 24 hours.' : 'Remontées par les téléphones ces dernières 24 heures.' } : null,
    todoItem(o.pending, ADMIN_TODO, f, '/admin/m/notifications', {
      title: (n) => (f.en ? `${f.num(n)} decision${n > 1 ? 's' : ''} waiting for the team` : `${f.num(n)} ${many(n, 'décision attend', 'décisions attendent')} l’équipe`),
      none: f.en ? 'New requests will show up here.' : 'Les nouvelles demandes apparaîtront ici.',
    }),
    ordersItem(o.orders_by_status, f, '/admin/m/orders-pending', '/admin/litiges'),
    pay.rate != null ? {
      key: 'payments', icon: 'card', href: pay.ko ? '/admin/m/payments-failed' : '/admin/paiements', tone: pay.rate >= 0.9 ? 'good' : pay.rate >= 0.75 ? 'warn' : 'bad',
      title: f.en ? `${f.pct(pay.rate)} of payments succeed` : `${f.pct(pay.rate)} des paiements réussissent`, text: paymentsNote(o.payments_by_status, o.payments_by_method, lang, methodLabel),
    } : null,
    con && con.n > 1 && con.share >= 0.5 ? {
      key: 'concentration', icon: 'store', href: '/admin/m/seller-performance', tone: 'warn',
      title: f.en ? `One store makes ${f.pct(con.share)} of sales` : `Une boutique fait ${f.pct(con.share)} des ventes`,
      text: f.en ? `${con.first.name}: ${f.usd(con.first.revenue)} since launch. The business leans heavily on it.` : `${con.first.name} : ${f.usd(con.first.revenue)} depuis le lancement. L’activité repose beaucoup sur elle.`,
    } : null,
    countItem('customers', 'users', k.customers, days, f, '/admin/m/customers', f.en ? { one: 'new customer', more: 'new customers' } : { one: 'nouveau client', more: 'nouveaux clients' }),
    d.active >= MIN_ACTIVE_DAYS ? { key: 'rhythm', icon: 'activity', href: '/admin/m/report-sales', tone: 'info', title: f.en ? `Best day: ${f.day(d.best.day)}` : `Meilleur jour : ${f.day(d.best.day)}`, text: f.en ? `${f.usd(d.best.v)} that day; sales on ${d.active} days out of ${d.days}.` : `${f.usd(d.best.v)} ce jour-là ; des ventes ${d.active} jours sur ${d.days}.` } : null,
  ], 6);
  return {
    items, headline: headline(items, f),
    notes: {
      sales: dailyNote(o.sales_daily, lang),
      orders: ordersNote(o.orders_by_status, lang),
      monthlyRevenue: monthlyNote(o.monthly, 'revenue', lang, { money: true, now }),
      monthlyCommission: commissionNote(o.monthly, lang),
      monthlyOrders: monthlyNote(o.monthly, 'orders', lang, { now }),
      monthlyCustomers: monthlyNote(o.monthly, 'customers', lang, { now }),
      monthlyStores: monthlyNote(o.monthly, 'stores', lang, { now }),
      monthlyTransactions: monthlyNote(o.monthly, 'transactions', lang, { now }),
      countries: countriesNote(o.by_country, k.revenue.total, lang, countryLabel),
      payments: paymentsNote(o.payments_by_status, {}, lang),
      methods: methodsNote(o.payments_by_method, lang, methodLabel),
      products: productsNote(o.top_products, lang),
      sellers: sellersNote(o.top_sellers, k.revenue.total, lang),
    },
  };
}

// ---------- Espace vendeur ----------
const SELLER_TODO = {
  to_prepare: ['commande à préparer', 'commandes à préparer', 'order to prepare', 'orders to prepare'],
  to_ship: ['commande à expédier', 'commandes à expédier', 'order to ship', 'orders to ship'],
  open_rfqs: ['demande de devis', 'demandes de devis', 'quote request', 'quote requests'],
  quote_changes: ['devis à modifier', 'devis à modifier', 'quote to change', 'quotes to change'],
  unread_messages: ['message non lu', 'messages non lus', 'unread message', 'unread messages'],
  products_rejected: ['produit refusé à corriger', 'produits refusés à corriger', 'rejected product to fix', 'rejected products to fix'],
  docs_rejected: ['document à renvoyer', 'documents à renvoyer', 'document to resend', 'documents to resend'],
};
const TOP_LIMIT = 6; // seller_overview renvoie au plus 6 produits vendus : en dessous, la liste est complète

export function sellerInsights(o, { lang = 'fr', days = 30 } = {}) {
  const f = formats(lang), k = o.kpis;
  const views = N(k.views.value), orders = N(k.orders.value);
  const sold = new Set((o.top_products ?? []).map((p) => p.id));
  const complete = (o.top_products ?? []).length < TOP_LIMIT;
  const seen = complete ? (o.most_viewed ?? []).find((p) => N(p.views) >= 20 && !sold.has(p.id)) : null;
  const best = (o.top_products ?? [])[0];
  const held = N(o.payouts?.held?.usd), free = N(o.payouts?.releasable?.usd);
  const first = N(o.pending?.to_prepare) || N(o.pending?.to_ship) ? '/vendeur/commandes' : N(o.pending?.open_rfqs) || N(o.pending?.quote_changes) ? '/vendeur/demandes' : N(o.pending?.unread_messages) ? '/vendeur/messages' : '/vendeur/produits';
  const items = arrange([
    salesItem(k.revenue, days, f, '/vendeur/commandes'),
    todoItem(o.pending, SELLER_TODO, f, first, {
      title: (n) => (f.en ? `${f.num(n)} thing${n > 1 ? 's' : ''} to do` : `${f.num(n)} ${many(n, 'action à faire', 'actions à faire')}`),
      none: f.en ? 'New orders and messages will show up here.' : 'Les nouvelles commandes et les messages apparaîtront ici.',
    }),
    seen ? {
      key: 'seen', icon: 'eye', href: `/vendeur/produits/${seen.id}`, tone: 'warn', title: f.en ? `${seen.title}: seen, not sold` : `${seen.title} : vu, pas vendu`,
      text: f.en ? `${f.num(seen.views)} visits and no paid sale over ${f.period(days)}. Check its price, photos and stock.` : `${f.num(seen.views)} visites et aucune vente payée sur ${f.period(days)}. Vérifiez son prix, ses photos et son stock.`,
    } : null,
    views >= MIN_VIEWS ? {
      key: 'conversion', icon: 'eye', href: '/vendeur/produits', tone: orders ? 'info' : 'warn',
      title: orders ? (f.en ? `${f.dec((orders / views) * 100)} orders per 100 visits` : `${f.dec((orders / views) * 100)} ${many((orders / views) * 100, 'commande', 'commandes')} pour 100 visites`) : (f.en ? 'Visits but no orders' : 'Des visites, pas de commande'),
      text: f.en ? `${f.num(views)} visits and ${f.num(orders)} order${orders > 1 ? 's' : ''} over ${f.period(days)}.` : `${f.num(views)} visites et ${f.num(orders)} ${many(orders, 'commande', 'commandes')} sur ${f.period(days)}.`,
    } : null,
    best ? { key: 'best', icon: 'star', href: `/vendeur/produits/${best.id}`, tone: 'good', title: f.en ? `Best seller: ${best.title}` : `Meilleure vente : ${best.title}`, text: f.en ? `${f.num(best.sold)} sold${best.revenue == null ? '' : `, ${f.usd(best.revenue)}`} over ${f.period(days)}.` : `${f.num(best.sold)} ${many(best.sold, 'vendu', 'vendus')}${best.revenue == null ? '' : `, ${f.usd(best.revenue)}`} sur ${f.period(days)}.` } : null,
    held || free ? { key: 'payouts', icon: 'layers', href: '/vendeur/reversements', tone: 'info', title: f.en ? `${f.usd(held + free)} on the way to you` : `${f.usd(held + free)} à recevoir`, text: f.en ? `${f.usd(free)} delivered and releasable, ${f.usd(held)} held until delivery.` : `${f.usd(free)} de commandes livrées, ${f.usd(held)} bloqués jusqu’à la livraison.` } : null,
  ], 5);
  return {
    items, headline: headline(items, f),
    notes: { sales: dailyNote(o.sales_daily, lang), orders: ordersNote(o.orders_by_status, lang), products: productsNote(o.top_products, lang) },
  };
}

// Texte à partager (message, e-mail) : le même contenu que l'écran
export function shareText({ name, days, lang = 'fr', items, date = new Date() }) {
  const f = formats(lang);
  const when = new Intl.DateTimeFormat(LOC[lang] ?? LOC.fr, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Kinshasa' }).format(date);
  return [`${name} · ${f.en ? 'Key points' : 'L’essentiel'} (${f.period(days)}, ${when})`, ...items.map((x) => `• ${x.title}. ${x.text}`)].join('\n');
}
