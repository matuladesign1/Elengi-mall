import { redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { consolePrefs } from '@/lib/console-i18n';
import { visibleMenu } from '@/lib/console-menu';
import SignOut from '@/components/SignOut';
import ConsoleShell from '@/components/console/Shell';
import { BADGES } from '@/lib/console-badges';
import './console.css';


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
  const { lang, theme } = await consolePrefs();
  const { data: badges } = await s.supabase.rpc('admin_badges');
  const notifications = BADGES
    .filter(([key]) => badges?.[key] != null)
    .map(([key, href, label, tone]) => ({ n: Number(badges[key]) || 0, href, label: label[lang], tone }));
  const user = {
    name: s.profile?.full_name || '',
    email: s.user.email,
    roles: s.roles.filter((r) => r !== 'buyer').join(' · '),
  };
  // Pastille rouge sur chaque entrée du menu qui attend une action, et total sur sa rubrique
  const byPath = {};
  for (const x of notifications) { const k = x.href.split('?')[0]; byPath[k] = (byPath[k] ?? 0) + x.n; }
  const menu = visibleMenu(s.can).map((sec) => {
    const items = sec.items.map((i) => ({ ...i, n: byPath[i.href.split('?')[0]] ?? 0 }));
    return { ...sec, items, n: items.reduce((a, i) => a + (i.n || 0), 0) };
  });
  return (
    <ConsoleShell menu={menu} user={user} notifications={notifications} theme={theme} lang={lang}>
      {children}
    </ConsoleShell>
  );
}
