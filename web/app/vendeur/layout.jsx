import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import NavLink from '@/components/NavLink';
import SignOut from '@/components/SignOut';

export default async function SellerLayout({ children }) {
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/vendeur');
  const b = await myStore(s);
  let unread = 0;
  if (b) {
    const { data } = await s.supabase.from('conversations').select('store_unread').eq('store_id', b.id).gt('store_unread', 0);
    unread = (data ?? []).reduce((sum, r) => sum + r.store_unread, 0);
  }
  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="/vendeur">
          <img src="/icon.png" alt="" width="38" height="38" />
          <span><b>Elengi Mall</b><small>Espace vendeur</small></span>
        </a>
        <nav aria-label="Espace vendeur">
          <NavLink href="/vendeur" exact>Ma boutique</NavLink>
          <NavLink href="/vendeur/messages">Messages{unread > 0 && <span className="badge" aria-label={`${unread} non lus`}>{unread}</span>}</NavLink>
          <NavLink href="/vendeur/produits">Produits</NavLink>
          <NavLink href="/vendeur/demandes">Demandes et devis</NavLink>
          <NavLink href="/vendeur/commandes">Commandes</NavLink>
          <NavLink href="/vendeur/coupons">Coupons</NavLink>
          <NavLink href="/vendeur/vitrine">Vitrine de la boutique</NavLink>
          <NavLink href="/vendeur/certifications">Certifications</NavLink>
          <NavLink href="/vendeur/avis">Avis clients</NavLink>
          {s.staff && <NavLink href="/admin">Console d’administration</NavLink>}
        </nav>
        <div className="who">
          <div>{s.profile?.full_name || s.user.email}</div>
          <div style={{ opacity: 0.75 }}>Les appels vocaux et vidéo avec les acheteurs se font dans l’application mobile.</div>
          <SignOut />
        </div>
      </aside>
      <main className="page">{children}</main>
    </div>
  );
}
