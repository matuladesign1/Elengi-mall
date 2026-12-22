// Résultats d'une publicité, pour le vendeur et pour l'équipe (ad_campaign_stats, migration 0031) :
// ce que l'objectif a rapporté, le budget, les jours, les endroits, les villes et l'annonce telle qu'elle est montrée.
import Icon from '@/components/console/Icon';
import { HBars } from '@/components/console/Charts';
import { publicUrl } from '@/lib/media';
import { fmtMoney, AD_BILLING, AD_END, ctr } from '@/lib/finance';
import { DELIVERY, audienceText, count, dayShort, endText, goalName, mainResult, plural } from '@/lib/ads';
import AdPreview from './AdPreview';
import MetricBars from './MetricBars';
import { Delivery, deliveryOf } from './Delivery';

export default function CampaignStats({ data, back, backLabel = 'Elengi Ads', actions = null, notice = null, staff = false }) {
  const c = data.row;
  const cur = c.currency;
  const r = mainResult(c);
  const why = DELIVERY[deliveryOf(c)]?.[2];
  const started = !['draft', 'pending', 'rejected'].includes(c.status);
  const pct = Number(c.budget) > 0 ? Math.min(100, (Number(c.spent) / Number(c.budget)) * 100) : 0;
  const bars = (l) => (l ?? []).filter((x) => Number(x.impressions) > 0).slice(0, 6).map((x) => ({ label: x.name?.fr ?? x.key, value: Number(x.impressions), sub: `${plural(x.clicks, 'visite')} · ${ctr(x.clicks, x.impressions)}` }));
  const surfaces = bars(data.surfaces), cities = bars(data.cities), countries = bars(data.countries);
  const product = c.product_id && !c.banner ? { title: c.title, image: c.image, price_min: c.price_min, price_max: c.price_max, currency: c.price_currency } : null;
  return (
    <>
      <div className="g-head"><div>
        <p className="m-crumb"><a href={back}>{backLabel}</a></p>
        <h1>{c.title || c.name || 'Publicité'} <Delivery c={c} /></h1>
        <p>{c.is_boost ? goalName(c.goal) : c.placement_name?.fr} · {c.status === 'active' ? endText(c.ends_at) : c.status === 'ended' ? `terminée le ${dayShort(c.ended_at ?? c.ends_at, true)}` : `créée le ${dayShort(c.created_at, true)}`}{staff ? <> · <a href={`/admin/boutiques/${c.store_id}`}>{c.store_name}</a></> : null}</p>
      </div></div>
      {notice}
      {why ? <p className="g-note ad-why"><Icon name="clock" size={15} />{why}</p> : null}
      {c.status === 'rejected' && c.reject_reason ? <p className="w-warn">Refusée : {c.reject_reason}</p> : null}
      {c.status === 'ended' && c.end_reason ? <p className="g-note">Terminée : {AD_END[c.end_reason] ?? c.end_reason}{c.reject_reason && c.end_reason === 'removed' ? ` (${c.reject_reason})` : ''}.</p> : null}
      {actions}

      <div className="ad-wrap">
        <div className="ad-main">
          {started ? (
            <section className="g-card">
              <div className="ad-main-res"><div><strong>{count(r.value)}</strong><span>{r.label}</span></div>
                <div><b>{r.cost != null ? fmtMoney(r.cost, cur) : '—'}</b><small>par {r.one}</small></div>
                <div><b>{fmtMoney(c.spent, cur)}</b><small>dépensés</small></div></div>
              <div className="ad-kpis six">
                <Fig v={count(c.reach)} l="Personnes atteintes" /><Fig v={count(c.impressions)} l="Affichages" />
                <Fig v={count(c.clicks)} l="Visites" x={<em>{ctr(c.clicks, c.impressions)}</em>} /><Fig v={count(c.messages)} l="Messages" />
                <Fig v={count(c.orders)} l="Commandes payées" x={Number(c.revenue) > 0 ? <em>{fmtMoney(c.revenue, 'USD')}</em> : null} /><Fig v={count(c.follows)} l="Nouveaux abonnés" />
              </div>
              <p className="ad-fine">Messages, commandes et abonnés comptés dans les 7 jours après une visite venue de l’annonce.</p>
            </section>
          ) : null}
          {started ? (
            <section className="g-card">
              <div className="g-card-head"><div><h2>Jour par jour</h2></div></div>
              {(data.days ?? []).length ? <MetricBars days={data.days} currency={cur} first={c.goal === 'awareness' ? 'impressions' : 'clicks'} /> : <p className="g-note">Pas encore de diffusion.</p>}
            </section>
          ) : null}
          {surfaces.length || cities.length || countries.length ? (
            <section className="g-card">
              <div className="g-card-head"><div><h2>Où l’annonce a été vue</h2><span className="g-sub">En nombre d’affichages</span></div></div>
              <div className="ad-two">
                {surfaces.length ? <div><h3>Dans l’application</h3><HBars items={surfaces} format={count} /></div> : null}
                {cities.length ? <div><h3>Villes</h3><HBars items={cities} format={count} /></div> : null}
                {countries.length ? <div><h3>Pays</h3><HBars items={countries} format={count} /></div> : null}
              </div>
            </section>
          ) : null}
        </div>
        <aside className="ad-side">
          <section className="g-card">
            <div className="g-card-head"><div><h2>Budget</h2></div><b>{fmtMoney(c.budget, cur)}</b></div>
            <div className="g-bar"><span style={{ width: `${pct}%` }} /></div>
            <dl className="ad-sum">
              <div><dt>Dépensé</dt><dd>{fmtMoney(c.spent, cur)}</dd></div>
              <div><dt>{c.status === 'ended' ? 'Rendu au crédit' : 'Reste'}</dt><dd>{fmtMoney(Math.max(0, Number(c.budget) - Number(c.spent)), cur)}</dd></div>
              {c.daily_budget ? <div><dt>Par jour</dt><dd>{fmtMoney(c.daily_budget, cur)}</dd></div> : null}
              {c.status === 'active' ? <div><dt>Aujourd’hui</dt><dd>{fmtMoney(c.spent_today, cur)}</dd></div> : null}
            </dl>
          </section>
          <section className="g-card">
            <div className="g-card-head"><div><h2>Réglages</h2></div></div>
            <dl className="ad-sum">
              {c.is_boost ? <><div><dt>Objectif</dt><dd>{goalName(c.goal)}</dd></div><div><dt>Audience</dt><dd>{audienceText(c.audience, data)}{Number(data.people) > 0 ? <small>{plural(data.people, 'personne active', 'personnes actives')}</small> : null}</dd></div></> : <div><dt>Emplacement</dt><dd>{c.placement_name?.fr}</dd></div>}
              <div><dt>Dates</dt><dd>{started ? `${dayShort(c.starts_at)} → ${dayShort(c.ends_at, true)}` : plural(c.days ?? Math.max(1, Math.round((Date.parse(c.ends_at) - Date.parse(c.starts_at)) / 864e5)), 'jour')}</dd></div>
              <div><dt>Prix</dt><dd>{AD_BILLING[c.billing]}<small>{fmtMoney(c.bid, cur)}</small></dd></div>
              {c.keywords?.length ? <div><dt>Mots-clés</dt><dd>{c.keywords.join(', ')}</dd></div> : null}
              {staff && c.is_boost && c.status !== 'draft' ? <div><dt>Validation</dt><dd>{c.auto_approved ? 'Automatique' : c.status === 'pending' ? 'À faire' : 'Par l’équipe'}</dd></div> : null}
            </dl>
          </section>
          <section className="g-card">
            <div className="g-card-head"><div><h2>L’annonce</h2></div></div>
            {c.banner ? <img src={publicUrl('store-assets', c.banner)} alt="" style={{ width: '100%', borderRadius: 12, display: 'block' }} />
              : <AdPreview store={{ name: c.store_name, logo_path: c.store_logo }} product={product} goal={c.goal ?? 'visits'} />}
          </section>
        </aside>
      </div>
    </>
  );
}
const Fig = ({ v, l, x }) => <div><b>{v}</b><small>{l}</small>{x}</div>;
