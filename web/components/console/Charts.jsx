// Graphiques de la console, dessinés en SVG sur le serveur (aucune bibliothèque, aucune donnée inventée).
// Au survol, chaque point affiche sa valeur exacte (info-bulle native <title>).

export const PALETTE = ['var(--c-primary)', 'var(--c-amber)', 'var(--c-cyan)', 'var(--c-blue)', 'var(--c-violet)', 'var(--c-slate)', 'var(--c-good)'];

// Arrondi « lisible » de l'échelle : 1, 2, 5 × 10ⁿ
export function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const compact = (v, locale) => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: Math.abs(v) > 0 && Math.abs(v) < 10 ? 2 : 1 }).format(v);

// Petite courbe d'évolution dans les cartes d'indicateurs
export function Sparkline({ data = [], id, w = 112, h = 34, color = 'var(--c-primary)', fluid = false }) {
  const vals = data.map((v) => Number(v) || 0);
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

// Courbe de la période en cours comparée à la période précédente
export function AreaCompare({ points = [], locale = 'fr-FR', format = (v) => v, labels = { cur: '', prev: '' } }) {
  const W = 720, H = 250, L = 52, R = 14, T = 14, B = 30;
  const cur = points.map((p) => Number(p.cur) || 0);
  const prev = points.map((p) => Number(p.prev) || 0);
  const n = points.length;
  if (n < 2) return null;
  const max = niceMax(Math.max(...cur, ...prev, 0));
  const x = (i) => L + (i / (n - 1)) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const every = Math.max(1, Math.round(n / 6));
  const fmtDay = (d) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`));
  const colW = (W - L - R) / Math.max(1, n - 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="g-chart" role="img" aria-label={`${labels.cur} / ${labels.prev}`}>
      <defs>
        <linearGradient id="ac-cur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--c-primary)', stopOpacity: 0.34 }} />
          <stop offset="1" style={{ stopColor: 'var(--c-primary)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" strokeDasharray={t ? '3 5' : undefined} />
          <text x={L - 8} y={y(t) + 4} textAnchor="end">{compact(t, locale)}</text>
        </g>
      ))}
      {points.map((p, i) => (i % every === 0 || i === n - 1) && (
        <text key={p.day} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{fmtDay(p.day)}</text>
      ))}
      <path d={path(prev)} style={{ fill: 'none', stroke: 'var(--c-amber)', strokeWidth: 2, strokeDasharray: '5 5', opacity: 0.9 }} />
      <path d={`${path(cur)} L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} style={{ fill: 'url(#ac-cur)' }} />
      <path d={path(cur)} style={{ fill: 'none', stroke: 'var(--c-primary)', strokeWidth: 2.4, strokeLinejoin: 'round' }} />
      {points.map((p, i) => (
        <rect key={`h-${p.day}`} x={x(i) - colW / 2} y={T} width={colW} height={H - T - B} fill="transparent">
          <title>{`${fmtDay(p.day)} — ${labels.cur} : ${format(cur[i])} · ${labels.prev} : ${format(prev[i])}`}</title>
        </rect>
      ))}
    </svg>
  );
}

// Barres verticales (une série) ; « items » : [{ label, value, title }]
export function Bars({ items = [], color = 'var(--c-primary)', locale = 'fr-FR', format = (v) => v, height = 210 }) {
  const W = 420, H = height, L = 40, R = 6, T = 12, B = 26;
  const n = items.length;
  if (!n) return null;
  const vals = items.map((it) => Number(it.value) || 0);
  const max = niceMax(Math.max(...vals, 0));
  const slot = (W - L - R) / n;
  const bw = Math.min(26, slot * 0.62);
  const step = Math.max(1, Math.ceil(50 / slot)); // une étiquette sur « step » : jamais de chevauchement
  const y = (v) => T + (1 - v / max) * (H - T - B);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="g-chart" role="img">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={y(f * max)} y2={y(f * max)} className="grid" strokeDasharray={f ? '3 5' : undefined} />
          <text x={L - 6} y={y(f * max) + 4} textAnchor="end">{compact(f * max, locale)}</text>
        </g>
      ))}
      {items.map((it, i) => {
        const v = vals[i];
        const cx = L + slot * i + slot / 2;
        const top = y(v);
        return (
          <g key={it.label + i}>
            <rect x={cx - bw / 2} y={v > 0 ? top : y(0) - 2} width={bw} height={v > 0 ? Math.max(2, y(0) - top) : 2} rx="4"
              style={{ fill: color, opacity: v > 0 ? 1 : 0.35 }}>
              <title>{it.title ?? `${it.label} : ${format(v)}`}</title>
            </rect>
            {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle">{it.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// Anneau de répartition ; « items » : [{ label, value }]
export function Donut({ items = [], size = 176, center, colors = PALETTE }) {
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
          <circle key={it.label} cx="88" cy="88" r={r} transform="rotate(-90 88 88)"
            style={{ fill: 'none', stroke: colors[i % colors.length], strokeWidth: 20, strokeDasharray: `${Math.max(0, len - 2)} ${c}`, strokeDashoffset: -offset }}>
            <title>{`${it.label} : ${v} (${Math.round((v / total) * 100)} %)`}</title>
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

export function Legend({ items = [], colors = PALETTE, format = (v) => v }) {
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
            <span>{it.label}</span>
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
          <g key={code} transform={`translate(${cx * (S + P)} ${cy * (S + P)})`} className={d?.enabled ? 'open' : undefined}>
            <rect width={S} height={S} rx="9" className={cls} style={level ? { fillOpacity: level } : undefined} />
            <text x={S / 2} y={S / 2 + 4.5} textAnchor="middle" className="tile-code">{code}</text>
            {d && <title>{d.title}</title>}
          </g>
        );
      })}
    </svg>
  );
}
