// Import et export de produits par fichier .CSV : lecture du fichier, reconnaissance des colonnes, contrôle de chaque ligne.
// Même fichier dans l'espace vendeur (web/lib) et dans l'application (mobile/src) : un test vérifie que les deux copies sont identiques.
// Le contrôle définitif est fait par la base (import_products) ; ici on prévient le vendeur avant l'envoi.

export const MAX_ROWS = 1000;
export const CHUNK = 50;
export const MAX_IMAGES = 6;

// key : champ ; fr/en : titre de colonne du modèle ; alias : autres titres reconnus (sans accents ni ponctuation)
export const COLUMNS = [
  { key: 'sku', fr: 'SKU Elengi', en: 'Elengi SKU', alias: ['sku elengi mall', 'code elengi'], help: ['Laissez vide pour un nouveau produit : il est donné automatiquement (EMS-…). Remplissez-le seulement pour mettre à jour un produit existant.', 'Leave empty for a new product: it is generated automatically (EMS-…). Fill it only to update an existing product.'] },
  { key: 'ref', fr: 'Votre référence', en: 'Your reference', alias: ['reference', 'ref', 'reference vendeur', 'sku', 'variant sku', 'code', 'code article', 'code produit', 'item code', 'part number', 'numero article'] },
  { key: 'title', fr: 'Titre', en: 'Title', alias: ['nom', 'nom du produit', 'nom produit', 'produit', 'designation', 'libelle', 'article', 'name', 'product', 'product name', 'product title', 'item', 'intitule'], required: true },
  { key: 'category', fr: 'Catégorie', en: 'Category', alias: ['rayon', 'type', 'product type', 'product category', 'categories', 'famille', 'sous categorie', 'collection'] },
  { key: 'price', fr: 'Prix', en: 'Price', alias: ['prix unitaire', 'prix de vente', 'prix vente', 'tarif', 'montant', 'unit price', 'variant price', 'regular price', 'selling price', 'prix usd', 'prix cdf', 'pu'] },
  { key: 'currency', fr: 'Devise', en: 'Currency', alias: ['monnaie'] },
  { key: 'tiers', fr: 'Prix par quantité', en: 'Price by quantity', alias: ['paliers', 'prix degressif', 'prix degressifs', 'prix de gros', 'tier prices', 'bulk price', 'wholesale price'], help: ['Exemple : 1:5 | 50:4,50 | 100:4', 'Example: 1:5 | 50:4.50 | 100:4'] },
  { key: 'moq', fr: 'Commande minimale', en: 'Minimum order', alias: ['moq', 'quantite minimale', 'quantite min', 'minimum', 'min qty', 'min order', 'minimum order quantity'] },
  { key: 'unit', fr: 'Unité', en: 'Unit', alias: ['unite de vente', 'uom', 'conditionnement'] },
  { key: 'stock', fr: 'Stock', en: 'Stock', alias: ['quantite', 'qte', 'quantite en stock', 'stock disponible', 'quantity', 'qty', 'inventory', 'variant inventory qty', 'disponible'] },
  { key: 'description', fr: 'Description', en: 'Description', alias: ['details', 'detail', 'body', 'body html', 'texte', 'descriptif', 'long description', 'product description'] },
  { key: 'colors', fr: 'Couleurs', en: 'Colours', alias: ['couleur', 'color', 'colors', 'colour', 'coloris'] },
  { key: 'sizes', fr: 'Tailles', en: 'Sizes', alias: ['taille', 'size', 'pointure', 'pointures', 'dimension'] },
  { key: 'brand', fr: 'Marque', en: 'Brand', alias: ['vendor', 'fabricant', 'manufacturer'] },
  { key: 'condition', fr: 'État', en: 'Condition', alias: ['etat du produit', 'state'] },
  { key: 'attributes', fr: 'Caractéristiques', en: 'Specifications', alias: ['caracteristique', 'specs', 'specification', 'attributs', 'attributes'], help: ['Exemple : Matière: Coton | Origine: RD Congo', 'Example: Material: Cotton | Origin: DR Congo'] },
  { key: 'weight', fr: 'Poids (kg)', en: 'Weight (kg)', alias: ['poids', 'poids kg', 'weight', 'weight kg'] },
  { key: 'lead', fr: 'Délai (jours)', en: 'Lead time (days)', alias: ['delai', 'delai de livraison', 'delai jours', 'delivery time', 'lead time', 'delai min', 'delai max'], help: ['Exemple : 3-7', 'Example: 3-7'] },
  { key: 'shipping_terms', fr: 'Livraison', en: 'Delivery', alias: ['conditions de livraison', 'shipping', 'delivery terms', 'shipping terms'] },
  { key: 'return_policy', fr: 'Retours', en: 'Returns', alias: ['retour', 'politique de retour', 'return policy', 'return'] },
  { key: 'images', fr: 'Photos (liens)', en: 'Photos (links)', alias: ['photos', 'photo', 'image', 'images', 'image src', 'image url', 'images url', 'url image', 'lien photo', 'liens photos', 'photo url', 'variant image'], help: ['Liens https des photos, séparés par une barre |', 'https links to photos, separated by a bar |'] },
];
export const columnOf = (key) => COLUMNS.find((c) => c.key === key);

