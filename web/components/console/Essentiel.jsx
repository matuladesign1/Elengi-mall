// L'essentiel : les points à retenir des graphiques (calculés par lib/insights.js), en tête des tableaux de bord.
// Chaque point ouvre la page qui permet d'agir.
import Icon from './Icon';
import ShareSummary from './ShareSummary';

const TONE = {
  good: { fr: 'Bon signe', en: 'Good sign' }, warn: { fr: 'À surveiller', en: 'To watch' },
  bad: { fr: 'Urgent', en: 'Urgent' }, info: { fr: 'À savoir', en: 'Good to know' },
};

export default function Essentiel({ items, lang = 'fr', title, share }) {
  return (
    <section className="e-box g-card" aria-label={title}>
      <div className="g-card-head"><h2>{title}</h2>{share && <ShareSummary text={share} lang={lang} />}</div>
      <ul className="e-list">
        {items.map((x) => (
          <li key={x.key}>
            <a href={x.href} className={x.tone}>
              <i><Icon name={x.icon} size={17} /></i>
              <span><b>{x.title}</b><small>{x.text}</small></span>
              <em>{TONE[x.tone][lang]}</em>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
