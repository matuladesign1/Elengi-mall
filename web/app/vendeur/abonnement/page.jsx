// Espace vendeur · Mon abonnement : formule en cours, utilisation des limites, choix d'une formule payante, factures.
// Aucun prélèvement automatique (migration 0024) : choisir une formule crée une facture ; la formule s'active quand
// le paiement est confirmé par l'équipe (virement, mobile money) ou par le serveur du prestataire en ligne.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { fmtMoney, fmtRate, PERIODS, INVOICE_STATUS, INVOICE_KIND, PLAN_FEATURES } from '@/lib/finance';
import { subscribePlan, cancelSubscription, resumeSubscription, voidSubscriptionInvoice } from '@/app/actions';
import PayOnline from '@/components/payments/PayOnline';
import PaymentReturn from '@/components/payments/PaymentReturn';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: 'Mon abonnement' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/abonnement';
const tr = (j) => (j && (j.fr || j.en)) || '';
const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');

export default async function Subscription({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: d, error }, { data: pay }] = await Promise.all([
    s.supabase.rpc('seller_subscription', { p_store: b.id }),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  const plans = d?.plans ?? [];
  const current = plans.find((p) => p.key === d?.plan_key);
  const sub = d?.subscription;
  const open = d?.open_invoice;
  const owner = !!d?.is_owner;
  const lim = current?.limits ?? {};

  return (
    <>
      <div className="g-head"><div>
        <h1>Mon abonnement</h1>
        <p>Choisissez la formule de votre boutique. Rien n’est prélevé automatiquement : chaque période se paie par facture, et la formule s’active dès que le paiement est confirmé. Sans paiement à l’échéance, la boutique repasse en Free, sans perdre ses produits ni ses commandes.</p>
      </div></div>
      <Flash searchParams={sp} />
      {UUID.test(String(sp.paiement ?? '')) ? <PaymentReturn attempt={sp.paiement} cancelled={!!sp.annule} /> : null}
      {error ? <p className="w-warn">{error.message}</p> : null}

      <section className="g-card">
        <div className="g-card-head"><div>
          <h2>Formule {tr(current?.name) || d?.plan_key}</h2>
          <span className="g-sub">
            {sub ? (sub.cancel_at_period_end
              ? `Annulée : reste active jusqu’au ${day(sub.current_period_end)}, puis retour en Free`
              : `Payée jusqu’au ${day(sub.current_period_end)} · 1 ${PERIODS[sub.period]} par période`)
              : d?.plan_key === 'free' ? 'Gratuite, sans engagement' : 'Attribuée par l’équipe Elengi Mall'}
            {current?.commission != null ? ` · commission ${fmtRate(current.commission)}` : ''}
          </span>
        </div>
          {owner && sub && (sub.cancel_at_period_end ? (
            <form action={resumeSubscription}><input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} />
              <button className="m-btn" type="submit">Reprendre l’abonnement</button></form>
          ) : (
            <form action={cancelSubscription}><input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} />
              <button className="m-btn" type="submit">Ne pas renouveler</button></form>
          ))}
        </div>
        <ul className="g-list">
          <li>Produits : {d?.usage?.products ?? 0}{lim.max_products != null ? ` sur ${lim.max_products}` : ' (sans limite)'}</li>
          <li>Membres de l’équipe : {d?.usage?.team ?? 0}{lim.max_team != null ? ` sur ${lim.max_team}` : ' (sans limite)'}</li>
        </ul>
      </section>

      {open && (
        <section className="g-card">
          <div className="g-card-head"><div>
            <h2>Facture à payer · {open.number}</h2>
            <span className="g-sub">{INVOICE_KIND[open.kind]} · {tr(plans.find((p) => p.key === open.plan_key)?.name) || open.plan_key} · 1 {PERIODS[open.period]} · à payer avant le {day(open.due_at)}</span>
          </div><b>{fmtMoney(open.amount, open.currency)}</b></div>
          <p className="g-note">{pay?.card || pay?.mobile ? `Payez en ligne ci-dessous, ou par virement en indiquant ${open.number} en motif ; les coordonnées figurent sur la facture.` : `Payez par virement ou mobile money en indiquant ${open.number} en motif ; les coordonnées figurent sur la facture.`} La formule s’active dès que le paiement est confirmé.</p>
          {owner ? <PayOnline purpose="subscription" id={open.id} card={!!pay?.card} mobile={!!pay?.mobile} returnTo="abonnement" /> : null}
          <div className="m-actions">
            <a className="m-btn primary" href={`${here}/facture/${open.id}`}>Voir et imprimer la facture</a>
            {owner && (
              <form action={voidSubscriptionInvoice}><input type="hidden" name="_back" value={here} /><input type="hidden" name="invoice_id" value={open.id} />
                <input type="hidden" name="reason" value="Annulée par le vendeur" /><button className="m-btn" type="submit">Annuler cette demande</button></form>
            )}
          </div>
        </section>
      )}

      <div className="g-grid">
        {plans.map((p) => {
          const isCurrent = p.key === d?.plan_key;
          const paid = Number(p.price_month) > 0 || Number(p.price_year ?? 0) > 0;
          return (
            <section key={p.key} className="g-card g-c4">
              <div className="g-card-head"><div><h2>{tr(p.name)}</h2>
                <span className="g-sub">{paid ? `${fmtMoney(p.price_month, p.currency)} / mois${p.price_year ? ` · ${fmtMoney(p.price_year, p.currency)} / an` : ''}` : 'Gratuit'}</span></div>
                {isCurrent && <span className="pill good">Votre formule</span>}</div>
              <ul className="g-list">
                {p.commission != null && <li>Commission {fmtRate(p.commission)} sur chaque vente</li>}
                <li>{p.limits?.max_products != null ? `Jusqu’à ${p.limits.max_products} produits` : 'Produits sans limite'}</li>
                <li>{p.limits?.max_team != null ? `${p.limits.max_team} membre${p.limits.max_team > 1 ? 's' : ''} d’équipe` : 'Équipe sans limite'}</li>
                {(p.features ?? []).map((f) => <li key={f}>{PLAN_FEATURES[f] ?? f}</li>)}
              </ul>
              {owner && paid && (
                <form action={subscribePlan} className="m-inline">
                  <input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} /><input type="hidden" name="plan_key" value={p.key} />
                  <select name="period" defaultValue="month">
                    {Number(p.price_month) > 0 && <option value="month">Au mois</option>}
                    {Number(p.price_year ?? 0) > 0 && <option value="year">À l’année</option>}
                  </select>
                  <button className="m-btn primary" type="submit">{isCurrent && sub ? 'Renouveler' : 'Choisir'}</button>
                </form>
              )}
            </section>
          );
        })}
      </div>
      {!owner && <p className="g-note">Seul le propriétaire de la boutique peut changer de formule.</p>}

      <section className="g-card">
        <div className="g-card-head"><div><h2>Factures</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Numéro</th><th>Objet</th><th>Période</th><th>État</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            {(d?.invoices ?? []).map((i) => {
              const [st, tone] = INVOICE_STATUS[i.status] ?? [i.status, 'neutral'];
              return (
                <tr key={i.id}>
                  <td><a href={`${here}/facture/${i.id}`}>{i.number}</a></td>
                  <td>{INVOICE_KIND[i.kind]} · {tr(plans.find((p) => p.key === i.plan_key)?.name) || i.plan_key}</td>
                  <td>{i.period_start ? `${day(i.period_start)} → ${day(i.period_end)}` : `1 ${PERIODS[i.period]}`}</td>
                  <td><span className={`pill ${tone}`}>{st}</span></td>
                  <td className="g-num">{fmtMoney(i.amount, i.currency)}</td>
                </tr>
              );
            })}
            {!(d?.invoices ?? []).length && <tr><td colSpan={5}>Aucune facture.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}
