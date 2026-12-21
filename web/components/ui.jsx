import { LABELS, tone } from '@/lib/format';

// map : libellés propres à une liste (une commande est « annulée », un paiement « annulé »)
export function Status({ value, map }) {
  return <span className={`pill ${tone(value)}`}>{map?.[value]?.fr ?? LABELS[value] ?? value}</span>;
}

export function PageHead({ title, sub, children }) {
  return (
    <header className="head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="head-actions">{children}</div>}
    </header>
  );
}

export async function Flash({ searchParams }) {
  const sp = (await searchParams) ?? {};
  if (sp.ok) return <p className="flash ok" role="status">{sp.ok}</p>;
  if (sp.err) return <p className="flash err" role="alert">{sp.err}</p>;
  return null;
}

export function Tabs({ base, current, items }) {
  return (
    <nav className="tabs" aria-label="Filtres">
      {items.map(([value, label, count]) => (
        <a key={value || 'all'} href={value ? `${base}?statut=${value}` : base} aria-current={(current || '') === value ? 'page' : undefined}>
          {label}{count != null && <span className="count">{count}</span>}
        </a>
      ))}
    </nav>
  );
}

export const Back = ({ to }) => <input type="hidden" name="_back" value={to} />;
export const Empty = ({ children }) => <p className="empty">{children}</p>;