export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- Lecture du fichier ----------
const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };

function utf8(b, from) {
  let out = '';
  for (let i = from; i < b.length; ) {
    const c = b[i];
    let n = 0, cp = 0;
    if (c < 0x80) { cp = c; n = 1; } else if (c >= 0xc2 && c < 0xe0) { cp = c & 0x1f; n = 2; } else if (c >= 0xe0 && c < 0xf0) { cp = c & 0x0f; n = 3; } else if (c >= 0xf0 && c < 0xf5) { cp = c & 0x07; n = 4; } else return null;
    if (i + n > b.length) return null;
    for (let k = 1; k < n; k++) { const x = b[i + k]; if ((x & 0xc0) !== 0x80) return null; cp = (cp << 6) | (x & 0x3f); }
    out += String.fromCodePoint(cp); i += n;
  }
  return out;
}

// Excel enregistre selon les cas en UTF-8, en « Unicode » (UTF-16) ou en Windows-1252 : les trois sont lus correctement
export function decodeBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('XLSX');
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('XLSX');
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return utf8(b, 3) ?? latin(b, 3);
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) {
    const le = b[0] === 0xff; let out = '';
    for (let i = 2; i + 1 < b.length; i += 2) out += String.fromCharCode(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
    return out;
  }
  return utf8(b, 0) ?? latin(b, 0);
}
function latin(b, from) { let out = ''; for (let i = from; i < b.length; i++) out += b[i] >= 0x80 && b[i] < 0xa0 ? (CP1252[b[i]] ?? '') : String.fromCharCode(b[i]); return out; }

// Séparateur le plus présent dans la première ligne, en dehors des guillemets
function separatorOf(text) {
  const count = { ';': 0, ',': 0, '\t': 0, '|': 0 };
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') q = !q; else if (!q && (c === '\n' || c === '\r')) { if (Object.values(count).some(Boolean)) break; } else if (!q && c in count) count[c]++;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(count).sort((a, b) => b[1] - a[1])[0][0] : ';';
}

export function parseCsv(input) {
  let text = String(input ?? '').replace(/^\ufeff/, '');
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  const sep = hint ? hint[1] : separatorOf(text);
  const rows = []; let row = [], cell = '', q = false, line = 1, start = 1;
  const push = () => { row.push(cell); cell = ''; };
  const end = () => { push(); if (row.some((c) => c.trim() !== '')) rows.push({ line: start, cells: row.map((c) => c.trim()) }); row = []; start = line + 1; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else { cell += c; if (c === '\n') line++; }
    } else if (c === '"' && cell.trim() === '') { q = true; cell = ''; } else if (c === sep) push();
    else if (c === '\r') { if (text[i + 1] !== '\n') { end(); line++; } } else if (c === '\n') { end(); line++; } else cell += c;
  }
  if (cell !== '' || row.length) end();
  return { sep, rows };
}

