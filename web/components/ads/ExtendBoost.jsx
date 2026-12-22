'use client';
// Ajouter des jours ou changer le budget par jour d'un boost en cours, avec le montant exact avant de valider.
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import Icon from '@/components/console/Icon';
import PayBox from './PayBox';
import { budgetSteps, dayShort, extendCost, nearest, plural } from '@/lib/ads';
import { fmtMoney } from '@/lib/finance';

export default function ExtendBoost({ c, cfg = {}, owner, pay, minTopup = 1 }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState(3);
  const [daily, setDaily] = useState(Number(c.daily_budget) || 2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [missing, setMissing] = useState(0);
  const steps = useMemo(() => budgetSteps(Number(cfg.min_daily) || 1, Number(cfg.max_daily) || 500), [cfg.min_daily, cfg.max_daily]);
  const i = nearest(steps, daily);
  const diff = extendCost(c, add, daily);
  const end = new Date(Math.max(Date.parse(c.ends_at), Date.now()) + add * 864e5);
  async function save() {
    setBusy(true); setErr(''); setMissing(0);
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const { data, error } = await db.rpc('boost_extend', { p_id: c.id, p_add_days: add, p_daily: daily });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    if (Number(data?.missing) > 0) { setMissing(Number(data.missing)); return; }
    setOpen(false); router.refresh();
  }
  if (!open) return <button type="button" className="m-btn primary" onClick={() => setOpen(true)}><Icon name="trend" size={16} />Ajouter du budget</button>;
  return (
    <div className="ad-extend">
      <div className="ad-dur"><div><b>{add ? `${plural(add, 'jour')} en plus` : 'Même date de fin'}</b><small>Fin le {dayShort(end, true)}</small></div>
        <div className="ad-step"><button type="button" onClick={() => setAdd(Math.max(0, add - 1))} disabled={!add} aria-label="Un jour de moins"><Icon name="minus" size={16} /></button><input type="number" min={0} max={30} value={add} onChange={(e) => setAdd(Math.min(30, Math.max(0, Math.round(Number(e.target.value)) || 0)))} aria-label="Jours en plus" />
          <button type="button" onClick={() => setAdd(Math.min(30, add + 1))} aria-label="Un jour de plus"><Icon name="plus" size={16} /></button></div></div>
      <div className="ad-budget"><strong>{fmtMoney(daily, 'USD')}</strong><small>par jour</small>
        <div className="ad-range"><button type="button" onClick={() => setDaily(steps[Math.max(0, i - 1)])} aria-label="Moins"><Icon name="minus" size={16} /></button>
          <input type="range" min={0} max={steps.length - 1} value={i} onChange={(e) => setDaily(steps[Number(e.target.value)])} aria-label="Budget par jour" aria-valuetext={fmtMoney(daily, 'USD')} style={{ '--p': `${(i / Math.max(1, steps.length - 1)) * 100}%` }} />
          <button type="button" onClick={() => setDaily(steps[Math.min(steps.length - 1, i + 1)])} aria-label="Plus"><Icon name="plus" size={16} /></button></div></div>
      <p className="ad-fine">{diff < -0.005 ? `${daily >= Number(c.daily_budget) ? 'Les jours passés ont coûté moins que prévu : rien à payer, et ' : ''}${fmtMoney(-diff, 'USD')} ${daily >= Number(c.daily_budget) ? 'reviennent' : 'reviendront'} à votre crédit.` : 'Pris sur votre crédit ; s’il en manque, vous payez juste après.'}</p>
      {err ? <p className="w-warn" role="alert">{err}</p> : null}
      {missing > 0 ? (owner ? <PayBox storeId={c.store_id} amount={missing} min={minTopup} pay={pay} title={`Il manque ${fmtMoney(missing, 'USD')} sur votre crédit. Rechargez, puis revenez ajouter le budget.`} /> : <p className="w-warn">Il manque {fmtMoney(missing, 'USD')} : demandez au propriétaire de la boutique de recharger.</p>) : null}
      <div className="m-actions"><button type="button" className="m-btn primary" onClick={save} disabled={busy}>{busy ? 'Enregistrement…' : diff > 0.005 ? `Ajouter ${fmtMoney(diff, 'USD')}` : 'Valider'}</button><button type="button" className="m-btn" onClick={() => setOpen(false)}>Annuler</button></div>
    </div>
  );
}
