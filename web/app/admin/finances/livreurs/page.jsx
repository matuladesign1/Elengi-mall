// Finances · Portefeuilles des livreurs et retraits (migration 0026). Lire : payments.read. Payer, annuler : payments.manage.
// Le retrait se paie hors de l'application (Mobile Money, banque), puis s'enregistre ici avec la référence de l'opération.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { accountName, accountNumber } from '@/lib/payout-accounts';
import { fmtMoney, PARTNER_KIND, WITHDRAWAL_STATUS } from '@/lib/finance';
import { payDeliveryWithdrawal, cancelDeliveryWithdrawal } from '@/app/actions';

export const metadata = { title: 'Portefeuilles livreurs' };
export const dynamic = 'force-dynamic';
const here = '/admin/finances/livreurs';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');

export default async function CourierWallets({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const pay = s.can('payments.manage');
  const [{ data: d }, { data: wd, error }] = await Promise.all([
    s.supabase.rpc('admin_delivery'),
    s.supabase.rpc('admin_delivery_withdrawals', { p_status: null }),
  ]);
  const partners = d?.partners ?? [];
  const open = (wd ?? []).filter((w) => w.status === 'requested');
  // Totaux par devise, jamais additionnés entre devises
  const tot = {};
  for (const p of partners) for (const w of p.wallet ?? []) {
    tot[w.currency] = tot[w.currency] ?? { pending: 0, available: 0 };
    tot[w.currency].pending += Number(w.pending); tot[w.currency].available += Number(w.available);
  }
  return (
    <>
      <div className="g-head"><div>
        <h1>Portefeuilles des livreurs</h1>
        <p>Ce qu’Elengi Mall doit aux partenaires de livraison, calculé à partir du grand livre. Une course livrée avec photo est d’abord « en attente » ; après le délai de sécurité sans litige, elle devient « disponible » et le livreur peut demander son retrait.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Stats items={[
        { label: 'Retraits à payer', value: String(open.length) },
        ...Object.entries(tot).map(([cur, t]) => ({ label: `Dû aux livreurs ${cur}`, value: fmtMoney(t.pending + t.available, cur), sub: `${fmtMoney(t.pending, cur)} en attente · ${fmtMoney(t.available, cur)} disponible` })),
      ]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Demandes de retrait</h2><span className="g-sub">Vérifiez le compte, payez-le, puis saisissez la référence reçue de l’opérateur ou de la banque</span></div></div>
        {!(wd ?? []).length ? <p className="g-note">Aucune demande pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Livreur</th><th className="g-num">Montant</th><th>Vers</th><th>Demandée</th><th>Statut</th>{pay ? <th /> : null}</tr></thead>
            <tbody>{wd.map((w) => {
              const [lab, tone] = WITHDRAWAL_STATUS[w.status] ?? [w.status, 'neutral'];
              return (
                <tr key={w.id}>
                  <td>{w.partner_name}<br /><span className="g-sub">{PARTNER_KIND[w.partner_kind]}{w.partner_phone ? ` · ${w.partner_phone}` : ''}</span></td>
                  <td className="g-num g-nowrap">{fmtMoney(w.amount, w.currency)}
                    {w.status === 'requested' && Number(w.available_now) < Number(w.amount) ? <><br /><span className="w-warn">disponible : {fmtMoney(w.available_now, w.currency)}</span></> : null}</td>
                  <td>{accountName(w.account)}<br /><span className="g-sub">{w.account?.holder} · {accountNumber(w.account, pay)}</span></td>
                  <td>{when(w.requested_at)}</td>
                  <td><span className={`pill ${tone}`}>{lab}</span>{w.paid_reference ? <><br /><span className="g-sub">réf. {w.paid_reference} · {when(w.paid_at)}</span></> : null}</td>
                  {pay ? <td>{w.status === 'requested' ? (
                    <div className="m-actions">
                      <form action={payDeliveryWithdrawal} className="m-inline"><input type="hidden" name="_back" value={here} /><input type="hidden" name="withdrawal_id" value={w.id} />
                        <input name="reference" required minLength={4} placeholder="Référence de l’opération" /><button className="m-btn primary" type="submit">Marquer payé</button></form>
                      <form action={cancelDeliveryWithdrawal} className="m-inline"><input type="hidden" name="_back" value={here} /><input type="hidden" name="withdrawal_id" value={w.id} />
                        <input name="note" placeholder="Motif" /><button className="m-btn" type="submit">Annuler</button></form>
                    </div>) : null}</td> : null}
                </tr>);
            })}</tbody>
          </table></div>
        )}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Soldes par livreur</h2></div></div>
        {!partners.length ? <p className="g-note">Aucun partenaire de livraison.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Livreur</th><th className="g-num">Gagné</th><th className="g-num">En attente</th><th className="g-num">Disponible</th><th className="g-num">Retiré</th></tr></thead>
            <tbody>{partners.flatMap((p) => ((p.wallet ?? []).length ? p.wallet : [{ currency: 'USD', earned: 0, pending: 0, available: 0, withdrawn: 0 }]).map((w) => (
              <tr key={`${p.id}-${w.currency}`}><td>{p.name}</td>
                <td className="g-num">{fmtMoney(w.earned, w.currency)}</td><td className="g-num">{fmtMoney(w.pending, w.currency)}</td>
                <td className="g-num">{fmtMoney(w.available, w.currency)}</td><td className="g-num">{fmtMoney(w.withdrawn, w.currency)}</td></tr>)))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
