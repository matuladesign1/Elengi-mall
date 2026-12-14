// Lien de paiement envoyé par un vendeur (migration 0028). Page publique : le client voit la commande préparée,
// choisit de venir chercher à un bureau ou d'être livré au prix fixé par le vendeur, puis paie en ligne.
// La commande ne passe « payée » qu'après relecture du paiement chez le prestataire par le serveur.
import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { money, day } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { acceptPaymentLink } from '@/app/actions';
import PayOrder from '@/components/payments/PayOrder';
import PaymentReturn from '@/components/payments/PaymentReturn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Lien de paiement', robots: { index: false, follow: false } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const addr = (o) => [o.street, o.commune, o.city].filter(Boolean).join(', ');

export default async function PaymentLinkPage({ params, searchParams }) {
  const { token } = await params;
  const sp = (await searchParams) ?? {};
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const s = await getSession();
  const { data: v } = await s.supabase.rpc('payment_link_view', { p_token: token });
  if (!v) notFound();
  const here = `/lien/${token}`;
  const cur = v.currency;
  const mine = v.my_order;
  const pending = mine?.status === 'pending_payment';
  const paid = mine && !['pending_payment', 'cancelled'].includes(mine.status);
  const other = !!s.user && !v.is_seller && v.for_me === false;
  const choosing = s.user && !other && v.status === 'active' && (!pending || sp.changer === '1');
  const shipLine = v.ship_days == null ? null : Number(v.ship_days) === 0 ? 'Expédition le jour du paiement' : `Expédition sous ${v.ship_days} jour${Number(v.ship_days) > 1 ? 's' : ''} après le paiement`;
  let pay = null;
  if (s.user && pending) {
    const { data } = await s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null }));
    pay = data;
  }
  const bank = v.bank_transfer && typeof v.bank_transfer === 'object' ? v.bank_transfer : null;
  const logo = v.store?.logo_path ? publicUrl(v.store.logo_path) : null;

  return (
    <main className="pub-main" style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <header className="row" style={{ alignItems: 'center', gap: 12 }}>
        {logo ? <img src={logo} alt="" width="48" height="48" style={{ borderRadius: 10 }} /> : null}
        <div><h1 style={{ margin: 0 }}>{v.store?.name}</h1><p className="muted" style={{ margin: 0 }}>Commande préparée pour vous sur Elengi Mall</p></div>
      </header>
      <Flash searchParams={searchParams} />
      {UUID.test(String(sp.paiement ?? '')) ? <PaymentReturn attempt={sp.paiement} cancelled={!!sp.annule} /> : null}
      {other ? <p className="flash err">Cette commande a été préparée pour un autre client. Écrivez au vendeur pour recevoir la vôtre.</p> : null}

      <section className="card">
        <table><thead><tr><th>Article</th><th className="num">Qté</th><th className="num">Prix</th><th className="num">Total</th></tr></thead>
          <tbody>{(v.items ?? []).map((i, k) => (
            <tr key={k}><td>{i.description}</td><td className="num">{i.quantity}</td><td className="num">{money(i.unit_price, cur)}</td><td className="num">{money(i.line_total, cur)}</td></tr>
          ))}</tbody>
          <tfoot><tr><th colSpan={3}>Sous-total</th><th className="num">{money(v.subtotal, cur)}</th></tr></tfoot>
        </table>
        {v.note ? <p><b>Message du vendeur :</b> {v.note}</p> : null}
        <dl className="kv">
          {shipLine ? <><dt>Expédition</dt><dd>{shipLine}</dd></> : null}
          {v.shipping_method ? <><dt>Mode de livraison</dt><dd>{v.shipping_method}</dd></> : null}
          <dt>Expédié depuis</dt><dd>{[v.store?.city, v.store?.country_code].filter(Boolean).join(', ') || '—'}</dd>
          <dt>{mine?.number ? 'N° de commande' : 'Référence'}</dt><dd>{mine?.number ?? v.reference}</dd>
          <dt>Envoyée le</dt><dd>{day(v.created_at)}</dd>
        </dl>
        <p className="muted">
          {[v.pickup ? 'Retrait gratuit à un bureau du vendeur' : null, v.delivery ? `Livraison : ${money(v.delivery.fee, cur)}` : null].filter(Boolean).join(' · ')}
          {v.status === 'active' ? ` · Valable jusqu’au ${day(v.expires_at)}` : ''}
        </p>
      </section>

      {v.status === 'cancelled' ? <p className="flash err">Le vendeur a annulé ce lien. Contactez-le pour en recevoir un nouveau.</p> : null}
      {v.status === 'expired' && !pending ? <p className="flash err">Ce lien a expiré. Demandez-en un nouveau au vendeur.</p> : null}
      {v.status === 'paid' && !paid ? <p className="flash err">Cette commande a déjà été payée.</p> : null}

      {paid ? (
        <section className="card">
          <h2>Commande {mine.number} payée</h2>
          <p>Merci. Montant payé : {money(mine.total, mine.currency)}.</p>
          {mine.pickup_office ? <p>Retrait : {mine.pickup_office.name}, {addr(mine.pickup_office)}{mine.pickup_office.hours ? ` (${mine.pickup_office.hours})` : ''}. Le vendeur vous prévient quand c’est prêt.</p>
            : <p>Le vendeur organise la livraison à l’adresse indiquée.</p>}
          <p className="muted">Votre argent est protégé : il n’est versé au vendeur qu’après la réception de votre commande.</p>
        </section>
      ) : null}

      {!s.user && v.status === 'active' ? (
        <section className="card">
          <h2>Pour commander</h2>
          <p>Connectez-vous ou créez votre compte Elengi Mall : votre commande et son suivi y seront enregistrés.</p>
          <a className="btn" href={`/connexion?suite=${encodeURIComponent(here)}`}>Se connecter ou créer un compte</a>
        </section>
      ) : null}

      {pending && sp.changer !== '1' ? (
        <section className="card">
          <h2>À payer : {money(mine.total, mine.currency)}</h2>
          <p className="muted">Commande {mine.number}
            {mine.pickup_office ? ` · retrait à ${mine.pickup_office.name}, ${addr(mine.pickup_office)}` : ` · livraison ${money(mine.shipping_fee, mine.currency)}`}
            {Number(mine.total) !== Number(v.subtotal) + Number(mine.shipping_fee) ? ' · total arrondi au montant entier accepté par le mobile money' : ''}
          </p>
          <PayOrder order={mine.id} token={token} card={!!pay?.card} mobile={!!pay?.mobile} />
          {bank ? <p className="muted">Par virement : {Object.values(bank).filter((x) => typeof x === 'string').join(' · ')} — référence {mine.number}.</p> : null}
          {!pay?.card && !pay?.mobile && !bank ? <p className="flash err">Le paiement en ligne n’est pas encore ouvert. Contactez le vendeur pour régler cette commande.</p> : null}
          {v.status === 'active' ? <p><a href={`${here}?changer=1`}>Changer le retrait ou la livraison</a></p> : null}
        </section>
      ) : null}

      {choosing ? (
        <section className="card">
          <h2>Retrait ou livraison</h2>
          <form action={acceptPaymentLink} className="stack">
            <input type="hidden" name="token" value={token} /><input type="hidden" name="_back" value={here} />
            {v.pickup && (v.offices ?? []).length ? (
              <fieldset className="stack"><legend>Venir chercher (gratuit)</legend>
                {v.offices.map((o, k) => (
                  <label key={o.id} className="check">
                    <input type="radio" name="office_id" value={o.id} defaultChecked={k === 0 && !v.delivery} />
                    {' '}{o.name} : {addr(o)}{o.hours ? ` · ${o.hours}` : ''}{o.phone ? ` · ${o.phone}` : ''}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <div className="row">
              <label>Votre nom<input name="full_name" required maxLength={120} defaultValue={s.profile?.full_name ?? ''} /></label>
              <label>Téléphone<input name="phone" required maxLength={40} inputMode="tel" /></label>
            </div>
            {v.delivery ? (
              <fieldset className="stack"><legend>Être livré ({money(v.delivery.fee, cur)})</legend>
                <div className="row">
                  <label>Ville<input name="city" maxLength={120} defaultValue="Kinshasa" /></label>
                  <label>Commune<input name="commune" maxLength={120} /></label>
                </div>
                <div className="row">
                  <label style={{ flex: '2 1 260px' }}>Adresse<input name="street" maxLength={200} placeholder="Avenue, numéro" /></label>
                  <label>Repère<input name="details" maxLength={300} /></label>
                </div>
              </fieldset>
            ) : null}
            <div className="row">
              {v.pickup && (v.offices ?? []).length ? <button className="btn" name="choice" value="pickup">Je viens chercher</button> : null}
              {v.delivery ? <button className="btn" name="choice" value="delivery">Je me fais livrer</button> : null}
            </div>
          </form>
        </section>
      ) : null}
      <section className="card">
        <h2>Protection Elengi Mall</h2>
        <ul className="stack" style={{ paddingLeft: 18 }}>
          <li><b>Paiement sécurisé :</b> vous payez sur la page sécurisée du prestataire (carte ou mobile money) ; Elengi Mall ne voit pas votre numéro de carte.</li>
          <li><b>Argent protégé :</b> le vendeur n’est payé qu’après la réception de votre commande.</li>
          <li><b>Litiges et remboursements :</b> en cas de problème, ouvrez un litige depuis la commande ; l’équipe examine et peut vous rembourser.</li>
          <li><b>Assistance :</b> notre équipe vous répond depuis l’Assistance de l’application Elengi Mall.</li>
        </ul>
      </section>
    </main>
  );
}
