import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, date } from '@/lib/format';
import { saveQuote, addQuoteItem, deleteQuoteItem, sendQuote } from '@/app/actions';

export default async function QuoteEditor({ params, searchParams }) {
  const s = await getSession();
  const { id } = await params;
  const here = `/vendeur/devis/${id}`;
  const { data: q } = await s.supabase.from('quotes').select('*, quote_items(*), rfqs(number, quantity, destination, note)').eq('id', id).maybeSingle();
  if (!q) notFound();
  const editable = ['draft', 'change_requested'].includes(q.status);
  const items = q.quote_items ?? [];
  const days = Math.max(1, Math.round((new Date(q.valid_until) - Date.now()) / 86400000));
  return (
    <>
      <PageHead title={`Devis ${q.number}`} sub={<a href="/vendeur/demandes">← Demandes et devis</a>}><Status value={q.status} /></PageHead>
      <Flash searchParams={searchParams} />
      {q.rfqs && <p className="note">Demande {q.rfqs.number} : {q.rfqs.quantity} unités, livraison à {q.rfqs.destination}{q.rfqs.note ? ` — « ${q.rfqs.note} »` : ''}</p>}
      <section className="card">
        <h2>Lignes du devis</h2>
        {!items.length ? <Empty>Ajoutez au moins une ligne.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Désignation</th><th className="num">Quantité</th><th className="num">Prix unitaire</th><th className="num">Total</th>{editable && <th></th>}</tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id}><td>{i.description}{i.ref && <div className="muted">{i.ref}</div>}</td><td className="num">{i.quantity}</td>
                <td className="num">{money(i.unit_price, q.currency)}</td><td className="num">{money(i.line_total, q.currency)}</td>
                {editable && <td><form action={deleteQuoteItem}><input type="hidden" name="id" value={i.id} /><Back to={here} /><button className="linkish">Retirer</button></form></td>}</tr>
            ))}</tbody>
          </table></div>
        )}
        {editable && (
          <form action={addQuoteItem} className="row" style={{ marginTop: 12 }}>
            <input type="hidden" name="quote_id" value={q.id} /><Back to={here} />
            <label style={{ flex: '3 1 260px' }}>Désignation<input name="description" required /></label>
            <label>Quantité<input name="quantity" type="number" min="1" required /></label>
            <label>Prix unitaire ({q.currency})<input name="unit_price" inputMode="decimal" required /></label>
            <button className="btn ghost">Ajouter la ligne</button>
          </form>
        )}
      </section>
      <div className="grid2">
        <section className="card">
          <h2>Conditions</h2>
          <form action={saveQuote} className="stack">
            <input type="hidden" name="id" value={q.id} /><Back to={here} />
            <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="row">
                <label>Remise (%)<input name="discount" inputMode="decimal" defaultValue={Number(q.discount_rate) * 100} /></label>
                <label>Livraison ({q.currency})<input name="shipping_fee" inputMode="decimal" defaultValue={q.shipping_fee} /></label>
                <label>TVA (%)<input name="tax" inputMode="decimal" defaultValue={Number(q.tax_rate) * 100} /></label>
              </div>
              <div className="row">
                <label>Livraison en (jours, min.)<input name="delivery_min_days" type="number" min="0" defaultValue={q.delivery_min_days ?? ''} /></label>
                <label>(jours, max.)<input name="delivery_max_days" type="number" min="0" defaultValue={q.delivery_max_days ?? ''} /></label>
                <label>Validité (jours)<input name="valid_days" type="number" min="1" max="90" defaultValue={days} /></label>
              </div>
              <label>Incoterm / lieu de livraison<input name="incoterm" defaultValue={q.incoterm ?? ''} placeholder="Ex. : livré entrepôt acheteur, Kolwezi" /></label>
              <label>Conditions de paiement et de livraison<textarea name="terms" defaultValue={q.terms ?? ''} /></label>
              <label>Conditions de retour et de remboursement<textarea name="refund_terms" defaultValue={q.refund_terms ?? ''} /></label>
              <div><button className="btn ghost">Enregistrer les conditions</button></div>
            </fieldset>
          </form>
        </section>
        <section className="card">
          <h2>Total</h2>
          <dl className="kv">
            <dt>Sous-total</dt><dd>{money(q.subtotal, q.currency)}</dd>
            <dt>Remise</dt><dd>− {money(q.discount_amount, q.currency)}</dd>
            <dt>Livraison</dt><dd>{money(q.shipping_fee, q.currency)}</dd>
            <dt>TVA</dt><dd>{money(q.tax_amount, q.currency)}</dd>
            <dt><b>Total</b></dt><dd><b>{money(q.total, q.currency)}</b></dd>
            <dt>Valable jusqu’au</dt><dd>{date(q.valid_until)}</dd>
          </dl>
          {editable && (
            <form action={sendQuote} style={{ marginTop: 16 }}>
              <input type="hidden" name="id" value={q.id} /><Back to={here} />
              <button className="btn" disabled={!items.length}>Envoyer le devis à l’acheteur</button>
            </form>
          )}
          {q.status === 'sent' && <p className="muted" style={{ marginTop: 12 }}>Envoyé le {date(q.sent_at)}. En attente de la réponse de l’acheteur.</p>}
        </section>
      </div>
    </>
  );
}
