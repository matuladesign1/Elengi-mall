// Éléments communs des pages de module : en-tête, barre d'outils, tableau, pagination, module en préparation
import Icon from './Icon';
import PrintButton from './PrintButton';
import { cellText, pick } from '@/lib/console-data';
import { LOCALE } from '@/lib/console-i18n';

export const UI = {
  fr: {
    search: 'Rechercher…', go: 'Rechercher', export: 'Exporter (CSV)', print: 'Imprimer ou PDF', results: (n) => `${n} résultat${n > 1 ? 's' : ''}`,
    page: (p, n) => `Page ${p} sur ${n}`, prev: 'Précédente', next: 'Suivante', empty: 'Aucune donnée pour l’instant',
    emptySub: 'Les lignes apparaîtront ici dès que la plateforme en enregistrera.', noMatch: 'Aucun résultat pour cette recherche ou ce filtre.',
    error: 'Lecture impossible', errorSub: 'La base a refusé la lecture. Vérifiez que votre rôle donne accès à ces données.',
    planned: 'Module en préparation', plannedSub: 'Le traitement côté serveur de ce module n’existe pas encore. Voici ce qui est prévu : aucune donnée n’est simulée.',
    model: 'Modèle de données prévu', api: 'Contrat d’API prévu', related: 'En attendant, données réelles liées', live: 'Données réelles',
    forbidden: 'Accès réservé', forbiddenSub: 'Votre rôle ne donne pas accès à ce module. Un administrateur peut vous accorder la permission nécessaire.',
    yes: 'Oui', no: 'Non', open: 'Ouvrir', enable: 'Ouvrir', disable: 'Fermer',
  },
  en: {
    search: 'Search…', go: 'Search', export: 'Export (CSV)', print: 'Print or PDF', results: (n) => `${n} result${n === 1 ? '' : 's'}`,
    page: (p, n) => `Page ${p} of ${n}`, prev: 'Previous', next: 'Next', empty: 'No data yet',
    emptySub: 'Rows will appear here as soon as the platform records some.', noMatch: 'No results for this search or filter.',
    error: 'Could not read data', errorSub: 'The database refused the read. Check that your role gives access to this data.',
    planned: 'Module in preparation', plannedSub: 'The server-side processing for this module does not exist yet. Here is what is planned: no data is simulated.',
    model: 'Planned data model', api: 'Planned API contract', related: 'Meanwhile, related live data', live: 'Live data',
    forbidden: 'Restricted access', forbiddenSub: 'Your role does not give access to this module. An administrator can grant you the required permission.',
    yes: 'Yes', no: 'No', open: 'Open', enable: 'Open', disable: 'Close',
  },
};

export function ModuleHead({ mod, lang, children, live = true }) {
  const t = UI[lang];
  return (
    <div className="m-head">
      <div>
        <p className="m-crumb">{mod.section?.[lang]}</p>
        <h1>{mod[lang]} {live ? <span className="m-tag live">{t.live}</span> : <span className="m-tag">{t.planned}</span>}</h1>
        {mod.desc && <p className="m-desc">{mod.desc[lang]}</p>}
      </div>
      {children && <div className="m-actions">{children}</div>}
    </div>
  );
}

// Adresse de la page en gardant les autres paramètres
export function hrefWith(base, params, change) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...change })) if (v != null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}

export function Toolbar({ mod, lang, base, params, exportHref, searchable = true }) {
  const t = UI[lang];
  const active = params.f ?? mod.defaultFilter ?? '';
  return (
    <div className="m-toolbar">
      {searchable && (
        <form action={base} method="get" role="search">
          {params.f ? <input type="hidden" name="f" value={params.f} /> : null}
          <input type="search" name="q" defaultValue={params.q ?? ''} placeholder={t.search} aria-label={t.search} />
        </form>
      )}
      {mod.filters?.length ? (
        <nav className="m-filters" aria-label="Filtres">
          {mod.filters.map((x) => (
            <a key={x.key || 'all'} href={hrefWith(base, { q: params.q }, { f: x.key || (mod.defaultFilter ? 'all' : '') })}
              aria-current={(x.key || '') === (active === 'all' ? '' : active) ? 'true' : undefined}>{x[lang]}</a>
          ))}
        </nav>
      ) : null}
      <span style={{ flex: 1 }} />
      {exportHref && <a className="m-btn" href={exportHref}><Icon name="download" size={16} />{t.export}</a>}
      <PrintButton label={t.print} />
    </div>
  );
}

