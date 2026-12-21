import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRows, currencyIn, decodeBytes, exportCsv, findCategory, categoryIndex, guessMapping, parseCsv, parseTiers, templateCsv, toNumber, unitCode, errorsCsv, runImport } from './product-import.js';

const cats = [{ id: 'a', slug: 'mode-textile', name: { fr: 'Mode et textile', en: 'Fashion & textiles' }, parent_id: null }, { id: 'b', slug: 'vetements-hommes', name: { fr: 'Vêtements homme', en: "Men's clothing" }, parent_id: 'a' }, { id: 'c', slug: 'smartphones', name: { fr: 'Smartphones', en: 'Smartphones' }, parent_id: 'z' }];
const enc = (s) => new TextEncoder().encode(s);

test('même fichier dans l’application et sur le site', () => {
  assert.equal(readFileSync(new URL('./product-import.js', import.meta.url), 'utf8'), readFileSync(new URL('../../mobile/src/product-import.js', import.meta.url), 'utf8'));
});
test('encodages d’Excel : UTF-8, UTF-8 avec marque, Windows-1252, Unicode', () => {
  assert.equal(decodeBytes(enc('Été;5')), 'Été;5');
  assert.equal(decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc('Été')])), 'Été');
  assert.equal(decodeBytes(new Uint8Array([0xc9, 0x74, 0xe9, 0x20, 0x80, 0x35])), 'Été €5');
  assert.equal(decodeBytes(new Uint8Array([0xff, 0xfe, 0xc9, 0x00, 0x74, 0x00])), 'Ét');
  assert.throws(() => decodeBytes(new Uint8Array([0x50, 0x4b, 3, 4])), /XLSX/);
});
test('séparateurs, guillemets, retours à la ligne dans une cellule', () => {
  const r = parseCsv('Titre;Description;Prix\r\n"Sac ""cuir""";"Ligne 1\nLigne 2; suite";12,5\r\n;;\r\nMontre;x;30');
  assert.equal(r.sep, ';');
  assert.deepEqual(r.rows.map((x) => x.cells), [['Titre', 'Description', 'Prix'], ['Sac "cuir"', 'Ligne 1\nLigne 2; suite', '12,5'], ['Montre', 'x', '30']]);
  assert.deepEqual(r.rows.map((x) => x.line), [1, 2, 5]);
  assert.equal(parseCsv('a,b\n1,2').sep, ','); assert.equal(parseCsv('a\tb\n1\t2').sep, '\t'); assert.equal(parseCsv('sep=,\na,b').rows[0].cells.length, 2);
});
test('colonnes reconnues en français, en anglais et depuis d’autres logiciels', () => {
  assert.deepEqual(guessMapping(['Nom du produit', 'Prix (USD)', 'Quantité', 'Catégorie', 'SKU', 'Photo']), { title: 0, price: 1, stock: 2, category: 3, ref: 4, images: 5 });
  const m = guessMapping(['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Type', 'Variant SKU', 'Variant Price', 'Variant Inventory Qty', 'Image Src']);
  assert.deepEqual([m.title, m.description, m.brand, m.category, m.ref, m.price, m.stock, m.images], [1, 2, 3, 4, 5, 6, 7, 8]);
  const t = parseCsv(templateCsv('fr')).rows; assert.equal(Object.keys(guessMapping(t[0].cells)).length, t[0].cells.length);
  const e = parseCsv(templateCsv('en')).rows; assert.equal(Object.keys(guessMapping(e[0].cells)).length, e[0].cells.length);
});
test('nombres, devises, unités, paliers', () => {
  assert.equal(toNumber('1 250,50'), 1250.5); assert.equal(toNumber('1,250.50'), 1250.5); assert.equal(toNumber('12,5 $'), 12.5); assert.equal(toNumber('25 000 FC'), 25000);
  assert.equal(toNumber('1,250', ','), 1250); assert.equal(toNumber('1,250', ';'), 1.25); assert.equal(toNumber('gratuit'), null); assert.equal(toNumber(''), null);
  assert.equal(currencyIn('25 000 FC'), 'CDF'); assert.equal(currencyIn('$12'), 'USD'); assert.equal(currencyIn('12'), null);
  assert.equal(unitCode('Pièces'), 'piece'); assert.equal(unitCode('lot'), 'set'); assert.equal(unitCode('sac'), 'bag'); assert.equal(unitCode('xyz'), undefined); assert.equal(unitCode(''), null);
  assert.deepEqual(parseTiers('1:5 | 50:4,50 | 100:4'), [{ q: 1, p: 5 }, { q: 50, p: 4.5 }, { q: 100, p: 4 }]);
});
test('catégories par nom, chemin et pluriel', () => {
  const i = categoryIndex(cats);
  assert.equal(findCategory('Vêtements hommes', i), 'b'); assert.equal(findCategory('Mode et textile > Vêtements homme', i), 'b'); assert.equal(findCategory('smartphone', i), 'c'); assert.equal(findCategory('Bateaux', i), null);
});
test('contrôle des lignes : erreurs bloquantes et points à compléter', () => {
  const { sep, rows } = parseCsv('Titre;Prix;Stock;Catégorie;Couleur;Taille;Photo;SKU;Commande minimale\nPolo;5 $;10;Vêtements homme;Noir/Blanc;M,L;https://x.cd/a.jpg | https://x.cd/b.png;P-1;10\nPolo;6;1;;;;;;\n;4;;;;;;;\nJean;abc;;;;;;;\n;7,5;99;;;;;EMS-2612000001;');
  const out = buildRows(rows.slice(1), guessMapping(rows[0].cells), { sep, categories: cats, lang: 'fr' });
  assert.deepEqual(out.map((r) => r.errors.length > 0), [false, true, true, true, false]);
  assert.deepEqual(out[0].data, { line: 2, ref: 'P-1', title: 'Polo', category_id: 'b', stock: 10, moq: 10, currency: 'USD', prices: [{ q: 10, p: 5 }], options: [{ key: 'Couleur', values: ['Noir', 'Blanc'] }, { key: 'Taille', values: ['M', 'L'] }] });
  assert.deepEqual(out[0].images, ['https://x.cd/a.jpg', 'https://x.cd/b.png']);
  assert.match(out[1].errors[0], /ligne 2/);
  assert.equal(out[4].update, true); assert.equal(out[4].data.sku, 'EMS-2612000001'); assert.deepEqual(out[4].data.prices, [{ q: 1, p: 7.5 }]); assert.equal(out[4].data.currency, undefined);
});
test('export puis réimport : même SKU, prix et stock', () => {
  const csv = exportCsv([{ sku: 'EMS-2612000007', seller_ref: 'R7', title: 'Sac "raphia"; grand', category_id: 'b', currency: 'USD', moq: 2, unit: 'pair', stock: 8, description: 'Ligne 1\nLigne 2', price_tiers: [{ min_qty: 2, unit_price: 10.5, seller_unit_price: 10 }, { min_qty: 20, unit_price: 9, seller_unit_price: 8.5 }], product_variants: [{ options: { Couleur: 'Noir' } }], attributes: [{ k: 'Matière', v: 'Raphia' }], product_media: [{ path: 'p/1.jpg', sort: 1, kind: 'image' }] }], { categories: cats, imageUrl: (p) => `https://x.cd/${p}` });
  const { sep, rows } = parseCsv(csv); const [r] = buildRows(rows.slice(1), guessMapping(rows[0].cells), { sep, categories: cats });
  assert.equal(r.update, true); assert.deepEqual(r.errors, []);
  assert.deepEqual([r.data.sku, r.data.ref, r.data.title, r.data.stock, r.data.unit, r.data.prices], ['EMS-2612000007', 'R7', 'Sac "raphia"; grand', 8, 'pair', [{ q: 2, p: 10 }, { q: 20, p: 8.5 }]]);
});
test('une formule de tableur n’est jamais exportée telle quelle', () => {
  assert.match(exportCsv([{ sku: 'EMS-1', title: '=HYPERLINK("x")' }]), /'=HYPERLINK/);
});
test('envoi par lots, photos ensuite, une seule fois par produit', async () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ line: i + 2, title: `P${i}`, data: { line: i + 2, title: `P${i}` }, images: i < 2 ? ['https://x.cd/a.jpg', `https://b.supabase.co/storage/v1/object/public/product-media/s/id${i + 2}/z.jpg`] : [], errors: i === 5 ? ['Titre manquant'] : [], warnings: [] }));
  const lots = [], photos = [], steps = [];
  const out = await runImport({
    rows, file: 'x.csv', onProgress: (p) => steps.push(p),
    rpc: async (p) => { lots.push(p); return { import_id: 'imp', number: 'IMP-2026-00001', created: p.p_rows.length, updated: 0, products: p.p_rows.map((r) => ({ line: r.line, id: `id${r.line}`, title: r.title })), errors: [] }; },
    photo: async (id, url, sort) => { photos.push([id, url, sort]); if (id === 'id3') throw new Error('Photo illisible'); },
  });
  assert.deepEqual(lots.map((l) => l.p_rows.length), [50, 50, 19]); assert.deepEqual(lots.map((l) => l.p_import), [null, 'imp', 'imp']);
  assert.equal(out.created, 119); assert.equal(out.number, 'IMP-2026-00001'); assert.deepEqual(out.errors, [{ line: 7, title: 'P5', error: 'Titre manquant' }]);
  assert.deepEqual(photos.map((p) => p[0]).sort(), ['id2', 'id3']); assert.equal(out.photos, 1); assert.equal(out.photoErrors[0].error, 'Photo illisible');
  assert.deepEqual(steps.at(-1), { step: 'photos', done: 2, total: 2 }); assert.equal(out.failure, null); assert.equal(out.rest.length, 0);
});
test('coupure de réseau : ce qui est passé est gardé, le reste peut être repris', async () => {
  const rows = Array.from({ length: 70 }, (_, i) => ({ line: i + 2, title: `P${i}`, data: { line: i + 2 }, images: [], errors: [], warnings: [] }));
  let n = 0;
  const out = await runImport({ rows, photo: async () => undefined, rpc: async (p) => { if (++n === 2) throw new Error('Network request failed'); return { import_id: 'i', number: 'IMP-2026-00002', created: p.p_rows.length, updated: 0, products: [], errors: [] }; } });
  assert.equal(out.created, 50); assert.equal(out.rest.length, 20); assert.equal(out.rest[0].line, 52); assert.match(out.failure, /Network/); assert.equal(out.importId, 'i');
});
test('liste des lignes refusées, à ouvrir dans Excel', () => {
  assert.equal(errorsCsv([{ line: 3, title: 'Polo; bleu', error: 'Prix illisible' }]), '\ufeffLigne;Titre;Problème\r\n3;"Polo; bleu";Prix illisible\r\n');
});