// ---------- Colonnes ----------
export function guessMapping(header) {
  const names = header.map(plain); const map = {}; const used = new Set();
  const take = (key, test) => { if (map[key] != null) return; const i = names.findIndex((n, k) => n && !used.has(k) && test(n)); if (i >= 0) { map[key] = i; used.add(i); } };
  for (const c of COLUMNS) take(c.key, (n) => n === plain(c.fr) || n === plain(c.en));
  for (const c of COLUMNS) take(c.key, (n) => (c.alias ?? []).includes(n));
  // titres proches : « Prix (USD) », « Quantité en stock (pcs) »…
  for (const c of COLUMNS) take(c.key, (n) => [c.fr, c.en, ...(c.alias ?? [])].some((a) => { const p = plain(a); return p.length >= 4 && (n.startsWith(`${p} `) || n.endsWith(` ${p}`)); }));
  return map;
}

// ---------- Valeurs ----------
const UNIT_WORDS = {
  piece: ['piece', 'pieces', 'pc', 'pcs', 'unite', 'unites', 'unit', 'units', 'u', 'each', 'ea'], bag: ['sac', 'sacs', 'bag', 'bags', 'sachet', 'sachets'], can: ['bidon', 'bidons', 'can', 'cans', 'canette', 'canettes', 'boite de conserve'],
  box: ['boite', 'boites', 'box', 'boxes'], carton: ['carton', 'cartons', 'ctn', 'caisse', 'caisses', 'case'], kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes'], ton: ['tonne', 'tonnes', 't', 'ton', 'tons'],
  litre: ['litre', 'litres', 'l', 'liter', 'liters'], metre: ['metre', 'metres', 'm', 'meter', 'meters'], set: ['lot', 'lots', 'set', 'sets', 'ensemble', 'ensembles', 'kit', 'kits', 'pack', 'packs'], pair: ['paire', 'paires', 'pair', 'pairs'], pallet: ['palette', 'palettes', 'pallet', 'pallets'],
};
export function unitCode(v) { const p = plain(v); if (!p) return null; for (const [code, words] of Object.entries(UNIT_WORDS)) if (code === p || words.includes(p)) return code; return undefined; }

