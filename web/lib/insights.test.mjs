// npm test   (depuis web/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { adminInsights, sellerInsights, trend, monthlyNote, dailyNote, byWeek, paymentsNote, ordersNote, sellersNote, shareText, formats } from './insights.js';

const flat = (s) => s.replace(/[\u00a0\u202f]/g, ' '); // espaces insécables ramenés à des espaces simples
const kpi = (value = 0, prev = 0, total = value + prev) => ({ value, prev, total });
const month = (i, v = {}) => ({ month: `2026-${String(i).padStart(2, '0')}`, revenue: 0, commission: 0, orders: 0, customers: 0, stores: 0, transactions: 0, ...v });
const now = new Date('2026-12-21T12:00:00Z');

const admin = (over = {}) => ({
  kpis: { revenue: kpi(), orders: kpi(), customers: kpi(), sellers: kpi(), stores: kpi(), products: kpi(), transactions: kpi(), commission: kpi(), withdrawals: {}, employees: {}, ...over.kpis },
  sales_daily: [], monthly: [], orders_by_status: {}, payments_by_status: {}, payments_by_method: {}, by_country: [], top_products: [], top_sellers: [], pending: {}, alerts: {},
  ...over, ...(over.kpis ? { kpis: { revenue: kpi(), orders: kpi(), customers: kpi(), ...over.kpis } } : {}),
});
const item = (r, key) => r.items.find((x) => x.key === key);

test('évolution : stable sous 3 %, jamais de division par zéro', () => {
  assert.equal(trend(102, 100).dir, 'flat');
  assert.equal(trend(118, 100).dir, 'up');
  assert.equal(trend(80, 100).dir, 'down');
  assert.deepEqual(trend(10, 0), { dir: 'new', ratio: null });
  assert.deepEqual(trend(0, 0), { dir: 'none', ratio: null });
  assert.equal(trend(0, 5).dir, 'stop');
});

test('plateforme vide : aucune affirmation inventée', () => {
  const r = adminInsights(admin(), { now });
  assert.equal(item(r, 'sales').title, 'Pas encore de vente payée');
  assert.equal(item(r, 'orders'), undefined);
  assert.equal(item(r, 'payments'), undefined);
  assert.equal(item(r, 'todo').tone, 'good');
  assert.match(r.notes.sales, /Aucune vente payée/);
  assert.equal(r.notes.sellers, null);
});

test('ventes : hausse, baisse, forte hausse sans pourcentage trompeur', () => {
  const up = item(adminInsights(admin({ kpis: { revenue: kpi(4820, 4085) } }), { now }), 'sales');
  assert.equal(flat(up.title), 'Ventes en hausse de 18 %');
  assert.equal(flat(up.text), '4 820 $US sur 30 jours, contre 4 085 $US sur la période précédente.');
  assert.equal(up.tone, 'good');
  const down = item(adminInsights(admin({ kpis: { revenue: kpi(700, 1000) } }), { now }), 'sales');
  assert.equal(flat(down.title), 'Ventes en baisse de 30 %');
  assert.equal(down.tone, 'bad');
  const jump = item(adminInsights(admin({ kpis: { revenue: kpi(500, 5) } }), { now }), 'sales');
  assert.equal(jump.title, 'Ventes plus que triplées');
  const stop = item(adminInsights(admin({ kpis: { revenue: kpi(0, 300) } }), { now }), 'sales');
  assert.equal(stop.tone, 'bad');
});

test('commandes : litige avant attente, taux seulement à partir de 5 commandes', () => {
  assert.equal(flat(ordersNote({ paid: 1, pending_payment: 1 }, 'fr')), '1 commande payée sur 2 ; 1 en attente de paiement.');
  assert.equal(flat(ordersNote({ paid: 20, delivered: 4, pending_payment: 7 }, 'fr')), '24 commandes payées sur 31 (77 %) ; 7 en attente de paiement.');
  const r = adminInsights(admin({ orders_by_status: { paid: 5, pending_payment: 4, disputed: 1 } }), { now });
  assert.equal(item(r, 'orders').title, '1 commande en litige');
  assert.equal(item(r, 'orders').tone, 'bad');
});

test('paiements : pas de taux avec moins de 5 paiements terminés', () => {
  assert.match(paymentsNote({ confirmed: 2, failed: 1 }, {}, 'fr'), /trop peu/);
  assert.equal(flat(paymentsNote({ confirmed: 44, failed: 6 }, { mpesa: 31, card: 19 }, 'fr', (m) => ({ mpesa: 'M-Pesa' }[m] ?? m))), '44 confirmés, 6 échoués. M-Pesa est le moyen le plus utilisé (62 %).');
  const r = adminInsights(admin({ payments_by_status: { confirmed: 44, failed: 6 } }), { now });
  assert.equal(flat(item(r, 'payments').title), '88 % des paiements réussissent');
  assert.equal(item(r, 'payments').tone, 'warn');
});

