// Logistique · Courses de la livraison Elengi (migration 0026) : commandes payées à confier, courses en cours, terminées.
// Lire : orders.read. Confier une commande à un livreur : orders.manage.
import { staffPage } from '@/lib/supabase-server';
import { Flash, Tabs } from '@/components/ui';
import { SHIP_STEPS } from '@/lib/format';
import { fmtMoney, DELIVERY_SERVICE } from '@/lib/finance';
import { assignDelivery } from '@/app/actions';

export const metadata = { title: 'Courses de livraison' };
export const dynamic = 'force-dynamic';
const here = '/admin/livraison/courses';
const FILTERS = { to_assign: 'À confier', in_progress: 'En cours', done: 'Terminées', all: 'Toutes' };
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');
const addr = (a) => [a?.commune, a?.city].filter(Boolean).join(', ');

export default async function Courses({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('orders.read');
  const filter = Object.keys(FILTERS).includes(sp.statut) ? sp.statut : 'to_assign';
  const q = typeof sp.q === 'string' && sp.q.trim() ? sp.q.trim() : null;
  const [{ data: rows, error }, { data: d }] = await Promise.all([
    s.supabase.rpc('admin_delivery_orders', { p_filter: filter, p_search: q }),
    s.supabase.rpc('admin_delivery'),
  ]);
  const manage = !!d?.can_manage;
  const partners = (d?.partners ?? []).filter((p) => p.status === 'active');
  const back = `${here}?statut=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  return (
    <>
      <div className="g-head"><div>
        <h1>Courses de livraison</h1>
        <p>Une commande payée avec la livraison Elengi attend d’être confiée à un livreur. Le livreur la marque « prise en charge » chez le vendeur, puis « livrée » avec une photo : c’est cette preuve qui déclenche sa rémunération.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Tabs base={here} current={filter === 'to_assign' ? '' : filter}
        items={Object.entries(FILTERS).map(([k, l]) => [k === 'to_assign' ? '' : k, l, k === 'to_assign' ? (d?.counts?.to_assign ?? 0) : k === 'in_progress' ? (d?.counts?.in_progress ?? 0) : null])} />
      <form className="m-toolbar" style={{ margin: '10px 0' }}><input type="hidden" name="statut" value={filter} />
        <input name="q" defaultValue={q ?? ''} placeholder="Commande, boutique ou livreur" /><button className="m-btn" type="submit">Rechercher</button></form>
      <section className="g-card">
        {!(rows ?? []).length ? <p className="g-note">Rien ici pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Commande</th><th>De → vers</th><th>Service</th><th className="g-num">Prix · coût · marge</th><th>Livreur</th><th>Étape</th></tr></thead>
            <tbody>{rows.map((o) => {
              const cost = o.cost ?? o.delivery_cost;
              return (
                <tr key={o.id}>
                  <td><a href={`/admin/commandes/${o.id}`}>{o.number}</a><br /><span className="g-sub">payée {when(o.paid_at)}</span></td>
                  <td>{o.store_name}{o.store_city ? ` (${o.store_city})` : ''} → {addr(o.shipping_address)}<br /><span className="g-sub">{o.zone}</span></td>
                  <td>{DELIVERY_SERVICE[o.delivery_service]}{o.eta ? <><br /><span className="g-sub">prévue le {new Date(o.eta).toLocaleDateString('fr-FR')}</span></> : null}</td>
                  <td className="g-num g-nowrap">{fmtMoney(o.shipping_fee, o.currency)} · {fmtMoney(cost, o.currency)} · {fmtMoney(o.shipping_fee - cost, o.currency)}</td>
                  <td>{o.partner_name ?? (manage && ['paid', 'preparing'].includes(o.status) ? (
                    partners.length ? (
                      <form action={assignDelivery} className="m-inline"><input type="hidden" name="_back" value={back} /><input type="hidden" name="order_id" value={o.id} />
                        <select name="partner_id" defaultValue="" required><option value="" disabled>Choisir…</option>
                          {partners.filter((p) => (p.services ?? []).includes(o.delivery_service)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                        <button className="m-btn primary" type="submit">Confier</button></form>
                    ) : <a href="/admin/livraison/partenaires">Ajouter un partenaire</a>
                  ) : '—')}</td>
                  <td>{o.shipment_status ? SHIP_STEPS[o.shipment_status] ?? o.shipment_status : 'À confier'}
                    {o.delivered_at ? <><br /><span className="g-sub">livrée {when(o.delivered_at)}{o.released_at ? ' · payée au livreur' : ''}</span></> : null}</td>
                </tr>);
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
