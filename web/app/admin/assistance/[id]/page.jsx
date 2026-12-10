import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Back } from '@/components/ui';
import { date, money, TICKET } from '@/lib/format';
import LiveRefresh from '@/components/LiveRefresh';
import { replySupport, setTicketStatus } from '@/app/actions';

export const metadata = { title: 'Demande d’assistance' };

export default async function Ticket({ params, searchParams }) {
  const s = await staffPage('support.manage');
  const { id } = await params;
  const here = `/admin/assistance/${id}`;
  const { data: t } = await s.supabase.from('support_tickets')
    .select('id, subject, body, status, user_id, assigned_to, created_at, updated_at, orders(id, number, status, total, currency)').eq('id', id).maybeSingle();
  if (!t) notFound();
  const { data: msgs } = await s.supabase.from('support_messages').select('id, sender_id, body, created_at').eq('ticket_id', id).order('created_at');
  const ids = [...new Set([t.user_id, t.assigned_to, ...(msgs ?? []).map((m) => m.sender_id)].filter(Boolean))];
  const [{ data: people }, { data: priv }] = await Promise.all([
    s.supabase.from('profiles').select('id, full_name, country_code, lang, created_at').in('id', ids),
    s.supabase.from('user_private').select('email, phone').eq('user_id', t.user_id).maybeSingle(),
  ]);
  const p = Object.fromEntries((people ?? []).map((x) => [x.id, x]));
  const user = p[t.user_id];
  const closed = t.status === 'closed';
  return (
    <>
      <PageHead title={t.subject} sub={<a href="/admin/assistance">← Toutes les demandes</a>}>
        <span className={`pill ${closed ? 'neutral' : t.status === 'open' ? 'wait' : 'good'}`}>{TICKET[t.status] ?? t.status}</span>
      </PageHead>
      <Flash searchParams={searchParams} />
      <LiveRefresh table="support_messages" filter={`ticket_id=eq.${id}`} />
      <div className="chat-layout">
        <div className="chat card">
          <div className="chat-log" style={{ height: 'auto', minHeight: 260, maxHeight: '62vh' }}>
            <div className="bubble theirs"><p>{t.body}</p><div className="bubble-meta"><span>{user?.full_name || 'Utilisateur'} · {date(t.created_at)}</span></div></div>
            {(msgs ?? []).map((m) => {
              const fromUser = m.sender_id === t.user_id;
              return (
                <div key={m.id} className={`bubble ${fromUser ? 'theirs' : 'ours'}`}>
                  <p>{m.body}</p>
                  <div className="bubble-meta"><span>{fromUser ? (user?.full_name || 'Utilisateur') : `Équipe Elengi Mall${p[m.sender_id]?.full_name ? ` (${p[m.sender_id].full_name})` : ''}`} · {date(m.created_at)}</span></div>
                </div>
              );
            })}
          </div>
          {closed ? (
            <p className="muted" style={{ padding: '12px 16px' }}>Demande clôturée : rouvrez-la pour répondre.</p>
          ) : (
            <form action={replySupport} className="chat-compose">
              <input type="hidden" name="ticket_id" value={t.id} /><Back to={here} />
              <textarea name="body" rows={3} required maxLength={4000} placeholder="Votre réponse, dans la langue de la personne si possible…" aria-label="Réponse" />
              <button className="btn">Envoyer</button>
            </form>
          )}
        </div>
        <aside className="chat-side">
          <section className="card">
            <h2>Demandeur</h2>
            <dl className="kv">
              <dt>Nom</dt><dd>{user?.full_name || '—'}</dd>
              <dt>E-mail</dt><dd>{priv?.email || '—'}</dd>
              <dt>Téléphone</dt><dd>{priv?.phone || '—'}</dd>
              <dt>Pays</dt><dd>{user?.country_code || '—'}</dd>
              <dt>Inscrit le</dt><dd>{date(user?.created_at)}</dd>
            </dl>
          </section>
          {t.orders && (
            <section className="card">
              <h2>Commande liée</h2>
              <p><b>{t.orders.number}</b> · {money(t.orders.total, t.orders.currency)}</p>
              <a href="/admin/commandes">Voir les commandes</a>
            </section>
          )}
          <section className="card">
            <h2>Statut</h2>
            <form action={setTicketStatus} className="stack">
              <input type="hidden" name="id" value={t.id} /><Back to={here} />
              {closed
                ? <button className="btn ghost" name="status" value="open">Rouvrir la demande</button>
                : <button className="btn ghost" name="status" value="closed">Clôturer la demande</button>}
            </form>
            <p className="muted" style={{ marginTop: 8 }}>Ouverte le {date(t.created_at)}. Une réponse de l’équipe passe la demande à « {TICKET.pending} » ; un nouveau message de la personne la remet à « {TICKET.open} ».</p>
          </section>
        </aside>
      </div>
    </>
  );
}
