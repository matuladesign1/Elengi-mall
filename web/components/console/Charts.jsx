// Graphiques de la console, dessinés sur le serveur (aucune bibliothèque, aucune donnée inventée).
// - Textes en HTML : ils gardent leur taille sur un téléphone comme sur un grand écran.
// - Valeur exacte d'un point au survol ou au toucher (attribut data-tip, lu par ChartTips.jsx).
// - « Voir les chiffres » donne les mêmes valeurs en tableau.
// - Sans aucune valeur, rien n'est dessiné : la phrase à retenir occupe la carte (style dans console.css).
import { ORDER_GROUPS, PAYMENT_GROUPS } from '@/lib/console-labels';
import { byWeek, formats, isWeekly } from '@/lib/insights';

export const PALETTE = ['var(--c-primary)', 'var(--c-amber)', 'var(--c-cyan)', 'var(--c-blue)', 'var(--c-violet)', 'var(--c-slate)', 'var(--c-good)'];

// Haut de l'échelle : premier nombre rond au-dessus de la plus grande valeur, dont les quarts restent exacts
export function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((n) => v / p <= n + 1e-9) ?? 10) * p;
}
// Pour compter (commandes, clients) : le milieu de l'échelle reste un nombre entier
function wholeMax(v) {
  const m = niceMax(v);
  return m < 10 && m % 2 ? m + 1 : m;
}

const compact = (v, locale) => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(v);

// Petite courbe d'évolution dans les cartes d'indicateurs
export function Sparkline({ data = [], id, w = 112, h = 34, color = 'var(--c-primary)', fluid = false }) {
  const vals = isWeekly(data.length) ? byWeek(data.map((v) => ({ cur: v }))).map((w) => w.cur) : data.map((v) => Number(v) || 0);
  if (vals.length < 2) return null;
  const max = Math.max(...vals, 0);
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, max > 0 ? h - 3 - (v / max) * (h - 7) : h - 3]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={fluid ? '100%' : w} height={h} preserveAspectRatio={fluid ? 'none' : undefined} aria-hidden="true" className="g-spark">
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: color, stopOpacity: 0.32 }} />
          <stop offset="1" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} style={{ fill: `url(#sp-${id})` }} />
      <path d={line} vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
    </svg>
  );
}

const isEn = (locale) => String(locale).startsWith('en');

// Échelle verticale : valeurs rondes, à gauche du tracé
function YAxis({ max, steps, locale }) {
  return (
    <div className="g-y" aria-hidden="true">
      <i>{compact(max, locale)}</i>
      {steps.map((f) => <span key={f} style={{ top: `${(1 - f) * 100}%` }}>{compact(f * max, locale)}</span>)}
    </div>
  );
}
const Grid = ({ steps }) => steps.map((f) => <hr key={f} className={f ? undefined : 'base'} style={{ top: `${(1 - f) * 100}%` }} />);

