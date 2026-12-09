// Outils des pages publiques (liens partagés depuis l'application) : lecture anonyme ou avec la session, règles RLS identiques.
import { cache } from 'react';
import { serverClient } from '@/lib/supabase-server';
import { publicUrl } from '@/lib/media';

export const loadProduct = cache(async (id) => {
  const db = await serverClient();
  const { data } = await db.rpc('product_page', { p_product: id });
  return data;
});
export const loadStore = cache(async (id) => {
  const db = await serverClient();
  const { data } = await db.rpc('store_profile', { p_store: id });
  return data;
});
export const CARD = 'id, title, price_min, price_max, currency, moq, unit, sold_count, view_count, product_media(path, sort, kind), certifications(id)';
export const firstImage = (p) => [...(p?.product_media ?? p?.media ?? [])].filter((m) => m.kind !== 'video').sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))[0]?.path;
export const img = (path) => publicUrl('product-media', path);
export const asset = (path) => publicUrl('store-assets', path);
export const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');
const nf = (cur, max) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: max >= 1000 ? 0 : 2 });
export const price = (v, cur) => (v == null ? '—' : nf(cur, Number(v)).format(Number(v)));
export function range(min, max, cur) {
  if (min == null && max == null) return '—';
  const a = Number(min ?? max), b = Number(max ?? min);
  if (a === b) return price(a, cur);
  const f = nf(cur, b), num = (v) => f.formatToParts(v).filter((x) => x.type !== 'currency').map((x) => x.value).join('').trim();
  const sym = f.formatToParts(b).find((x) => x.type === 'currency')?.value ?? cur;
  return `${num(Math.min(a, b))}-${num(Math.max(a, b))} ${sym}`;
}
export const UNIT = { piece: ['pièce', 'pièces'], bag: ['sac', 'sacs'], can: ['bidon', 'bidons'], box: ['boîte', 'boîtes'], carton: ['carton', 'cartons'], kg: ['kg', 'kg'], ton: ['tonne', 'tonnes'], litre: ['litre', 'litres'], metre: ['mètre', 'mètres'], set: ['lot', 'lots'], pair: ['paire', 'paires'], pallet: ['palette', 'palettes'] };
export const unit = (u, n = 1) => (UNIT[u] ?? [u, u])[n > 1 ? 1 : 0];
export const SELLER = { manufacturer: 'Fabricant', wholesaler: 'Grossiste', distributor: 'Distributeur', importer: 'Importateur', retailer: 'Détaillant', artisan: 'Artisan', company: 'Entreprise' };
export const pick = (j) => (j && (j.fr || j.en)) || '';
export function years(joined) {
  if (!joined) return '';
  const y = Math.floor((Date.now() - new Date(joined).getTime()) / (365.25 * 86400000));
  return y < 1 ? 'Nouveau sur Elengi Mall' : y === 1 ? '1 an sur Elengi Mall' : `${y} ans sur Elengi Mall`;
}
const band = (usd) => [[10e3, '< $10K'], [50e3, '$10K – $50K'], [100e3, '$50K – $100K'], [200e3, '$100K – $200K'], [500e3, '$200K – $500K'], [1e6, '$500K – $1M'], [Infinity, '> $1M']].find(([m]) => usd < m)[1];
const resp = (m) => [[60, '≤ 1 h'], [180, '≤ 3 h'], [360, '≤ 6 h'], [720, '≤ 12 h'], [1440, '≤ 24 h'], [2880, '≤ 48 h']].find(([x]) => m <= x)?.[1] ?? '> 48 h';
const pct = (v) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(v * 100)} %`;
export function statItems(st) {
  if (!st) return [];
  const out = [];
  if (st.buyers_served > 0) out.push(['Acheteurs servis', String(st.buyers_served)]);
  if (st.revenue_usd_12m > 0) out.push(['Chiffre d’affaires en ligne', band(Number(st.revenue_usd_12m))]);
  if (st.response_minutes != null) out.push(['Temps de réponse', resp(Number(st.response_minutes))]);
  if (st.on_time_rate != null) out.push(['Expédition dans les délais', pct(Number(st.on_time_rate))]);
  if (st.avg_ship_days != null) out.push(['Délai moyen d’expédition', `${Math.max(1, Math.round(Number(st.avg_ship_days)))} jours`]);
  if (st.dispute_rate != null) out.push(['Taux de litiges', pct(Number(st.dispute_rate))]);
  return out;
}
export const SERVICES = {
  oem: 'Fabrication à votre marque (OEM)', odm: 'Conception de produits (ODM)', obm: 'Marque propre du fabricant (OBM)', private_label: 'Marque privée',
  samples: 'Échantillons disponibles', design: 'Service de conception', packaging: 'Emballage personnalisé', logistics: 'Logistique et expédition',
};
export const CUSTOM = { minor: 'Personnalisation simple', from_samples: 'Personnalisation à partir d’échantillons', from_designs: 'Personnalisation à partir de plans', full: 'Personnalisation complète' };
export const PAY = { bank_transfer: 'Virement bancaire', mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney', mtn_momo: 'MTN MoMo', moov_money: 'Moov Money', wave: 'Wave', multicaixa: 'Multicaixa', card: 'Carte bancaire' };
