// Espace livreur · Mon portefeuille : ce qu'Elengi Mall me doit (grand livre), mes comptes de retrait et mes retraits.
// Un nouveau compte n'est utilisable qu'après 72 heures ; la finance paie le retrait et saisit la référence de l'opération.
import { getSession } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { OPERATORS, accountName, accountNumber, accountReady } from '@/lib/payout-accounts';
import { fmtMoney, WITHDRAWAL_STATUS } from '@/lib/finance';
import { addDeliveryAccount, removeDeliveryAccount, requestDeliveryWithdrawal, cancelDeliveryWithdrawal } from '@/app/actions';

export const metadata = { title: 'Mon portefeuille' };
export const dynamic = 'force-dynamic';
const here = '/livreur/portefeuille';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');

export default async function MyWallet({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const { data: d, error } = await s.supabase.rpc('delivery_me');
  const wallet = d?.wallet ?? [];
  const accounts = d?.accounts ?? [];
  const ready = accounts.filter((a) => accountReady(a));
  const withdrawals = d?.withdrawals ?? [];
  const openCur = new Set(withdrawals.filter((w) => w.status === 'requested').map((w) => w.currency));
  return (
    <>
      <div className="g-head"><div>
        <h1>Mon portefeuille</h1>
        <p>Chaque course livrée avec photo vous rapporte la part indiquée. Elle reste « en attente » {d?.release_days ?? 2} jour{(d?.release_days ?? 2) > 1 ? 's' : ''} après la remise (le temps qu’un éventuel problème soit signalé), puis devient « disponible ». Vous demandez alors le retrait de tout votre disponible.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {!wallet.length ? <p className="g-note">Rien pour l’instant : votre portefeuille se remplit à votre première course livrée.</p> : (
        <Stats items={wallet.flatMap((w) => [
          { label: `Disponible ${w.currency}`, value: fmtMoney(w.available, w.currency) },
          { label: `En attente ${w.currency}`, value: fmtMoney(w.pending, w.currency) },
          { label: `Gagné ${w.currency}`, value: fmtMoney(w.earned, w.currency), sub: `${fmtMoney(w.withdrawn, w.currency)} déjà retiré` },
        ])} />
      )}

      <section className="g-card">
        <div className="g-card-head"><div><h2>Demander un retrait</h2></div></div>
        {!ready.length ? <p className="g-note">Ajoutez d’abord un compte de retrait ci-dessous. Il sera utilisable 72 heures après son ajout.</p> : (
          wallet.filter((w) => Number(w.available) > 0).length === 0 ? <p className="g-note">Aucun montant disponible pour l’instant.</p> :
          wallet.filter((w) => Number(w.available) > 0).map((w) => (
            openCur.has(w.currency) ? <p key={w.currency} className="g-note">Une demande en {w.currency} est déjà en cours.</p> : (
              <form key={w.currency} action={requestDeliveryWithdrawal} className="m-inline" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                <input type="hidden" name="_back" value={here} /><input type="hidden" name="currency" value={w.currency} />
                <label>Vers<br /><select name="account_id">{ready.filter((a) => !a.currency || a.currency === w.currency).map((a) => (
                  <option key={a.id} value={a.id}>{accountName(a)} · {accountNumber(a)}</option>))}</select></label>
                <button className="m-btn primary" type="submit">Retirer {fmtMoney(w.available, w.currency)}</button>
              </form>)))
        )}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Mes retraits</h2></div></div>
        {!withdrawals.length ? <p className="g-note">Aucun retrait pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Demandé le</th><th className="g-num">Montant</th><th>Statut</th><th /></tr></thead>
            <tbody>{withdrawals.map((w) => {
              const [lab, tone] = WITHDRAWAL_STATUS[w.status] ?? [w.status, 'neutral'];
              return (
                <tr key={w.id}><td>{when(w.requested_at)}</td><td className="g-num">{fmtMoney(w.amount, w.currency)}</td>
                  <td><span className={`pill ${tone}`}>{lab}</span>{w.paid_reference ? <><br /><span className="g-sub">réf. {w.paid_reference}</span></> : null}{w.note ? <><br /><span className="g-sub">{w.note}</span></> : null}</td>
                  <td>{w.status === 'requested' ? (
                    <form action={cancelDeliveryWithdrawal}><input type="hidden" name="_back" value={here} /><input type="hidden" name="withdrawal_id" value={w.id} />
                      <button className="m-btn" type="submit">Annuler</button></form>) : null}</td></tr>);
            })}</tbody>
          </table></div>
        )}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Mes comptes de retrait</h2><span className="g-sub">Trois au maximum · chaque ajout vous est notifié</span></div></div>
        {accounts.map((a) => (
          <div key={a.id} className="m-inline" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <span>{accountName(a)} · {a.holder} · {accountNumber(a)}{a.currency ? ` · ${a.currency}` : ''}</span>
            {accountReady(a) ? <span className="pill good">Utilisable</span> : <span className="pill wait">Utilisable le {when(a.active_from)}</span>}
            <form action={removeDeliveryAccount}><input type="hidden" name="_back" value={here} /><input type="hidden" name="account_id" value={a.id} />
              <button className="m-btn" type="submit">Retirer</button></form>
          </div>))}
        <details style={{ marginTop: 10 }}><summary className="m-btn primary">Ajouter un compte</summary>
          <form action={addDeliveryAccount} className="m-kv" style={{ display: 'grid', gap: 8 }}>
            <input type="hidden" name="_back" value={here} />
            <label>Type<br /><select name="kind" defaultValue="mobile_money"><option value="mobile_money">Mobile Money</option><option value="bank">Compte bancaire</option></select></label>
            <label>Titulaire (votre nom ou celui de la société)<br /><input name="holder" required maxLength={120} /></label>
            <label>Opérateur Mobile Money<br /><select name="operator" defaultValue=""><option value="">—</option>{OPERATORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Numéro Mobile Money<br /><input name="phone" placeholder="+243 81 234 5678" /></label>
            <label>Banque<br /><input name="bank_name" maxLength={120} /></label>
            <label>Numéro de compte ou IBAN<br /><input name="account_number" maxLength={40} /></label>
            <label>Devise reçue (facultatif)<br /><select name="currency" defaultValue=""><option value="">Toutes</option><option value="USD">USD</option><option value="CDF">CDF</option></select></label>
            <button className="m-btn primary" type="submit">Ajouter</button>
          </form>
        </details>
      </section>
    </>
  );
}
