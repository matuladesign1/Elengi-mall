import { getSession } from '@/lib/supabase-server';
import { PageHead, Flash } from '@/components/ui';
import { money } from '@/lib/format';

export const metadata = { title: 'Tableau de bord' };

export default async function Dashboard({ searchParams }) {
  const s = await getSession();
  if (!s.can('dashboard.read')) {
    return <><PageHead title="Bienvenue" sub="Utilisez le menu pour accéder aux outils de votre rôle." /><Flash searchParams={searchParams} /></>;
  }
  const { data: st, error } = await s.supabase.rpc('admin_dashboard_stats');
  if (error) return <><PageHead title="Tableau de bord" /><p className="flash err">{error.message}</p></>;
  const [{ count: certs }, { count: productReports }, { count: tickets }] = await Promise.all([
    s.supabase.from('certifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    s.supabase.from('product_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    s.can('support.manage') ? s.supabase.from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'open') : { count: 0 },
  ]);
  const queue = [
    [st.kyc_pending, 'documents KYC à examiner', '/admin/boutiques?statut=pending'],
    [st.stores?.pending ?? 0, 'boutiques en attente de vérification', '/admin/boutiques?statut=pending'],
    [st.stores?.in_review ?? 0, 'boutiques à revérifier (nom modifié)', '/admin/boutiques?statut=in_review'],
    [st.products?.pending_review ?? 0, 'produits à modérer', '/admin/produits'],
    [certs ?? 0, 'certifications à vérifier', '/admin/certifications'],
    [productReports ?? 0, 'produits signalés par les acheteurs', '/admin/avis?statut=signalements'],
    [st.flagged_7d, 'messages filtrés automatiquement (7 jours)', '/admin/messages'],
    [st.reports_open, 'signalements d’utilisateurs', '/admin/messages?statut=signalements'],
    [st.disputes_open, 'litiges ouverts', '/admin/litiges'],
    ...(s.can('support.manage') ? [[tickets ?? 0, 'demandes d’assistance sans réponse', '/admin/assistance']] : []),
    [st.orders?.pending_payment ?? 0, 'commandes en attente de paiement', '/admin/paiements'],
  ];
  const gmv = Object.entries(st.gmv ?? {});
  return (
    <>
      <PageHead title="Tableau de bord" sub="Ce qui attend une décision de l’équipe, puis l’activité de la plateforme." />
      <Flash searchParams={searchParams} />
      <div className="grid2">
        <section className="card">
          <h2>À traiter</h2>
          <ul className="queue">
            {queue.map(([count, label, href]) => (
              <li key={label}>
                <span className={`n${count ? '' : ' zero'}`}>{count}</span>
                <span>{label}</span>
                <a className="btn ghost small" href={href}>Ouvrir</a>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Activité</h2>
          <dl className="facts">
            <div><dt>Comptes</dt><dd>{st.users}</dd></div>
            <div><dt>Nouveaux (7 jours)</dt><dd>{st.users_7d}</dd></div>
            <div><dt>Boutiques vérifiées</dt><dd>{st.stores?.verified ?? 0}</dd></div>
            <div><dt>Produits publiés</dt><dd>{st.products?.published ?? 0}</dd></div>
            <div><dt>Devis (30 jours)</dt><dd>{st.quotes_30d}</dd></div>
            <div><dt>Demandes ouvertes</dt><dd>{st.rfqs_open}</dd></div>
            <div><dt>Commandes livrées</dt><dd>{(st.orders?.delivered ?? 0) + (st.orders?.completed ?? 0)}</dd></div>
            {gmv.length ? gmv.map(([cur, v]) => <div key={cur}><dt>Volume payé ({cur})</dt><dd>{money(v, cur)}</dd></div>)
              : <div><dt>Volume payé</dt><dd>0</dd></div>}
          </dl>
        </section>
      </div>
    </>
  );
}
