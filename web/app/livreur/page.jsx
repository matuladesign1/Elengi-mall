// Espace livreur · Mes courses : prendre le colis chez le vendeur, le livrer avec une photo, signaler un retard ou un retour.
import { getSession } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import StepForm from '@/components/delivery/StepForm';
import { SHIP_STEPS } from '@/lib/format';
import { fmtMoney, DELIVERY_SERVICE } from '@/lib/finance';
import { deliveryStep } from '@/app/actions';

export const metadata = { title: 'Mes courses' };
export const dynamic = 'force-dynamic';
const here = '/livreur';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');
const place = (a) => [a?.street, a?.details, a?.commune, a?.city].filter(Boolean).join(', ');

// Étapes proposées selon l'étape actuelle (la base vérifie de toute façon chaque passage)
const NEXT = {
  pending: [['picked_up', 'J’ai pris le colis', 'optional', 'primary']],
  ready: [['picked_up', 'J’ai pris le colis', 'optional', 'primary']],
  picked_up: [['out_for_delivery', 'En route vers le client', 'none', ''], ['delivered', 'Colis remis', 'required', 'primary'], ['delayed', 'Signaler un retard', 'none', ''], ['returned', 'Retour au vendeur', 'none', '']],
  in_transit: [['out_for_delivery', 'En route vers le client', 'none', ''], ['delivered', 'Colis remis', 'required', 'primary'], ['delayed', 'Signaler un retard', 'none', ''], ['returned', 'Retour au vendeur', 'none', '']],
  out_for_delivery: [['delivered', 'Colis remis', 'required', 'primary'], ['delayed', 'Signaler un retard', 'none', ''], ['returned', 'Retour au vendeur', 'none', '']],
  delayed: [['out_for_delivery', 'Reprendre la course', 'none', ''], ['delivered', 'Colis remis', 'required', 'primary'], ['returned', 'Retour au vendeur', 'none', '']],
};

export default async function MyCourses({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const { data: d, error } = await s.supabase.rpc('delivery_me');
  const all = d?.shipments ?? [];
  const active = all.filter((x) => x.active);
  const done = all.filter((x) => !x.active);
  const suspended = d?.partner?.status !== 'active';
  return (
    <>
      <div className="g-head"><div>
        <h1>Mes courses</h1>
        <p>Prenez le colis chez le vendeur, puis remettez-le au client avec une photo : c’est la photo qui prouve la livraison et déclenche votre paiement. Votre part apparaît dans « Mon portefeuille ».</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {suspended ? <p className="w-warn">Votre compte de livreur est suspendu : contactez l’équipe logistique d’Elengi Mall.</p> : null}
      <Stats items={[
        { label: 'Courses en cours', value: String(active.length) },
        { label: 'Livrées (60 derniers jours)', value: String(done.filter((x) => x.status === 'delivered').length) },
        ...(d?.wallet ?? []).map((w) => ({ label: `À recevoir ${w.currency}`, value: fmtMoney(Number(w.pending) + Number(w.available), w.currency), sub: `${fmtMoney(w.available, w.currency)} disponible` })),
      ]} />
      <section className="g-card">
        <div className="g-card-head"><div><h2>En cours</h2></div></div>
        {!active.length ? <p className="g-note">Aucune course en cours. L’équipe logistique vous en confiera ; vous recevrez une notification.</p> : null}
        {active.map((x) => (
          <div key={x.id} className="g-card" style={{ marginBottom: 10 }}>
            <div className="g-card-head"><div>
              <h3>Commande {x.number} · {SHIP_STEPS[x.status] ?? x.status}</h3>
              <span className="g-sub">{DELIVERY_SERVICE[x.delivery_service]} · {x.items} article{x.items > 1 ? 's' : ''}{x.eta ? ` · à livrer avant le ${new Date(x.eta).toLocaleDateString('fr-FR')}` : ''} · votre part {fmtMoney(x.cost, x.currency)}</span>
            </div></div>
            <ul className="g-list">
              <li><strong>Prendre chez :</strong> {x.pickup_address?.store}{x.pickup_address?.city ? `, ${x.pickup_address.city}` : ''}{x.pickup_address?.contact ? ` (contact : ${x.pickup_address.contact})` : ''}</li>
              <li><strong>Livrer à :</strong> {x.delivery_address?.full_name} · {x.delivery_address?.phone ? <a href={`tel:${x.delivery_address.phone}`}>{x.delivery_address.phone}</a> : null} · {place(x.delivery_address)}</li>
              {(x.events ?? []).slice(0, 3).map((e, i) => <li key={i} className="g-sub">{when(e.at)} · {SHIP_STEPS[e.status] ?? e.status}{e.location ? ` · ${e.location}` : ''}{e.note ? ` · ${e.note}` : ''}</li>)}
            </ul>
            {!suspended ? (
              <div className="g-grid">
                {(NEXT[x.status] ?? []).map(([st, label, photo, tone]) => (
                  <details key={st} className="g-c4"><summary className={`m-btn ${tone}`}>{label}</summary>
                    <StepForm action={deliveryStep} back={here} shipmentId={x.id} orderId={x.order_id} status={st} label={label} photo={photo} tone={tone} />
                  </details>))}
              </div>) : null}
          </div>
        ))}
      </section>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Terminées</h2></div></div>
        {!done.length ? <p className="g-note">Aucune course terminée ces 60 derniers jours.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Commande</th><th>Étape</th><th>Le</th><th className="g-num">Votre part</th><th>Paiement</th></tr></thead>
            <tbody>{done.map((x) => (
              <tr key={x.id}><td>{x.number}</td><td>{SHIP_STEPS[x.status] ?? x.status}</td><td>{when(x.delivered_at ?? x.updated_at)}</td>
                <td className="g-num">{x.status === 'delivered' ? fmtMoney(x.cost, x.currency) : '—'}</td>
                <td>{x.status !== 'delivered' ? '—' : x.released_at ? 'Disponible' : `En attente (${d?.release_days ?? 2} j après la remise)`}</td></tr>))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
