'use client';
// Retour d'une page de paiement : demande au serveur de relire le paiement chez le prestataire, puis rafraîchit la page.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

const TEXT = {
  checking: 'Vérification du paiement auprès du prestataire…',
  succeeded: 'Paiement confirmé par le prestataire.',
  attention: 'Paiement reçu mais à vérifier par l’équipe finance : le montant ne correspond pas.',
  pending: 'Paiement encore en cours chez le prestataire. Cette page se mettra à jour dès sa confirmation.',
  failed: 'Le paiement n’a pas abouti. Vous pouvez réessayer.',
  cancelled: 'Paiement annulé.',
  expired: 'La page de paiement a expiré. Vous pouvez réessayer.',
};

export default function PaymentReturn({ attempt, cancelled }) {
  const router = useRouter();
  const [state, setState] = useState(cancelled ? 'cancelled' : 'checking');
  useEffect(() => {
    if (cancelled || !attempt) return;
    let stop = false; let n = 0;
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const tick = async () => {
      n++;
      const { data } = await sb.functions.invoke('payments', { body: { action: 'check', attempt_id: attempt } }).catch(() => ({ data: null }));
      if (stop) return;
      const st = data?.status === 'requires_action' || data?.status === 'redirect' || data?.status === 'processing' ? 'pending' : (data?.status ?? 'pending');
      setState(TEXT[st] ? st : 'pending');
      if (st === 'succeeded' || st === 'attention') { router.refresh(); return; }
      if (st === 'pending' && n < 12) setTimeout(tick, 5000);
    };
    tick();
    return () => { stop = true; };
  }, [attempt, cancelled, router]);
  return <p className={state === 'succeeded' ? 'g-note' : state === 'checking' || state === 'pending' ? 'g-note' : 'w-warn'}>{TEXT[state]}</p>;
}
