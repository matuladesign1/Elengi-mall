// Espace vendeur : même coque que la console (menu par sections, cloche, thème sombre ou clair), données de la boutique.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { consolePrefs } from '@/lib/console-i18n';
import { sellerCounts, sellerMenu, sellerNotifications } from '@/lib/seller-menu';
import ConsoleShell from '@/components/console/Shell';
import IncomingCall from '@/components/IncomingCall';
import '../admin/console.css';

export default async function SellerLayout({ children }) {
  const s = await getSession();
  if (!s.user) redirect('/connexion?suite=/vendeur');
  const b = await myStore(s);
  const { theme } = await consolePrefs();
  const c = b ? await sellerCounts(s.supabase, b.id) : {};
  const user = { name: s.profile?.full_name || '', email: s.user.email, roles: b ? b.name : 'Espace vendeur' };
  return (
    <ConsoleShell menu={sellerMenu(b, c)} user={user} notifications={b ? sellerNotifications(c) : []} theme={theme} lang="fr"
      home="/vendeur" subtitle={{ fr: 'Espace vendeur', en: 'Seller space' }} langToggle={false}
      search={b ? { action: '/vendeur/recherche', fr: 'Rechercher un produit, une commande, une demande de devis…', en: 'Search products, orders, requests…' } : null}
      switchTo={s.staff ? { href: '/admin', fr: 'Console d’administration', en: 'Admin console', icon: 'shield' } : null}
      live={['conversations', 'orders', 'rfqs', 'quotes', 'payouts', 'withdrawal_requests']} channel="seller-badges">
      {children}
      <IncomingCall me={s.user.id} />
    </ConsoleShell>
  );
}
