import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, date } from '@/lib/format';
import { sellerOrderStatus } from '@/app/actions';

export const metadata = { title: 'Commandes' };
const here = '/vendeur/commandes';

export default async function SellerOrders({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data: orders } = await s.supabase.from('orders').select('id, number, total, currency, commission_amount, status, created_at, paid_at, order_items(description, quantity), shipments(carrier, tracking_number)')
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
              <td><b>{o.number}</b></td>
              <td className="muted">{(o.order_items ?? []).map((i) => `${i.quantity} × ${i.description}`).join(', ')}
                {o.shipments?.tracking_number && <div>Suivi : {o.shipments.carrier} {o.shipments.tracking_number}</div>}</td>
              <td className="num">{money(o.total, o.currency)}</td>
              <td className="num">{money(o.total - o.commission_amount, o.currency)}</td>
              <td><Status value={o.status} /></td>
              <td className="muted">{date(o.created_at)}</td>
              <td>
                {o.status === 'paid' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <button className="btn small" name="status" value="preparing">Commencer la préparation</button></form>
                )}
                {o.status === 'preparing' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <input name="carrier" placeholder="Transporteur" size={12} /><input name="tracking" placeholder="N° de suivi" size={12} />
                    <button className="btn small" name="status" value="shipped">Marquer expédiée</button></form>
                )}
                {o.status === 'pending_payment' && (
                  <form action={sellerOrderStatus} className="inline"><input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <button className="btn small danger" name="status" value="cancelled">Annuler</button></form>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
