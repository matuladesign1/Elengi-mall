// Éléments communs des tableaux de bord (console et espace vendeur) : carte d'indicateur et évolution.
import Icon from './Icon';
import { Sparkline } from './Charts';

// Évolution par rapport à la période précédente ; t fournit vsPrev, new et locale dans la langue affichée
export function Delta({ cur, prev, t }) {
  const c = Number(cur) || 0, p = Number(prev) || 0;
  if (!c && !p) return <span className="g-delta flat" title={t.vsPrev}>0 %</span>;
  if (!p) return <span className="g-delta up" title={t.vsPrev}>{t.new}</span>;
  const d = ((c - p) / p) * 100;
  const cls = d > 0.05 ? 'up' : d < -0.05 ? 'down' : 'flat';
  return (
    <span className={`g-delta ${cls}`} title={t.vsPrev}>
      {cls !== 'flat' && <Icon name={cls === 'up' ? 'up' : 'down'} size={12} />}
      {`${new Intl.NumberFormat(t.locale ?? 'fr-FR', { maximumFractionDigits: Math.abs(d) >= 10 ? 0 : 1 }).format(Math.abs(d))} %`}
    </span>
  );
}

export function Kpi({ id, icon, title, value, foot, k, t, href, bar }) {
  return (
    <a className="g-card g-kpi" href={href}>
      <div className="g-kpi-top"><span className="g-kpi-label">{title}</span><span className="g-kpi-icon"><Icon name={icon} size={17} /></span></div>
      <span className="g-kpi-value">{value}</span>
      {k?.series ? <Sparkline id={id} data={k.series} fluid /> : null}
      {bar != null && <div className="g-bar g-kpi-bar" aria-hidden="true"><span style={{ width: `${Math.round(bar * 100)}%` }} /></div>}
      <div className="g-kpi-row">
        <span className="g-kpi-foot">{foot}</span>
        {k?.series ? <Delta cur={k.value} prev={k.prev} t={t} /> : null}
      </div>
    </a>
  );
}