// Les mêmes valeurs en tableau (lecteurs d'écran, impression, téléphone)
export function Figures({ head, rows, locale = 'fr-FR' }) {
  return (
    <details className="g-figures">
      <summary>{isEn(locale) ? 'See the figures' : 'Voir les chiffres'}</summary>
      <div>
        <table>
          <thead><tr>{head.map((h, i) => <th key={h} className={i ? 'num' : undefined}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, i) => (i ? <td key={i} className="num">{c}</td> : <th key={i} scope="row">{c}</th>))}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// Courbe de la période en cours ; la période précédente reste en retrait, en gris.
// Un point par jour ; au-delà de 120 jours, un point par semaine.
export function AreaCompare({ points: daily = [], locale = 'fr-FR', format = (v) => v, labels = { cur: '', prev: '' }, figures = true }) {
  const weekly = isWeekly(daily.length);
  const points = weekly ? byWeek(daily) : daily;
  const cur = points.map((p) => Number(p.cur) || 0);
  const prev = points.map((p) => Number(p.prev) || 0);
  const n = points.length;
  if (n < 2) return null;
  const top = Math.max(...cur, ...prev, 0);
  if (!top) return null;
  const max = niceMax(top);
  const x = (i) => (i / (n - 1)) * 100;
  const y = (v) => (1 - v / max) * 100;
  const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join('');
  const steps = [1, 0.75, 0.5, 0.25, 0];
  const every = Math.max(1, Math.round(n / 6));
  const ticks = points.map((_, i) => i).filter((i) => (i % every === 0 && n - 1 - i > every * 0.6) || i === n - 1);
  const short = (d) => new Intl.DateTimeFormat(locale, { ...(weekly ? { year: '2-digit' } : { day: 'numeric' }), month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const f = formats(isEn(locale) ? 'en' : 'fr');
  const when = (p) => (weekly ? f.range(p.day, p.to) : short(p.day));
  const peak = cur.indexOf(Math.max(...cur));
  const side = x(peak) < 12 ? 'l' : x(peak) > 88 ? 'r' : 'm';
  return (
    <figure className="g-plotbox" aria-label={`${labels.cur} / ${labels.prev}`}>
      <div className="g-plotrow">
        <YAxis max={max} steps={steps} locale={locale} />
        <div className="g-plot">
          <Grid steps={steps} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={path(prev)} className="prev" vectorEffect="non-scaling-stroke" />
            <path d={`${path(cur)}L100 100L0 100Z`} className="wash" />
            <path d={path(cur)} className="cur" vectorEffect="non-scaling-stroke" />
          </svg>
          {cur[peak] > 0 && <b className={`g-peak ${side}`} style={{ left: `${x(peak)}%`, top: `${y(cur[peak])}%` }}><span>{format(cur[peak])}</span></b>}
          <div className="g-hits">
            {points.map((p, i) => <i key={p.day} data-tip={`${when(p)}\n${labels.cur} : ${format(cur[i])}\n${labels.prev} : ${format(prev[i])}`} />)}
          </div>
        </div>
      </div>
      <div className="g-x" aria-hidden="true">
        {ticks.map((i, j) => <span key={i} className={i === 0 ? 'first' : i === n - 1 ? 'last' : j % 2 ? 'alt' : undefined} style={{ left: `${x(i)}%` }}>{short(points[i].day)}</span>)}
      </div>
      {figures && <Figures locale={locale} head={[weekly ? (isEn(locale) ? 'Week' : 'Semaine') : isEn(locale) ? 'Day' : 'Jour', labels.cur, labels.prev]} rows={points.map((p, i) => [when(p), format(cur[i]), format(prev[i])]).reverse()} />}
    </figure>
  );
}

// Barres verticales (une série) ; « items » : [{ label, value, title, full }] (full : libellé complet du tableau).
// La plus haute porte sa valeur ; partialLast : la dernière barre est un mois en cours, donc incomplet (hachurée).
export function Bars({ items = [], color = 'var(--c-primary)', locale = 'fr-FR', format = (v) => v, height = 170, partialLast = false, figures = true }) {
  const n = items.length;
  if (!n) return null;
  const vals = items.map((it) => Number(it.value) || 0);
  const top = Math.max(...vals, 0);
  if (!top) return null;
  const max = vals.every(Number.isInteger) ? wholeMax(top) : niceMax(top);
  const best = vals.indexOf(top);
  const steps = [1, 0.5, 0];
  const step = Math.max(1, Math.ceil(n / 12)); // une étiquette sur « step » : jamais de chevauchement
  const tip = (it, i) => `${it.title ?? `${it.full ?? it.label} : ${format(vals[i])}`}${partialLast && i === n - 1 ? (isEn(locale) ? '\nMonth still running' : '\nMois en cours') : ''}`;
  return (
    <figure className="g-plotbox">
      <div className="g-plotrow">
        <YAxis max={max} steps={steps} locale={locale} />
        <div className="g-plot bars" style={{ height }}>
          <Grid steps={steps} />
          <div className="g-cols">
            {items.map((it, i) => (
              <i key={it.label + i} data-tip={tip(it, i)}>
                <u className={partialLast && i === n - 1 ? 'partial' : undefined} style={{ height: vals[i] > 0 ? `max(2px, ${((vals[i] / max) * 100).toFixed(2)}%)` : 0, '--bar': color }}>
                  {i === best && <b>{new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: vals[i] >= 100 && vals[i] < 1000 ? 0 : 1 }).format(vals[i])}</b>}
                </u>
              </i>
            ))}
          </div>
        </div>
      </div>
      <div className="g-x cols" aria-hidden="true">
        {items.map((it, i) => <span key={it.label + i} className={n > 7 && (n - 1 - i) % (step * 2) ? 'alt' : undefined}>{(n - 1 - i) % step === 0 ? it.label : ''}</span>)}
      </div>
      {figures && <Figures locale={locale} head={[isEn(locale) ? 'Period' : 'Période', isEn(locale) ? 'Value' : 'Valeur']} rows={items.map((it, i) => [it.full ?? it.label, format(vals[i])]).reverse()} />}
    </figure>
  );
}

// Répartition d'un tout en états (commandes, paiements) : une barre découpée, puis la légende avec les nombres.
// Chaque état garde toujours la même couleur, quel que soit son rang.
export function Split({ groups, counts = {}, lang = 'fr', labelOf = (k) => k, format = (v) => v }) {
  const rows = groups.map((g) => {
    const parts = g.keys.map((k) => [k, Number(counts[k]) || 0]).filter(([, v]) => v > 0);
    return { ...g, parts, value: parts.reduce((a, [, v]) => a + v, 0) };
  }).filter((g) => g.value > 0);
  const total = rows.reduce((a, g) => a + g.value, 0);
  if (!total) return null;
  const pct = (v) => { const p = (v / total) * 100; return p < 1 ? 1 : p > 99 && p < 100 ? 99 : Math.round(p); };
  const pc = lang === 'en' ? '%' : '\u00a0%';
  return (
    <div className="g-split">
      <div className="g-split-bar" role="img" aria-label={rows.map((g) => `${g[lang]} : ${g.value} (${pct(g.value)}${pc})`).join(', ')}>
        {rows.map((g) => <i key={g.key} className={g.tone} style={{ flexGrow: g.value, background: `var(--st-${g.tone})` }} data-tip={`${g[lang]} : ${format(g.value)} (${pct(g.value)}${pc})`}>{g.value / total >= 0.12 ? `${pct(g.value)}${pc}` : ''}</i>)}
      </div>
      <ul>
        {rows.map((g) => (
          <li key={g.key}>
            <i style={{ background: `var(--st-${g.tone})` }} />
            <span>{g[lang]}{g.parts.length > 1 && <small>{g.parts.map(([k, v]) => `${labelOf(k)} ${format(v)}`).join(' · ')}</small>}</span>
            <b>{format(g.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
export const OrderSplit = (p) => <Split groups={ORDER_GROUPS} {...p} />;
export const PaymentSplit = (p) => <Split groups={PAYMENT_GROUPS} {...p} />;

// Phrase à retenir sous un graphique (lib/insights.js)
export function Takeaway({ children, lang = 'fr' }) {
  return children ? <p className="g-take"><b>{lang === 'en' ? 'Key point' : 'À retenir'}</b>{children}</p> : null;
}

// Au plus 6 parts : les plus petites sont regroupées dans « Autres » (une couleur ne sert jamais deux fois)
export function fold(items = [], other = 'Autres', max = 6) {
  const rows = items.filter((it) => Number(it.value) > 0);
  if (rows.length <= max) return rows;
  const big = [...rows].sort((a, b) => b.value - a.value).slice(0, max - 1);
  return [...rows.filter((it) => big.includes(it)), { label: other, value: rows.filter((it) => !big.includes(it)).reduce((a, it) => a + Number(it.value), 0) }];
}

// Anneau de répartition ; « items » : [{ label, value }]
export function Donut({ items: all = [], size = 176, center, colors = PALETTE, other }) {
  const items = fold(all, other);
  const total = items.reduce((a, it) => a + (Number(it.value) || 0), 0);
  const r = 66, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 176 176" width={size} height={size} className="g-donut" role="img">
      <circle cx="88" cy="88" r={r} style={{ fill: 'none', stroke: 'var(--c-surface-2)', strokeWidth: 20 }} />
      {total > 0 && items.map((it, i) => {
        const v = Number(it.value) || 0;
        if (!v) return null;
        const len = (v / total) * c;
        const seg = (
          <circle key={it.label} cx="88" cy="88" r={r} transform="rotate(-90 88 88)" data-tip={`${it.label} : ${v} (${Math.round((v / total) * 100)} %)`}
            style={{ fill: 'none', stroke: colors[i % colors.length], strokeWidth: 20, strokeDasharray: `${Math.max(0, len - 2)} ${c}`, strokeDashoffset: -offset }}>
          </circle>
        );
        offset += len;
        return seg;
      })}
      {center && (
        <>
          <text x="88" y="86" textAnchor="middle" className="g-donut-value">{center.value}</text>
          <text x="88" y="106" textAnchor="middle" className="g-donut-label">{center.label}</text>
        </>
      )}
    </svg>
  );
}

export function Legend({ items: all = [], colors = PALETTE, format = (v) => v, other }) {
  const items = fold(all, other);
  const total = items.reduce((a, it) => a + (Number(it.value) || 0), 0);
  return (
    <ul className="g-legend-list">
      {items.map((it, i) => (
        <li key={it.label}>
          <i style={{ background: colors[i % colors.length] }} />
          <span>{it.label}</span>
          <b>{format(Number(it.value) || 0)}</b>
          <small>{total ? `${Math.round(((Number(it.value) || 0) / total) * 100)} %` : '—'}</small>
        </li>
      ))}
    </ul>
  );
}

// Barres horizontales en HTML (s'adaptent à toutes les largeurs)
export function HBars({ items = [], format = (v) => v, color }) {
  const max = Math.max(...items.map((it) => Number(it.value) || 0), 0);
  return (
    <ul className="g-hbars">
      {items.map((it) => {
        const v = Number(it.value) || 0;
        return (
          <li key={it.label}>
            <span>{it.label}{it.sub ? <small>{it.sub}</small> : null}</span>
            <b>{format(v)}</b>
            <div className="g-bar"><span style={{ width: `${max ? Math.max(2, (v / max) * 100) : 0}%`, ...(color ? { background: color } : {}) }} /></div>
          </li>
        );
      })}
    </ul>
  );
}

// Carte de l'Afrique en tuiles (une case par pays, placées selon la géographie)
const AFRICA = {
  MA: [3, 0], DZ: [4, 0], TN: [5, 0], LY: [6, 0], EG: [7, 0],
  EH: [2, 1], MR: [3, 1], ML: [4, 1], NE: [5, 1], TD: [6, 1], SD: [7, 1], ER: [8, 1],
  CV: [0, 2], GM: [1, 2], SN: [2, 2], BF: [3, 2], BJ: [4, 2], NG: [5, 2], CF: [6, 2], SS: [7, 2], ET: [8, 2], DJ: [9, 2],
  GW: [1, 3], GN: [2, 3], CI: [3, 3], GH: [4, 3], TG: [5, 3], CM: [6, 3], UG: [7, 3], KE: [8, 3], SO: [9, 3],
  SL: [2, 4], LR: [3, 4], ST: [4, 4], GQ: [5, 4], GA: [6, 4], CG: [7, 4], RW: [8, 4], TZ: [9, 4], SC: [10, 4],
  AO: [6, 5], CD: [7, 5], BI: [8, 5], KM: [9, 5],
  NA: [6, 6], ZM: [7, 6], MW: [8, 6], MZ: [9, 6], MG: [10, 6], MU: [11, 6],
  BW: [6, 7], ZW: [7, 7], SZ: [8, 7],
  ZA: [7, 8], LS: [8, 8],
};

// « data » : { CD: { value, enabled, name, title } } — les pays absents de la plateforme restent en gris
export function AfricaTiles({ data = {}, ariaLabel = '' }) {
  const S = 46, P = 5;
  const max = Math.max(...Object.values(data).map((d) => Number(d.value) || 0), 0);
  return (
    <svg viewBox={`0 0 ${12 * (S + P)} ${9 * (S + P)}`} className="g-map" role="img" aria-label={ariaLabel}>
      {Object.entries(AFRICA).map(([code, [cx, cy]]) => {
        const d = data[code];
        const v = Number(d?.value) || 0;
        const level = d ? (max > 0 && v > 0 ? 0.28 + 0.72 * (v / max) : 0) : null;
        const cls = d == null ? 'tile off' : v > 0 ? 'tile on' : 'tile known';
        return (
          <g key={code} transform={`translate(${cx * (S + P)} ${cy * (S + P)})`} className={d?.enabled ? 'open' : undefined} data-tip={d?.title}>
            <rect width={S} height={S} rx="9" className={cls} style={level ? { fillOpacity: level } : undefined} />
            <text x={S / 2} y={S / 2 + 4.5} textAnchor="middle" className="tile-code">{code}</text>
          </g>
        );
      })}
    </svg>
  );
}
