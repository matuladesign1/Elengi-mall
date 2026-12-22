import test from 'node:test'; import assert from 'node:assert/strict';
import { adsInsights, audienceText, budgetSteps, endText, extendCost, mainResult, nearest, range2 } from './ads.js';
const clean = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
test('le résultat affiché suit l’objectif', () => {
  const c = { clicks: 40, messages: 1, orders: 0, reach: 900, spent: 2 };
  assert.deepEqual([mainResult({ ...c, goal: 'visits' }).value, mainResult({ ...c, goal: 'visits' }).label, mainResult({ ...c, goal: 'visits' }).cost], [40, 'visites', 0.05]);
  assert.equal(mainResult({ ...c, goal: 'messages' }).label, 'message'); assert.equal(mainResult({ ...c, goal: 'orders' }).cost, null); assert.equal(mainResult({ ...c, goal: 'awareness' }).value, 900);
});
test('audience, fin et estimations en clair', () => {
  assert.equal(audienceText({ type: 'auto' }), 'Choisie par Elengi Mall');
  assert.equal(audienceText({ type: 'custom', countries: ['CD'], cities: ['Goma'] }, { countries: [{ code: 'CD', name: { fr: 'RD Congo' } }] }), 'RD Congo, Goma');
  const now = Date.parse('2026-12-22T00:00:00Z');
  assert.equal(endText('2026-12-26T01:00:00Z', now), 'encore 4 jours'); assert.equal(endText('2026-12-22T05:00:00Z', now), 'se termine dans 5 h'); assert.equal(endText('2026-12-21T05:00:00Z', now), 'terminée');
  assert.equal(clean(range2(118, 1960)), '118 – 1 960'); assert.equal(range2(270, 270), '270');
});
test('curseur de budget borné par les réglages de la console', () => {
  const s = budgetSteps(1, 60); assert.equal(s[0], 1); assert.equal(s.at(-1), 60); assert.ok(!s.includes(75)); assert.equal(s[nearest(s, 11)], 10);
});
test('prolonger : même calcul que la base', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  assert.equal(extendCost({ spent: 10, budget: 21, ends_at: '2026-12-24T00:00:00Z' }, 3, 3, now), 4);   // 10 + 3 × 5 − 21
  assert.equal(extendCost({ spent: 1.001, budget: 21, ends_at: '2026-12-24T00:00:00Z' }, 0, 3, now), -13.99);
});
test('phrases à retenir seulement avec de vrais chiffres', () => {
  assert.deepEqual(adsInsights({ kpis: { spend: 0 } }), []);
  const out = adsInsights({ kpis: { spend: 100, revenue: 450 }, goals: [{ key: 'orders', spend: 60 }, { key: 'visits', spend: 40 }], surfaces: [{ key: 'feed', name: { fr: 'Fil d’accueil' }, impressions: 1000, clicks: 40 }, { key: 'search', name: { fr: 'Recherche' }, impressions: 500, clicks: 30 }, { key: 'x', impressions: 10, clicks: 9 }] }).map(clean);
  assert.deepEqual(out, ['Plus de commandes : 60 % des dépenses publicitaires.', '1 $ de publicité a rapporté 4,50 $US de ventes aux boutiques.', 'Recherche : l’endroit où l’annonce est le plus ouverte (6,0 %).']);
});
