import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Back, Empty } from '@/components/ui';
import { date, RISK } from '@/lib/format';
import { moderateMessage, closeReport } from '@/app/actions';

export const metadata = { title: 'Messages signalés' };

export default async function Messages({ searchParams }) {
  const s = await staffPage('messages.moderate');
  const sp = await searchParams;
  const tab = sp?.statut === 'signalements' ? 'signalements' : '';
  const here = `/admin/messages${tab ? '?statut=signalements' : ''}`;
  const tabs = <Tabs base="/admin/messages" current={tab} items={[['', 'Filtrés automatiquement'], ['signalements', 'Signalés par les utilisateurs']]} />;

  if (tab) {
    const { data: reports } = await s.supabase.from('message_reports').select('id, reason, status, created_at, messages(id, body, kind, moderation_status, conversations(stores(name)))').order('created_at', { ascending: false }).limit(100);
    return (
      <>
        <PageHead title="Messages signalés" sub="Signalements envoyés depuis l’application." />
        <Flash searchParams={searchParams} />{tabs}
        {!reports?.length ? <Empty>Aucun signalement.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Message</th><th>Motif</th><th>Boutique</th><th>Statut</th><th>Reçu le</th><th>Action</th></tr></thead>
            <tbody>{reports.map((r) => (
              <tr key={r.id}>
                <td style={{ maxWidth: 380 }}>{r.messages?.body || <span className="muted">({r.messages?.kind})</span>}</td>
                <td>{r.reason}</td><td>{r.messages?.conversations?.stores?.name}</td><td><Status value={r.status} /></td><td className="muted">{date(r.created_at)}</td>
                <td>
                  <form action={moderateMessage} className="inline"><input type="hidden" name="id" value={r.messages?.id} /><Back to={here} />
                    <button className="btn small danger" name="status" value="hidden">Masquer le message</button></form>
                  <form action={closeReport} className="inline" style={{ marginTop: 6 }}><input type="hidden" name="id" value={r.id} /><Back to={here} />
                    <button className="btn small ghost" name="status" value="reviewed">Sans suite</button>
                    <button className="btn small ghost" name="status" value="actioned">Traité</button></form>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </>
    );
  }

  const { data: msgs } = await s.supabase.from('messages').select('id, body, kind, risk_reasons, moderation_status, created_at, conversations(stores(name))')
    .eq('risk_flag', true).order('created_at', { ascending: false }).limit(100);
  let originals = {};
  if (s.can('audit.read') && msgs?.length) {
    const { data: logs } = await s.supabase.from('audit_log').select('entity_id, data').eq('action', 'message.masked').in('entity_id', msgs.map((m) => m.id));
    originals = Object.fromEntries((logs ?? []).map((l) => [l.entity_id, l.data?.original]));
  }
  return (
    <>
      <PageHead title="Messages signalés" sub="Messages où la plateforme a détecté un contournement possible : numéro, e-mail, application externe ou paiement hors Elengi Mall. Les numéros et e-mails sont masqués pour l’autre partie." />
      <Flash searchParams={searchParams} />{tabs}
      {!msgs?.length ? <Empty>Aucun message filtré.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Message reçu par l’autre partie</th><th>Texte original</th><th>Motifs</th><th>Boutique</th><th>Statut</th><th>Action</th></tr></thead>
          <tbody>{msgs.map((m) => (
            <tr key={m.id}>
              <td style={{ maxWidth: 320 }}>{m.body}<div className="muted">{date(m.created_at)}</div></td>
              <td style={{ maxWidth: 320 }} className="muted">{originals[m.id] ?? (s.can('audit.read') ? '—' : 'Réservé au journal d’audit')}</td>
              <td>{(m.risk_reasons ?? []).map((r) => RISK[r] ?? r).join(', ')}</td>
              <td>{m.conversations?.stores?.name}</td>
              <td><Status value={m.moderation_status} /></td>
              <td><form action={moderateMessage} className="inline"><input type="hidden" name="id" value={m.id} /><Back to={here} />
                <button className="btn small ghost" name="status" value="reviewed">Examiné</button>
                <button className="btn small danger" name="status" value="hidden">Masquer</button>
                {m.moderation_status === 'hidden' && <button className="btn small ghost" name="status" value="ok">Rétablir</button>}
              </form></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
