import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { money, date, UNITS } from '@/lib/format';
import { createQuote } from '@/app/actions';

export const metadata = { title: 'Demandes et devis' };

export default async function Requests({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: rfqs }, { data: quotes }] = await Promise.all([
    s.supabase.from('rfqs').select('id, number, title, quantity, unit, destination, note, status, batch_id, created_at, products(title)').eq('store_id', b.id).order('created_at', { ascending: false }).limit(100),
    s.supabase.from('quotes').select('id, number, rfq_id, total, currency, status, created_at, valid_until').eq('store_id', b.id).order('created_at', { ascending: false }).limit(100),
  ]);
  const quoted = new Set((quotes ?? []).map((q) => q.rfq_id));
  return (
    <>
      <PageHead title="Demandes et devis" sub="Répondez aux demandes par un devis chiffré : l’acheteur l’accepte dans l’application et la commande se crée automatiquement." />
      <Flash searchParams={searchParams} />
      <h2>Demandes reçues</h2>
      {!rfqs?.length ? <Empty>Aucune demande pour l’instant.</Empty> : (
        <div className="table-wrap" style={{ marginBottom: 24 }}><table>
          <thead><tr><th>N°</th><th>Produit demandé</th><th className="num">Quantité</th><th>Livraison à</th><th>Message</th><th>Statut</th><th>Reçue le</th><th></th></tr></thead>
          <tbody>{rfqs.map((r) => (
            <tr key={r.id}>
              <td><b>{r.number}</b></td>
              <td>{r.title || r.products?.title || '—'}{r.batch_id && <div className="muted">Demande envoyée à plusieurs fournisseurs vérifiés</div>}</td>
              <td className="num">{r.quantity}{r.unit ? ` ${UNITS[r.unit] ?? r.unit}` : ''}</td><td>{r.destination}</td>
              <td className="muted" style={{ maxWidth: 260 }}>{r.note || '—'}</td><td><Status value={r.status} /></td><td className="muted">{date(r.created_at)}</td>
              <td>{r.status === 'open' && !quoted.has(r.id) ? (
                <form action={createQuote}><input type="hidden" name="rfq_id" value={r.id} /><Back to="/vendeur/demandes" /><button className="btn small">Préparer un devis</button></form>
              ) : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <h2>Mes devis</h2>
      {!quotes?.length ? <Empty>Aucun devis.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>N°</th><th className="num">Total</th><th>Statut</th><th>Créé le</th><th>Valable jusqu’au</th></tr></thead>
          <tbody>{quotes.map((q) => (
            <tr key={q.id}><td><a href={`/vendeur/devis/${q.id}`}><b>{q.number}</b></a></td><td className="num">{money(q.total, q.currency)}</td>
              <td><Status value={q.status} /></td><td className="muted">{date(q.created_at)}</td><td className="muted">{date(q.valid_until)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
