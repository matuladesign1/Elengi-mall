// Espace vendeur · Centre publicitaire : crédit, résultats, produits à booster, publicités, recharges (migrations 0025 et 0031).
// La campagne détaillée (bannière, mots-clés, forfait) reste disponible en bas de page : ?avance=1
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import Icon from '@/components/console/Icon';
import { Delta } from '@/components/console/Dash';
import { hrefWith } from '@/components/console/Module';
import AdCampaignForm from '@/components/ads/AdCampaignForm';
import MetricBars from '@/components/ads/MetricBars';
import PayBox from '@/components/ads/PayBox';
import PayOnline from '@/components/payments/PayOnline';
import PaymentReturn from '@/components/payments/PaymentReturn';
import { AdRow, isLive } from '@/components/ads/Delivery';
import { priceRange } from '@/components/ads/AdPreview';
import { fmtMoney, INVOICE_STATUS } from '@/lib/finance';
import { count, dayShort, plural } from '@/lib/ads';
import { publicUrl } from '@/lib/media';
import { voidAdTopup, saveAdCampaign } from '@/app/actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata = { title: 'Elengi Ads' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/publicite';
const T = { vsPrev: 'par rapport à la période précédente', new: 'Nouveau', locale: 'fr-FR' };

export default async function AdCenter({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const days = ['7', '28', '90'].includes(sp.jours) ? Number(sp.jours) : 28;
  const advanced = sp.avance === '1' || !!sp.modifier;
  const [{ data: d, error }, { data: pay }] = await Promise.all([
    s.supabase.rpc('boost_center', { p_store: b.id, p_days: days }),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  const [{ data: old }, { data: products }, { data: cats }] = advanced ? await Promise.all([
    s.supabase.rpc('seller_ads', { p_store: b.id }),
    s.supabase.from('products').select('id, title').eq('store_id', b.id).eq('status', 'published').order('title').limit(500),
    s.supabase.from('categories').select('id, slug, name').eq('is_active', true).order('sort').limit(500),
  ]) : [{}, {}, {}];
  const found = sp.modifier ? (old?.campaigns ?? []).find((c) => c.id === sp.modifier && !c.is_boost && ['draft', 'rejected'].includes(c.status)) : null;
  // Compléments d'une bannière (description, bouton, vidéo, couleur : migration 0036)
  const { data: extra } = found?.kind === 'banner' || found?.placement_key?.includes('banner')
    ? await s.supabase.from('ad_campaigns').select('subtitle, cta_label, video_path, bg_color').eq('id', found.id).maybeSingle()
    : { data: null };
  const editing = found ? { ...found, ...(extra ?? {}) } : null;
  const cur = d?.currency ?? 'USD', t = d?.totals ?? {}, open = d?.open_topup;
  const camps = d?.campaigns ?? [];
  const liveN = camps.filter((c) => isLive(c.status)).length, todoN = camps.filter((c) => ['draft', 'rejected'].includes(c.status)).length;
  const f = ['cours', 'completer', 'terminees'].includes(sp.f) ? sp.f : '';
  const shown = camps.filter((c) => !f || (f === 'cours' ? isLive(c.status) : f === 'completer' ? ['draft', 'rejected'].includes(c.status) : c.status === 'ended'));
  const canBoost = d?.can_manage && d?.verified && d?.cfg?.enabled !== false;
  const params = { jours: sp.jours, f: sp.f };
  const pc = { card: !!pay?.card, mobile: !!pay?.mobile };

  return (
    <>
      <div className="g-head"><div>
        <h1>Elengi Ads</h1>
        <p>Montrez vos produits à plus de clients. Vous fixez un budget, il n’est jamais dépassé, et ce qui n’est pas dépensé revient à votre crédit.</p>
      </div>{canBoost ? <a className="m-btn primary" href={`${here}/booster`}><Icon name="trend" size={17} />Créer une publicité</a> : null}</div>
      <Flash searchParams={sp} />
      {UUID.test(String(sp.paiement ?? '')) ? <PaymentReturn attempt={sp.paiement} cancelled={!!sp.annule} /> : null}
      {error ? <p className="w-warn">{error.code === 'PGRST202' ? 'Le centre publicitaire arrive dans quelques instants.' : error.message}</p> : null}
      {d && !d.verified ? <p className="w-warn">Votre boutique doit être vérifiée pour faire de la publicité.</p> : null}
      {d && d.cfg?.enabled === false ? <p className="w-warn">Le Boost est momentanément fermé par l’équipe Elengi Mall.</p> : null}

      {d ? (
        <div className="ad-wrap">
          <div className="ad-main">
            <section className="g-card">
              <div className="g-card-head"><div><h2>Résultats</h2><span className="g-sub">{fmtMoney(t.spend, cur)} dépensés{Number(t.clicks) > 0 ? ` · ${fmtMoney(Number(t.spend) / Number(t.clicks), cur)} par visite` : ''}</span></div>
                <nav className="ad-seg" aria-label="Période">{[7, 28, 90].map((x) => <a key={x} href={hrefWith(here, params, { jours: x })} aria-current={days === x ? 'true' : undefined}>{x} jours</a>)}</nav></div>
              <div className="ad-kpis">
                <Fig v={count(t.reach)} l="Personnes atteintes" />
                <Fig v={count(t.clicks)} l="Visites" x={Number(t.clicks) || Number(t.clicks_prev) ? <Delta cur={t.clicks} prev={t.clicks_prev} t={T} /> : null} />
                <Fig v={count(t.messages)} l="Messages" />
                <Fig v={count(t.orders)} l="Commandes payées" x={Number(t.revenue) > 0 ? <em>{fmtMoney(t.revenue, cur)}</em> : null} />
              </div>
              {(d.daily ?? []).some((x) => Number(x.impressions) > 0) ? <MetricBars days={d.daily} currency={cur} /> : <p className="g-note">Les visites, messages et commandes apportés par vos publicités s’afficheront ici.</p>}
            </section>

            {canBoost && d.suggestions?.length ? (
              <section className="g-card">
                <div className="g-card-head"><div><h2>Produits à booster</h2><span className="g-sub">Ceux qui attirent déjà le plus de visites</span></div></div>
                <div className="ad-sugg">{d.suggestions.slice(0, 8).map((p) => (
                  <div key={p.id}><img src={p.image ? publicUrl('product-media', p.image) : '/icon.png'} alt="" loading="lazy" /><b>{p.title}</b><small>{priceRange(p)}</small><small>{plural(p.views, 'visite')} en 28 jours</small>
                    <a className="m-btn primary" href={`${here}/booster?produit=${p.id}`}><Icon name="trend" size={15} />Booster</a></div>
                ))}</div>
              </section>
            ) : null}

            <section className="g-card" id="publicites">
              <div className="g-card-head"><div><h2>Vos publicités</h2></div>
                {camps.length ? <nav className="ad-seg" aria-label="Filtre">{[['', 'Toutes'], ['cours', `En cours${liveN ? ` · ${liveN}` : ''}`], ...(todoN ? [['completer', `À compléter · ${todoN}`]] : []), ['terminees', 'Terminées']].map(([k, l]) => <a key={k} href={`${hrefWith(here, params, { f: k })}#publicites`} aria-current={f === k ? 'true' : undefined}>{l}</a>)}</nav> : null}</div>
              {shown.length ? <div className="ad-list">{shown.map((c) => <AdRow key={c.id} c={c} href={`${here}/${c.id}`} />)}</div>
                : <p className="g-note">{camps.length ? 'Aucune publicité dans cette liste.' : 'Vous n’avez pas encore fait de publicité. Choisissez un produit et un budget à partir de 1 $ par jour.'}</p>}
            </section>
          </div>

          <aside className="ad-side">
            <section className="g-card ad-credit">
              <small>Crédit disponible</small>
              <strong>{fmtMoney(d.available, cur)}</strong>
              {Number(d.reserved) > 0 ? <small>{fmtMoney(d.reserved, cur)} réservés pour vos publicités en cours</small> : null}
            </section>
            <section className="g-card" id="recharger">
              <div className="g-card-head"><div><h2>Recharger le crédit</h2></div></div>
              {open ? (
                <>
                  <p>Recharge <b>{open.number}</b> de <b>{fmtMoney(open.amount, open.currency)}</b> en attente de paiement, à régler avant le {dayShort(open.due_at, true)}.{open.campaign_id ? ' Le boost choisi part dès le paiement reçu.' : ''}</p>
                  {d.is_owner ? <PayOnline purpose="ads_topup" id={open.id} card={pc.card} mobile={pc.mobile} returnTo="publicite" /> : null}
                  <div className="m-actions">
                    <a className="m-btn" href={`${here}/recharge/${open.id}`}>Voir la facture</a>
                    {d.is_owner ? <form action={voidAdTopup}><input type="hidden" name="_back" value={here} /><input type="hidden" name="topup_id" value={open.id} /><input type="hidden" name="reason" value="Annulée par le vendeur" /><button className="m-btn" type="submit">Annuler</button></form> : null}
                  </div>
                </>
              ) : d.is_owner ? <PayBox storeId={b.id} min={Number(d.min_topup) || 1} pay={pc} /> : <p className="g-note">Seul le propriétaire de la boutique peut recharger le crédit.</p>}
            </section>
            {d.topups?.length ? (
              <section className="g-card">
                <div className="g-card-head"><div><h2>Recharges</h2></div></div>
                <ul className="ad-tops">{d.topups.map((x) => { const [st, tone] = INVOICE_STATUS[x.status] ?? [x.status, 'neutral']; return <li key={x.id}><span><a href={`${here}/recharge/${x.id}`}>{x.number}</a><small>{dayShort(x.created_at, true)}</small></span><span><b>{fmtMoney(x.amount, x.currency)}</b><span className={`pill ${tone}`}>{st}</span></span></li>; })}</ul>
              </section>
            ) : null}
            {canBoost ? <p className="ad-fine">Besoin d’une bannière, de mots-clés ou d’un forfait par semaine ? <a href={`${here}?avance=1#campagne`}>Créer une campagne détaillée</a></p> : null}
          </aside>
        </div>
      ) : null}

      {advanced && d?.can_manage && d?.verified ? (
        <section className="g-card" id="campagne">
          <div className="g-card-head"><div><h2>{editing ? 'Modifier la campagne détaillée' : 'Campagne détaillée'}</h2><span className="g-sub">Bannière, mots-clés, catégorie ou forfait. L’équipe la valide avant diffusion.</span></div><a className="m-btn" href={here}>Fermer</a></div>
          <AdCampaignForm key={editing?.id ?? 'new'} storeId={b.id} placements={old?.placements ?? []} products={products ?? []} categories={cats ?? []}
            action={saveAdCampaign} back={here} campaign={editing} available={Number(old?.available ?? 0)} />
        </section>
      ) : null}
    </>
  );
}
const Fig = ({ v, l, x }) => <div><b>{v}</b><small>{l}</small>{x}</div>;
