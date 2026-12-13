'use client';
// Paiement en ligne d'une facture d'abonnement ou d'une recharge publicitaire, depuis l'espace vendeur.
// Le bouton ouvre la page sécurisée du prestataire (Stripe pour la carte, CinetPay pour le mobile money).
// Au retour, la facture n'est marquée payée qu'après relecture du paiement chez le prestataire par le serveur.
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const sb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export default function PayOnline({ purpose, id, card, mobile, returnTo }) {
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [phone, setPhone] = useState('');
  if (!card && !mobile) return null;
  const go = async (channel) => {
    setBusy(channel); setErr(null);
    const { data, error } = await sb().functions.invoke('payments', {
      body: { action: 'pay_purpose', purpose, id, channel, return_to: returnTo, phone: phone || undefined, lang: 'fr' },
    });
    if (error || data?.error || !data?.url) { setBusy(null); setErr(data?.error ?? 'Le paiement n’a pas pu démarrer. Réessayez dans un instant.'); return; }
    window.location.assign(data.url);
  };
  return (
    <div className="m-actions">
      {card ? <button className="m-btn primary" type="button" disabled={!!busy} onClick={() => go('card')}>{busy === 'card' ? 'Ouverture…' : 'Payer par carte'}</button> : null}
      {mobile ? (
        <span className="m-inline">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="N° Mobile Money (facultatif)" inputMode="tel" />
          <button className="m-btn" type="button" disabled={!!busy} onClick={() => go('mobile')}>{busy === 'mobile' ? 'Ouverture…' : 'Payer par Mobile Money'}</button>
        </span>
      ) : null}
      {err ? <span className="w-warn">{err}</span> : null}
    </div>
  );
}
