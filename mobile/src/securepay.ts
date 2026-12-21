// Page de paiement sécurisée (Stripe, CinetPay) ouverte dans l'application.
// L'adresse à ouvrir n'est jamais lue depuis un lien : elle est gardée ici, en mémoire, par l'écran qui l'a demandée.
// Un lien « elengimall://secure-pay » venu de l'extérieur n'ouvre donc rien.
import { router } from 'expo-router';

export type SecureResult = { etat: 'ok' | 'carte' | 'annule' | 'closed'; attempt?: string; session_id?: string };
type Pending = { url: string; returnUrl: string; resolve: (r: SecureResult) => void };

let pending: Pending | null = null;

// Hôtes autorisés pour la première page (les pages de la banque peuvent suivre, toujours en https)
const FIRST_HOSTS = ['stripe.com', 'cinetpay.com'];
export function allowedFirstUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && FIRST_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch { return false; }
}

export function openSecurePage(url: string, returnUrl: string): Promise<SecureResult> {
  pending?.resolve({ etat: 'closed' });
  if (!allowedFirstUrl(url)) return Promise.resolve({ etat: 'closed' });
  return new Promise((resolve) => {
    pending = { url, returnUrl, resolve };
    router.push('/secure-pay');
  });
}

export const currentSecurePage = () => (pending ? { url: pending.url, returnUrl: pending.returnUrl } : null);

export function finishSecurePage(r: SecureResult) {
  const p = pending;
  pending = null;
  p?.resolve(r);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Lit l'adresse de retour (page /paiement/retour ou lien elengimall://paiement)
export function parseReturn(url: string): SecureResult {
  const q = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const params: Record<string, string> = {};
  for (const part of q.split('&')) {
    const [k, v = ''] = part.split('=');
    if (k) { try { params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { /* paramètre illisible */ } }
  }
  // La recharge publicitaire revient sur /vendeur/publicite?paiement=<tentative>[&annule=1]
  const attempt = params.attempt ?? params.paiement;
  const etat = (['ok', 'carte', 'annule'].includes(params.etat) ? params.etat : params.annule ? 'annule' : 'ok') as SecureResult['etat'];
  return {
    etat,
    attempt: attempt && UUID.test(attempt) ? attempt : undefined,
    session_id: params.session_id && /^cs_[A-Za-z0-9_]{8,200}$/.test(params.session_id) ? params.session_id : undefined,
  };
}
