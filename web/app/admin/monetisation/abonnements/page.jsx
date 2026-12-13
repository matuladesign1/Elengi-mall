// Monétisation · Abonnements vendeurs : factures à encaisser, abonnements en cours et revenus (migration 0024).
// Constater un paiement exige payments.manage, une référence unique et le montant exact de la facture ;
// la base active alors la formule et passe l'écriture au grand livre.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { fmtMoney, PERIODS, SUB_STATUS, INVOICE_STATUS, INVOICE_KIND, PAY_METHODS } from '@/lib/finance';
import { confirmSubscriptionPayment, voidSubscriptionInvoice } from '@/app/actions';

export const metadata = { title: 'Abonnements vendeurs' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/abonnements';
const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');
const METHODS = ['bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'other'];

export default async function Subscriptions({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const manage = s.can('payments.manage');
  const q = typeof sp.q === 'string' && sp.q.trim() ? sp.q.trim() : null;
  const status = ['active', 'expired', 'cancelled', 'replaced'].includes(sp.status) ? sp.status : null;
  const [{ data: d, error }, { data: plans }] = await Promise.all([
    s.supabase.rpc('admin_subscriptions', { p_status: status, p_search: q }),
    s.supabase.from('seller_plans').select('key, name').order('sort'),
  ]);
  const planName = (k) => { const p = (plans ?? []).find((x) => x.key === k); return (p?.name?.fr || p?.name?.en) ?? k; };
  const invoices = d?.invoices ?? [];
  const openInv = invoices.filter((i) => i.status === 'open');
  const counts = d?.counts ?? {};

  return (
    <>
      <div className="g-head"><div>
        <h1>Abonnements vendeurs</h1>
        <p>Une boutique passe en Premium ou Business seulement après un paiement constaté. Pour un virement ou un mobile money reçu, saisissez la référence de l’opération et le montant exact : la formule s’active et la recette est passée au grand livre. Aucun abonnement n’est prélevé automatiquement.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Stats items={[
        ...(plans ?? []).map((p) => ({ label: `Boutiques ${planName(p.key)}`, value: String(counts[p.key] ?? 0) })),
        { label: 'Factures à encaisser', value: String(openInv.length) },
        ...(d?.revenue ?? []).map((r) => ({ label: `Revenus ${r.currency}`, value: fmtMoney(r.this_month ?? 0, r.currency), sub: `Ce mois · ${fmtMoney(r.total, r.currency)} au total` })),
      ]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Factures à encaisser</h2><span className="g-sub">Une facture non payée à l’échéance expire d’elle-même</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Facture</th><th>Boutique</th><th>Objet</th><th>Échéance</th><th className="g-num">Montant</th>{manage && <th>Paiement reçu</th>}</tr></thead>
          <tbody>
            {openInv.map((i) => (
              <tr key={i.id}>
                <td><a href={`${here}/facture/${i.id}`}>{i.number}</a></td>
                <td>{i.store_name}</td>
                <td>{INVOICE_KIND[i.kind]} · {planName(i.plan_key)} · 1 {PERIODS[i.period]}</td>
                <td className="g-nowrap">{day(i.due_at)}</td>
                <td className="g-num">{fmtMoney(i.amount, i.currency)}</td>
                {manage && (
                  <td>
                    <form action={confirmSubscriptionPayment} className="m-inline">
                      <input type="hidden" name="_back" value={here} /><input type="hidden" name="invoice_id" value={i.id} />
                      <select name="method" defaultValue="bank_transfer">{METHODS.map((m) => <option key={m} value={m}>{PAY_METHODS[m]}</option>)}</select>
                      <input type="text" className="m-ref" name="reference" placeholder="Référence de l’opération" required minLength={4} maxLength={120} />
                      <input type="text" name="amount" inputMode="decimal" placeholder={`Montant (${i.currency})`} required />
                      <button className="m-btn primary" type="submit">Enregistrer</button>
                    </form>
                    <form action={voidSubscriptionInvoice} className="m-inline">
                      <input type="hidden" name="_back" value={here} /><input type="hidden" name="invoice_id" value={i.id} />
                      <input type="text" name="reason" placeholder="Motif d’annulation" maxLength={300} />
                      <button className="m-btn" type="submit">Annuler la facture</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
            {!openInv.length && <tr><td colSpan={manage ? 6 : 5}>Aucune facture en attente.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Abonnements</h2></div></div>
        <form className="m-toolbar" method="get">
          <input type="text" name="q" defaultValue={q ?? ''} placeholder="Nom de la boutique" />
          <select name="status" defaultValue={status ?? ''}>
            <option value="">Tous</option>
            {Object.entries(SUB_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="m-btn" type="submit">Filtrer</button>
        </form>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Boutique</th><th>Formule</th><th>Durée</th><th>Début</th><th>Échéance</th><th>État</th></tr></thead>
          <tbody>
            {(d?.subscriptions ?? []).map((x) => {
              const [st, tone] = SUB_STATUS[x.status] ?? [x.status, 'neutral'];
              return (
                <tr key={x.id}>
                  <td>{x.store_name}</td><td>{planName(x.plan_key)}</td><td>1 {PERIODS[x.period]}</td>
                  <td className="g-nowrap">{day(x.started_at)}</td><td className="g-nowrap">{day(x.current_period_end)}</td>
                  <td><span className={`pill ${tone}`}>{st}</span>{x.status === 'active' && x.cancel_at_period_end ? ' sans renouvellement' : ''}</td>
                </tr>
              );
            })}
            {!(d?.subscriptions ?? []).length && <tr><td colSpan={6}>Aucun abonnement.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Dernières factures</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Facture</th><th>Boutique</th><th>Objet</th><th>Payée le</th><th>Référence</th><th>État</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            {invoices.filter((i) => i.status !== 'open').map((i) => {
              const [st, tone] = INVOICE_STATUS[i.status] ?? [i.status, 'neutral'];
              return (
                <tr key={i.id}>
                  <td><a href={`${here}/facture/${i.id}`}>{i.number}</a></td><td>{i.store_name}</td>
                  <td>{INVOICE_KIND[i.kind]} · {planName(i.plan_key)}</td>
                  <td className="g-nowrap">{i.paid_at ? day(i.paid_at) : '—'}</td>
                  <td>{i.payment_ref ? `${PAY_METHODS[i.payment_method] ?? ''} · ${i.payment_ref}` : (i.void_reason ?? '')}</td>
                  <td><span className={`pill ${tone}`}>{st}</span></td>
                  <td className="g-num">{fmtMoney(i.amount, i.currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </section>
    </>
  );
}
