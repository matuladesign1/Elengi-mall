import { redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import NavLink from '@/components/NavLink';
import SignOut from '@/components/SignOut';

const NAV = [
  ['/admin', 'Tableau de bord', null],
  ['/admin/boutiques', 'Vendeurs et KYC', 'sellers.read'],
  ['/admin/produits', 'Modération produits', 'catalog.moderate'],
  ['/admin/certifications', 'Certifications', 'sellers.verify'],
  ['/admin/avis', 'Avis et signalements', 'catalog.moderate'],
  ['/admin/categories', 'Catégories', 'catalog.manage'],
  ['/admin/commandes', 'Commandes', 'orders.read'],
  ['/admin/devis', 'Demandes et devis', 'quotes.read'],
  ['/admin/paiements', 'Paiements', 'payments.read'],
  ['/admin/litiges', 'Litiges', 'disputes.manage'],
  ['/admin/messages', 'Messages signalés', 'messages.moderate'],
  ['/admin/assistance', 'Assistance', 'support.manage'],
  ['/admin/retours', 'Avis sur l’application', 'support.manage'],
  ['/admin/utilisateurs', 'Utilisateurs et rôles', 'users.read'],
  ['/admin/journal', 'Journal d’audit', 'audit.read'],
  ['/admin/parametres', 'Paramètres', 'settings.manage'],
];

export default async function AdminLayout({ children }) {
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/admin');
  if (!s.staff) {
    return (
      <main className="auth">
        <section className="auth-card">
          <p className="lockup"><img src="/icon.png" alt="" width="40" height="40" /><span>Elengi Mall</span></p>
          <h1>Console réservée à l’équipe</h1>
          <p className="sub">Votre compte n’a pas encore de rôle d’équipe. Un administrateur peut vous en attribuer un depuis « Utilisateurs et rôles ».</p>
          <a className="btn" href="/vendeur">Aller à l’espace vendeur</a>
          <SignOut />
        </section>
      </main>
    );
  }
  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="/admin">
          <img src="/icon.png" alt="" width="38" height="38" />
          <span><b>Elengi Mall</b><small>Console d’administration</small></span>
        </a>
        <nav aria-label="Console">
          {NAV.filter(([, , p]) => !p || s.can(p)).map(([href, label]) => (
            <NavLink key={href} href={href} exact={href === '/admin'}>{label}</NavLink>
          ))}
          <NavLink href="/vendeur">Espace vendeur</NavLink>
        </nav>
        <div className="who">
          <div>{s.profile?.full_name || s.user.email}</div>
          <div style={{ opacity: 0.75 }}>{s.roles.filter((r) => r !== 'buyer').join(' · ')}</div>
          <SignOut />
        </div>
      </aside>
      <main className="page">{children}</main>
    </div>
  );
}
