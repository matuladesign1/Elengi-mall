import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back } from '@/components/ui';
import { date, money, LANGS, UNITS } from '@/lib/format';
import ChatThread from '@/components/ChatThread';
import { createQuote } from '@/app/actions';

export const metadata = { title: 'Conversation' };
const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');

export default async function Thread({ params, searchParams }) {
  const s = await getSession();
  const { id } = await params;
  const here = `/vendeur/messages/${id}`;
  const { data: c } = await s.supabase.from('conversations').select('id, buyer_id, store_id, created_at, stores(name, lang), products(id, title)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const [{ data: buyer }, { data: rfqs }, { data: quotes }, { data: mine }] = await Promise.all([
    s.supabase.from('profiles').select('full_name, country_code, lang, account_type, company_name, created_at').eq('id', c.buyer_id).maybeSingle(),
    s.supabase.from('rfqs').select('id, number, title, quantity, unit, destination, status, created_at, products(title)').eq('conversation_id', id).order('created_at', { ascending: false }),
    s.supabase.from('quotes').select('id, number, status, total, currency').eq('conversation_id', id).order('created_at', { ascending: false }),
    s.supabase.from('profiles').select('lang').eq('id', s.user.id).maybeSingle(),
  ]);
  return (
    <>
      <PageHead title={buyer?.full_name || 'Acheteur'} sub={<a href="/vendeur/messages">← Toutes les conversations</a>} />
      <Flash searchParams={searchParams} />
      <div className="chat-layout">
        <ChatThread conversationId={id} me={s.user.id} buyerId={c.buyer_id} lang={c.stores?.lang ?? mine?.lang ?? 'fr'} />
        <aside className="chat-side">
          <section className="card">
            <h2>Acheteur</h2>
            <dl className="kv">
              <dt>Nom</dt><dd>{buyer?.full_name || '—'}</dd>
              {buyer?.company_name && <><dt>Entreprise</dt><dd>{buyer.company_name}</dd></>}
              <dt>Pays</dt><dd>{flag(buyer?.country_code)} {buyer?.country_code ?? '—'}</dd>
              <dt>Langue</dt><dd>{LANGS[buyer?.lang] ?? buyer?.lang ?? '—'}</dd>
              <dt>Depuis le</dt><dd>{date(c.created_at)}</dd>
            </dl>
            {c.products && <p style={{ marginTop: 12 }}>Produit : <a href={`/vendeur/produits/${c.products.id}`}>{c.products.title}</a></p>}
          </section>
          <section className="card">
            <h2>Commande pour ce client</h2>
            <p className="muted">Préparez la commande (articles, votre prix, livraison, bureaux de retrait) : elle arrive dans cette discussion sous forme de carte avec le bouton « Effectuer le paiement ».</p>
            <a className="btn small" href={`/vendeur/liens?discussion=${id}#nouveau`}>Préparer une commande</a>
          </section>
          <section className="card">
            <h2>Demandes de devis</h2>
            {!rfqs?.length ? <p className="muted">Aucune demande dans cette conversation.</p> : rfqs.map((r) => (
              <div key={r.id} className="side-item">
                <div><b>{r.number}</b> <Status value={r.status} /></div>
                <div className="muted">{r.title || r.products?.title || 'Demande à la boutique'} · {r.quantity}{r.unit ? ` ${UNITS[r.unit] ?? r.unit}` : ''} · {r.destination}</div>
                {r.status === 'open' && (
                  <form action={createQuote}><input type="hidden" name="rfq_id" value={r.id} /><Back to={here} /><button className="btn small">Préparer un devis</button></form>
                )}
              </div>
            ))}
          </section>
          <section className="card">
            <h2>Devis</h2>
            {!quotes?.length ? <p className="muted">Aucun devis envoyé.</p> : quotes.map((q) => (
              <div key={q.id} className="side-item">
                <a href={`/vendeur/devis/${q.id}`}><b>{q.number}</b></a> <Status value={q.status} />
                <div className="muted">{money(q.total, q.currency)}</div>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
