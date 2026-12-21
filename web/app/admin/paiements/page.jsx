import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, date } from '@/lib/format';
import { ORDER_STATUS } from '@/lib/console-labels';
import { confirmTransfer, setPayoutStatus, requestPayoutRelease } from '@/app/actions';

export const metadata = { title: 'Paiements' };
const here = '/admin/paiements';

export default async function Payments({ searchParams }) {
  const s = await staffPage('payments.read');
  const manage = s.can('payments.manage');
  const [{ data: waiting }, { data: payments }, { data: payouts }, { data: releases }] = await Promise.all([
    s.supabase.from('orders').select('id, number, total, currency, created_at, stores(name)').eq('status', 'pending_payment').order('created_at').limit(100),
    s.supabase.from('payments').select('id, amount, currency, method, provider, provider_ref, status, confirmed_at, created_at, orders(number)').order('created_at', { ascending: false }).limit(100),
    s.supabase.from('payouts').select('id, amount, currency, status, released_at, provider_ref, created_at, stores(name), orders(number, status)').order('created_at', { ascending: false }).limit(100),
    s.supabase.from('payout_releases').select('payout_id').eq('status', 'pending'),
  ]);
  const pendingRelease = new Set((releases ?? []).map((r) => r.payout_id));
  return (
    <>
      <PageHead title="Paiements" sub="Aucun paiement n’est simulé : une commande est payée par un prestataire connecté, ou par un virement constaté sur le relevé bancaire." />
      <Flash searchParams={searchParams} />
      <section className="card">
        <h2>Commandes en attente de paiement</h2>
        <p className="muted">Le paiement mobile (M-Pesa, Airtel Money, Orange Money…) sera branché dès la signature du contrat avec un prestataire. En attendant, confirmez ici un virement reçu : le montant doit être exactement égal au total.</p>
        {!waiting?.length ? <Empty>Aucune commande n’attend de paiement.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Commande</th><th>Boutique</th><th className="num">Montant attendu</th><th>Créée le</th>{manage && <th>Virement reçu</th>}</tr></thead>
            <tbody>{waiting.map((o) => (
              <tr key={o.id}>
                <td><b>{o.number}</b></td><td>{o.stores?.name}</td><td className="num">{money(o.total, o.currency)}</td><td className="muted">{date(o.created_at)}</td>
                {manage && (
                  <td>
                    <form action={confirmTransfer} className="inline">
                      <input type="hidden" name="order_id" value={o.id} /><Back to={here} />
                      <input name="reference" placeholder="Référence bancaire" required />
                      <input name="amount" inputMode="decimal" placeholder={`Montant (${o.currency})`} required size={12} />
                      <button className="btn small">Confirmer</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <section className="card">
        <h2>Reversements aux vendeurs</h2>
        <p className="muted">Faites le virement au vendeur, puis saisissez sa référence. Au-delà du seuil de double validation, une seconde personne valide le versement dans <a href="/admin/m/withdrawal-approvals">Validation des retraits</a>.</p>
        {!payouts?.length ? <Empty>Aucun reversement.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Commande</th><th>Boutique</th><th className="num">Montant</th><th>Statut</th><th>Versé le</th>{manage && <th>Action</th>}</tr></thead>
            <tbody>{payouts.map((p) => (
              <tr key={p.id}>
                <td>{p.orders?.number} <Status value={p.orders?.status} map={ORDER_STATUS} /></td><td>{p.stores?.name}</td><td className="num">{money(p.amount, p.currency)}</td>
                <td><Status value={p.status} /></td><td className="muted">{date(p.released_at)}{p.provider_ref ? ` · ${p.provider_ref}` : ''}</td>
                {manage && (
                  <td>
                    {p.status === 'held' && (
                      <form action={setPayoutStatus} className="inline"><input type="hidden" name="id" value={p.id} /><Back to={here} />
                        <button className="btn small ghost" name="status" value="releasable" disabled={!['delivered', 'completed'].includes(p.orders?.status)}>Rendre libérable</button></form>
                    )}
                    {p.status === 'releasable' && (pendingRelease.has(p.id) ? (
                      <a href="/admin/m/withdrawal-approvals">En attente d’une seconde validation</a>
                    ) : (
                      <form action={requestPayoutRelease} className="inline"><input type="hidden" name="id" value={p.id} /><Back to={here} />
                        <input name="reference" placeholder="Référence du virement" required minLength={4} maxLength={120} />
                        <button className="btn small">Enregistrer le virement</button></form>
                    ))}
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <section className="card">
        <h2>Paiements reçus</h2>
        {!payments?.length ? <Empty>Aucun paiement enregistré.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Commande</th><th className="num">Montant</th><th>Moyen</th><th>Référence</th><th>Statut</th><th>Confirmé le</th></tr></thead>
            <tbody>{payments.map((p) => (
              <tr key={p.id}><td>{p.orders?.number}</td><td className="num">{money(p.amount, p.currency)}</td><td>{p.method} · {p.provider}</td>
                <td className="muted">{p.provider_ref}</td><td><Status value={p.status} /></td><td className="muted">{date(p.confirmed_at)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
