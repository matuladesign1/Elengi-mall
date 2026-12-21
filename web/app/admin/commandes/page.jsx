import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Status, Back, Empty } from '@/components/ui';
import { money, date } from '@/lib/format';
import { ORDER_ACTIONS, ORDER_NEXT, ORDER_STATUS } from '@/lib/console-labels';
import { staffOrderStatus } from '@/app/actions';

export const metadata = { title: 'Commandes' };
const TABS = [['', 'Toutes'], ['pending_payment', 'Attente de paiement'], ['paid', 'Payées'], ['preparing', 'En préparation'], ['shipped', 'Expédiées'], ['delivered', 'Livrées'], ['disputed', 'En litige'], ['cancelled', 'Annulées']];

export default async function Orders({ searchParams }) {
  const s = await staffPage('orders.read');
  const sp = await searchParams;
  const statut = sp?.statut ?? '';
  const here = `/admin/commandes${statut ? `?statut=${statut}` : ''}`;
  let q = s.supabase.from('orders').select('id, number, buyer_id, total, currency, status, created_at, paid_at, stores(name), order_items(description, quantity)').order('created_at', { ascending: false }).limit(150);
  if (statut) q = q.eq('status', statut);
  const { data: orders } = await q;
  const ids = [...new Set((orders ?? []).map((o) => o.buyer_id))];
  const { data: buyers } = ids.length ? await s.supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const name = Object.fromEntries((buyers ?? []).map((b) => [b.id, b.full_name]));
  const manage = s.can('orders.manage');
  return (
    <>
      <PageHead title="Commandes" sub="Une commande naît d’un devis accepté. Elle passe à « payée » uniquement quand un paiement est confirmé." />
      <Flash searchParams={searchParams} />
      <Tabs base="/admin/commandes" current={statut} items={TABS} />
      {!orders?.length ? <Empty>Aucune commande dans cette liste.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>N°</th><th>Acheteur</th><th>Boutique</th><th>Articles</th><th className="num">Total</th><th>Statut</th><th>Créée le</th>{manage && <th>Action</th>}</tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}>
              <td className="nw"><b>{o.number}</b></td>
              <td>{name[o.buyer_id] || <span className="muted">—</span>}</td>
              <td>{o.stores?.name}</td>
              <td className="muted">{(o.order_items ?? []).map((i) => `${i.quantity} × ${i.description}`).join(', ')}</td>
              <td className="num">{money(o.total, o.currency)}</td>
              <td><Status value={o.status} map={ORDER_STATUS} /></td>
              <td className="muted">{date(o.created_at)}</td>
              {manage && (
                <td>{ORDER_NEXT[o.status]?.length ? (
                  <form action={staffOrderStatus} className="inline">
                    <input type="hidden" name="id" value={o.id} /><Back to={here} />
                    <select name="status" defaultValue="" required aria-label={`Action sur la commande ${o.number}`}>
                      <option value="" disabled>Choisir…</option>
                      {ORDER_NEXT[o.status].map((k) => <option key={k} value={k}>{ORDER_ACTIONS[k]}</option>)}
                    </select>
                    <button className="btn small ghost">Appliquer</button>
                  </form>
                ) : <span className="muted">Commande close</span>}</td>
              )}
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
