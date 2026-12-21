// Espace vendeur · Vue d'ensemble : activité réelle de la boutique (fonction seller_overview) ; rien n'est simulé.
// Sans boutique, la page propose de l'ouvrir.
import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Back } from '@/components/ui';
import { SELLER_TYPES } from '@/lib/format';
import { LOCALE, num, ago, dateOnly } from '@/lib/console-i18n';
import { ORDER_STATUS, label } from '@/lib/console-labels';
import { publicUrl } from '@/lib/media';
import Icon from '@/components/console/Icon';
import { Kpi } from '@/components/console/Dash';
import { AreaCompare, OrderSplit, Sparkline, Takeaway } from '@/components/console/Charts';
import Essentiel from '@/components/console/Essentiel';
import { formats, isWeekly, sellerInsights, shareText } from '@/lib/insights';
import { createStore } from '@/app/actions';

export const metadata = { title: 'Espace vendeur' };
export const dynamic = 'force-dynamic';

const lang = 'fr';
const PERIODS = [7, 30, 90, 365];
const period = (d) => (d === 365 ? '12 mois' : `${d} jours`);
const periodLong = (d) => (d === 365 ? 'les 12 derniers mois' : `les ${d} derniers jours`);
const t = { vsPrev: 'par rapport à la période précédente', new: 'nouveau' };
const money = formats(lang).usd; // sans centimes à partir de 100 ; le détail au centime est dans Reversements
const plural = (n, one, many) => `${num(n, lang)} ${n > 1 ? many : one}`;

const STATUS_TEXT = {
  draft: 'Complétez vos informations légales et ajoutez vos documents, puis envoyez votre demande de vérification.',
  pending: 'Votre demande est en cours d’examen par l’équipe Elengi Mall. Vous pouvez déjà préparer vos produits.',
  in_review: 'Le nom de votre entreprise a changé : l’équipe le revérifie. Vos produits restent invisibles en attendant.',
  rejected: 'Votre demande a été refusée. Corrigez les points indiqués par l’équipe, puis renvoyez-la.',
  suspended: 'Votre boutique est suspendue. Contactez l’équipe Elengi Mall.',
};
const STATUS_LABEL = { draft: 'Brouillon', pending: 'En attente', in_review: 'En revérification', verified: 'Vérifiée', rejected: 'Refusée', suspended: 'Suspendue' };

