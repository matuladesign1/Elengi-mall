// Elengi Ads : libellés et petites règles communs à l'espace vendeur et à la console (mêmes textes que l'application).
// Les prix, le crédit, l'audience et les résultats viennent toujours de la base (migration 0031).
export const GOALS = {
  auto: { icon: 'spark', fr: 'Automatique', sub: 'Elengi Mall montre l’annonce aux personnes les plus susceptibles d’agir.' },
  visits: { icon: 'eye', fr: 'Plus de visites', sub: 'Faire ouvrir la fiche par le plus de monde possible.' },
  messages: { icon: 'message', fr: 'Plus de messages', sub: 'Bouton « Écrire au vendeur », montré d’abord à ceux qui discutent avec les boutiques.' },
  orders: { icon: 'cart', fr: 'Plus de commandes', sub: 'Bouton « Commander », montré d’abord à ceux qui ont déjà acheté.' },
  awareness: { icon: 'megaphone', fr: 'Se faire connaître', sub: 'Être vu par le plus de personnes différentes. Payé aux affichages, pas aux visites.' },
};
export const goalName = (k) => GOALS[k]?.fr ?? (k === 'classic' ? 'Campagne détaillée' : k ?? '—');

// Diffusion réelle : statut de la campagne, ou ce qui se passe quand elle est active
export const DELIVERY = {
  running: ['En cours', 'good'],
  starting: ['Démarrage', 'wait', 'L’annonce vient d’être lancée : les premiers résultats arrivent dans les prochaines heures.'],
  day_done: ['Budget du jour atteint', 'good', 'Le budget d’aujourd’hui est dépensé. La diffusion reprend demain.'],
  limited: ['Diffusion limitée', 'wait', 'Personne dans cette audience n’a vu l’annonce depuis 24 heures. Arrêtez ce boost (le reste revient à votre crédit), puis relancez-le avec une audience plus large.'],
  product_off: ['Produit hors ligne', 'bad', 'Le produit n’est plus publié : l’annonce n’est plus montrée et rien n’est dépensé.'],
  closed: ['Boost fermé', 'wait', 'Le Boost est momentanément fermé par l’équipe. Rien n’est dépensé.'],
  scheduled: ['Programmée', 'wait'],
  pending: ['En vérification', 'wait', 'L’équipe vérifie l’annonce. La durée payée commence quand elle est acceptée.'],
  paused: ['En pause', 'neutral'],
  draft: ['À payer', 'wait'],
  rejected: ['Refusée', 'bad'],
  ended: ['Terminée', 'neutral'],
};
export const isLive = (s) => ['active', 'paused', 'pending'].includes(s);

const n = (v) => Number(v) || 0;
export const count = (v) => new Intl.NumberFormat('fr-FR').format(Math.round(n(v)));
export const plural = (v, one, many = `${one}s`) => `${count(v)} ${n(v) > 1 ? many : one}`;

// Le résultat qui compte pour l'objectif choisi, et ce qu'il a coûté
export function mainResult(c) {
  const [v, one, many] = c.goal === 'messages' ? [n(c.messages), 'message', 'messages']
    : c.goal === 'orders' ? [n(c.orders), 'commande', 'commandes']
      : c.goal === 'awareness' ? [n(c.reach), 'personne atteinte', 'personnes atteintes']
        : [n(c.clicks), 'visite', 'visites'];
  return { value: v, label: v > 1 ? many : one, one, many, cost: v > 0 ? n(c.spent) / v : null };
}

export function audienceText(a, d) {
  if (!a || !a.type || a.type === 'auto') return 'Choisie par Elengi Mall';
  if (a.type === 'warm') return 'Ceux qui connaissent la boutique';
  const names = d?.audience_names?.length ? d.audience_names.map((x) => x?.fr).filter(Boolean) : [
    ...(a.countries ?? []).map((c) => (d?.countries ?? []).find((x) => x.code === c)?.name?.fr ?? c), ...(a.cities ?? []),
    ...(a.categories ?? []).map((c) => (d?.categories ?? []).find((x) => x.id === c)?.name?.fr).filter(Boolean)];
  return names.length > 4 ? `${names.slice(0, 4).join(', ')} +${names.length - 4}` : names.join(', ') || 'Personnalisée';
}

export function endText(iso, now = Date.now()) {
  const h = (Date.parse(iso) - now) / 3.6e6;
  if (h <= 0) return 'terminée';
  if (h < 24) return `se termine dans ${Math.max(1, Math.round(h))} h`;
  const d = Math.round(h / 24);
  return `encore ${d} jour${d > 1 ? 's' : ''}`;
}
export const dayShort = (d, year = false) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'Africa/Kinshasa' }) : '—');

// Curseur de budget : peu de crans, serrés en bas de l'échelle
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 750, 1000];
export const budgetSteps = (min, max) => [...new Set([min, ...STEPS.filter((s) => s > min && s < max), max])];
export const nearest = (steps, v) => steps.reduce((b, s, i) => (Math.abs(s - v) < Math.abs(steps[b] - v) ? i : b), 0);

// Nouveau budget d'un boost prolongé : même calcul que la base (boost_extend)
export function extendCost(c, addDays, daily, now = Date.now()) {
  const left = (Math.max(Date.parse(c.ends_at), now) - now) / 864e5 + addDays;
  return Math.round((Math.ceil(n(c.spent) * 100) / 100 + daily * left - n(c.budget)) * 100) / 100;
}
export const range2 = (a, b) => { const x = Math.round(n(a)), y = Math.round(n(b)); return x >= y ? count(y) : `${count(x)} – ${count(y)}`; };

// Bouton affiché sous l'annonce, selon l'objectif
export const ctaText = (goal, store) => (goal === 'messages' ? 'Écrire au vendeur' : store ? 'Voir la boutique' : goal === 'orders' ? 'Commander' : 'Voir le produit');

// Phrases « À retenir » de la console publicitaire
export function adsInsights(o) {
  const out = []; const k = o?.kpis ?? {}; const usd = (v) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n(v));
  if (n(k.spend) > 0) {
    const goals = [...(o.goals ?? [])].filter((g) => n(g.spend) > 0).sort((a, b) => n(b.spend) - n(a.spend));
    if (goals.length > 1) out.push(`${goalName(goals[0].key)} : ${Math.round((n(goals[0].spend) / n(k.spend)) * 100)} % des dépenses publicitaires.`);
    if (n(k.revenue) > 0) out.push(`1 $ de publicité a rapporté ${usd(n(k.revenue) / n(k.spend))} de ventes aux boutiques.`);
  }
  const s = (o?.surfaces ?? []).filter((x) => n(x.impressions) >= 100).map((x) => ({ ...x, rate: n(x.clicks) / n(x.impressions) })).sort((a, b) => b.rate - a.rate);
  if (s.length > 1) out.push(`${s[0].name?.fr ?? s[0].key} : l’endroit où l’annonce est le plus ouverte (${(s[0].rate * 100).toFixed(1).replace('.', ',')} %).`);
  return out;
}
