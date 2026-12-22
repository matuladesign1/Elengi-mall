// Console publicitaire (migrations 0025 et 0031) : vue d'ensemble, publicités à valider, toutes les publicités, annonceurs,
// recharges à encaisser et réglages du Boost. Valider ou retirer : marketing.manage. Encaisser : payments.manage. Prix : monetization.manage.
import { staffPage } from '@/lib/supabase-server';
import { Flash, Back } from '@/components/ui';
import { Pager, hrefWith } from '@/components/console/Module';
import { Delta, Kpi } from '@/components/console/Dash';
import { AreaCompare, HBars, Takeaway } from '@/components/console/Charts';
import Icon from '@/components/console/Icon';
import BulkBar from '@/components/products/BulkBar';
import AdPreview from '@/components/ads/AdPreview';
import { AdThumb, Delivery, whenText } from '@/components/ads/Delivery';
import { publicUrl } from '@/lib/media';
import { fmtMoney, AD_BILLING, AD_STATUS, PAY_METHODS, ctr } from '@/lib/finance';
import { GOALS, adsInsights, audienceText, count, dayShort, goalName, mainResult, plural } from '@/lib/ads';
import { reviewAdCampaign, confirmAdTopup, voidAdTopup, bulkAds, saveBoostSettings } from '@/app/actions';

