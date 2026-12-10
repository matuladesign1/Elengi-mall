// Lecture des données d'un module (page et export CSV partagent exactement la même requête)
import { PAYMENT_METHOD, label, countryName } from './console-labels';
import { DOC_TYPES, RISK } from './format';
import { LOCALE } from './console-i18n';

export const PAGE_SIZE = 25;
export const EXPORT_MAX = 5000;

// Valeur d'un chemin « stores.name » dans une ligne
export const pick = (row, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), row);

// Texte de recherche sans caractères qui changeraient le filtre PostgREST
const clean = (q) => String(q ?? '').replace(/[,()%*\\:"']/g, ' ').trim().slice(0, 80);

export function currentFilter(mod, f) {
  const filters = mod.filters ?? [];
  const key = f ?? mod.defaultFilter ?? '';
  return filters.find((x) => x.key === key) ?? filters.find((x) => x.key === '') ?? null;
}

// Renvoie { rows, count, error } pour la page demandée (ou tout, jusqu'à EXPORT_MAX, pour l'export)
export async function fetchModule(supabase, mod, { q = '', f, page = 1, all = false } = {}) {
  const size = all ? EXPORT_MAX : mod.pageSize ?? PAGE_SIZE;
  const from = all ? 0 : (Math.max(1, page) - 1) * size;
  const search = clean(q);

  if (mod.kind === 'table') {
    let query = supabase.from(mod.table).select(mod.select, { count: 'exact' });
    if (mod.apply) query = mod.apply(query);
    const filter = currentFilter(mod, f);
    if (filter?.apply) query = filter.apply(query);
    if (search && mod.search?.length) query = query.or(mod.search.map((c) => `${c}.ilike.%${search}%`).join(','));
    query = query.order(mod.order ?? 'created_at', { ascending: !!mod.asc, nullsFirst: false }).range(from, from + size - 1);
    const { data, count, error } = await query;
    return { rows: data ?? [], count: count ?? 0, error };
  }

  if (mod.kind === 'people') {
    const { data, error } = await supabase.rpc('admin_people', { p_kind: mod.people, p_search: search || null, p_limit: size, p_offset: from });
    return { rows: data?.rows ?? [], count: data?.count ?? 0, error };
  }

  if (mod.kind === 'rpc') {
    const args = { ...(mod.args ?? {}), p_limit: size, p_offset: from };
    if (mod.searchArg) args[mod.searchArg] = search || null;
    const { data, error } = await supabase.rpc(mod.rpc, args);
    return { rows: data?.rows ?? [], count: data?.count ?? 0, error };
  }

  if (mod.kind === 'rows') {
    const { data, error } = await supabase.rpc(mod.rpc, mod.args ?? {});
    let rows = Array.isArray(data) ? data : [];
    if (search && mod.search?.length) {
      const s = search.toLowerCase();
      rows = rows.filter((r) => mod.search.some((c) => String(pick(r, c) ?? '').toLowerCase().includes(s)));
    }
    return { rows: all ? rows : rows.slice(from, from + size), count: rows.length, error };
  }

  return { rows: [], count: 0, error: null };
}

// Noms des personnes citées dans les colonnes « person » (une seule requête)
export async function resolvePeople(supabase, cols, rows) {
  const keys = cols.filter((c) => c[3] === 'person').map((c) => c[0]);
  const ids = [...new Set(rows.flatMap((r) => keys.map((k) => pick(r, k))).filter(Boolean))];
  if (!ids.length) return {};
  const { data } = await supabase.from('profiles').select('id, full_name, company_name').in('id', ids.slice(0, 1000));
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name || p.company_name || '']));
}

// Valeur d'une cellule en texte brut (export CSV et info-bulles)
export function cellText(col, row, lang, names = {}) {
  const [path, , , type, opts = {}] = col;
  const v = pick(row, path);
  const loc = LOCALE[lang];
  if (v == null || v === '') {
    if (opts.empty) return opts.empty[lang];
    return type === 'bool' || type === 'has' ? (lang === 'en' ? 'No' : 'Non') : '';
  }
  switch (type) {
    case 'money': {
      const cur = pick(row, opts.cur ?? 'currency') || 'USD';
      try { return new Intl.NumberFormat(loc, { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(Number(v)); } catch { return `${v} ${cur}`; }
    }
    case 'usd': return new Intl.NumberFormat(loc, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(v));
    case 'num': return new Intl.NumberFormat(loc, { maximumFractionDigits: opts.digits ?? 0 }).format(Number(v));
    case 'pct': return `${new Intl.NumberFormat(loc, { maximumFractionDigits: 2 }).format(Number(v) * 100)} %`;
    case 'date': return new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(new Date(v));
    case 'datetime': case 'ago': return new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));
    case 'bool': case 'has': return v ? (lang === 'en' ? 'Yes' : 'Oui') : (lang === 'en' ? 'No' : 'Non');
    case 'status': return label(opts.map, v, lang);
    case 'jsonname': return countryName(v, lang);
    case 'list': return Array.isArray(v) ? v.join(', ') : String(v);
    case 'person': return names[v] || String(v).slice(0, 8);
    case 'method': return label(PAYMENT_METHOD, v, lang);
    case 'doctype': return DOC_TYPES?.[v] ?? v;
    case 'risk': return (Array.isArray(v) ? v : [v]).map((x) => RISK?.[x] ?? x).join(', ');
    case 'coupon': return row.discount_type === 'percent' ? `${v} %` : cellText([path, '', '', 'money', { cur: 'currency' }], row, lang);
    default: return String(v);
  }
}
