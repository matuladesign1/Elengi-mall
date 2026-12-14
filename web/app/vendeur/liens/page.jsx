// Espace vendeur · Liens de paiement (migration 0028).
// Le vendeur prépare la commande d'un client : articles, SON prix, la livraison qu'il a calculée selon le trajet
// du client, et les bureaux où le client peut venir chercher. Le client ouvre le lien, choisit le retrait ou la
// livraison, puis paie en ligne. La commission d'Elengi Mall s'ajoute au prix des articles ; la livraison revient
// entièrement au vendeur.
import { headers } from 'next/headers';
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { money, day } from '@/lib/format';
import { createPaymentLink, cancelPaymentLink, sendPaymentLink, saveOffice, setOfficeActive } from '@/app/actions';
import CopyLink from '@/components/payments/CopyLink';

export const metadata = { title: 'Liens de paiement' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/liens';
const ROWS = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE = { active: ['Actif', 'good'], paid: ['Payé', 'good'], cancelled: ['Annulé', 'neutral'], expired: ['Expiré', 'bad'] };

export default async function PaymentLinks({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Liens de paiement" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const [{ data: offices }, { data: products }, { data: links }, { data: convs }] = await Promise.all([
    s.supabase.from('store_offices').select('*').eq('store_id', b.id).order('created_at'),
    s.supabase.from('products').select('id, title, currency, price_tiers(min_qty, unit_price, seller_unit_price)')
      .eq('store_id', b.id).eq('status', 'published').order('title').limit(300),
    s.supabase.from('payment_links').select('*, payment_link_items(description, quantity, unit_price, seller_unit_price), orders!payment_links_order_id_fkey(number)')
      .eq('store_id', b.id).order('created_at', { ascending: false }).limit(50),
    s.supabase.from('conversations').select('id, buyer_id, last_message_at').eq('store_id', b.id)
      .order('last_message_at', { ascending: false }).limit(100),
  ]);
  const buyerIds = [...new Set((convs ?? []).map((c) => c.buyer_id))];
  const { data: people } = buyerIds.length ? await s.supabase.from('profiles').select('id, full_name').in('id', buyerIds) : { data: [] };
  const nameOf = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || 'Client']));
  const chats = (convs ?? []).map((c) => ({ id: c.id, label: `${nameOf[c.buyer_id] ?? 'Client'} · ${day(c.last_message_at)}` }));
  const chatName = Object.fromEntries(chats.map((c) => [c.id, c.label.split(' · ')[0]]));
  const preset = UUID.test(String(sp.discussion ?? '')) && chats.some((c) => c.id === sp.discussion) ? sp.discussion : ''; 
  const active = (offices ?? []).filter((o) => o.is_active);
  const verified = b.status === 'verified';
  const fresh = /^[0-9a-f]{32}$/.test(String(sp.lien ?? '')) ? sp.lien : null;

  return (
    <>
      <PageHead title="Liens de paiement" sub="Préparez la commande d’un client et envoyez-lui le lien. Il choisit de venir chercher à un de vos bureaux ou d’être livré au prix que vous avez calculé, puis il paie en ligne. Vous recevez votre prix et toute la livraison ; la commission d’Elengi Mall s’ajoute au prix des articles." />
      <Flash searchParams={searchParams} />
      {fresh ? <section className="card"><h2>Lien à envoyer</h2><CopyLink url={`${origin}/lien/${fresh}`} /></section> : null}

      <section className="card" id="nouveau">
        <h2>Nouveau lien</h2>
        {!verified ? <p className="muted">Votre boutique doit être vérifiée pour créer un lien de paiement.</p> : (
          <form action={createPaymentLink} className="stack">
            <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
            <label>Envoyer dans la discussion du client (facultatif)
              <select name="conversation_id" defaultValue={preset}>
                <option value="">— Ne pas envoyer : je copie le lien moi-même —</option>
                {chats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <p className="muted">Pour un produit du catalogue, laissez le prix vide pour reprendre votre prix du palier. Pour un article hors catalogue, décrivez-le et indiquez votre prix.</p>
            {Array.from({ length: ROWS }, (_, i) => (
              <div className="row" key={i}>
                <label style={{ flex: '2 1 220px' }}>Produit
                  <select name="product_id" defaultValue="">
                    <option value="">— Article hors catalogue —</option>
                    {(products ?? []).map((p) => {
                      const t = [...(p.price_tiers ?? [])].sort((a, c) => a.min_qty - c.min_qty)[0];
                      return <option key={p.id} value={p.id}>{p.title}{t ? ` · vous recevez ${money(t.seller_unit_price ?? t.unit_price, p.currency)}` : ''}</option>;
                    })}
                  </select>
                </label>
                <label style={{ flex: '2 1 200px' }}>Description (facultatif)<input name="description" maxLength={300} /></label>
                <label>Quantité<input name="quantity" type="number" min="1" defaultValue={i === 0 ? 1 : ''} /></label>
                <label>Votre prix unitaire<input name="price" inputMode="decimal" placeholder="prix du palier" /></label>
              </div>
            ))}
            <div className="row">
              <label className="check"><input type="checkbox" name="pickup" value="1" defaultChecked={active.length > 0} disabled={!active.length} /> Retrait à un bureau</label>
              <label className="check"><input type="checkbox" name="deliver" value="1" defaultChecked={!active.length} /> Livraison par mon livreur</label>
              <label>Prix de la livraison pour ce client<input name="delivery_fee" inputMode="decimal" placeholder="Ex. : 5" /></label>
            </div>
            <div className="row">
              <label>Expédition sous (jours après paiement)<input name="ship_days" type="number" min="0" max="120" defaultValue="3" /></label>
              <label style={{ flex: '2 1 240px' }}>Mode de livraison (facultatif)<input name="shipping_method" maxLength={60} placeholder="Ex. : moto du vendeur" /></label>
            </div>
            {active.length ? (
              <fieldset className="row"><legend>Bureaux proposés (aucun coché : tous)</legend>
                {active.map((o) => <label key={o.id} className="check"><input type="checkbox" name="office_id" value={o.id} /> {o.name} · {o.commune ?? o.city}</label>)}
              </fieldset>
            ) : <p className="muted">Ajoutez un bureau plus bas pour proposer le retrait.</p>}
            <div className="row">
              <label style={{ flex: '3 1 300px' }}>Message au client (facultatif)<input name="note" maxLength={500} placeholder="Ex. : livraison à Limete, délai 24 h" /></label>
              <label>Valable
                <select name="days" defaultValue="7">{[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} jour{d > 1 ? 's' : ''}</option>)}</select>
              </label>
            </div>
            <p className="muted">Le mobile money n’accepte que des montants entiers : le total client est arrondi au dollar le plus proche, sans jamais toucher à votre prix. Pour la livraison, préférez un montant rond.</p>
            <button className="btn">Créer la commande</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>Mes liens</h2>
        {!(links ?? []).length ? <Empty>Aucun lien pour l’instant.</Empty> : (
          <table><thead><tr><th>Créé le</th><th>Articles</th><th className="num">Vous recevez</th><th className="num">Client paie</th><th>Livraison</th><th>État</th><th></th></tr></thead>
            <tbody>{links.map((l) => {
              const st = l.status === 'active' && Date.parse(l.expires_at) <= Date.now() ? 'expired' : l.status;
              const [label, tone] = STATE[st] ?? [st, 'neutral'];
              return (
                <tr key={l.id}>
                  <td>{day(l.created_at)}<div className="muted">jusqu’au {day(l.expires_at)}</div></td>
                  <td>{(l.payment_link_items ?? []).map((i) => `${i.quantity} × ${i.description}`).join(', ')}</td>
                  <td className="num">{money(l.seller_subtotal, l.currency)}</td>
                  <td className="num">{money(l.subtotal, l.currency)}</td>
                  <td>{[l.pickup ? 'retrait' : null, l.delivery_fee != null ? `livraison ${money(l.delivery_fee, l.currency)}` : null].filter(Boolean).join(' ou ')}</td>
                  <td><span className={`pill ${tone}`}>{label}</span>{l.orders?.number ? <div className="muted">{l.orders.number}</div> : null}
                    {l.conversation_id ? <div className="muted">Envoyé à <a href={`/vendeur/messages/${l.conversation_id}`}>{chatName[l.conversation_id] ?? 'la discussion'}</a></div> : null}</td>
                  <td>
                    {st === 'active' ? <>
                      <CopyLink url={`${origin}/lien/${l.token}`} />
                      {!l.buyer_id && chats.length ? (
                        <form action={sendPaymentLink} className="row" style={{ gap: 6 }}>
                          <input type="hidden" name="id" value={l.id} /><Back to={here} />
                          <select name="conversation_id" required defaultValue=""><option value="" disabled>Discussion…</option>{chats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
                          <button className="linkish">Envoyer</button>
                        </form>
                      ) : null}
                      <form action={cancelPaymentLink}><input type="hidden" name="id" value={l.id} /><Back to={here} /><button className="linkish">Annuler</button></form>
                    </> : null}
                  </td>
                </tr>
              );
            })}</tbody></table>
        )}
      </section>

      <section className="card">
        <h2>Mes bureaux de retrait</h2>
        {(offices ?? []).length ? (
          <table><thead><tr><th>Bureau</th><th>Adresse</th><th>Horaires</th><th></th></tr></thead>
            <tbody>{offices.map((o) => (
              <tr key={o.id}>
                <td>{o.name}{o.phone ? <div className="muted">{o.phone}</div> : null}</td>
                <td>{[o.street, o.commune, o.city].filter(Boolean).join(', ')}{o.details ? <div className="muted">{o.details}</div> : null}</td>
                <td>{o.hours ?? '—'}</td>
                <td><form action={setOfficeActive}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="active" value={o.is_active ? '0' : '1'} /><Back to={here} />
                  <button className="linkish">{o.is_active ? 'Fermer' : 'Rouvrir'}</button></form></td>
              </tr>
            ))}</tbody></table>
        ) : <Empty>Aucun bureau : ajoutez l’adresse où vos clients peuvent venir chercher leur commande.</Empty>}
        <form action={saveOffice} className="stack" style={{ marginTop: 12 }}>
          <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
          <div className="row">
            <label>Nom<input name="name" required maxLength={80} placeholder="Bureau Gombe" /></label>
            <label>Ville<input name="city" required maxLength={80} defaultValue={b.city ?? ''} /></label>
            <label>Commune<input name="commune" maxLength={80} /></label>
          </div>
          <div className="row">
            <label style={{ flex: '2 1 260px' }}>Adresse<input name="street" required maxLength={200} placeholder="Av. du Commerce 12" /></label>
            <label>Repère<input name="details" maxLength={300} placeholder="En face de la pharmacie" /></label>
          </div>
          <div className="row">
            <label>Téléphone<input name="phone" maxLength={40} inputMode="tel" /></label>
            <label>Horaires<input name="hours" maxLength={120} placeholder="Lun–Sam 9 h–17 h" /></label>
          </div>
          <button className="btn ghost">Ajouter le bureau</button>
        </form>
      </section>
    </>
  );
}
