'use client';
// Booster un produit ou la boutique, sur une seule page : aperçu, objectif, audience, durée et budget avec résultats estimés,
// paiement, puis « Booster maintenant ». Mêmes règles que dans l'application : tout est calculé et contrôlé par la base.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import Icon from '@/components/console/Icon';
import AdPreview from './AdPreview';
import PayBox from './PayBox';
import { GOALS, budgetSteps, count, dayShort, nearest, plural, range2 } from '@/lib/ads';
import { fmtMoney } from '@/lib/finance';

const sb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const num = (v) => Number(v) || 0;

export default function BoostForm({ d, productId = null, pay = {}, home = '/vendeur/publicite' }) {
  const router = useRouter();
  const cfg = d.cfg ?? {}; const last = d.last ?? {}; const p = d.product; const store = d.store;
  const min = num(cfg.min_daily) || 1, max = num(cfg.max_daily) || 500, maxDays = num(cfg.max_days) || 30;
  const steps = useMemo(() => budgetSteps(min, max), [min, max]);
  const [goal, setGoal] = useState(GOALS[last.goal] && (p || last.goal !== 'orders') ? last.goal : 'auto');
  const [aud, setAud] = useState(last.audience?.type ? last.audience : { type: 'auto' });
  const [daily, setDaily] = useState(Math.min(max, Math.max(min, num(last.daily) || 2)));
  const [days, setDays] = useState(Math.min(maxDays, Math.max(1, num(last.days) || 5)));
  const [kind, setKind] = useState('feed');
  const [city, setCity] = useState('');
  const [est, setEst] = useState(null);
  const [draft, setDraft] = useState(last.id ?? null);
  const [missing, setMissing] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const payRef = useRef(null);

  const total = Math.round(daily * days * 100) / 100;
  const avail = Math.max(0, num(d.available));
  const due = Math.max(0, Math.round((total - avail) * 100) / 100);
  const custom = aud.type === 'custom';
  const emptyCustom = custom && !(aud.countries?.length || aud.cities?.length || aud.categories?.length);
  const end = new Date(Date.now() + days * 864e5);

  // Estimation : la base la recalcule à chaque changement
  useEffect(() => {
    if (emptyCustom) { setEst({ invalid: 'Choisissez au moins un pays, une ville ou un centre d’intérêt.' }); return undefined; }
    let live = true;
    const t = setTimeout(async () => {
      const { data } = await sb().rpc('boost_estimate', { p_store: store.id, p_goal: goal, p_audience: aud, p_daily: daily, p_days: days });
      if (live) setEst(data ?? null);
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [goal, aud, daily, days, store.id, emptyCustom]);
  useEffect(() => { setMissing(0); setErr(''); }, [goal, aud, daily, days]);

  async function launch() {
    if (busy || emptyCustom) return;
    setBusy(true); setErr('');
    const { data, error } = await sb().rpc('boost_launch', { p_store: store.id, p_product: productId, p_goal: goal, p_audience: aud, p_daily: daily, p_days: days, p_id: draft });
    if (error) {
      setBusy(false);
      if (/^[0-9a-f-]{36}$/.test(error.hint ?? '')) { router.push(`${home}/${error.hint}`); return; }
      setErr(error.code === 'PGRST202' ? 'Le Boost arrive bientôt sur votre compte.' : error.message); return;
    }
    if (data?.id) setDraft(data.id);
    if (['active', 'pending'].includes(data?.status)) { router.push(`${home}/${data.id}?lance=${data.status}`); return; }
    setBusy(false); setMissing(num(data?.missing));
    if (num(data?.missing) > 0) setTimeout(() => payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }
  const flip = (k, v) => setAud((a) => { const l = a[k] ?? []; return { ...a, [k]: l.includes(v) ? l.filter((x) => x !== v) : [...l, v] }; });
  const addCity = () => { const v = city.trim(); if (v && !(aud.cities ?? []).some((x) => x.toLowerCase() === v.toLowerCase())) flip('cities', v); setCity(''); };
  const cities = [...new Set([...(d.cities ?? []).map((x) => x.city), ...(aud.cities ?? [])])];
  const cityN = (c) => (d.cities ?? []).find((x) => x.city.toLowerCase() === c.toLowerCase())?.n;
  const i = nearest(steps, daily);

  return (
    <div className="ad-wrap">
      <div className="ad-main">
        <section className="g-card">
          <div className="g-card-head"><div><h2>Objectif</h2><span className="g-sub">Que voulez-vous obtenir ?</span></div></div>
          <div className="ad-opts" role="radiogroup" aria-label="Objectif">
            {Object.entries(GOALS).filter(([k]) => p || k !== 'orders').map(([k, g]) => <Opt key={k} name="goal" on={goal === k} icon={g.icon} title={g.fr} sub={g.sub} badge={k === 'auto'} onPick={() => setGoal(k)} />)}
          </div>
        </section>

        <section className="g-card">
          <div className="g-card-head"><div><h2>À qui la montrer</h2></div></div>
          <div className="ad-opts" role="radiogroup" aria-label="Audience">
            <Opt name="aud" on={aud.type === 'auto'} icon="spark" title="Audience Elengi" badge sub="Elengi Mall trouve les clients qui s’intéressent à ce type de produit." onPick={() => setAud({ type: 'auto' })} />
            <Opt name="aud" on={aud.type === 'warm'} icon="heart" title="Ceux qui connaissent votre boutique" sub={`Abonnés, visiteurs, clients et discussions · ${plural(d.people?.warm, 'personne')}`} onPick={() => setAud({ type: 'warm' })} />
            <Opt name="aud" on={custom} icon="sliders" title="Audience personnalisée" sub="Choisissez les pays, les villes et les centres d’intérêt." onPick={() => setAud((a) => (a.type === 'custom' ? a : { type: 'custom', countries: [], cities: [], categories: [] }))} />
          </div>
          {custom ? (
            <div className="ad-custom">
              <p className="g-note">L’annonce est montrée à ceux qui remplissent tous les critères choisis. Le nombre indique les visiteurs actifs sur 28 jours.</p>
              <h3>Pays</h3>
              <div className="ad-tags">{(d.countries ?? []).map((x) => <Tag key={x.code} on={!!aud.countries?.includes(x.code)} onClick={() => flip('countries', x.code)}>{x.name?.fr ?? x.code}{x.n ? ` · ${count(x.n)}` : ''}</Tag>)}</div>
              <h3>Villes</h3>
              <div className="ad-tags">{cities.map((c) => <Tag key={c} on={!!aud.cities?.includes(c)} onClick={() => flip('cities', c)}>{c}{cityN(c) ? ` · ${count(cityN(c))}` : ''}</Tag>)}
                <input value={city} onChange={(e) => setCity(e.target.value)} onBlur={addCity} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCity(); } }} placeholder="Ajouter une ville" aria-label="Ajouter une ville" maxLength={60} /></div>
              <h3>Intéressés par</h3>
              <div className="ad-tags">{(d.categories ?? []).map((x) => <Tag key={x.id} on={!!aud.categories?.includes(x.id)} onClick={() => flip('categories', x.id)}>{x.name?.fr}</Tag>)}</div>
            </div>
          ) : null}
        </section>

        <section className="g-card">
          <div className="g-card-head"><div><h2>Durée et budget</h2></div></div>
          <div className="ad-dur">
            <div><b>{plural(days, 'jour')}</b><small>Se termine le {dayShort(end, true)}</small></div>
            <div className="ad-step"><button type="button" onClick={() => setDays(Math.max(1, days - 1))} disabled={days <= 1} aria-label="Un jour de moins"><Icon name="minus" size={16} /></button>
              <input type="number" min={1} max={maxDays} value={days} onChange={(e) => setDays(Math.min(maxDays, Math.max(1, Math.round(num(e.target.value)) || 1)))} aria-label="Nombre de jours" />
              <button type="button" onClick={() => setDays(Math.min(maxDays, days + 1))} disabled={days >= maxDays} aria-label="Un jour de plus"><Icon name="plus" size={16} /></button></div>
          </div>
          <div className="ad-tags">{[3, 5, 7, 14, 30].filter((x) => x <= maxDays).map((x) => <Tag key={x} on={days === x} onClick={() => setDays(x)}>{x} jours</Tag>)}</div>
          <div className="ad-budget">
            <strong>{fmtMoney(daily, 'USD')}</strong><small>par jour</small>
            <div className="ad-range"><button type="button" onClick={() => setDaily(steps[Math.max(0, i - 1)])} aria-label="Moins"><Icon name="minus" size={16} /></button>
              <input type="range" min={0} max={steps.length - 1} value={i} onChange={(e) => setDaily(steps[Number(e.target.value)])} aria-label="Budget par jour" aria-valuetext={fmtMoney(daily, 'USD')} style={{ '--p': `${steps.length > 1 ? (i / (steps.length - 1)) * 100 : 0}%` }} />
              <button type="button" onClick={() => setDaily(steps[Math.min(steps.length - 1, i + 1)])} aria-label="Plus"><Icon name="plus" size={16} /></button></div>
          </div>
        </section>
      </div>

      <aside className="ad-side">
        <section className="g-card">
          <div className="g-card-head"><div><h2>Aperçu</h2></div>
            {p ? <div className="ad-seg" role="tablist"><button type="button" role="tab" aria-selected={kind === 'feed'} onClick={() => setKind('feed')}>Accueil</button><button type="button" role="tab" aria-selected={kind === 'search'} onClick={() => setKind('search')}>Recherche</button></div> : null}</div>
          <AdPreview store={store} product={p} goal={goal} kind={kind} />
        </section>

        <section className="g-card">
          <div className="g-card-head"><div><h2>Résultats estimés</h2><span className="g-sub">Sur {plural(days, 'jour')}</span></div></div>
          {!est ? <p className="g-note">Calcul…</p> : est.invalid ? <p className="g-note">{est.invalid}</p> : (
            <>
              <div className="ad-est"><div><b>{range2(est.reach_low, est.reach_high)}</b><small>personnes atteintes</small></div>
                <div><b>{goal === 'awareness' ? range2(est.views_low, est.views_high) : range2(est.clicks_low, est.clicks_high)}</b><small>{goal === 'awareness' ? 'affichages' : 'visites'}</small></div></div>
              <p className="ad-fine">Calculé sur {plural(est.people, 'visiteur actif', 'visiteurs actifs')} ces 28 derniers jours dans cette audience. {est.small ? 'Elle est encore petite : tout le budget ne sera peut-être pas dépensé, et le reste reviendra à votre crédit.' : 'Ce n’est pas une promesse : le résultat dépend aussi de votre photo et de votre prix.'}</p>
            </>
          )}
        </section>

        <section className="g-card" ref={payRef}>
          <div className="g-card-head"><div><h2>Paiement</h2></div></div>
          <dl className="ad-sum">
            <div><dt>Budget ({fmtMoney(daily, 'USD')} × {plural(days, 'jour')})</dt><dd>{fmtMoney(total, 'USD')}</dd></div>
            <div><dt>Votre crédit Elengi Ads</dt><dd>− {fmtMoney(Math.min(avail, total), 'USD')}</dd></div>
            <div className="t"><dt>À payer maintenant</dt><dd>{fmtMoney(due, 'USD')}</dd></div>
          </dl>
          <p className="ad-fine">{goal === 'awareness' ? `Vous payez ${fmtMoney(cfg.cpm, 'USD')} pour 1 000 affichages réels.` : `Vous payez ${fmtMoney(cfg.cpc, 'USD')} par visite réelle, jamais les affichages.`} Ce qui n’est pas dépensé revient à votre crédit.</p>
          {err ? <p className="w-warn" role="alert">{err}</p> : null}
          {missing > 0 ? (d.is_owner
            ? <PayBox storeId={store.id} campaign={draft} amount={missing} min={num(d.min_topup) || 1} pay={pay} title={`Il manque ${fmtMoney(missing, 'USD')} sur votre crédit. Dès le paiement confirmé, le boost part tout seul.`} home={home} />
            : <p className="w-warn">Il manque {fmtMoney(missing, 'USD')} de crédit : demandez au propriétaire de la boutique de recharger.</p>)
            : <button type="button" className="m-btn primary ad-go" onClick={launch} disabled={busy || emptyCustom}><Icon name="trend" size={18} />{busy ? 'Lancement…' : `Booster maintenant · ${fmtMoney(total, 'USD')}`}</button>}
          <p className="ad-fine">L’annonce porte la mention « Sponsorisé ». Vous pouvez l’arrêter quand vous voulez.</p>
        </section>
      </aside>
    </div>
  );
}

function Opt({ name, on, icon, title, sub, badge, onPick }) {
  return (
    <label className={`ad-opt${on ? ' on' : ''}`}>
      <input type="radio" name={name} checked={on} onChange={onPick} />
      <span className="ad-opt-ic"><Icon name={icon} size={19} /></span>
      <span className="ad-opt-t"><b>{title}{badge ? <em>Recommandé</em> : null}</b><small>{sub}</small></span>
    </label>
  );
}
function Tag({ on, onClick, children }) {
  return <button type="button" className={`ad-tag${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>{on ? <Icon name="check" size={13} /> : null}{children}</button>;
}
