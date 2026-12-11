// Squelette affiché tout de suite pendant le chargement d'une page de l'espace vendeur
export default function Loading() {
  return (
    <div className="sk-page" aria-busy="true">
      <span className="sr-only" role="status">Chargement…</span>
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk-row">{[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-stat" />)}</div>
      <div className="sk sk-block" />
    </div>
  );
}
