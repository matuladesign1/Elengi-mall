'use client';
// Paiement en ligne d'une commande ouverte depuis un lien de paiement (migration 0028).
// Ouvre la page sécurisée du prestataire (Stripe pour la carte, CinetPay pour le mobile money) ; au retour, la page
// du lien demande au serveur de relire le paiement chez le prestataire. Rien n'est marqué payé par le navigateur.
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

const sb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export default function PayOrder({ order, token, card, mobile }) {
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [phone, setPhone] = useState('');
  if (!card && !mobile) return null;
  const go = async (channel) => {
    setBusy(channel); setErr(null);
    const { data, error } = await sb().functions.invoke('payments', {
      body: { action: channel === 'card' ? 'pay_card' : 'pay_mobile', orders: [order], return_to: `lien:${token}`,
              phone: phone || undefined, lang: 'fr' },
    });
    if (error || data?.error || !data?.url) { setBusy(null); setErr(data?.error ?? 'Le paiement n’a pas pu démarrer. Réessayez dans un instant.'); return; }
    window.location.assign(data.url);
  };
  return (
    <div className="m-actions">
      {mobile ? (
        <span className="m-inline">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="N° M-Pesa, Airtel ou Orange Money" inputMode="tel" />
          <button className="btn" type="button" disabled={!!busy} onClick={() => go('mobile')}>{busy === 'mobile' ? 'Ouverture…' : 'Payer par Mobile Money'}</button>
        </span>
      ) : null}
      {card ? <button className="btn ghost" type="button" disabled={!!busy} onClick={() => go('card')}>{busy === 'card' ? 'Ouverture…' : 'Payer par carte'}</button> : null}
      {err ? <p className="flash err">{err}</p> : null}
    </div>
  );
}
