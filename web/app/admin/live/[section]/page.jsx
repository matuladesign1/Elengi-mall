// Console · Elengi Live : lives (en cours, programmés, historique), vendeurs en direct, cadeaux virtuels, Elengi Coins,
// transactions, commissions, retraits, signalements, modération et paramètres. Toutes les décisions passent par la base.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import {
  adminLiveAction, adminLiveReport, adminLiveWithdrawal, adminConfirmCoins, adminRefundCoins, adminGrantCoins, adminSavePack, adminSaveGift,
  adminLiveSettings, adminBadgeSettings,
} from '@/app/live-actions';

export const dynamic = 'force-dynamic';
const SECTIONS = {
  'en-cours': 'Lives en cours', programmes: 'Lives programmés', historique: 'Historique des lives', vendeurs: 'Vendeurs en direct',
  cadeaux: 'Cadeaux virtuels', coins: 'Elengi Coins', transactions: 'Transactions', commissions: 'Commissions', retraits: 'Retraits',
  signalements: 'Signalements', moderation: 'Modération', parametres: 'Paramètres Live',
};
export async function generateMetadata({ params }) { const { section } = await params; return { title: `Elengi Live · ${SECTIONS[section] ?? ''}` }; }

const usd = (v) => `${(Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $US`;
const nb = (v) => (Number(v) || 0).toLocaleString('fr-FR');
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');
const STATUS = { draft: 'Préparation', scheduled: 'Programmé', live: 'En direct', paused: 'En pause', ended: 'Terminé', cancelled: 'Annulé', banned: 'Arrêté' };
const REASONS = { inappropriate: 'Contenu inapproprié', fraud: 'Arnaque', counterfeit: 'Contrefaçon', violence: 'Violence', harassment: 'Harcèlement', spam: 'Spam', other: 'Autre' };
const ORD = { open: 'À payer', paid: 'Payée', cancelled: 'Annulée', refunded: 'Remboursée' };
const WST = { requested: 'Demandé', approved: 'Validé', paid: 'Versé', rejected: 'Refusé', cancelled: 'Annulé' };
const OPS = { mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney' };
const Back = ({ to }) => <input type="hidden" name="_back" value={to} />;

function Moderate({ l, here }) {
  return (
    <details><summary>Agir</summary>
      <form action={adminLiveAction} className="lv-inline">
        <Back to={here} /><input type="hidden" name="stream_id" value={l.id} />
        <input name="reason" placeholder="Motif (obligatoire)" required />
        <select name="action"><option value="end">Arrêter ce live</option><option value="ban">Arrêter et suspendre la boutique</option></select>
        <select name="days"><option value="">Suspension sans fin</option><option value="1">1 jour</option><option value="7">7 jours</option><option value="30">30 jours</option></select>
        <button className="m-btn" type="submit">Valider</button>
      </form>
    </details>
  );
}

function LivesTable({ rows, here, canAct }) {
  if (!rows.length) return <p className="g-note">Aucun live.</p>;
  return (
    <div className="m-tablewrap"><table className="m-table">
      <thead><tr><th>Live</th><th>Boutique</th><th>Statut</th><th>Début</th><th className="g-num">Spect.</th><th className="g-num">Uniques</th><th className="g-num">Cadeaux</th><th className="g-num">Net vendeur</th><th className="g-num">Commandes</th><th>Signal.</th>{canAct ? <th /> : null}</tr></thead>
      <tbody>{rows.map((l) => (
        <tr key={l.id}><td><Link href={`/live/${l.id}`} target="_blank">{l.title}</Link>{l.sponsored ? ' · sponsorisé' : ''}</td><td>{l.store?.name}</td><td>{STATUS[l.status]}{l.end_reason?.startsWith('moderation') ? ' (modération)' : ''}</td>
          <td>{when(l.started_at ?? l.scheduled_at)}</td><td className="g-num">{nb(l.viewers_now)}</td><td className="g-num">{nb(l.unique_viewers)}</td><td className="g-num">{nb(l.gifts_coins)} E</td>
          <td className="g-num">{usd(l.gifts_net_usd)}</td><td className="g-num">{nb(l.orders)}</td><td>{l.reports || ''}</td>
          {canAct ? <td>{['live', 'paused', 'scheduled'].includes(l.status) ? <Moderate l={l} here={here} /> : null}</td> : null}</tr>
      ))}</tbody>
    </table></div>
  );
}

export default async function LiveSection({ params, searchParams }) {
  const { section } = await params;
  if (!SECTIONS[section]) notFound();
  const sp = (await searchParams) ?? {};
  const s = await staffPage(['live.manage', 'payments.read']);
  const manage = s.can('live.manage');
  const finance = s.can('payments.manage');
  const here = `/admin/live/${section}`;
  const q = typeof sp.q === 'string' && sp.q.trim() ? sp.q.trim() : null;
  let body = null;

  if (['en-cours', 'programmes', 'historique', 'vendeurs'].includes(section)) {
    const status = section === 'programmes' ? 'scheduled' : section === 'historique' ? 'ended' : 'live';
    const { data, error } = await s.supabase.rpc('admin_live_list', { p_status: status, p_search: q, p_limit: 200, p_offset: 0 });
    const rows = data ?? [];
    body = (
      <>
        {error ? <p className="w-warn">{error.message}</p> : null}
        <form className="m-toolbar"><input name="q" defaultValue={q ?? ''} placeholder="Titre ou boutique" /><button className="m-btn" type="submit">Rechercher</button></form>
        {section === 'vendeurs' ? (
          rows.length ? <ul className="lv-sellers">{rows.map((l) => (
            <li key={l.id}><b>{l.store?.name}</b>{l.store?.verified ? ' ✓' : ''} · {l.title} · 👁 {nb(l.viewers_now)} · depuis {when(l.started_at)} · {l.product_count} produit(s) · <Link href={`/live/${l.id}`} target="_blank">Regarder</Link>{manage ? <Moderate l={l} here={here} /> : null}</li>
          ))}</ul> : <p className="g-note">Aucun vendeur en direct.</p>
        ) : <LivesTable rows={rows} here={here} canAct={manage} />}
      </>
    );
  }

  if (section === 'signalements' || section === 'moderation') {
    const { data: reps, error } = await s.supabase.rpc('admin_live_reports', { p_status: section === 'signalements' ? (sp.statut ?? 'open') : 'all' });
    const { data: bans } = section === 'moderation' ? await s.supabase.from('live_store_bans').select('store_id, until, reason, created_at, stores(name)').order('created_at', { ascending: false }) : { data: null };
    const { data: blocks } = section === 'moderation' ? await s.supabase.from('live_blocks').select('store_id, user_id, reason, created_at, stores(name)').order('created_at', { ascending: false }).limit(100) : { data: null };
    body = (
      <>
        {error ? <p className="w-warn">{error.message}</p> : null}
        {section === 'signalements' ? (
          <nav className="tabs">{[['open', 'Ouverts'], ['actioned', 'Traités'], ['dismissed', 'Classés'], ['all', 'Tous']].map(([k, l]) => <a key={k} href={`${here}?statut=${k}`} aria-current={(sp.statut ?? 'open') === k ? 'page' : undefined}>{l}</a>)}</nav>
        ) : null}
        {(reps ?? []).length ? (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Date</th><th>Live</th><th>Motif</th><th>Détail</th><th>Signalé par</th><th>Statut</th>{manage ? <th>Décision</th> : null}</tr></thead>
            <tbody>{reps.map((r) => (
              <tr key={r.id}><td>{when(r.created_at)}</td><td><Link href={`/live/${r.stream.id}`} target="_blank">{r.stream.title}</Link><br /><small>{r.stream.store} · {STATUS[r.stream.status]}</small></td>
                <td>{REASONS[r.reason]}</td><td>{r.details}{r.message ? <><br /><small>Commentaire de {r.message.author} : « {r.message.body} »{r.message.hidden ? ' (masqué)' : ''}</small></> : null}</td>
                <td>{r.reporter ?? '—'}</td><td>{r.status === 'open' ? 'Ouvert' : `${r.status === 'dismissed' ? 'Classé' : 'Traité'} · ${r.action ?? ''}`}</td>
                {manage ? <td>{r.status === 'open' ? (
                  <form action={adminLiveReport} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={r.id} />
                    <select name="action"><option value="dismiss">Classer sans suite</option>{r.message ? <option value="hide_message">Masquer le commentaire</option> : null}
                      <option value="end_live">Arrêter le live</option><option value="ban_store">Arrêter et suspendre la boutique</option></select>
                    <input name="note" placeholder="Note (motif envoyé à la boutique)" /><button className="m-btn" type="submit">Valider</button></form>
                ) : r.note}</td> : null}</tr>
            ))}</tbody></table></div>
        ) : <p className="g-note">Aucun signalement.</p>}
        {section === 'moderation' ? (
          <>
            <section className="g-card"><div className="g-card-head"><div><h2>Boutiques suspendues d’Elengi Live</h2></div></div>
              {(bans ?? []).length ? <ul className="g-list">{bans.map((b) => <li key={b.store_id}><b>{b.stores?.name}</b> · {b.reason} · {b.until ? `jusqu’au ${when(b.until)}` : 'sans date de fin'}</li>)}</ul> : <p className="g-note">Aucune boutique suspendue.</p>}
              <p className="g-note">Pour lever une suspension, ouvrez un live de la boutique dans l’historique et choisissez « Lever la suspension », ou attendez la date de fin.</p></section>
            <section className="g-card"><div className="g-card-head"><div><h2>Personnes bloquées par les boutiques</h2><span className="g-sub">100 derniers blocages</span></div></div>
              {(blocks ?? []).length ? <ul className="g-list">{blocks.map((b) => <li key={`${b.store_id}-${b.user_id}`}>{b.stores?.name} a bloqué un client · {when(b.created_at)}{b.reason ? ` · ${b.reason}` : ''}</li>)}</ul> : <p className="g-note">Aucun blocage.</p>}</section>
          </>
        ) : null}
      </>
    );
  }

  if (section === 'cadeaux') {
    const { data: gifts } = await s.supabase.from('live_gift_catalog').select('*').order('sort');
    const { data: cfg } = await s.supabase.rpc('live_settings');
    const rate = Number(cfg?.coins_per_usd) || 3;
    body = (
      <section className="g-card">
        <div className="g-card-head"><div><h2>Boutique de cadeaux</h2><span className="g-sub">Prix en pièces E · valeur au taux actuel ({rate} E = 1 $US)</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Image / icône</th><th>Clé</th><th>Nom (fr / en / ln / sw)</th><th>Description</th><th>Catégorie</th><th>Animation</th><th className="g-num">Pièces</th><th>Actif</th><th>Ordre</th>{manage ? <th /> : null}</tr></thead>
          <tbody>
            {[...(gifts ?? []), ...(manage ? [{ id: '', key: '', name: {}, description: {}, coins: '', icon: '', category: 'classic', animation: 'float', active: true, sort: (gifts?.length ?? 0) + 1 }] : [])].map((g) => (
              <tr key={g.id || 'new'}><td colSpan={manage ? 10 : 9}>
                <form action={adminSaveGift} className="lv-giftrow"><Back to={here} /><input type="hidden" name="id" value={g.id} />
                  {g.image_path ? <img src={g.image_path.startsWith('/') ? g.image_path : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/live-media/${g.image_path}`} alt="" width={44} height={44} style={{ objectFit: 'contain' }} /> : null}
                  <input name="icon" defaultValue={g.icon} size={3} placeholder="🎁" disabled={!manage} title="Emoji de secours (affiché si l'image ne charge pas)" />
                  {manage ? <label className="g-sub">Image sans fond (PNG/WebP) <input type="file" name="image" accept="image/png,image/webp" /></label> : null}
                  {manage && g.image_path && !g.image_path.startsWith('/') ? <label><input type="checkbox" name="remove_image" /> retirer l'image</label> : null}
                  <input name="key" defaultValue={g.key} placeholder="cle_unique" pattern="[a-z0-9_]{2,30}" disabled={!manage} />
                  <input name="name_fr" defaultValue={g.name?.fr} placeholder="Nom" disabled={!manage} /><input name="name_en" defaultValue={g.name?.en} placeholder="English" disabled={!manage} />
                  <input name="name_ln" defaultValue={g.name?.ln} placeholder="Lingala" disabled={!manage} /><input name="name_sw" defaultValue={g.name?.sw} placeholder="Swahili" disabled={!manage} />
                  <input name="desc_fr" defaultValue={g.description?.fr} placeholder="Description" disabled={!manage} />
                  <select name="category" defaultValue={g.category} disabled={!manage}><option value="classic">Classique</option><option value="premium">Premium</option></select>
                  <select name="animation" defaultValue={g.animation} disabled={!manage}>{['float', 'burst', 'rain', 'rocket', 'crown', 'fullscreen'].map((a) => <option key={a} value={a}>{a}</option>)}</select>
                  <input name="coins" type="number" min="1" defaultValue={g.coins} placeholder="E" disabled={!manage} />
                  <span className="g-sub">{g.coins ? usd(g.coins / rate) : ''}</span>
                  <label><input type="checkbox" name="active" defaultChecked={g.active} disabled={!manage} /> actif</label>
                  <input name="sort" type="number" defaultValue={g.sort} size={3} disabled={!manage} />
                  {manage ? <button className="m-btn" type="submit">{g.id ? 'Enregistrer' : 'Ajouter'}</button> : null}
                </form></td></tr>
            ))}
          </tbody></table></div>
      </section>
    );
  }

  if (section === 'coins') {
    const status = ['open', 'paid', 'cancelled', 'refunded'].includes(sp.statut) ? sp.statut : 'open';
    const [{ data: packs }, { data: orders }, { data: cfg }] = await Promise.all([
      s.supabase.from('coin_packs').select('*').order('sort'),
      s.supabase.rpc('admin_live_transactions', { p_kind: 'coins', p_status: status, p_search: q, p_limit: 200, p_offset: 0 }),
      s.supabase.rpc('live_settings'),
    ]);
    body = (
      <>
        <p className="g-note">Taux de référence : {cfg?.coins_per_usd} pièces E = 1 $US · 1 $US = {nb(cfg?.cdf_per_usd)} FC (modifiables dans <Link href="/admin/live/parametres">Paramètres Live</Link>). Les pièces ne sont créditées qu’après un paiement confirmé par le prestataire ou constaté ici par la finance.</p>
        <section className="g-card"><div className="g-card-head"><div><h2>Achats de pièces</h2></div></div>
          <nav className="tabs">{Object.entries(ORD).map(([k, l]) => <a key={k} href={`${here}?statut=${k}`} aria-current={status === k ? 'page' : undefined}>{l}</a>)}</nav>
          {(orders ?? []).length ? (
            <div className="m-tablewrap"><table className="m-table">
              <thead><tr><th>Commande</th><th>Client</th><th>Date</th><th className="g-num">Pièces</th><th className="g-num">Montant</th><th>Paiement</th><th /></tr></thead>
              <tbody>{orders.map((o) => (
                <tr key={o.id}><td>{o.number}</td><td>{o.user?.name ?? '—'}</td><td>{when(o.created_at)}</td><td className="g-num">{nb(o.coins)} E</td><td className="g-num">{usd(o.amount)}</td>
                  <td>{o.status === 'paid' ? `${o.method ?? ''} · ${o.provider_ref ?? ''} · ${when(o.paid_at)}` : ORD[o.status]}</td>
                  <td>{finance && o.status === 'open' ? (
                    <form action={adminConfirmCoins} className="lv-inline"><Back to={`${here}?statut=open`} /><input type="hidden" name="id" value={o.id} />
                      <select name="method"><option value="bank_transfer">Virement</option><option value="mpesa">M-Pesa</option><option value="airtel_money">Airtel Money</option><option value="orange_money">Orange Money</option><option value="afrimoney">Afrimoney</option><option value="mtn_momo">MTN MoMo</option></select>
                      <input name="reference" placeholder="Référence de l’opération" required /><input name="amount" placeholder={`Montant reçu (${o.amount})`} required size={10} />
                      <button className="m-btn" type="submit">Paiement reçu</button></form>
                  ) : finance && o.status === 'paid' ? (
                    <details><summary>Rembourser</summary><form action={adminRefundCoins} className="lv-inline"><Back to={`${here}?statut=paid`} /><input type="hidden" name="id" value={o.id} />
                      <input name="reason" placeholder="Motif" required /><button className="m-btn" type="submit">Rembourser (si pièces non dépensées)</button></form></details>
                  ) : null}</td></tr>
              ))}</tbody></table></div>
          ) : <p className="g-note">Aucun achat de pièces dans cet état.</p>}
        </section>
        <section className="g-card"><div className="g-card-head"><div><h2>Packs proposés</h2><span className="g-sub">Montant personnalisé possible entre {cfg?.custom_min_coins ?? 3} et {cfg?.custom_max_coins ?? 30000} pièces</span></div></div>
          {[...(packs ?? []), ...(manage ? [{ id: '', coins: '', price: '', label: '', active: true, sort: (packs?.length ?? 0) + 1 }] : [])].map((p) => (
            <form key={p.id || 'new'} action={adminSavePack} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={p.id} />
              <input name="coins" type="number" min="1" defaultValue={p.coins} placeholder="Pièces" disabled={!manage} /> E pour
              <input name="price" defaultValue={p.price} placeholder="Prix $US" size={8} disabled={!manage} /> $US
              <input name="label" defaultValue={p.label ?? ''} placeholder="Étiquette (facultatif)" disabled={!manage} />
              <label><input type="checkbox" name="active" defaultChecked={p.active} disabled={!manage} /> proposé</label>
              <input name="sort" type="number" defaultValue={p.sort} size={3} disabled={!manage} />
              {manage ? <button className="m-btn" type="submit">{p.id ? 'Enregistrer' : 'Ajouter'}</button> : null}
            </form>
          ))}
        </section>
        {manage ? (
          <section className="g-card"><div className="g-card-head"><div><h2>Offrir des pièces promotionnelles</h2><span className="g-sub">Pièces offertes par Elengi Mall, distinctes des pièces achetées</span></div></div>
            <form action={adminGrantCoins} className="lv-inline"><Back to={here} />
              <input name="email" type="email" placeholder="E-mail du compte" required /><input name="coins" type="number" min="1" max="100000" placeholder="Pièces" required />
              <input name="memo" placeholder="Motif (visible par le client)" required /><button className="m-btn" type="submit">Offrir</button></form></section>
        ) : null}
      </>
    );
  }

  if (section === 'transactions') {
    const { data: gifts } = await s.supabase.rpc('admin_live_transactions', { p_kind: 'gifts', p_status: null, p_search: null, p_limit: 200, p_offset: 0 });
    body = (
      <section className="g-card"><div className="g-card-head"><div><h2>Cadeaux envoyés</h2><span className="g-sub">Journal non modifiable · 200 derniers</span></div><Link className="m-btn" href="/admin/live/coins?statut=paid">Achats de pièces</Link></div>
        {(gifts ?? []).length ? (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Date</th><th>Cadeau</th><th>Envoyé par</th><th>Boutique · live</th><th className="g-num">Pièces (achetées / offertes)</th><th className="g-num">Valeur</th><th className="g-num">Commission</th><th className="g-num">Net vendeur</th><th>État</th></tr></thead>
            <tbody>{gifts.map((g) => (
              <tr key={g.id}><td>{when(g.created_at)}</td><td>{g.gift?.icon} {g.gift?.name?.fr} × {g.qty}</td><td>{g.sender ?? '—'}</td><td>{g.store} · {g.stream?.title}</td>
                <td className="g-num">{nb(g.coins)} ({nb(g.coins_purchased)} / {nb(g.coins_promo)})</td><td className="g-num">{usd(g.value_usd)}</td><td className="g-num">{usd(g.commission_usd)}</td>
                <td className="g-num">{usd(g.net_usd)}</td><td>{g.status === 'pending' ? `en attente jusqu’au ${when(g.available_at)}` : g.status === 'available' ? 'disponible' : 'annulé'}</td></tr>
            ))}</tbody></table></div>
        ) : <p className="g-note">Aucun cadeau envoyé pour l’instant.</p>}
      </section>
    );
  }

  if (section === 'commissions') {
    const days = [7, 30, 90, 365].includes(Number(sp.jours)) ? Number(sp.jours) : 30;
    const { data: c, error } = await s.supabase.rpc('admin_live_commissions', { p_days: days });
    body = (
      <>
        {error ? <p className="w-warn">{error.message}</p> : null}
        <nav className="tabs">{[7, 30, 90, 365].map((d) => <a key={d} href={`${here}?jours=${d}`} aria-current={days === d ? 'page' : undefined}>{d} jours</a>)}</nav>
        <Stats items={[
          { label: 'Valeur brute des cadeaux', value: usd(c?.gross_usd) }, { label: 'Commission Elengi Mall', value: usd(c?.commission_usd) },
          { label: 'Reversé aux vendeurs', value: usd(c?.net_usd) }, { label: 'Pièces offertes dépensées', value: `${nb(c?.promo_coins_spent)} E` },
          { label: 'Grand livre · dette de pièces', value: usd(c?.ledger?.coins_liability), sub: 'Pièces achetées non dépensées' },
          { label: 'Grand livre · produits Live', value: usd(c?.ledger?.live_revenue) }, { label: 'Grand livre · promotions', value: usd(-(Number(c?.ledger?.promo_expense) || 0)) },
        ]} />
        <section className="g-card"><div className="g-card-head"><div><h2>Par boutique</h2></div></div>
          {(c?.by_store ?? []).length ? <div className="m-tablewrap"><table className="m-table"><thead><tr><th>Boutique</th><th className="g-num">Cadeaux</th><th className="g-num">Brut</th><th className="g-num">Commission</th><th className="g-num">Net</th></tr></thead>
            <tbody>{c.by_store.map((r) => <tr key={r.id}><td>{r.name}</td><td className="g-num">{nb(r.gifts)}</td><td className="g-num">{usd(r.gross)}</td><td className="g-num">{usd(r.commission)}</td><td className="g-num">{usd(r.net)}</td></tr>)}</tbody></table></div>
            : <p className="g-note">Aucun cadeau sur la période.</p>}</section>
        <p className="g-note">Le pourcentage de commission se règle dans <Link href="/admin/live/parametres">Paramètres Live</Link> ; il est figé sur chaque cadeau au moment de l’envoi.</p>
      </>
    );
  }

  if (section === 'retraits') {
    const status = ['requested', 'approved', 'paid', 'rejected', 'cancelled'].includes(sp.statut) ? sp.statut : null;
    const { data: ws } = await s.supabase.rpc('admin_live_transactions', { p_kind: 'withdrawals', p_status: status, p_search: null, p_limit: 200, p_offset: 0 });
    body = (
      <>
        <nav className="tabs"><a href={here} aria-current={!status ? 'page' : undefined}>Tous</a>{Object.entries(WST).map(([k, l]) => <a key={k} href={`${here}?statut=${k}`} aria-current={status === k ? 'page' : undefined}>{l}</a>)}</nav>
        {(ws ?? []).length ? (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Date</th><th>Boutique</th><th className="g-num">Montant</th><th className="g-num">Disponible</th><th>Compte bénéficiaire</th><th>Statut</th>{finance ? <th>Décision</th> : null}</tr></thead>
            <tbody>{ws.map((w) => (
              <tr key={w.id}><td>{when(w.created_at)}</td><td>{w.store?.name}</td><td className="g-num">{usd(w.amount)}</td><td className="g-num">{usd(w.available)}</td>
                <td>{w.account ? (w.account.kind === 'bank' ? `${w.account.holder} · ${w.account.bank_name} · ${w.account.account_number}${w.account.swift ? ` · ${w.account.swift}` : ''}` : `${w.account.holder} · ${OPS[w.account.operator] ?? w.account.operator} · ${w.account.phone}`) : '—'}</td>
                <td>{WST[w.status]}{w.reason ? ` · ${w.reason}` : ''}{w.reference ? ` · réf. ${w.reference}` : ''}</td>
                {finance ? <td>{w.status === 'requested' ? (
                  <><form action={adminLiveWithdrawal} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={w.id} /><input type="hidden" name="action" value="approve" /><button className="m-btn" type="submit">Valider</button></form>
                    <form action={adminLiveWithdrawal} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={w.id} /><input type="hidden" name="action" value="reject" /><input name="reason" placeholder="Motif du refus" required /><button className="m-btn" type="submit">Refuser</button></form></>
                ) : w.status === 'approved' ? (
                  <><form action={adminLiveWithdrawal} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={w.id} /><input type="hidden" name="action" value="paid" /><input name="reference" placeholder="Référence du versement" required /><button className="m-btn" type="submit">Versé</button></form>
                    <form action={adminLiveWithdrawal} className="lv-inline"><Back to={here} /><input type="hidden" name="id" value={w.id} /><input type="hidden" name="action" value="reject" /><input name="reason" placeholder="Motif du refus" required /><button className="m-btn" type="submit">Refuser</button></form></>
                ) : null}</td> : null}</tr>
            ))}</tbody></table></div>
        ) : <p className="g-note">Aucun retrait.</p>}
        <p className="g-note">Une demande ne peut pas être validée par la personne qui l’a faite. Le versement exige une référence unique et passe au grand livre.</p>
      </>
    );
  }

  if (section === 'parametres') {
    const [{ data: c }, { data: badges }] = await Promise.all([s.supabase.rpc('live_settings'), s.supabase.from('platform_settings').select('value').eq('key', 'badges').maybeSingle()]);
    const bd = badges?.value ?? {};
    const F = ({ name, label, value, step = '1', min = '0' }) => <label className="lv-field">{label}<input name={name} type="number" step={step} min={min} defaultValue={value} disabled={!manage} /></label>;
    body = (
      <>
        <form action={adminLiveSettings} className="g-card"><Back to={here} />
          <div className="g-card-head"><div><h2>Elengi Live</h2><span className="g-sub">Chaque changement est journalisé</span></div></div>
          <label className="lv-check"><input type="checkbox" name="enabled" defaultChecked={c?.enabled !== false} disabled={!manage} /> Elengi Live ouvert aux boutiques</label>
          <label className="lv-check"><input type="checkbox" name="require_verified_store" defaultChecked={c?.require_verified_store !== false} disabled={!manage} /> Réservé aux boutiques vérifiées</label>
          <div className="lv-two">
            <F name="coins_per_usd" label="Pièces E pour 1 $US" value={c?.coins_per_usd} step="0.01" />
            <F name="cdf_per_usd" label="Francs congolais pour 1 $US" value={c?.cdf_per_usd} step="1" />
            <F name="gift_commission_pct" label="Commission Elengi Mall sur les cadeaux (%)" value={c?.gift_commission_pct} step="0.5" />
            <F name="hold_days" label="Jours d’attente avant disponibilité des gains" value={c?.hold_days} />
            <F name="min_withdrawal_usd" label="Retrait minimum ($US)" value={c?.min_withdrawal_usd} step="0.5" />
            <F name="max_hours" label="Durée maximale d’un live (heures)" value={c?.max_hours} min="1" />
            <F name="comment_max_len" label="Longueur maximale d’un commentaire" value={c?.comment_max_len} min="20" />
            <F name="comment_interval_s" label="Secondes minimum entre deux commentaires" value={c?.comment_interval_s} />
            <F name="custom_min_coins" label="Achat personnalisé : minimum de pièces" value={c?.custom_min_coins} min="1" />
            <F name="custom_max_coins" label="Achat personnalisé : maximum de pièces" value={c?.custom_max_coins} min="1" />
          </div>
          <label className="lv-check"><input type="checkbox" name="promo_coins_earn" defaultChecked={c?.promo_coins_earn !== false} disabled={!manage} /> Les cadeaux payés en pièces offertes rapportent aussi au vendeur (payés par Elengi Mall)</label>
          <label className="lv-field">Mots refusés dans tous les lives (séparés par des virgules)<input name="banned_words" defaultValue={(c?.banned_words ?? []).join(', ')} disabled={!manage} /></label>
          {manage ? <button className="btn" type="submit">Enregistrer</button> : null}
        </form>
        <form action={adminBadgeSettings} className="g-card"><Back to={here} />
          <div className="g-card-head"><div><h2>Badges de la vitrine</h2><span className="g-sub">Un badge n’apparaît que si sa condition est remplie par les données réelles</span></div></div>
          <div className="lv-two">
            <F name="new_days" label="NOUVEAUTÉ : publié depuis moins de (jours)" value={bd.new_days ?? 30} />
            <F name="top_sales_min" label="TOP VENTES : unités vendues au moins" value={bd.top_sales_min ?? 50} />
            <F name="popular_views_7d" label="POPULAIRE : visiteurs distincts sur 7 jours" value={bd.popular_views_7d ?? 100} />
            <F name="fast_ship_days" label="LIVRAISON RAPIDE : délai annoncé et mesuré (jours)" value={bd.fast_ship_days ?? 3} />
            <F name="fast_ship_min_orders" label="LIVRAISON RAPIDE : commandes expédiées mesurées" value={bd.fast_ship_min_orders ?? 3} />
            <F name="best_offer_ratio" label="MEILLEURE OFFRE : prix ≤ cette part du prix médian" value={bd.best_offer_ratio ?? 0.85} step="0.01" />
            <F name="price_drop_pct" label="PRIX RÉDUIT : baisse minimum (%)" value={bd.price_drop_pct ?? 5} />
            <F name="repurchase_min_buyers" label="Réachat affiché à partir de (acheteurs)" value={bd.repurchase_min_buyers ?? 5} />
            <F name="promo_max_pct" label="Promotion : remise maximum (%)" value={bd.promo_max_pct ?? 90} />
            <F name="promo_max_days" label="Promotion : durée maximum (jours)" value={bd.promo_max_days ?? 60} />
          </div>
          {manage ? <button className="btn" type="submit">Enregistrer</button> : null}
        </form>
      </>
    );
  }

  return (
    <>
      <div className="g-head"><div><p className="m-crumb"><Link href="/admin/live">Elengi Live</Link></p><h1>{SECTIONS[section]}</h1></div></div>
      <Flash searchParams={sp} />
      {body}
    </>
  );
}
