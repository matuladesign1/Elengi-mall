// Console · Elengi Live : tableau de bord en temps réel (lives, spectateurs, cadeaux, pièces, signalements, retraits).
import Link from 'next/link';
import { staffPage } from '@/lib/supabase-server';
import { Stats } from '@/components/console/Module';
import LiveRefresh from '@/components/LiveRefresh';

export const metadata = { title: 'Elengi Live · Tableau de bord' };
export const dynamic = 'force-dynamic';
const usd = (v) => `${(Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $US`;
const nb = (v) => (Number(v) || 0).toLocaleString('fr-FR');

export default async function LiveDashboard() {
  const s = await staffPage(['live.manage', 'payments.read']);
  const [{ data: o, error }, { data: lives }] = await Promise.all([
    s.supabase.rpc('admin_live_overview'), s.supabase.rpc('admin_live_list', { p_status: 'live', p_search: null, p_limit: 10, p_offset: 0 }),
  ]);
  const max = Math.max(1, ...(o?.daily ?? []).map((d) => Number(d.gifts_usd) || 0));
  return (
    <>
      <div className="g-head"><div><h1>Elengi Live</h1>
        <p>Diffusions en direct des boutiques, cadeaux virtuels et pièces E. Chiffres calculés sur l’activité réelle, rafraîchis automatiquement.</p></div></div>
      <LiveRefresh every={20} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Stats items={[
        { label: 'Lives actifs', value: nb(o?.live_now) }, { label: 'Spectateurs en ce moment', value: nb(o?.viewers_now) },
        { label: 'Vendeurs en direct', value: nb(o?.sellers_live) }, { label: 'Lives programmés', value: nb(o?.scheduled) },
        { label: 'Cadeaux aujourd’hui', value: nb(o?.gifts_today), sub: usd(o?.gifts_value_today) },
        { label: 'Valeur des cadeaux (30 j)', value: usd(o?.gifts_value_30d), sub: `Commission ${usd(o?.commission_30d)}` },
        { label: 'Pièces vendues (30 j)', value: `${nb(o?.coins_sold_30d)} E`, sub: usd(o?.coins_revenue_30d) },
        { label: 'Pièces non dépensées', value: `${nb(o?.coins_outstanding)} E`, sub: `+ ${nb(o?.promo_outstanding)} E offertes` },
        { label: 'Commandes issues des lives (30 j)', value: nb(o?.orders_30d) },
        { label: 'Signalements ouverts', value: nb(o?.reports_open), sub: <Link href="/admin/live/signalements">Traiter</Link> },
        { label: 'Retraits à traiter', value: nb(o?.withdrawals_open), sub: <Link href="/admin/live/retraits">Ouvrir</Link> },
        { label: 'Achats de pièces à constater', value: nb(o?.coin_orders_open), sub: <Link href="/admin/live/coins">Ouvrir</Link> },
      ]} />
      <section className="g-card">
        <div className="g-card-head"><div><h2>14 derniers jours</h2><span className="g-sub">Lives lancés et valeur des cadeaux par jour</span></div></div>
        <div className="lv-bars">{(o?.daily ?? []).map((d) => (
          <div key={d.day} title={`${d.day} · ${d.lives} live(s) · ${usd(d.gifts_usd)}`}>
            <span style={{ height: `${Math.round((Number(d.gifts_usd) || 0) / max * 100)}%` }} /><small>{d.day.slice(8, 10)}</small><em>{d.lives}</em>
          </div>
        ))}</div>
      </section>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Lives en cours</h2></div><Link className="m-btn" href="/admin/live/en-cours">Tout voir</Link></div>
        {(lives ?? []).length ? (
          <ul className="g-list">{lives.map((l) => <li key={l.id}><Link href={`/live/${l.id}`} target="_blank">{l.title}</Link> · {l.store?.name} · 👁 {l.viewers_now} · {l.reports ? `${l.reports} signalement(s)` : 'aucun signalement'}</li>)}</ul>
        ) : <p className="g-note">Aucun live en ce moment.</p>}
      </section>
    </>
  );
}
