// Facture d'abonnement imprimable (vendeur et console). Toutes les données viennent de subscription_invoice (migration 0024).
import PrintButton from '@/components/console/PrintButton';
import { fmtMoney, PERIODS, INVOICE_STATUS, INVOICE_KIND, PAY_METHODS, BANK_LABELS } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';

const tr = (j) => (j && (j.fr || j.en)) || '';
const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');

export default function SubscriptionInvoice({ inv, back }) {
  const [st, tone] = INVOICE_STATUS[inv.status] ?? [inv.status, 'neutral'];
  const bank = inv.pay_to && typeof inv.pay_to === 'object' ? inv.pay_to : null;
  const store = inv.store ?? {};
  return (
    <>
      <div className="g-head no-print"><div>
        <h1>Facture {inv.number}</h1>
        <p><a href={back}>Retour</a></p>
      </div><PrintButton label="Imprimer ou enregistrer en PDF" /></div>
      <section className="g-card">
        <div className="g-card-head"><div>
          <h2>Elengi Mall · Facture {inv.number}</h2>
          <span className="g-sub">Émise le {day(inv.created_at)}{inv.status === 'open' ? ` · à payer avant le ${day(inv.due_at)}` : ''}</span>
        </div><span className={`pill ${tone}`}>{st}</span></div>
        <div className="g-grid">
          <div className="g-c4"><b>Facturé à</b><br />{store.legal_name || store.name}<br />
            {store.address ? <>{store.address}<br /></> : null}
            {[store.city, store.country].filter(Boolean).join(', ')}
            {store.rccm ? <><br />RCCM : {store.rccm}</> : null}
            {store.id_nat ? <><br />Id. nat. : {store.id_nat}</> : null}
            {store.tax_id ? <><br />N° impôt : {store.tax_id}</> : null}
          </div>
          <div className="g-c4"><b>Émetteur</b><br />Elengi Mall{inv.support_email ? <><br />{inv.support_email}</> : null}</div>
        </div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Désignation</th><th>Période</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            <tr>
              <td>Formule {tr(inv.plan_name) || inv.plan_key} · {INVOICE_KIND[inv.kind] ?? inv.kind} · 1 {PERIODS[inv.period] ?? inv.period}</td>
              <td>{inv.period_start ? `${day(inv.period_start)} → ${day(inv.period_end)}` : 'Commence au paiement'}</td>
              <td className="g-num">{fmtMoney(inv.amount, inv.currency)}</td>
            </tr>
            <tr><td colSpan={2}><b>Total</b></td><td className="g-num"><b>{fmtMoney(inv.amount, inv.currency)}</b></td></tr>
          </tbody>
        </table></div>
        {inv.status === 'paid' ? (
          <p className="g-note">Payée le {dateTime(inv.paid_at, 'fr')} · {PAY_METHODS[inv.payment_method] ?? inv.payment_method} · référence {inv.payment_ref}</p>
        ) : inv.status === 'open' ? (
          bank ? (
            <div className="g-note"><b>Pour payer par virement</b>, indiquez le numéro {inv.number} en motif :
              <ul className="g-list">{Object.entries(BANK_LABELS).filter(([k]) => bank[k]).map(([k, l]) => <li key={k}>{l} : {bank[k]}</li>)}</ul>
              La formule s’active dès que l’équipe Elengi Mall a constaté le paiement.</div>
          ) : <p className="g-note">Les coordonnées de paiement ne sont pas encore publiées : contactez l’équipe Elengi Mall{inv.support_email ? ` (${inv.support_email})` : ''} en indiquant le numéro {inv.number}.</p>
        ) : inv.void_reason ? <p className="g-note">Annulée : {inv.void_reason}</p> : null}
      </section>
    </>
  );
}