// « 1 250,50 », « 1,250.50 », « 12 $ », « 25 000 FC » ; la virgule seule est décimale, sauf « 1,250 » dans un fichier séparé par des virgules
export function toNumber(v, sep = ';') {
  let s = String(v ?? '').replace(/[\s\u00a0\u202f']/g, '').replace(/[^0-9.,-]/g, '');
  if (!s || !/[0-9]/.test(s)) return null;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = (s.match(/,/g).length > 1 || (sep === ',' && /^-?[1-9][0-9]{0,2},[0-9]{3}$/.test(s))) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (d >= 0 && s.match(/\./g).length > 1) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function currencyIn(v) { const s = String(v ?? '').toUpperCase(); return /CDF|\bFC\b|FC$|FRANC/.test(s) ? 'CDF' : /USD|\$|DOLLAR/.test(s) ? 'USD' : /EUR|€/.test(s) ? 'EUR' : null; }
const list = (v, re = /\s*[|;,/\n]\s*/) => [...new Set(String(v ?? '').split(re).map((x) => x.trim()).filter(Boolean))];
const cleanHtml = (v) => String(v ?? '').replace(/<\s*(br|\/p|\/li|\/div|\/h[1-6])\s*\/?\s*>/gi, '\n').replace(/<\s*li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();

export function parseTiers(v, sep) {
  return String(v ?? '').split(/\s*[|\n;]\s*/).map((x) => /^\s*([0-9][0-9\s]*)\s*(?::|=|\+|x|à partir de|=>)\s*(.+)$/i.exec(x)).filter(Boolean)
    .map((m) => ({ q: Math.round(toNumber(m[1]) ?? 0), p: toNumber(m[2], sep) })).filter((t) => t.q >= 1 && t.p != null);
}

// Catégorie par nom français ou anglais, par adresse (« smartphones ») ou par chemin (« Téléphones > Smartphones »)
export function categoryIndex(categories) {
  const idx = new Map();
  for (const c of categories ?? []) for (const n of [c.slug, c.name?.fr, c.name?.en]) { const p = plain(n); if (p && (!idx.has(p) || c.parent_id)) idx.set(p, c.id); }
  return idx;
}
export function findCategory(v, idx) {
  const parts = String(v ?? '').split(/\s*(?:>|\/|»|\|)\s*/).filter(Boolean).reverse();
  for (const x of [String(v ?? ''), ...parts]) { const p = plain(x); if (!p) continue; if (idx.has(p)) return idx.get(p); const s = p.replace(/s$/, ''); for (const [k, id] of idx) if (k === s || k === `${p}s` || k.replace(/s$/, '') === s) return id; }
  return null;
}

// ---------- Lignes prêtes à envoyer ----------
// Renvoie [{ line, data, images, errors: [], warnings: [] }] ; une ligne avec une erreur n'est pas envoyée
export function buildRows(rows, map, { sep = ';', categories = [], category = null, currency = 'USD', currencies = ['USD', 'CDF'], lang = 'fr' } = {}) {
  const L = (fr, en) => (lang === 'en' ? en : fr); const idx = categoryIndex(categories); const seen = new Map();
  const catName = (id) => { const c = (categories ?? []).find((x) => x.id === id); return c?.name?.[lang] ?? c?.name?.fr ?? ''; };
  return rows.map(({ line, cells }) => {
    const v = (k) => (map[k] == null ? '' : String(cells[map[k]] ?? '').trim());
    const errors = [], warnings = []; const data = { line };
    const code = /^EMS-[0-9]+$/i.test(v('sku')) ? v('sku') : /^EMS-[0-9]+$/i.test(v('ref')) ? v('ref') : '';
    const update = !!code;
    if (update) data.sku = code.toUpperCase();
    if (v('ref') && v('ref') !== code) data.ref = v('ref').slice(0, 80); else if (v('sku') && v('sku') !== code) data.ref = v('sku').slice(0, 80);
    const title = v('title').replace(/\s+/g, ' ');
    if (title) data.title = title.slice(0, 200);
    if (!update && title.length < 3) errors.push(L('Titre manquant ou trop court', 'Title missing or too short'));
    const key = plain(title);
    if (key && !update) { if (seen.has(key)) errors.push(L(`Même titre que la ligne ${seen.get(key)}`, `Same title as line ${seen.get(key)}`)); else seen.set(key, line); }
    // Catégorie
    const found = v('category') ? findCategory(v('category'), idx) : null;
    if (found) data.category_id = found;
    else if (!update) {
      if (category) { data.category_id = category; if (v('category')) warnings.push(L(`Catégorie « ${v('category')} » inconnue : ${catName(category)}`, `Unknown category “${v('category')}”: ${catName(category)}`)); }
      else warnings.push(v('category') ? L(`Catégorie « ${v('category')} » inconnue : à choisir`, `Unknown category “${v('category')}”: to choose`) : L('Catégorie à choisir', 'Category to choose'));
    }
    // Unité, quantités
    if (v('unit')) { const u = unitCode(v('unit')); if (u) data.unit = u; else warnings.push(L(`Unité « ${v('unit')} » inconnue : pièce`, `Unknown unit “${v('unit')}”: piece`)); }
    const int = (k, label, max) => { if (!v(k)) return undefined; const n = toNumber(v(k), sep); if (n == null || n < 0 || n > max) { errors.push(L(`${label[0]} illisible : « ${v(k)} »`, `${label[1]} unreadable: “${v(k)}”`)); return undefined; } return Math.round(n); };
    const stock = int('stock', ['Stock', 'Stock'], 1e8), moq = int('moq', ['Commande minimale', 'Minimum order'], 1e7);
    if (stock !== undefined) data.stock = stock;
    if (moq !== undefined) data.moq = Math.max(1, moq);
    // Prix
    let cur = v('currency') ? currencyIn(v('currency')) ?? v('currency').toUpperCase().slice(0, 3) : currencyIn(v('price'));
    if (cur && !currencies.includes(cur)) { errors.push(L(`Devise ${cur} non acceptée`, `Currency ${cur} not accepted`)); cur = null; }
    if (cur || !update) data.currency = cur ?? currency;
    const tiers = parseTiers(v('tiers'), sep);
    if (v('tiers') && !tiers.length) warnings.push(L('Prix par quantité illisible', 'Price by quantity unreadable'));
    if (v('price')) {
      const p = toNumber(v('price'), sep);
      if (p == null || p <= 0) errors.push(L(`Prix illisible : « ${v('price')} »`, `Price unreadable: “${v('price')}”`));
      else if (!tiers.some((t) => t.q <= (data.moq ?? 1))) tiers.push({ q: data.moq ?? 1, p });
    }
    if (tiers.some((t) => !(t.p > 0))) errors.push(L('Le prix doit être supérieur à zéro', 'The price must be above zero'));
    if (tiers.length) data.prices = tiers.sort((a, b) => a.q - b.q).slice(0, 10).map((t) => ({ q: t.q, p: Math.round(t.p * 100) / 100 }));
    else if (!update) warnings.push(L('Prix à ajouter', 'Price to add'));
    // Texte et caractéristiques
    const desc = cleanHtml(v('description'));
    if (desc) data.description = desc.slice(0, 8000);
    if (!update && desc.length < 40) warnings.push(L('Description à compléter (40 caractères)', 'Description to complete (40 characters)'));
    const attrs = v('attributes').split(/\s*[|\n]\s*/).map((x) => /^([^:=]{1,60})\s*[:=]\s*(.+)$/.exec(x)).filter(Boolean).map((m) => ({ k: m[1].trim(), v: m[2].trim() }));
    if (v('brand') && !attrs.some((a) => plain(a.k) === 'marque')) attrs.push({ k: 'Marque', v: v('brand') });
    if (v('condition') && !attrs.some((a) => plain(a.k) === 'etat')) attrs.push({ k: 'État', v: v('condition') });
    if (attrs.length) data.attributes = attrs.slice(0, 40);
    if (v('weight')) { const w = toNumber(v('weight'), sep); if (w != null && w >= 0) data.weight_kg = /\bg\b|gr/i.test(v('weight')) && !/kg/i.test(v('weight')) ? w / 1000 : w; else warnings.push(L('Poids illisible', 'Weight unreadable')); }
    if (v('lead')) { const m = v('lead').match(/[0-9]+/g)?.map(Number).filter((n) => n <= 365) ?? []; if (m.length) { data.lead_min = Math.min(...m.slice(0, 2)); data.lead_max = Math.max(...m.slice(0, 2)); } }
    if (v('shipping_terms')) data.shipping_terms = v('shipping_terms').slice(0, 2000);
    if (v('return_policy')) data.return_policy = v('return_policy').slice(0, 2000);
    // Options
    const options = [['Couleur', list(v('colors'))], ['Taille', list(v('sizes'))]].filter(([, x]) => x.length).map(([k, values]) => ({ key: k, values: values.slice(0, 30) }));
    if (options.length) { if (options.reduce((n, o) => n * o.values.length, 1) > 100) errors.push(L('Plus de 100 déclinaisons', 'More than 100 variants')); else data.options = options; }
    // Photos
    const links = v('images').split(/\s*[|\n]\s*|\s+(?=https?:)|,\s*(?=https?:)|;\s*(?=https?:)/).map((x) => x.trim()).filter(Boolean);
    const images = [...new Set(links.filter((x) => /^https?:\/\/[^\s]+\.[^\s]+/i.test(x)))].slice(0, MAX_IMAGES);
    if (links.length && !images.length) warnings.push(L('Liens de photos illisibles', 'Photo links unreadable'));
    if (!images.length && !update) warnings.push(L('Photo à ajouter', 'Photo to add'));
    return { line, title: data.title ?? data.sku ?? '', update, data, images, errors, warnings };
  });
}

// ---------- Modèle et export ----------
const cellOut = (v, sep) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?[0-9]/.test(s)) s = `'${s}`; return new RegExp(`["\\n\\r${sep}]`).test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows, sep = ';') => `\ufeff${rows.map((r) => r.map((c) => cellOut(c, sep)).join(sep)).join('\r\n')}\r\n`;

export function templateCsv(lang = 'fr') {
  const fr = lang !== 'en';
  const ex = {
    title: fr ? 'Chemise en lin homme' : 'Men’s linen shirt', category: fr ? 'Vêtements homme' : "Men's clothing", price: fr ? '15,00' : '15.00', currency: 'USD', tiers: fr ? '1:15 | 20:12,50' : '1:15 | 20:12.50',
    moq: '1', unit: fr ? 'pièce' : 'piece', stock: '120', ref: 'CH-LIN-01', description: fr ? 'Chemise 100 % lin, coupe classique, boutons nacrés. Lavable en machine à 30 °C.' : '100% linen shirt, classic fit, pearl buttons. Machine washable at 30°C.',
    colors: fr ? 'Blanc | Bleu' : 'White | Blue', sizes: 'M | L | XL', brand: '', condition: fr ? 'Neuf' : 'New', attributes: fr ? 'Matière: Lin | Origine: RD Congo' : 'Material: Linen | Origin: DR Congo', weight: fr ? '0,3' : '0.3', lead: '2-5',
    shipping_terms: '', return_policy: '', images: '', sku: '',
  };
  return toCsv([COLUMNS.map((c) => (fr ? c.fr : c.en)), COLUMNS.map((c) => ex[c.key] ?? '')], fr ? ';' : ',');
}

// Produits de la boutique avec leur SKU : modifiez prix ou stock dans Excel, puis importez le même fichier
export function exportCsv(products, { lang = 'fr', categories = [], imageUrl = (p) => p } = {}) {
  const fr = lang !== 'en'; const sep = fr ? ';' : ','; const num = (n) => (n == null ? '' : fr ? String(Number(n)).replace('.', ',') : String(Number(n)));
  const cat = (id) => { const c = categories.find((x) => x.id === id); return c?.name?.[fr ? 'fr' : 'en'] ?? c?.name?.fr ?? ''; };
  const opt = (p, k) => [...new Set((p.product_variants ?? []).map((v) => v.options?.[k]).filter(Boolean))].join(' | ');
  const rows = products.map((p) => {
    const tiers = [...(p.price_tiers ?? [])].sort((a, b) => a.min_qty - b.min_qty).map((t) => ({ q: t.min_qty, p: t.seller_unit_price ?? t.unit_price }));
    const r = {
      sku: p.sku, ref: p.seller_ref, title: p.title, category: cat(p.category_id), price: num(tiers[0]?.p), currency: p.currency, tiers: tiers.length > 1 ? tiers.map((t) => `${t.q}:${num(t.p)}`).join(' | ') : '', moq: p.moq, unit: p.unit, stock: p.stock,
      description: p.description, colors: opt(p, 'Couleur'), sizes: opt(p, 'Taille'), attributes: (Array.isArray(p.attributes) ? p.attributes : []).map((a) => `${a.k}: ${a.v}`).join(' | '), weight: num(p.weight_kg),
      lead: [p.lead_min_days, p.lead_max_days].filter((x) => x != null).join('-'), shipping_terms: p.shipping_terms, return_policy: p.return_policy,
      images: [...(p.product_media ?? [])].filter((m) => m.kind !== 'video').sort((a, b) => a.sort - b.sort).slice(0, MAX_IMAGES).map((m) => imageUrl(m.path)).join(' | '),
    };
    return COLUMNS.map((c) => r[c.key] ?? '');
  });
  return toCsv([COLUMNS.map((c) => (fr ? c.fr : c.en)), ...rows], sep);
}

// ---------- Envoi ----------
// Une photo déjà enregistrée sur ce même produit n'est pas renvoyée (fichier exporté puis réimporté)
const alreadyThere = (url, productId) => url.includes('/storage/v1/object/public/product-media/') && url.includes(`/${productId}/`);

// Lots de CHUNK lignes vers la base, puis les photos, trois à la fois.
// rpc(p) → résultat de import_products ; photo(id, lien, ordre) → lance une erreur si la photo est refusée ; stopped() → l'utilisateur a arrêté.
// Une coupure de réseau ne perd rien : `rest` contient les lignes à renvoyer (la base refuse deux fois le même titre).
export async function runImport({ rows, file = '', number = null, importId = null, rpc, photo, onProgress = () => undefined, stopped = () => false }) {
  const ready = rows.filter((r) => !r.errors.length);
  const out = { importId, number, created: 0, updated: 0, products: [], errors: rows.filter((r) => r.errors.length).map((r) => ({ line: r.line, title: r.title, error: r.errors.join(' · ') })), photos: 0, photoErrors: [], rest: [], failure: null };
  const byLine = new Map(ready.map((r) => [r.line, r]));
  let sent = 0;
  onProgress({ step: 'products', done: 0, total: ready.length });
  for (let i = 0; i < ready.length; i += CHUNK) {
    if (stopped()) { out.rest = ready.slice(i); break; }
    const part = ready.slice(i, i + CHUNK);
    try {
      const d = await rpc({ p_rows: part.map((r) => r.data), p_file: file, p_import: out.importId });
      out.importId = d.import_id; out.number = d.number; out.created += d.created; out.updated += d.updated;
      out.products.push(...(d.products ?? [])); out.errors.push(...(d.errors ?? []));
    } catch (e) { out.failure = e?.message ?? String(e); out.rest = ready.slice(i); break; }
    sent += part.length;
    onProgress({ step: 'products', done: sent, total: ready.length });
  }
  const jobs = out.products.flatMap((p) => (byLine.get(p.line)?.images ?? []).filter((u) => !alreadyThere(u, p.id)).map((url, k) => ({ p, url, sort: k + 1 })));
  let next = 0, done = 0;
  if (jobs.length) onProgress({ step: 'photos', done: 0, total: jobs.length });
  await Promise.all([1, 2, 3].map(async () => {
    while (next < jobs.length && !stopped()) {
      const j = jobs[next++];
      try { await photo(j.p.id, j.url, j.sort); out.photos++; } catch (e) { out.photoErrors.push({ line: j.p.line, title: j.p.title, url: j.url, error: e?.message ?? String(e) }); }
      onProgress({ step: 'photos', done: ++done, total: jobs.length });
    }
  }));
  out.errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return out;
}

// Lignes refusées, à corriger dans Excel puis à renvoyer
export const errorsCsv = (errors, lang = 'fr') => toCsv([lang === 'en' ? ['Line', 'Title', 'Problem'] : ['Ligne', 'Titre', 'Problème'], ...errors.map((e) => [e.line, e.title, e.error])], lang === 'en' ? ',' : ';');
