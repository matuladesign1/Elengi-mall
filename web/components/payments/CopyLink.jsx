'use client';
// Copie d'un lien de paiement (avec repli : le lien reste sélectionnable si le presse-papiers est refusé).
import { useState } from 'react';

export default function CopyLink({ url }) {
  const [done, setDone] = useState(false);
  return (
    <span className="m-inline">
      <input readOnly value={url} onFocus={(e) => e.target.select()} style={{ minWidth: 260 }} />
      <button type="button" className="btn ghost" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* le champ reste sélectionnable */ }
      }}>{done ? 'Copié' : 'Copier'}</button>
      <a className="btn ghost" href={`https://wa.me/?text=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">WhatsApp</a>
    </span>
  );
}
