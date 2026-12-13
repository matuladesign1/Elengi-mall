'use client';
// Relance des paiements restés ouverts : le serveur de paiement relit chaque transaction chez le prestataire.
// Rien n'est confirmé par ce bouton lui-même : seule la réponse du prestataire compte.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

export default function ReconcileButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    const { data, error } = await createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).functions.invoke('payments', { body: { action: 'reconcile' } });
    setBusy(false);
    if (error || data?.error) { setMsg({ tone: 'bad', text: data?.error ?? 'La relance n’a pas pu se faire. Réessayez dans un instant.' }); return; }
    setMsg({ tone: 'good', text: `${data.checked} paiement(s) relu(s) : ${data.confirmed} confirmé(s), ${data.closed} clos, ${data.still_pending} encore en cours${data.errors ? `, ${data.errors} erreur(s)` : ''}.` });
    router.refresh();
  };
  return (
    <div className="m-actions">
      <button className="m-btn primary" type="button" onClick={run} disabled={busy}>{busy ? 'Relecture en cours…' : 'Relire maintenant chez les prestataires'}</button>
      {msg ? <span className={msg.tone === 'bad' ? 'w-warn' : 'g-sub'}>{msg.text}</span> : null}
    </div>
  );
}
