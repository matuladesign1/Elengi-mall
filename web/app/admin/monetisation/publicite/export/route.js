// Publicités filtrées, en .CSV (mêmes filtres que la page). Lecture : payments.read ou marketing.manage, contrôlée aussi par la base.
import { staffPage } from '@/lib/supabase-server';
import { toCsv } from '@/lib/product-import';
import { AD_STATUS, AD_BILLING } from '@/lib/finance';
import { audienceText, goalName } from '@/lib/ads';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const s = await staffPage(['payments.read', 'marketing.manage']);
  const q = new URL(request.url).searchParams, v = (k) => q.get(k) || null;
  const rows = [];
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await s.supabase.rpc('admin_ads_list', { p_status: v('etat'), p_kind: v('type'), p_goal: v('objectif'), p_search: v('q'), p_sort: v('tri') ?? 'recent', p_limit: 1000, p_offset: from });
    if (error) return new Response(error.message, { status: 500 });
    rows.push(...data.rows);
    if (data.rows.length < 1000) break;
  }
  const d = (x) => (x ? new Date(x).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '');
  const f = (x) => (x == null ? '' : String(x).replace('.', ','));
  const csv = toCsv([
    ['Publicité', 'Boutique', 'Type', 'Objectif', 'Audience', 'État', 'Début', 'Fin', 'Facturation', 'Prix', 'Budget', 'Dépensé', 'Devise', 'Personnes atteintes', 'Affichages', 'Visites', 'Messages', 'Commandes', 'Ventes (USD)', 'Abonnés'],
    ...rows.map((c) => [c.title || c.name, c.store_name, c.is_boost ? 'Boost' : c.placement_name?.fr, c.is_boost ? goalName(c.goal) : '', c.is_boost ? audienceText(c.audience, {}) : '', AD_STATUS[c.status]?.[0] ?? c.status, d(c.starts_at), d(c.ends_at), AD_BILLING[c.billing], f(c.bid), f(c.budget), f(c.spent), c.currency, c.reach, c.impressions, c.clicks, c.messages, c.orders, f(c.revenue), c.follows]),
  ]);
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="elengi-ads-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
}
