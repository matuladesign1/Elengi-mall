import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Empty } from '@/components/ui';
import { date } from '@/lib/format';
import LiveRefresh from '@/components/LiveRefresh';

export const metadata = { title: 'Messages' };
const KIND = { voice: 'Message vocal', image: 'Photo', document: 'Document', call: 'Appel', product: 'Produit partagé', quote: 'Devis', rfq: 'Demande de devis', payment_link: 'Commande' };
const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');

export default async function Inbox({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Messages" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const { data: convs } = await s.supabase.from('conversations')
    .select('id, buyer_id, last_message_at, last_message_preview, last_message_kind, store_unread, products(title)')
    .eq('store_id', b.id).order('last_message_at', { ascending: false }).limit(200);
  const ids = [...new Set((convs ?? []).map((c) => c.buyer_id))];
  const { data: people } = ids.length ? await s.supabase.from('profiles').select('id, full_name, country_code').in('id', ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
  const unread = (convs ?? []).filter((c) => c.store_unread > 0).length;
  return (
    <>
      <PageHead title="Messages" sub={unread ? `${unread} conversation(s) avec des messages non lus.` : 'Vos conversations avec les acheteurs, mises à jour en temps réel.'} />
      <Flash searchParams={searchParams} />
      <LiveRefresh table="conversations" filter={`store_id=eq.${b.id}`} />
      {!convs?.length ? <Empty>Aucune conversation pour l’instant : les acheteurs vous écrivent depuis vos fiches produits et votre boutique.</Empty> : (
        <ul className="inbox">
          {convs.map((c) => (
            <li key={c.id}>
              <a href={`/vendeur/messages/${c.id}`} className={c.store_unread ? 'unread' : undefined}>
                <span className="who">{who[c.buyer_id]?.full_name || 'Acheteur'} {flag(who[c.buyer_id]?.country_code)}</span>
                <span className="what">{c.products?.title ? <b>{c.products.title} · </b> : null}{c.last_message_preview || KIND[c.last_message_kind] || '—'}</span>
                <span className="when">{date(c.last_message_at)}</span>
                {c.store_unread > 0 ? <span className="badge">{c.store_unread}</span> : <span />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