function Cell({ col, row, lang, names }) {
  const [path, , , type, opts = {}] = col;
  const v = pick(row, path);
  const text = cellText(col, row, lang, names);
  const t = UI[lang];
  if (type === 'link') {
    const href = opts.href?.(row);
    if (!v) return <span className="sub">—</span>;
    return href ? <a href={href} {...(opts.external ? { target: '_blank', rel: 'noreferrer' } : {})}>{String(v)}</a> : <>{String(v)}</>;
  }
  if (v == null || v === '') {
    if (opts.empty) return <span className="sub">{opts.empty[lang]}</span>;
    if (type === 'bool' || type === 'has') return <span className="pill neutral">{t.no}</span>;
    return <span className="sub">—</span>;
  }
  switch (type) {
    case 'status': return <span className={`pill ${opts.map?.[v]?.tone ?? 'neutral'}`}>{text}</span>;
    case 'bool': case 'has': return <span className={`pill ${v ? (opts.bad ? 'bad' : 'good') : 'neutral'}`}>{v ? t.yes : t.no}</span>;
    case 'code': return <span className="g-chip-code">{String(v)}</span>;
    case 'mono': return <code title={String(v)}>{String(v).length > 28 ? `${String(v).slice(0, 26)}…` : String(v)}</code>;
    case 'ago': return <span title={text}>{agoText(v, lang)}</span>;
    case 'num': {
      if (opts.warnAbove != null && Number(v) > opts.warnAbove) return <span className="pill bad">{text}</span>;
      return <>{text}</>;
    }
    case 'list': return <>{(Array.isArray(v) ? v : [v]).map((x) => <span key={x} className="g-chip-code" style={{ marginRight: 4 }}>{x}</span>)}</>;
    case 'text': {
      const s = String(v);
      const clipped = opts.clip && s.length > opts.clip ? `${s.slice(0, opts.clip)}…` : s;
      return <>{clipped}{opts.sub && pick(row, opts.sub) ? <span className="sub">{pick(row, opts.sub)}</span> : null}</>;
    }
    default: return <>{text}</>;
  }
}

function agoText(v, lang) {
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto', style: 'short' });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
  return new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium' }).format(new Date(v));
}

const NUMERIC = new Set(['money', 'usd', 'num', 'pct']);

// Sur téléphone, un tableau de chiffres garde ses colonnes (la première reste visible quand on fait défiler) ;
// les autres deviennent des fiches, une par ligne. Les rôles ARIA gardent la structure du tableau aux lecteurs d'écran.
export function DataTable({ cols, rows, lang, names = {}, rowAction }) {
  const head = (c) => (lang === 'en' ? c[2] : c[1]);
  const figures = cols.length > 1 && cols.slice(1).every((c) => NUMERIC.has(c[3]));
  return (
    <div className="m-tablewrap">
      <table className={`m-table ${figures ? 'm-figs' : 'm-cards'}`} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {cols.map((c) => <th key={c[0]} role="columnheader" className={NUMERIC.has(c[3]) ? 'num' : undefined}>{head(c)}</th>)}
            {rowAction && <th role="columnheader"><span className="sr-only">Action</span></th>}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((r, i) => (
            <tr key={r.id ?? r.code ?? r.name ?? i} role="row">
              {cols.map((c) => <td key={c[0]} role="cell" data-label={head(c)} className={NUMERIC.has(c[3]) ? 'num' : c[4]?.clip ? 'long' : undefined}><Cell col={c} row={r} lang={lang} names={names} /></td>)}
              {rowAction && <td role="cell" className="act">{rowAction(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Empty({ lang, filtered, error }) {
  const t = UI[lang];
  if (error) return <div className="m-tablewrap"><div className="m-empty"><b>{t.error}</b>{t.errorSub}</div></div>;
  return <div className="m-tablewrap"><div className="m-empty"><b>{filtered ? t.noMatch : t.empty}</b>{filtered ? '' : t.emptySub}</div></div>;
}

export function Pager({ lang, base, params, page, count, size }) {
  const t = UI[lang];
  const pages = Math.max(1, Math.ceil(count / size));
  return (
    <div className="m-pager">
      <span>{t.results(new Intl.NumberFormat(LOCALE[lang]).format(count))} · {t.page(page, pages)}</span>
      <div>
        {page > 1 && <a className="m-btn" href={hrefWith(base, params, { p: page - 1 })}><Icon name="left" size={15} />{t.prev}</a>}
        {page < pages && <a className="m-btn" href={hrefWith(base, params, { p: page + 1 })}>{t.next}<Icon name="right" size={15} /></a>}
      </div>
    </div>
  );
}

export function Planned({ mod, lang }) {
  const t = UI[lang];
  return (
    <>
      <ModuleHead mod={mod} lang={lang} live={false} />
      <section className="m-planned">
        <span className="m-tag"><Icon name="clock" size={13} />{t.planned}</span>
        <p className="m-desc" style={{ marginTop: 10 }}>{t.plannedSub}</p>
        <div className="m-two" style={{ marginTop: 6 }}>
          <div>
            <h2>{t.model}</h2>
            <ul>{mod.model.map((x) => <li key={x}><code>{x}</code></li>)}</ul>
          </div>
          <div>
            <h2>{t.api}</h2>
            <ul>{mod.api.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
        {mod.related?.length ? (
          <>
            <h2>{t.related}</h2>
            <div className="m-filters">{mod.related.map((r) => <a key={r.href} href={r.href}>{r[lang]}</a>)}</div>
          </>
        ) : null}
      </section>
    </>
  );
}

export function Forbidden({ mod, lang }) {
  const t = UI[lang];
  return (
    <>
      <ModuleHead mod={mod} lang={lang} />
      <div className="m-tablewrap"><div className="m-empty"><b>{t.forbidden}</b>{t.forbiddenSub}</div></div>
    </>
  );
}

export function Stats({ items }) {
  return (
    <div className="m-stats">
      {items.map((it) => (
        <div key={it.label} className="m-stat">
          <span>{it.label}</span>
          <b>{it.value}</b>
          {it.sub ? <small>{it.sub}</small> : null}
        </div>
      ))}
    </div>
  );
}
