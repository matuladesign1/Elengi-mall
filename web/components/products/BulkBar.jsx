'use client';
// Barre d'actions pour les lignes cochées d'un tableau : tout cocher, confirmer avant de supprimer, motif quand il en faut un.
import { useEffect, useState } from 'react';
import Icon from '@/components/console/Icon';

export default function BulkBar({ form, actions, one = 'produit', many = 'produits' }) {
  const [n, setN] = useState(0);
  const [all, setAll] = useState(0);
  const [reason, setReason] = useState('');
  useEffect(() => {
    const el = document.getElementById(form);
    if (!el) return undefined;
    const boxes = () => [...el.querySelectorAll('input[name="ids"]')];
    const count = () => { const b = boxes(); setAll(b.length); setN(b.filter((x) => x.checked).length); };
    count(); el.addEventListener('change', count);
    return () => el.removeEventListener('change', count);
  }, [form]);
  const toggle = (on) => { const el = document.getElementById(form); el.querySelectorAll('input[name="ids"]').forEach((x) => { x.checked = on; }); setN(on ? all : 0); };
  if (!all) return null;
  return (
    <div className={`p-bulk${n ? ' on' : ''}`}>
      <label><input type="checkbox" checked={n > 0 && n === all} ref={(x) => { if (x) x.indeterminate = n > 0 && n < all; }} onChange={(e) => toggle(e.target.checked)} /> {n ? `${n} ${n > 1 ? many : one} ${n > 1 ? 'choisis' : 'choisi'}` : 'Tout choisir'}</label>
      {n ? (
        <span className="m-actions">
          {actions.some((a) => a.reason) ? <input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif (envoyé au vendeur)" maxLength={300} aria-label="Motif" /> : null}
          {actions.map((a) => (
            <button key={a.value} className={`m-btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}`} type="submit" name="action" value={a.value} disabled={a.reason && !reason.trim()}
              onClick={(e) => { if (a.confirm && !window.confirm(a.confirm.replace('{n}', `${n} ${n > 1 ? many : one}`))) e.preventDefault(); }}>
              {a.icon ? <Icon name={a.icon} size={15} /> : null}{a.label}</button>
          ))}
        </span>
      ) : null}
    </div>
  );
}
