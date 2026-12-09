import { redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import NavLink from '@/components/NavLink';
import SignOut from '@/components/SignOut';

export default async function SellerLayout({ children }) {
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/vendeur');
  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="/vendeur">
          <img src="/icon.png" alt="" width="38" height="38" />
          <span><b>Elengi Mall</b><small>Espace vendeur</small></span>
        </a>
        <nav aria-label="Espace vendeur">
          <NavLink href="/vendeur" exact>Ma boutique</NavLink>
          <NavLink href="/vendeur/produits">Produits</NavLink>
          <NavLink href="/vendeur/demandes">Demandes et devis</NavLink>
          <NavLink href="/vendeur/commandes">Commandes</NavLink>
          {s.staff && <NavLink href="/admin">Console d’administration</NavLink>}
        </nav>
        <div className="who">
          <div>{s.profile?.full_name || s.user.email}</div>
          <div style={{ opacity: 0.75 }}>Les messages et appels avec les acheteurs se font dans l’application mobile.</div>
          <SignOut />
        </div>
      </aside>
      <main className="page">{children}</main>
    </div>
  );
}
