// Espace livreur (migration 0026) : même coque que la console. Réservé aux partenaires de livraison Elengi.
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { consolePrefs } from '@/lib/console-i18n';
import ConsoleShell from '@/components/console/Shell';
import SignOut from '@/components/SignOut';
import '../admin/console.css';

const MENU = [
  { key: 'courses', icon: 'truck', fr: 'Livraisons', en: 'Deliveries', items: [
    { fr: 'Mes courses', en: 'My deliveries', href: '/livreur' },
    { fr: 'Mon portefeuille', en: 'My wallet', href: '/livreur/portefeuille' },
  ] },
];

export default async function CourierLayout({ children }) {
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/livreur');
  const { data: me } = await s.supabase.from('delivery_partners').select('id, name, status').eq('user_id', s.user.id).maybeSingle();
  if (!me) {
    return (
      <main className="auth">
        <section className="auth-card">
          <p className="lockup"><img src="/icon.png" alt="" width="40" height="40" /><span>Elengi Mall</span></p>
          <h1>Espace réservé aux livreurs</h1>
          <p className="sub">Votre compte n’est pas encore enregistré comme partenaire de livraison Elengi. L’équipe logistique peut vous ajouter avec l’e-mail de ce compte.</p>
          <SignOut />
        </section>
      </main>
    );
  }
  const { theme } = await consolePrefs();
  const user = { name: s.profile?.full_name || me.name, email: s.user.email, roles: me.status === 'active' ? me.name : `${me.name} (suspendu)` };
  return (
    <ConsoleShell menu={MENU} user={user} notifications={[]} theme={theme} lang="fr" home="/livreur"
      subtitle={{ fr: 'Espace livreur', en: 'Courier space' }} langToggle={false}
      switchTo={s.staff ? { href: '/admin', fr: 'Console d’administration', en: 'Admin console', icon: 'shield' } : null}
      live={['shipments', 'delivery_withdrawals']} channel="courier-badges">
      {children}
    </ConsoleShell>
  );
}