export const metadata = { title: 'Elengi Ads' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/publicite', SIZE = 50;
const METHODS = ['bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'other'];
const T = { vsPrev: 'par rapport à la période précédente', new: 'Nouveau', locale: 'fr-FR' };
const SORTS = [['recent', 'Plus récentes'], ['spend', 'Dépense'], ['clicks', 'Visites'], ['ctr', 'Taux de clic'], ['orders', 'Commandes'], ['ending', 'Fin proche']];
const one = (v) => (typeof v === 'string' ? v.trim() : '');

export default async function AdminAds({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage(['payments.read', 'marketing.manage']);
  const mkt = s.can('marketing.manage'), pay = s.can('payments.manage'), money = s.can('monetization.manage');
  const vue = ['valider', 'publicites', 'annonceurs', 'recharges', 'reglages'].includes(sp.vue) ? sp.vue : '';
  const days = ['7', '28', '90'].includes(sp.jours) ? Number(sp.jours) : 28;
  const { data: o, error } = await s.supabase.rpc('admin_ads_overview', { p_days: days });
  const todo = o?.todo ?? {};
  const tab = (k, l, n) => <a key={k} href={hrefWith(here, {}, { vue: k, jours: sp.jours })} aria-current={vue === k ? 'page' : undefined}>{l}{n ? <span>{n}</span> : null}</a>;
  return (
    <>
      <div className="g-head"><div><h1>Elengi Ads</h1><p>Les vendeurs paient d’avance, choisissent un budget, et l’annonce s’arrête toute seule à ce budget. Toutes portent la mention « Sponsorisé ».</p></div>
        {['', 'annonceurs'].includes(vue) ? <nav className="ad-seg" aria-label="Période">{[7, 28, 90].map((x) => <a key={x} href={hrefWith(here, { vue }, { jours: x })} aria-current={days === x ? 'true' : undefined}>{x} jours</a>)}</nav> : null}</div>
      <nav className="ad-tabs" aria-label="Rubriques">{tab('', 'Vue d’ensemble')}{tab('valider', 'À valider', todo.pending)}{tab('publicites', 'Publicités')}{tab('annonceurs', 'Annonceurs')}{tab('recharges', 'Recharges', todo.topups)}{tab('reglages', 'Réglages')}</nav>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.code === 'PGRST202' ? 'La console publicitaire arrive dans quelques instants.' : error.message}</p> : null}
      {!o ? null : vue === 'valider' ? <Review s={s} mkt={mkt} /> : vue === 'publicites' ? <Campaigns s={s} sp={sp} mkt={mkt} /> : vue === 'annonceurs' ? <Advertisers s={s} sp={sp} days={days} />
        : vue === 'recharges' ? <Topups s={s} pay={pay} /> : vue === 'reglages' ? <Settings cfg={o.cfg} manage={money} /> : <Overview o={o} days={days} jours={sp.jours} />}
    </>
  );
}

// ---------- Vue d'ensemble ----------
function Overview({ o, days, jours }) {
  const k = o.kpis ?? {}, todo = o.todo ?? {}, daily = o.daily ?? [];
  const serie = (key) => daily.map((x) => Number(x[key]) || 0);
  const to = (vue, extra = {}) => hrefWith(here, {}, { vue, ...extra });
  const kpi = (id, icon, title, value, key, foot, href, series) => <Kpi key={id} id={id} icon={icon} title={title} value={value} foot={foot} href={href} t={T} k={{ value: k[key], prev: k[`${key}_prev`], series: series ?? undefined }} />;
  const half = Math.ceil(daily.length / 2);
  const notes = adsInsights(o);
  const surfaces = (o.surfaces ?? []).filter((x) => Number(x.impressions) > 0), countries = (o.countries ?? []).filter((x) => Number(x.impressions) > 0);
  const goals = (o.goals ?? []).filter((x) => Number(x.spend) > 0 || Number(x.impressions) > 0);
  const hot = [
    ['valider', {}, todo.pending, 'à valider'], ['recharges', {}, todo.topups, `à encaisser · ${fmtMoney(todo.topups_amount, 'USD')}`],
    ['publicites', { etat: 'limited' }, todo.limited, 'à diffusion limitée'], ['publicites', { etat: 'active', tri: 'ending' }, todo.ending, 'se terminent sous 24 h'],
    ['publicites', { etat: 'active' }, todo.active, 'en cours'], ['publicites', { etat: 'paused' }, todo.paused, 'en pause'],
  ];
  return (
    <>
      <div className="g-pending ad-todo">{hot.map(([v, x, n, l], i) => <a key={l} className={Number(n) > 0 && i < 4 ? 'hot' : undefined} href={to(v, x)}><b>{count(n)}</b><span>{l}</span></a>)}</div>
      <div className="g-kpis four">
        {kpi('spend', 'wallet', 'Dépense des vendeurs', fmtMoney(k.spend, 'USD'), 'spend', `Encaissé depuis le début : ${fmtMoney(o.money?.revenue_total, 'USD')}`, to('publicites', { tri: 'spend' }), serie('spend'))}
        {kpi('clicks', 'eye', 'Visites', count(k.clicks), 'clicks', `${count(k.impressions)} affichages · ${ctr(k.clicks, k.impressions)}`, to('publicites', { tri: 'clicks' }), serie('clicks'))}
        {kpi('orders', 'cart', 'Commandes payées', count(k.orders), 'orders', `${fmtMoney(k.revenue, 'USD')} de ventes · ${plural(k.messages, 'message')}`, to('publicites', { tri: 'orders' }))}
        {kpi('topups', 'card', 'Recharges encaissées', fmtMoney(k.topups, 'USD'), 'topups', `${plural(k.advertisers, 'annonceur')} · ${plural(k.launched, 'lancement')}`, to('recharges'))}
      </div>
      <div className="g-grid">
        <section className="g-card g-c8">
          <div className="g-card-head"><div><h2>Dépense par jour</h2><span className="g-sub">Boost et campagnes détaillées</span></div>
            <div className="g-legend"><span><i style={{ background: 'var(--c-primary)' }} />Total</span><span><i style={{ background: 'var(--c-prev)' }} />Dont Boost</span></div></div>
          {Number(k.spend) > 0 ? <AreaCompare points={daily.map((x) => ({ day: x.d, cur: x.spend, prev: x.boost }))} format={(v) => fmtMoney(v, 'USD')} labels={{ cur: 'Total', prev: 'Dont Boost' }} /> : <p className="g-note">Aucune dépense sur cette période.</p>}
          {notes.map((t) => <Takeaway key={t}>{t}</Takeaway>)}
        </section>
        <section className="g-card g-c4">
          <div className="g-card-head"><div><h2>Argent</h2></div></div>
          <dl className="ad-sum">
            <div><dt>Dépensé ({days} jours)</dt><dd>{fmtMoney(k.spend, 'USD')} <Delta cur={k.spend} prev={k.spend_prev} t={T} /></dd></div>
            <div><dt>Coût moyen d’une visite</dt><dd>{Number(k.clicks) > 0 ? fmtMoney(Number(k.spend) / Number(k.clicks), 'USD') : '—'}</dd></div>
            <div><dt>Crédit payé, pas encore dépensé</dt><dd>{fmtMoney(o.money?.credit_owed, 'USD')}</dd></div>
            <div><dt>Réservé par les publicités en cours</dt><dd>{fmtMoney(o.reserved, 'USD')}</dd></div>
          </dl>
        </section>
        <section className="g-card g-c4">
          <div className="g-card-head"><div><h2>Par objectif</h2><span className="g-sub">En dépense</span></div></div>
          {goals.length ? <HBars items={goals.map((x) => ({ label: goalName(x.key), value: Number(x.spend), sub: `${plural(x.campaigns, 'publicité')} · ${plural(x.clicks, 'visite')}` }))} format={(v) => fmtMoney(v, 'USD')} /> : <p className="g-note">Rien sur cette période.</p>}
        </section>
        <section className="g-card g-c4">
          <div className="g-card-head"><div><h2>Par endroit</h2><span className="g-sub">En affichages</span></div></div>
          {surfaces.length ? <HBars items={surfaces.slice(0, 7).map((x) => ({ label: x.name?.fr ?? x.key, value: Number(x.impressions), sub: `${plural(x.clicks, 'visite')} · ${ctr(x.clicks, x.impressions)}` }))} format={count} /> : <p className="g-note">Rien sur cette période.</p>}
        </section>
        <section className="g-card g-c4">
          <div className="g-card-head"><div><h2>Par pays</h2><span className="g-sub">En personnes atteintes</span></div></div>
          {countries.length ? <HBars items={countries.slice(0, 7).map((x) => ({ label: x.name?.fr ?? x.key, value: Number(x.reach), sub: `${count(x.impressions)} affichages` }))} format={count} /> : <p className="g-note">Rien sur cette période.</p>}
        </section>
        <section className="g-card g-c12">
          <div className="g-card-head"><div><h2>Meilleures publicités</h2><span className="g-sub">Sur {days} jours, par dépense</span></div><a className="g-link" href={to('publicites', { tri: 'spend' })}>Toutes les publicités</a></div>
          {o.top_campaigns?.length ? <div className="ad-list">{o.top_campaigns.map((c) => <AdLine key={c.id} c={c} spend={c.period_spend} clicks={c.period_clicks} imp={c.period_impressions} />)}</div> : <p className="g-note">Aucune publicité diffusée sur cette période.</p>}
        </section>
      </div>
    </>
  );
}
function AdLine({ c, spend = c.spent, clicks = c.clicks, imp = c.impressions, box = false }) {
  const r = mainResult(c);
  return (
    <div className="ad-row adm">
      {box ? <input type="checkbox" name="ids" value={c.id} aria-label={`Choisir ${c.title}`} /> : null}
      <AdThumb c={c} />
      <span className="ad-row-t"><a href={`${here}/${c.id}`}><b>{c.title || c.name || 'Publicité'}</b></a><small>{c.store_name} · {c.is_boost ? goalName(c.goal) : c.placement_name?.fr}</small><span><Delivery c={c} /> <small>{whenText(c)}</small></span></span>
      <span className="ad-row-n"><b>{count(r.value)}</b><small>{r.label}</small></span>
      <span className="ad-row-n w"><b>{ctr(clicks, imp)}</b><small>{count(imp)} affichages</small></span>
      <span className="ad-row-n"><b>{fmtMoney(spend, c.currency)}</b><small>sur {fmtMoney(c.budget, c.currency)}</small></span>
    </div>
  );
}

// ---------- À valider ----------
async function Review({ s, mkt }) {
  const { data: d } = await s.supabase.rpc('admin_ads_list', { p_status: 'pending', p_limit: 60 });
  const rows = d?.rows ?? [], back = `${here}?vue=valider`;
  if (!rows.length) return <section className="g-card"><p className="g-note">Aucune publicité en attente. Les boosts qui respectent les règles partent tout seuls ; les autres arrivent ici.</p></section>;
  return (
    <>
      <p className="g-note">Vérifiez la photo, le titre et le prix : rien de trompeur, rien d’interdit. Le vendeur ne perd aucun jour payé pendant l’attente.</p>
      <div className="ad-review">{rows.map((c) => (
        <section key={c.id} className="g-card">
          {c.banner ? <img src={publicUrl('store-assets', c.banner)} alt="" className="ad-banner" /> : <AdPreview store={{ name: c.store_name, logo_path: c.store_logo }} goal={c.goal ?? 'visits'} product={c.product_id ? { title: c.title, image: c.image, price_min: c.price_min, price_max: c.price_max, currency: c.price_currency } : null} />}
          <dl className="ad-sum">
            <div><dt>Boutique</dt><dd><a href={`/admin/boutiques/${c.store_id}`}>{c.store_name}</a></dd></div>
            <div><dt>{c.is_boost ? 'Objectif' : 'Emplacement'}</dt><dd>{c.is_boost ? goalName(c.goal) : c.placement_name?.fr}</dd></div>
            {c.is_boost ? <div><dt>Audience</dt><dd>{audienceText(c.audience, {})}</dd></div> : null}
            {c.keywords?.length ? <div><dt>Mots-clés</dt><dd>{c.keywords.join(', ')}</dd></div> : null}
            <div><dt>Budget</dt><dd>{fmtMoney(c.budget, c.currency)}{c.daily_budget ? <small>{fmtMoney(c.daily_budget, c.currency)} par jour</small> : null}</dd></div>
            <div><dt>Envoyée</dt><dd>{dayShort(c.submitted_at ?? c.created_at, true)}</dd></div>
          </dl>
          <div className="m-actions"><a className="m-btn" href={`${here}/${c.id}`}>Détail</a>{c.product_id ? <a className="m-btn" href={`/p/${c.product_id}`} target="_blank" rel="noreferrer">Fiche produit</a> : null}
            {mkt ? <form action={reviewAdCampaign}><Back to={back} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="approve" /><button className="m-btn primary" type="submit"><Icon name="check" size={15} />Accepter</button></form> : null}</div>
          {mkt ? <form action={reviewAdCampaign} className="ad-refuse"><Back to={back} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="reject" /><input name="reason" placeholder="Motif du refus (envoyé au vendeur)" required maxLength={300} aria-label="Motif du refus" /><button className="m-btn" type="submit">Refuser</button></form> : null}
        </section>
      ))}</div>
    </>
  );
}

// ---------- Toutes les publicités ----------
async function Campaigns({ s, sp, mkt }) {
  const f = { etat: [...Object.keys(AD_STATUS), 'limited'].includes(sp.etat) ? sp.etat : '', type: ['boost', 'classic'].includes(sp.type) ? sp.type : '', objectif: GOALS[sp.objectif] ? sp.objectif : '', q: one(sp.q).slice(0, 80), tri: SORTS.some(([k]) => k === sp.tri) ? sp.tri : '' };
  const page = Math.max(1, Number.parseInt(sp.p, 10) || 1);
  const { data: d, error } = await s.supabase.rpc('admin_ads_list', { p_status: f.etat || null, p_kind: f.type || null, p_goal: f.objectif || null, p_search: f.q || null, p_sort: f.tri || 'recent', p_limit: SIZE, p_offset: (page - 1) * SIZE });
  const rows = d?.rows ?? [], n = d?.counts ?? {}, params = { vue: 'publicites', ...f };
  const all = Object.values(n).reduce((a, x) => a + Number(x), 0);
  return (
    <>
      <div className="m-toolbar">
        <form method="get" action={here} role="search" className="ad-filters"><input type="hidden" name="vue" value="publicites" />{f.etat ? <input type="hidden" name="etat" value={f.etat} /> : null}
          <input type="search" name="q" defaultValue={f.q} placeholder="Boutique, produit, SKU" aria-label="Rechercher" />
          <select name="type" defaultValue={f.type} aria-label="Type"><option value="">Tous les types</option><option value="boost">Boost</option><option value="classic">Campagne détaillée</option></select>
          <select name="objectif" defaultValue={f.objectif} aria-label="Objectif"><option value="">Tous les objectifs</option>{Object.entries(GOALS).map(([k, g]) => <option key={k} value={k}>{g.fr}</option>)}</select>
          <select name="tri" defaultValue={f.tri} aria-label="Trier par">{SORTS.map(([k, l]) => <option key={k} value={k === 'recent' ? '' : k}>{l}</option>)}</select>
          <button className="m-btn" type="submit">Appliquer</button></form>
        <span style={{ flex: 1 }} /><a className="m-btn" href={hrefWith(`${here}/export`, { ...f })}><Icon name="download" size={16} />Exporter (CSV)</a>
      </div>
      <nav className="m-filters ad-states" aria-label="États">{[['', 'Toutes', all], ...Object.entries(AD_STATUS).map(([k, [l]]) => [k, l, n[k]]), ['limited', 'Diffusion limitée']].filter(([k, , x]) => !k || x || k === 'limited' || f.etat === k).map(([k, l, x]) => <a key={k} href={hrefWith(here, params, { etat: k, p: null })} aria-current={f.etat === k ? 'true' : undefined}>{l}{x ? ` · ${x}` : ''}</a>)}</nav>
      {error ? <p className="w-warn">{error.message}</p> : null}
      <section className="g-card">
        {rows.length ? (
          <form action={bulkAds} id="campagnes"><Back to={hrefWith(here, params, { p: page > 1 ? page : null })} />
            {mkt ? <BulkBar form="campagnes" one="publicité" many="publicités" actions={[{ value: 'approve', label: 'Accepter', primary: true }, { value: 'pause', label: 'Suspendre' }, { value: 'resume', label: 'Relancer' }, { value: 'reject', label: 'Refuser', reason: true }, { value: 'end', label: 'Retirer', danger: true, reason: true, confirm: 'Retirer {n} ? Le budget non dépensé revient au crédit du vendeur, qui reçoit votre motif.' }]} /> : null}
            <div className="ad-list">{rows.map((c) => <AdLine key={c.id} c={c} box={mkt} />)}</div>
          </form>
        ) : <p className="g-note">Aucune publicité ne correspond.</p>}
        {d?.total > SIZE ? <Pager lang="fr" base={here} params={params} page={page} count={d.total} size={SIZE} /> : null}
      </section>
    </>
  );
}

// ---------- Annonceurs ----------
async function Advertisers({ s, sp, days }) {
  const q = one(sp.q).slice(0, 80);
  const { data } = await s.supabase.rpc('admin_ads_advertisers', { p_days: days, p_search: q || null });
  const rows = Array.isArray(data) ? data : [];
  return (
    <>
      <div className="m-toolbar"><form method="get" action={here} role="search"><input type="hidden" name="vue" value="annonceurs" />{sp.jours ? <input type="hidden" name="jours" value={days} /> : null}<input type="search" name="q" defaultValue={q} placeholder="Nom de la boutique" aria-label="Rechercher une boutique" /></form></div>
      <div className="m-tablewrap"><table className="m-table m-figs">
        <thead><tr><th>Boutique</th><th className="num">Dépense ({days} j)</th><th className="num">Visites</th><th className="num">Commandes</th><th className="num">Ventes</th><th className="num">Crédit</th><th className="num">Réservé</th><th className="num">Publicités</th><th className="num">Total rechargé</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td><a href={`/admin/boutiques/${r.id}`}>{r.name}</a><small className="sub">{r.city ?? ''}</small></td><td className="num"><b>{fmtMoney(r.spend, 'USD')}</b></td><td className="num">{count(r.clicks)}<small className="sub">{ctr(r.clicks, r.impressions)}</small></td><td className="num">{count(r.orders)}</td>
            <td className="num">{fmtMoney(r.revenue, 'USD')}</td><td className="num">{fmtMoney(r.credit, 'USD')}</td><td className="num">{fmtMoney(r.reserved, 'USD')}</td><td className="num"><a href={hrefWith(here, {}, { vue: 'publicites', q: r.name })}>{r.campaigns}</a>{r.active ? <small className="sub">{r.active} en cours</small> : null}</td><td className="num">{fmtMoney(r.topped_up, 'USD')}</td></tr>
        ))}{!rows.length ? <tr><td colSpan={9}>Aucun annonceur.</td></tr> : null}</tbody>
      </table></div>
    </>
  );
}

