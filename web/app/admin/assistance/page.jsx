import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Empty } from '@/components/ui';
import { date, TICKET } from '@/lib/format';
import LiveRefresh from '@/components/LiveRefresh';

export const metadata = { title: 'Assistance' };
const STATUSES = ['open', 'pending', 'closed'];

export default async function Support({ searchParams }) {
  const s = await staffPage('support.manage');
  const sp = (await searchParams) ?? {};
  const statut = STATUSES.includes(sp.statut) ? sp.statut : 'open';
  const [{ data: rows }, ...counts] = await Promise.all([
    s.supabase.from('support_tickets').select('id, subject, body, status, user_id, created_at, updated_at, orders(number)')
      .eq('status', statut).order('updated_at', { ascending: false }).limit(200),
    ...STATUSES.map((k) => s.supabase.from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', k)),
  ]);
  const n = Object.fromEntries(STATUSES.map((k, i) => [k, counts[i]?.count ?? 0]));
  const ids = [...new Set((rows ?? []).map((r) => r.user_id))];
  const { data: people } = ids.length ? await s.supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  return (
    <>
      <PageHead title="Assistance" sub="Demandes envoyées depuis l’application (Mon Elengi → Assistance). Chaque réponse arrive dans l’application de la personne, avec une notification." />
      <Flash searchParams={searchParams} />
      <LiveRefresh table="support_tickets" />
      <LiveRefresh table="support_messages" />
      <Tabs base="/admin/assistance" current={statut === 'open' ? '' : statut}
        items={[['', TICKET.open, n.open], ['pending', TICKET.pending, n.pending], ['closed', TICKET.closed, n.closed]]} />
      {!rows?.length ? <Empty>{statut === 'open' ? 'Aucune demande en attente de réponse.' : 'Aucune demande.'}</Empty> : (
        <ul className="inbox">
          {rows.map((r) => (
            <li key={r.id}>
              <a href={`/admin/assistance/${r.id}`} className={r.status === 'open' ? 'unread' : undefined}>
                <span className="who">{who[r.user_id] || 'Utilisateur'}</span>
                <span className="what"><b>{r.subject}</b>{r.orders?.number ? ` · commande ${r.orders.number}` : ''} · {String(r.body).slice(0, 120)}</span>
                <span className="when">{date(r.updated_at)}</span>
                <span />
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
