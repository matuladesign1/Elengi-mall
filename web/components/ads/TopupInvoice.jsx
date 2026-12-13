// Facture de recharge du crédit Elengi Ads, imprimable (vendeur et console). Données : ad_topup_invoice (migration 0025).
import PrintButton from '@/components/console/PrintButton';
import { fmtMoney, INVOICE_STATUS, PAY_METHODS, BANK_LABELS } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';

const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');

export default function TopupInvoice({ t, back }) {
  const [st, tone] = INVOICE_STATUS[t.status] ?? [t.status, 'neutral'];
  const bank = t.pay_to && typeof t.pay_to === 'object' ? t.pay_to : null;
  const store = t.store ?? {};
  return (
    <>
      <div className="g-head no-print"><div><h1>Recharge {t.number}</h1><p><a href={back}>Retour</a></p></div>
        <PrintButton label="Imprimer ou enregistrer en PDF" /></div>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Elengi Mall · Facture {t.number}</h2>
          <span className="g-sub">Émise le {day(t.created_at)}{t.status === 'open' ? ` · à payer avant le ${day(t.due_at)}` : ''}</span></div>
          <span className={`pill ${tone}`}>{st}</span></div>
        <div className="g-grid">
          <div className="g-c4"><b>Facturé à</b><br />{store.legal_name || store.name}<br />
            {store.address ? <>{store.address}<br /></> : null}{[store.city, store.country].filter(Boolean).join(', ')}
            {store.rccm ? <><br />RCCM : {store.rccm}</> : null}{store.id_nat ? <><br />Id. nat. : {store.id_nat}</> : null}
            {store.tax_id ? <><br />N° impôt : {store.tax_id}</> : null}</div>
          <div className="g-c4"><b>Émetteur</b><br />Elengi Mall{t.support_email ? <><br />{t.support_email}</> : null}</div>
        </div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Désignation</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            <tr><td>Crédit publicitaire Elengi Ads (prépayé, utilisable pour vos campagnes)</td><td className="g-num">{fmtMoney(t.amount, t.currency)}</td></tr>
            <tr><td><b>Total</b></td><td className="g-num"><b>{fmtMoney(t.amount, t.currency)}</b></td></tr>
          </tbody>
        </table></div>
        {t.status === 'paid' ? (
          <p className="g-note">Payée le {dateTime(t.paid_at, 'fr')} · {PAY_METHODS[t.payment_method] ?? t.payment_method} · référence {t.payment_ref}</p>
        ) : t.status === 'open' ? (
          bank ? (
            <div className="g-note"><b>Pour payer par virement</b>, indiquez le numéro {t.number} en motif :
              <ul className="g-list">{Object.entries(BANK_LABELS).filter(([k]) => bank[k]).map(([k, l]) => <li key={k}>{l} : {bank[k]}</li>)}</ul>
              Le crédit est ajouté dès que l’équipe Elengi Mall a constaté le paiement.</div>
          ) : <p className="g-note">Les coordonnées de paiement ne sont pas encore publiées : contactez l’équipe Elengi Mall{t.support_email ? ` (${t.support_email})` : ''} en indiquant le numéro {t.number}.</p>
        ) : t.void_reason ? <p className="g-note">Annulée : {t.void_reason}</p> : null}
      </section>
    </>
  );
}