// ---------- Recharges ----------
async function Topups({ s, pay }) {
  const back = `${here}?vue=recharges`;
  const [{ data: open }, { data: done }] = await Promise.all([
    s.supabase.from('ad_topups').select('id, number, amount, currency, due_at, created_at, campaign_id, stores(name)').eq('status', 'open').order('created_at').limit(200),
    s.supabase.from('ad_topups').select('id, number, amount, currency, status, paid_at, payment_method, payment_ref, created_at, stores(name)').neq('status', 'open').order('created_at', { ascending: false }).limit(60),
  ]);
  return (
    <>
      <section className="g-card" style={{ marginBottom: 16 }}>
        <div className="g-card-head"><div><h2>À encaisser</h2><span className="g-sub">Virements et paiements manuels. Les paiements en ligne sont enregistrés tout seuls.</span></div></div>
        {(open ?? []).length ? <ul className="w-list">{open.map((t) => (
          <li key={t.id} className="w-item"><div className="w-item-head"><div><b><a href={`${here}/recharge/${t.id}`}>{t.number}</a> · {t.stores?.name}</b><small>À payer avant le {dayShort(t.due_at, true)}{t.campaign_id ? ' · lance un boost dès le paiement' : ''}</small></div><div className="w-item-amt"><b>{fmtMoney(t.amount, t.currency)}</b></div></div>
            {pay ? <><form action={confirmAdTopup} className="w-pay ad-topup"><Back to={back} /><input type="hidden" name="topup_id" value={t.id} /><select name="method" defaultValue="bank_transfer" aria-label="Moyen de paiement">{METHODS.map((m) => <option key={m} value={m}>{PAY_METHODS[m]}</option>)}</select>
              <input type="text" name="reference" placeholder="Référence de l’opération" required minLength={4} maxLength={120} /><input type="text" name="amount" inputMode="decimal" placeholder={`Montant reçu (${t.currency})`} required /><button className="m-btn primary" type="submit">Enregistrer le paiement</button></form>
              <form action={voidAdTopup} className="w-pay"><Back to={back} /><input type="hidden" name="topup_id" value={t.id} /><input type="text" name="reason" placeholder="Motif d’annulation" maxLength={300} /><button className="m-btn" type="submit">Annuler</button></form></> : null}</li>
        ))}</ul> : <p className="g-note">Aucune recharge en attente.</p>}
      </section>
      <div className="m-tablewrap"><table className="m-table"><thead><tr><th>Recharge</th><th>Boutique</th><th>Payée le</th><th>Moyen</th><th>État</th><th className="num">Montant</th></tr></thead>
        <tbody>{(done ?? []).map((t) => <tr key={t.id}><td><a href={`${here}/recharge/${t.id}`}>{t.number}</a></td><td>{t.stores?.name}</td><td>{t.paid_at ? dayShort(t.paid_at, true) : '—'}</td><td>{t.payment_method ? `${PAY_METHODS[t.payment_method] ?? t.payment_method}${t.payment_ref ? ` · ${t.payment_ref}` : ''}` : '—'}</td><td><span className={`pill ${t.status === 'paid' ? 'good' : 'neutral'}`}>{t.status === 'paid' ? 'Payée' : t.status === 'void' ? 'Annulée' : 'Expirée'}</span></td><td className="num">{fmtMoney(t.amount, t.currency)}</td></tr>)}{!(done ?? []).length ? <tr><td colSpan={6}>Aucune recharge.</td></tr> : null}</tbody></table></div>
    </>
  );
}