function OpenStore({ searchParams }) {
  return (
    <>
      <PageHead title="Ouvrir votre boutique" sub="Vendez aux particuliers et aux entreprises de RD Congo, avec devis, messagerie traduite et paiement sécurisé." />
      <Flash searchParams={searchParams} />
      <section className="card" style={{ maxWidth: 720 }}>
        <form action={createStore} className="stack">
          <Back to="/vendeur" />
          <label>Nom de l’entreprise<input name="name" required minLength={2} maxLength={120} /></label>
          <div className="row">
            <label>Type d’activité
              <select name="seller_type" defaultValue="wholesaler">
                {Object.entries(SELLER_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label>Ville<input name="city" required placeholder="Kinshasa, Lubumbashi…" /></label>
          </div>
          <label>Présentation<textarea name="description" placeholder="Ce que vous vendez, vos capacités, vos délais habituels." /></label>
          <div><button className="btn">Créer ma boutique</button></div>
        </form>
      </section>
    </>
  );
}

function Payout({ title, sub, value, share, tone }) {
  return (
    <li>
      <span className="g-grow"><b>{title}</b><small>{sub}</small>
        <span className="g-bar" aria-hidden="true"><span style={{ width: `${Math.round(share * 100)}%`, background: tone }} /></span>
      </span>
      <span className="g-num">{value}</span>
    </li>
  );
}

export default async function SellerOverview({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <OpenStore searchParams={sp} />;

  const days = PERIODS.includes(Number(sp.periode)) ? Number(sp.periode) : 30;
  const { data: o, error } = await s.supabase.rpc('seller_overview', { p_store: b.id, p_days: days });
  const head = (
    <div className="g-head">
      <div>
        <h1>Vue d’ensemble</h1>
        <p>Activité réelle de {b.name}, recalculée à chaque visite. Montants en dollars US au dernier taux enregistré.</p>
      </div>
      <nav className="g-periods" aria-label="Période">
        {PERIODS.map((d) => <a key={d} href={`/vendeur?periode=${d}`} aria-current={d === days ? 'true' : undefined}>{period(d)}</a>)}
      </nav>
    </div>
  );
  if (error || !o) {
    return (
      <>
        {head}
        <Flash searchParams={sp} />
        <div className="m-tablewrap"><div className="m-empty"><b>Statistiques indisponibles pour le moment</b>La base n’a pas pu calculer le tableau de bord de la boutique. Vos pages Produits, Commandes et Messages restent accessibles depuis le menu.</div></div>
      </>
    );
  }

  const k = o.kpis;
  const first = (s.profile?.full_name || '').split(' ')[0];
  const e = sellerInsights(o, { lang, days });
  const pay = o.payouts ?? {};
  const payMax = Math.max(Number(pay.held?.usd) || 0, Number(pay.releasable?.usd) || 0, Number(pay.released?.usd) || 0, 1);
  const ai = o.ai ?? {};
  const store = o.store ?? {};
  const verified = store.status === 'verified';

  return (
    <>
      {head}
      <Flash searchParams={sp} />
      {!verified && (
        <div className="g-banner" role="status">
          <Icon name="alert" size={18} />
          <span><b>Boutique {(STATUS_LABEL[store.status] ?? store.status).toLowerCase()}.</b> {STATUS_TEXT[store.status]}{store.status_note ? ` Message de l’équipe : ${store.status_note}` : ''}</span>
          <a className="m-btn" href="/vendeur/boutique">Profil et vérification</a>
        </div>
      )}

      <section className="e-top">
        <div className="g-welcome">
          <div className="e-say">
            <h2>{first ? `Bonjour, ${first}` : 'Bonjour'}. L’activité de {b.name} sur {periodLong(days)}</h2>
            <p>{e.headline.lead} <span>{e.headline.tail}</span></p>
          </div>
          <div className="g-welcome-stats">
            <div><i><Icon name="wallet" size={19} /></i><span><b>{money(k.revenue.value)}</b>Ventes payées</span></div>
            <div><i><Icon name="cart" size={19} /></i><span><b>{num(k.orders.value, lang)}</b>Commandes</span></div>
            <div><i><Icon name="users" size={19} /></i><span><b>{num(k.buyers.value, lang)}</b>Acheteurs</span></div>
          </div>
          <svg className="g-orbit" width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="#fff" strokeWidth="2" />
            <circle cx="110" cy="110" r="70" fill="none" stroke="#fff" strokeWidth="2" />
            <circle cx="110" cy="110" r="40" fill="none" stroke="#fff" strokeWidth="2" />
          </svg>
        </div>
        <Essentiel items={e.items} lang={lang} title="Ce qu’il faut retenir" share={shareText({ name: b.name, days, lang, items: e.items })} />
      </section>

      <section className="g-kpis" aria-label="Indicateurs">
        <Kpi id="s-rev" icon="wallet" title="Ventes payées" value={money(k.revenue.value)} k={k.revenue} t={t} href="/vendeur/commandes"
          foot={`Net ${money(k.revenue.net)}`} />
        <Kpi id="s-ord" icon="cart" title="Commandes" value={num(k.orders.value, lang)} k={k.orders} t={t} href="/vendeur/commandes"
          foot={`${num(k.orders.total, lang)} au total`} />
        <Kpi id="s-rfq" icon="quote" title="Demandes de devis" value={num(k.rfqs.value, lang)} k={k.rfqs} t={t} href="/vendeur/demandes"
          foot={`${num(o.pending?.open_rfqs ?? 0, lang)} à traiter`} />
        <Kpi id="s-view" icon="eye" title="Visites des fiches" value={num(k.views.value, lang)} k={k.views} t={t} href="/vendeur/produits"
          foot="Visiteurs uniques" />
        <Kpi id="s-conv" icon="message" title="Nouvelles conversations" value={num(k.conversations.value, lang)} k={k.conversations} t={t} href="/vendeur/messages"
          foot={`${num(o.pending?.unread_messages ?? 0, lang)} non lu${(o.pending?.unread_messages ?? 0) > 1 ? 's' : ''}`} />
      </section>

      <section className="g-grid">
        <div className="g-card g-c8">
          <div className="g-card-head">
            <div><h2>Ventes payées</h2><span className="g-sub">Période en cours et période précédente, par {isWeekly(days) ? 'semaine' : 'jour'}, en dollars US</span></div>
            <div className="g-legend"><span><i style={{ background: 'var(--c-primary)' }} />Période en cours</span><span><i style={{ background: 'var(--c-prev)' }} />Période précédente</span></div>
          </div>
          <AreaCompare points={o.sales_daily ?? []} locale={LOCALE[lang]} format={money} labels={{ cur: 'Période en cours', prev: 'Période précédente' }} />
          <Takeaway>{e.notes.sales}</Takeaway>
          {Number(k.revenue.unknown_rate) > 0 && <p className="g-note">{plural(Number(k.revenue.unknown_rate), 'vente', 'ventes')} dans une devise sans taux de change enregistré, non comptée{Number(k.revenue.unknown_rate) > 1 ? 's' : ''} ici.</p>}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>Commandes par statut</h2><span className="g-sub">Depuis l’ouverture</span></div></div>
          <OrderSplit counts={o.orders_by_status} lang={lang} labelOf={(st) => label(ORDER_STATUS, st, lang)} format={(v) => num(v, lang)} />
          <Takeaway>{e.notes.orders}</Takeaway>
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>Reversements</h2><span className="g-sub">Montant de vos ventes, commission déduite</span></div><a className="g-link" href="/vendeur/reversements">Détail</a></div>
          <ul className="g-list">
            <Payout title="En séquestre" sub={`${plural(Number(pay.held?.count) || 0, 'commande', 'commandes')} jusqu’à la livraison`} value={money(pay.held?.usd)} share={(Number(pay.held?.usd) || 0) / payMax} tone="var(--c-amber)" />
            <Payout title="Libérables" sub="Livrées : en cours de versement par Elengi Mall" value={money(pay.releasable?.usd)} share={(Number(pay.releasable?.usd) || 0) / payMax} tone="var(--c-primary)" />
            <Payout title="Versés" sub={`Sur ${periodLong(days)}`} value={money(pay.released?.usd)} share={(Number(pay.released?.usd) || 0) / payMax} tone="var(--c-good)" />
          </ul>
          {Number(pay.unknown_rate) > 0 && <p className="g-note">{plural(Number(pay.unknown_rate), 'versement', 'versements')} dans une devise sans taux de change : montant affiché dans la page Reversements.</p>}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>Produits les plus vendus</h2><span className="g-sub">{`Sur ${periodLong(days)}`}</span></div></div>
          {(o.top_products ?? []).length ? (
            <ul className="g-list">
              {o.top_products.map((p) => (
                <li key={p.id}>
                  {p.image ? <img className="g-thumb" src={publicUrl('product-media', p.image)} alt="" width="38" height="38" /> : <span className="g-ico"><Icon name="box" size={16} /></span>}
                  <span className="g-grow"><b><a href={`/vendeur/produits/${p.id}`}>{p.title}</a></b><small>{plural(Number(p.sold) || 0, 'vendu', 'vendus')}</small></span>
                  <span className="g-num">{p.revenue == null ? '—' : money(p.revenue)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>Le classement apparaîtra après vos premières ventes payées.</p>}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>Fiches les plus visitées</h2><span className="g-sub">{`Sur ${periodLong(days)}`}</span></div></div>
          {(o.most_viewed ?? []).length ? (
            <ul className="g-list">
              {o.most_viewed.map((p) => (
                <li key={p.id}><span className="g-ico"><Icon name="eye" size={16} /></span><span className="g-grow"><b><a href={`/vendeur/produits/${p.id}`}>{p.title}</a></b></span><span className="g-num">{num(p.views, lang)}</span></li>
              ))}
            </ul>
          ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>Aucune visite enregistrée sur la période. Les visites comptent dès qu’un acheteur ouvre une fiche publiée.</p>}
          <p className="g-note">{plural(Number(o.products?.published) || 0, 'produit publié', 'produits publiés')} sur {num(o.products?.total ?? 0, lang)}{Number(o.products?.pending) > 0 ? ` · ${num(o.products.pending, lang)} en examen` : ''}</p>
        </div>
      </section>

      <section className="g-grid">
        <div className="g-card g-c8">
          <div className="g-card-head"><div><h2>Dernières commandes</h2></div><a className="g-link" href="/vendeur/commandes">Toutes les commandes</a></div>
          {(o.recent_orders ?? []).length ? (
            <div className="m-tablewrap g-nowrap" style={{ boxShadow: 'none' }}>
              <table className="m-table">
                <thead><tr><th>N°</th><th>Statut</th><th className="num">Total</th><th>Créée</th></tr></thead>
                <tbody>{o.recent_orders.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.number}</b></td>
                    <td><span className={`pill ${ORDER_STATUS[r.status]?.tone ?? 'neutral'}`}>{label(ORDER_STATUS, r.status, lang)}</span></td>
                    <td className="num">{new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: r.currency || 'USD', maximumFractionDigits: 2 }).format(Number(r.total))}</td>
                    <td title={dateOnly(r.created_at, lang)}>{ago(r.created_at, lang)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>Aucune commande pour l’instant. Une commande arrive quand un acheteur accepte votre devis ou commande depuis son panier.</p>}
        </div>
        <div className="g-card g-c4">
          <div className="g-card-head"><div><h2>Assistant IA</h2><span className="g-sub">Réponses aux acheteurs quand vous n’êtes pas disponible</span></div><a className="g-link" href="/vendeur/assistant">Régler</a></div>
          <div className="g-ai">
            <span className={`pill ${ai.enabled && ai.verified ? 'good' : 'neutral'}`}>{!ai.enabled ? 'Désactivé' : ai.verified ? 'Activé' : 'En attente de vérification'}</span>
            <b className="g-kpi-value">{num(ai.replies ?? 0, lang)}</b>
            <span className="g-sub">{`réponse${(ai.replies ?? 0) > 1 ? 's' : ''} sur ${periodLong(days)}, dans ${plural(Number(ai.conversations) || 0, 'conversation', 'conversations')}`}</span>
            {Array.isArray(ai.series) && <Sparkline id="s-ai" data={ai.series} fluid />}
            <span className="g-sub">{ai.last_at ? `Dernière réponse ${ago(ai.last_at, lang)}` : 'Aucune réponse envoyée pour l’instant.'}</span>
          </div>
        </div>
      </section>
      <p className="g-note">Note {Number(store.rating_count) > 0 ? `${new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 }).format(Number(store.rating))} / 5 (${plural(Number(store.rating_count), 'avis', 'avis')})` : 'pas encore notée'} · {plural(Number(store.followers) || 0, 'abonné', 'abonnés')} · {plural(Number(store.buyers) || 0, 'acheteur', 'acheteurs')} depuis l’ouverture{Number(store.repeat_buyers) > 0 ? `, dont ${num(store.repeat_buyers, lang)} fidèle${store.repeat_buyers > 1 ? 's' : ''}` : ''}.</p>
    </>
  );
}
