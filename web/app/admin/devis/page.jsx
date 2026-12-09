import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Empty } from '@/components/ui';
import { money, date } from '@/lib/format';

export const metadata = { title: 'Demandes et devis' };

export default async function Quotes({ searchParams }) {
  const s = await staffPage('quotes.read');
  const [{ data: rfqs }, { data: quotes }] = await Promise.all([
    s.supabase.from('rfqs').select('id, number, quantity, destination, note, status, created_at, stores(name), products(title)').order('created_at', { ascending: false }).limit(100),
    s.supabase.from('quotes').select('id, number, total, currency, status, sent_at, valid_until, created_at, stores(name)').order('created_at', { ascending: false }).limit(100),
  ]);
  return (
    <>
      <PageHead title="Demandes et devis" sub="Suivi des demandes des acheteurs et des devis envoyés par les vendeurs." />
      <Flash searchParams={searchParams} />
      <h2>Demandes de devis</h2>
      {!rfqs?.length ? <Empty>Aucune demande pour l’instant.</Empty> : (
        <div className="table-wrap" style={{ marginBottom: 24 }}><table>
          <thead><tr><th>N°</th><th>Boutique</th><th>Produit</th><th className="num">Quantité</th><th>Livraison</th><th>Statut</th><th>Reçue le</th></tr></thead>
          <tbody>{rfqs.map((r) => (
            <tr key={r.id}><td><b>{r.number}</b></td><td>{r.stores?.name}</td><td>{r.products?.title || '—'}{r.note && <div className="muted">{r.note.slice(0, 120)}</div>}</td>
              <td className="num">{r.quantity}</td><td>{r.destination}</td><td><Status value={r.status} /></td><td className="muted">{date(r.created_at)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      <h2>Devis</h2>
      {!quotes?.length ? <Empty>Aucun devis pour l’instant.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>N°</th><th>Boutique</th><th className="num">Total</th><th>Statut</th><th>Envoyé le</th><th>Valable jusqu’au</th></tr></thead>
          <tbody>{quotes.map((q) => (
            <tr key={q.id}><td><b>{q.number}</b></td><td>{q.stores?.name}</td><td className="num">{money(q.total, q.currency)}</td>
              <td><Status value={q.status} /></td><td className="muted">{date(q.sent_at)}</td><td className="muted">{date(q.valid_until)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