// ---------- Réglages ----------
function Settings({ cfg = {}, manage }) {
  const F = ({ name, label, hint, v, unit }) => <label>{label}<span className="ad-in"><input name={name} inputMode="decimal" defaultValue={String(v ?? '').replace('.', ',')} disabled={!manage} required /><i>{unit}</i></span>{hint ? <small>{hint}</small> : null}</label>;
  return (
    <div className="g-grid">
      <section className="g-card g-c8">
        <div className="g-card-head"><div><h2>Réglages du Boost</h2><span className="g-sub">Pour l’application, le navigateur et l’espace vendeur</span></div><span className={`pill ${cfg.enabled ? 'good' : 'neutral'}`}>{cfg.enabled ? 'Ouvert' : 'Fermé'}</span></div>
        <form action={saveBoostSettings} className="ad-set"><Back to={`${here}?vue=reglages`} />
          <label className="check"><input type="checkbox" name="enabled" defaultChecked={cfg.enabled} disabled={!manage} /> Le Boost est ouvert aux vendeurs</label>
          <h3>Prix</h3>
          <div className="ad-set-row"><F name="cpc" label="Une visite" v={cfg.cpc} unit="$" hint="Payée seulement quand quelqu’un ouvre l’annonce" /><F name="cpm" label="1 000 affichages" v={cfg.cpm} unit="$" hint="Objectif « Se faire connaître »" /></div>
          <h3>Limites</h3>
          <div className="ad-set-row"><F name="min_daily" label="Budget minimum par jour" v={cfg.min_daily} unit="$" /><F name="max_daily" label="Budget maximum par jour" v={cfg.max_daily} unit="$" /><F name="max_days" label="Durée maximum" v={cfg.max_days} unit="jours" /><F name="frequency" label="Affichages par personne et par jour" v={cfg.frequency} unit="max." hint="Évite de montrer trop souvent la même annonce" /></div>
          <h3>Validation</h3>
          <label className="check"><input type="checkbox" name="auto" defaultChecked={cfg.auto_approve} disabled={!manage} /> Lancer tout seul les boosts qui respectent les règles</label>
          <p className="ad-fine">Un boost passe quand même ici si son budget dépasse la limite ci-dessous, si le produit a été signalé, s’il a déjà été refusé, ou si l’équipe a retiré une publicité de cette boutique ces 90 derniers jours.</p>
          <div className="ad-set-row"><F name="manual_above" label="Toujours vérifier au-dessus de" v={cfg.manual_above} unit="$" /></div>
          {manage ? <button className="m-btn primary" type="submit">Enregistrer</button> : <p className="g-note">Seul un responsable de la monétisation peut changer ces réglages.</p>}
        </form>
      </section>
      <section className="g-card g-c4">
        <div className="g-card-head"><div><h2>Bannières, mots-clés et forfaits</h2></div></div>
        <p>Les campagnes détaillées ont leurs propres prix, emplacement par emplacement.</p>
        <a className="m-btn" href="/admin/monetisation/emplacements">Emplacements et tarifs</a>
      </section>
    </div>
  );
}
