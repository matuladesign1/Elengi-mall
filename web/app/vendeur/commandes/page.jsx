import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, date, SHIP_STEPS } from '@/lib/format';
import { ORDER_STATUS } from '@/lib/console-labels';
import { sellerOrderStatus, addShipmentEvent } from '@/app/actions';

// Étapes que le vendeur peut ajouter ; la livraison est confirmée par l'acheteur dans l'application (elle libère le paiement)
const SELLER_STEPS = ['ready', 'picked_up', 'in_transit', 'out_for_delivery', 'delayed', 'returned', 'lost'];

function Tracking({ o }) {
  const events = [...(o.shipments?.shipment_events ?? [])].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return (
    <details className="tracking">
      <summary>Suivi du colis{events.length ? ` (${events.length})` : ''}</summary>
      {events.length > 0 && (
        <ol className="timeline">
          {events.slice(0, 8).map((e) => (
            <li key={e.id}><b>{SHIP_STEPS[e.status] ?? e.status}</b>{e.location ? ` · ${e.location}` : ''}<div className="muted">{e.note ? `${e.note} · ` : ''}{date(e.created_at)}</div></li>
          ))}
        </ol>
      )}
      {o.delivery_mode === 'elengi' && <p className="muted" style={{ marginTop: 6 }}>Livraison Elengi : les étapes sont ajoutées par le livreur.</p>}
      {o.delivery_mode !== 'elengi' && ['preparing', 'shipped'].includes(o.status) && (
        <form action={addShipmentEvent} className="stack" style={{ gap: 6, marginTop: 8 }}>
          <input type="hidden" name="order_id" value={o.id} /><Back to={here} />
          <select name="status" defaultValue={o.status === 'preparing' ? 'ready' : 'in_transit'} aria-label="Étape">
            {SELLER_STEPS.map((k) => <option key={k} value={k}>{SHIP_STEPS[k]}</option>)}
          </select>
          <input name="location" placeholder="Lieu (ex. : Matadi, port)" maxLength={120} aria-label="Lieu" />
          <input name="note" placeholder="Précision pour l’acheteur" maxLength={300} aria-label="Précision" />
          <button className="btn small ghost">Ajouter l’étape</button>
        </form>
      )}
    </details>
  );
}

export const metadata = { title: 'Commandes' };
const here = '/vendeur/commandes';

export default async function SellerOrders({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data: orders } = await s.supabase.from('orders').select('id, number, total, currency, commission_amount, shipping_fee, delivery_mode, delivery_service, status, created_at, paid_at, order_items(description, quantity), shipments(carrier, tracking_number, status, shipment_events(id, status, note, location, created_at))')
    .eq('store_id', b.id).order('created_at', { ascending: false }).limit(100);
  return (
    <>
      <PageHead title="Commandes" sub="Préparez une commande seulement quand elle est « payée » : l’argent est alors bloqué en séquestre et vous est reversé après la livraison." />
      <Flash searchParams={searchParams} />
      {!orders?.length ? <Empty>Aucune commande pour l’instant.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>N°</th><th>Articles</th><th className="num">Total</th><th className="num">Vous recevez</th><th>Statut</th><th>Créée le</th><th>Action</th></tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}>
              <td className="nw"><b>{o.number}</b></td>
              <td className="muted">{(o.order_items ?? []).map((i) => `${i.quantity} × ${i.description}`).join(', ')}
                {o.shipments?.tracking_number && <div>Suivi : {o.shipments.carrier} {o.shipments.tracking_number}</div>}</td>
              <td className="num">{money(o.total, o.currency)}</td>
              <td className="num">{money(o.total - o.commission_amount - (o.delivery_mode === 'elengi' ? Number(o.shipping_fee) : 0), o.currency)}
                {o.delivery_mode === 'elengi' && <div className="muted">hors livraison Elengi ({money(o.shipping_fee, o.currency)})</div>}</td>
              <td><Status value={o.status} map={ORDER_STATUS} /></td>
              <td className="muted">{date(o.created_at)}</td>
              <td>
                {o.status === 'paid' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <button className="btn small" name="status" value="preparing">Commencer la préparation</button></form>
                )}
                {o.status === 'preparing' && o.delivery_mode === 'elengi' && <div className="muted">Livraison Elengi : préparez le colis, un livreur viendra le récupérer.</div>}
                {o.status === 'preparing' && o.delivery_mode !== 'elengi' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <input name="carrier" placeholder="Transporteur" size={12} /><input name="tracking" placeholder="N° de suivi" size={12} />
                    <button className="btn small" name="status" value="shipped">Marquer expédiée</button></form>
                )}
                {o.status === 'pending_payment' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <button className="btn small danger" name="status" value="cancelled">Annuler</button></form>
                )}
                {['preparing', 'shipped', 'delivered', 'completed'].includes(o.status) && <Tracking o={o} />}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
