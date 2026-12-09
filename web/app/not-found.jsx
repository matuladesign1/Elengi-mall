export default function NotFound() {
  return (
    <main className="auth">
      <section className="auth-card">
        <p className="lockup"><img src="/icon.png" alt="" width="40" height="40" /><span>Elengi Mall</span></p>
        <h1>Page introuvable</h1>
        <p className="sub">Cet élément n’existe pas ou vous n’avez pas l’autorisation de le voir.</p>
        <a className="btn" href="/">Retour à l’accueil</a>
      </section>
    </main>
  );
}
