import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { date } from '@/lib/format';
import { resolveDispute } from '@/app/actions';

export const metadata = { title: 'Litiges' };
const REASONS = { not_received: 'Non reçu', not_as_described: 'Non conforme', damaged: 'Endommagé', late: 'Retard', other: 'Autre' };

export default async function Disputes({ searchParams }) {
  const s = await staffPage('disputes.manage');
  const { data: rows } = await s.supabase.from('disputes').select('*, orders(number, total, currency, stores(name))').order('created_at', { ascending: false }).limit(100);
  return (
    <>
      <PageHead title="Litiges" sub="Tant qu’un litige est ouvert, le reversement au vendeur reste bloqué." />
      <Flash searchParams={searchParams} />
      {!rows?.length ? <Empty>Aucun litige.</Empty> : rows.map((d) => (
        <section key={d.id} className="card">
          <div className="head" style={{ marginBottom: 10 }}>
            <div><h2 style={{ margin: 0 }}>{d.orders?.number} · {REASONS[d.reason] ?? d.reason}</h2>
              <p className="sub">{d.orders?.stores?.name} · ouvert le {date(d.created_at)}</p></div>
            <Status value={d.status} />
          </div>
          {d.description && <p>{d.description}</p>}
          {d.resolution && <p className="note">Décision : {d.resolution}</p>}
          <form action={resolveDispute} className="row">
            <input type="hidden" name="id" value={d.id} /><Back to="/admin/litiges" />
            <label>Statut
              <select name="status" defaultValue={d.status}>
                <option value="under_review">En examen</option>
                <option value="resolved_buyer">Résolu en faveur de l’acheteur</option>
                <option value="resolved_seller">Résolu en faveur du vendeur</option>
                <option value="closed">Clôturé</option>
              </select>
            </label>
            <label style={{ flex: '3 1 320px' }}>Décision<input name="resolution" defaultValue={d.resolution ?? ''} placeholder="Ex. : remboursement intégral après retour du produit" /></label>
            <button className="btn">Enregistrer</button>
          </form>
        </section>
      ))}
    </>
  );
}
