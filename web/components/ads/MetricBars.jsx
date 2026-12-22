'use client';
// Visites, affichages ou dépense, jour par jour : une seule série à la fois, valeur exacte au toucher, chiffres en tableau.
import { useState } from 'react';
import { Bars } from '@/components/console/Charts';
import { fmtMoney } from '@/lib/finance';
import { count, dayShort } from '@/lib/ads';

const METRICS = [['clicks', 'Visites'], ['impressions', 'Affichages'], ['spend', 'Dépense']];
const long = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function MetricBars({ days = [], currency = 'USD', first = 'clicks', extra = null }) {
  const [m, setM] = useState(first);
  const rows = days.map((x) => ({ d: x.d ?? x.day, v: Number(x[m]) || 0 }));
  const format = (v) => (m === 'spend' ? fmtMoney(v, currency) : count(v));
  const any = rows.some((r) => r.v > 0);
  return (
    <>
      <div className="ad-seg" role="tablist" aria-label="Mesure">{[...METRICS, ...(extra ? [extra] : [])].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={m === k} onClick={() => setM(k)}>{l}</button>)}</div>
      {any ? <Bars items={rows.map((r) => ({ label: dayShort(`${r.d}T12:00:00Z`), value: r.v, full: long(r.d) }))} format={format} /> : <p className="g-note">Rien à montrer sur cette période.</p>}
    </>
  );
}