test('mois en cours : annoncé comme partiel, jamais comparé à un mois complet', () => {
  const m = [month(10, { revenue: 1800 }), month(11, { revenue: 3200 }), month(12, { revenue: 1620 })];
  assert.equal(flat(monthlyNote(m, 'revenue', 'fr', { money: true, now })), 'Meilleur mois complet : novembre (3 200 $US). Décembre, en cours : 1 620 $US en 21 jours.');
  assert.equal(flat(monthlyNote([month(11), month(12, { orders: 3 })], 'orders', 'fr', { now })), 'Décembre, en cours : 3 en 21 jours.');
  assert.match(monthlyNote([month(11), month(12)], 'orders', 'fr', { now }), /Rien d’enregistré/);
});

test('jours : pas de tendance annoncée avec moins de 3 jours de ventes', () => {
  const d = (n) => Array.from({ length: 30 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, cur: i < n ? 10 * (i + 1) : 0, prev: 0 }));
  assert.match(dailyNote(d(2), 'fr'), /trop peu pour lire une tendance/);
  assert.equal(flat(dailyNote(d(9), 'fr')), 'Meilleur jour : mercredi 9 décembre (90 $US). Des ventes 9 jours sur 30, soit 15 $US par jour en moyenne.');
});

test('sur un an, regroupement par semaine sans perdre un jour', () => {
  const start = Date.UTC(2025, 11, 22);
  const year = Array.from({ length: 365 }, (_, i) => ({ day: new Date(start + i * 864e5).toISOString().slice(0, 10), cur: i + 1, prev: 1 }));
  const w = byWeek(year);
  assert.equal(w.length, 52);
  assert.equal(w.reduce((a, x) => a + x.cur, 0), (365 * 366) / 2);
  assert.equal(w.reduce((a, x) => a + x.prev, 0), 365);
  assert.deepEqual([w[0].day, w.at(-1).day, w.at(-1).to], ['2025-12-22', '2026-12-15', '2026-12-21']);
  assert.match(flat(dailyNote(year, 'fr')), /^Meilleure semaine : 15–21 décembre \(2 534 \$US\)\. Des ventes 365 jours sur 365/);
  for (const n of [1, 6, 7, 8, 13, 14, 15, 121]) assert.equal(byWeek(year.slice(0, n)).reduce((a, x) => a + x.cur, 0), (n * (n + 1)) / 2);
});

test('semaine à cheval sur deux mois, en français et en anglais', () => {
  assert.equal(flat(formats('fr').range('2026-11-28', '2026-12-04')), '28 novembre – 4 décembre');
  assert.equal(formats('en').range('2026-12-15', '2026-12-21'), 'December 15–21');
});

test('concentration : signalée à partir de la moitié des ventes et de deux boutiques', () => {
  const s = (a, b) => [{ name: 'Lisanga', revenue: a }, { name: 'Kin Bois', revenue: b }];
  assert.equal(flat(sellersNote(s(710, 290), 1000, 'fr')), 'Lisanga fait 71 % des ventes payées.');
  assert.ok(item(adminInsights(admin({ top_sellers: s(710, 290), kpis: { revenue: kpi(1000, 900, 1000) } }), { now }), 'concentration'));
  assert.equal(item(adminInsights(admin({ top_sellers: s(400, 350), kpis: { revenue: kpi(1000, 900, 1000) } }), { now }), 'concentration'), undefined);
  assert.equal(sellersNote([{ name: 'Lisanga', revenue: 5 }], 5, 'fr'), 'Lisanga est la seule boutique avec des ventes payées.');
});

test('vendeur : produit vu mais pas vendu, seulement si la liste des ventes est complète', () => {
  const o = (n) => ({ kpis: { revenue: kpi(320, 200), orders: kpi(6, 4), views: kpi(128, 90) }, sales_daily: [], orders_by_status: {}, payouts: {}, pending: { to_prepare: 2, unread_messages: 1 },
    top_products: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, title: `Produit ${i}`, sold: 9 - i, revenue: 50 })), most_viewed: [{ id: 'p0', title: 'Produit 0', views: 50 }, { id: 'x', title: 'Sac cuir', views: 46 }] });
  const r = sellerInsights(o(2));
  assert.equal(item(r, 'seen').title, 'Sac cuir : vu, pas vendu');
  assert.equal(item(sellerInsights(o(6)), 'seen'), undefined);
  assert.equal(flat(item(r, 'conversion').title), '4,7 commandes pour 100 visites');
  assert.equal(item(r, 'todo').text, '2 commandes à préparer et 1 message non lu.');
});

