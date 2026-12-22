'use client';
// Paiement du crédit publicitaire : Mobile Money, carte ou virement. La recharge peut porter le boost à lancer dès le paiement reçu.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import Icon from '@/components/console/Icon';
import { fmtMoney } from '@/lib/finance';

const sb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export default function PayBox({ storeId, campaign = null, amount = null, min = 1, pay = {}, title, home = '/vendeur/publicite' }) {
  const router = useRouter();
  const fixed = amount != null;
  const [sum, setSum] = useState(fixed ? Math.max(amount, min) : Math.max(20, min));
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const value = Math.round((Number(String(sum).replace(',', '.')) || 0) * 100) / 100;

  async function go(channel) {
    if (busy) return;
    if (value < min) { setErr(`La recharge minimale est de ${fmtMoney(min, 'USD')}.`); return; }
    setBusy(channel); setErr('');
    const db = sb();
    const { data: top, error } = await db.rpc('ads_topup_request', { p_store: storeId, p_amount: value, p_currency: 'USD', ...(campaign ? { p_campaign: campaign } : {}) });
    if (error || !top) { setBusy(null); setErr(error?.message ?? 'La recharge n’a pas pu être créée.'); return; }
    if (channel === 'bank') { router.push(`${home}/recharge/${top.id}`); return; }
    const r = await db.functions.invoke('payments', { body: { action: 'pay_purpose', purpose: 'ads_topup', id: top.id, channel, return_to: 'publicite', phone: phone || undefined, lang: 'fr' } });
    if (r.error || r.data?.error || !r.data?.url) { setBusy(null); setErr(r.data?.error === 'not_configured' ? 'Ce moyen de paiement n’est pas disponible pour le moment.' : r.data?.error ?? 'Le paiement n’a pas pu démarrer. Réessayez dans un instant.'); return; }
    window.location.assign(r.data.url);
  }
  return (
    <div className="ad-pay">
      {title ? <p><b>{title}</b></p> : null}
      {fixed && value > amount ? <p className="ad-fine">Recharge minimale : {fmtMoney(min, 'USD')}. La différence reste sur votre crédit.</p> : null}
      {!fixed ? (
        <div className="ad-tags">
          {[5, 10, 20, 50, 100].filter((v) => v >= min).map((v) => <button key={v} type="button" className={`ad-tag${value === v ? ' on' : ''}`} aria-pressed={value === v} onClick={() => setSum(v)}>{fmtMoney(v, 'USD')}</button>)}
          <input value={sum} onChange={(e) => setSum(e.target.value)} inputMode="decimal" aria-label="Montant en dollars" />
        </div>
      ) : null}
      {pay.mobile ? (
        <div className="ad-pay-line"><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="N° Mobile Money (facultatif)" aria-label="Numéro Mobile Money" />
          <button type="button" className="m-btn primary" onClick={() => go('mobile')} disabled={!!busy}>{busy === 'mobile' ? 'Ouverture…' : `Payer ${fmtMoney(value, 'USD')} par Mobile Money`}</button></div>
      ) : null}
      {pay.card ? <button type="button" className={`m-btn${pay.mobile ? '' : ' primary'}`} onClick={() => go('card')} disabled={!!busy}><Icon name="card" size={16} />{busy === 'card' ? 'Ouverture…' : 'Payer par carte'}</button> : null}
      <button type="button" className={`m-btn${pay.mobile || pay.card ? '' : ' primary'}`} onClick={() => go('bank')} disabled={!!busy}><Icon name="bank" size={16} />{busy === 'bank' ? 'Création…' : 'Payer par virement (facture)'}</button>
      {err ? <p className="w-warn" role="alert">{err}</p> : null}
    </div>
  );
}