test('ordre : les ventes d’abord, puis ce qui demande de l’attention', () => {
  const r = adminInsights(admin({ kpis: { revenue: kpi(120, 100), customers: kpi(9, 3) }, orders_by_status: { paid: 6, disputed: 1 }, pending: { stores: 5, products: 4, disputes: 3, tickets: 2 } }), { now });
  assert.deepEqual(r.items.map((x) => x.key), ['sales', 'orders', 'todo', 'customers']);
  assert.equal(flat(`${r.headline.lead} ${r.headline.tail}`), 'Ventes en hausse de 20 %. 2 points à surveiller.');
  assert.equal(item(r, 'todo').text, '5 boutiques à vérifier, 4 produits à modérer, 3 litiges et 2 autres.');
});

test('parts : ni « 0 % » pour une part réelle, ni « 100 % » pour une part incomplète', () => {
  const f = formats('fr');
  assert.equal(flat(f.pct(0.004)), '1 %');
  assert.equal(flat(f.pct(0.996)), '99 %');
  assert.equal(flat(f.pct(1)), '100 %');
});

// Des milliers de situations tirées au hasard : aucune phrase ne doit contenir de valeur cassée
test('robustesse : ni NaN, ni undefined, ni part au-dessus de 100 %', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const maybe = (v) => (rnd(4) ? v : 0);
  for (let i = 0; i < 4000; i += 1) {
    const k = () => { const v = maybe(rnd(5000) / 7), p = maybe(rnd(5000) / 7); return { value: v, prev: p, total: v + p + maybe(rnd(900)) }; };
    const kpis = { revenue: k(), orders: k(), customers: k(), views: k(), commission: k() };
    const o = admin({ kpis, sales_daily: Array.from({ length: 30 }, (_, j) => ({ day: `2026-11-${String(j + 1).padStart(2, '0')}`, cur: maybe(rnd(300)), prev: 0 })),
      monthly: Array.from({ length: 12 }, (_, j) => month(j + 1, { revenue: maybe(rnd(3000)), commission: maybe(rnd(100)), orders: maybe(rnd(40)) })),
      orders_by_status: { paid: maybe(rnd(9)), pending_payment: maybe(rnd(9)), disputed: maybe(rnd(3)), cancelled: maybe(rnd(4)) },
      payments_by_status: { confirmed: maybe(rnd(40)), failed: maybe(rnd(9)) }, payments_by_method: { mpesa: maybe(rnd(20)), card: maybe(rnd(20)) },
      by_country: [{ code: 'CD', revenue: maybe(rnd(900)), customers: maybe(rnd(40)) }, { code: 'CG', revenue: maybe(rnd(90)), customers: 0 }],
      top_products: rnd(2) ? [{ id: 'a', title: 'A', sold: rnd(9), revenue: rnd(3) ? rnd(99) : null }] : [], top_sellers: rnd(2) ? [{ id: 's', name: 'S', revenue: maybe(rnd(900)) }, { id: 't', name: 'T', revenue: maybe(rnd(900)) }] : [],
      pending: { stores: maybe(rnd(9)), tickets: maybe(rnd(3)) }, alerts: { app_errors_fatal_24h: maybe(rnd(2)) }, payouts: { held: { usd: maybe(rnd(99)) } }, most_viewed: [{ id: 'z', title: 'Z', views: rnd(60) }] });
    for (const lang of ['fr', 'en']) {
      for (const r of [adminInsights(o, { lang, now, days: [7, 30, 90, 365][rnd(4)] }), sellerInsights(o, { lang })]) {
        const all = [r.headline.lead, r.headline.tail, ...r.items.flatMap((x) => [x.title, x.text]), ...Object.values(r.notes).filter(Boolean)].join(' | ');
        assert.doesNotMatch(all, /NaN|undefined|null|Infinity|\[object/, all);
        for (const [, p] of flat(all).matchAll(/(\d[\d ]*) ?% (?:des|de tous|of)/g)) assert.ok(Number(p.replace(/ /g, '')) <= 100, all);
        for (const x of r.items) assert.ok(x.href.startsWith('/') && x.title && x.text && x.icon);
      }
    }
  }
});

test('texte à partager : une ligne par point', () => {
  const r = adminInsights(admin({ kpis: { revenue: kpi(4820, 4085) } }), { now });
  const s = shareText({ name: 'Elengi Mall', days: 30, items: r.items, date: now });
  assert.match(flat(s), /^Elengi Mall · L’essentiel \(30 jours, 21 décembre 2026\)\n• Ventes en hausse de 18 %\. 4 820/);
});
