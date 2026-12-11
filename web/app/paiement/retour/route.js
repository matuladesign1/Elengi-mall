// Retour des pages de paiement (Stripe, CinetPay) vers l'application. Cette page n'affirme jamais qu'un paiement
// a réussi : l'application vérifie elle-même le paiement auprès du serveur, qui le lit chez le prestataire.
// CinetPay peut revenir en POST : les deux méthodes renvoient la même page.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT = {
  ok: ['Retour dans l’application', 'Le paiement est vérifié auprès du prestataire. Votre commande passe « payée » dans l’application dès sa confirmation.'],
  carte: ['Carte en cours d’enregistrement', 'Revenez dans l’application : votre carte apparaît dans vos moyens de paiement dès que la banque l’a acceptée.'],
  annule: ['Paiement non terminé', 'Le paiement n’a pas été terminé. Vous pouvez réessayer depuis votre commande dans l’application.'],
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(request) {
  const url = new URL(request.url);
  const etat = ['ok', 'carte', 'annule'].includes(url.searchParams.get('etat')) ? url.searchParams.get('etat') : 'ok';
  const q = new URLSearchParams({ etat });
  const attempt = url.searchParams.get('attempt');
  const session = url.searchParams.get('session_id');
  if (attempt && UUID.test(attempt)) q.set('attempt', attempt);
  if (session && /^cs_[A-Za-z0-9_]{8,200}$/.test(session)) q.set('session_id', session);
  const deep = `elengimall://paiement?${q}`;
  const [title, body] = TEXT[etat];
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Elengi Mall</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4F5;color:#1F1A1C;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:420px;margin:24px;padding:28px;background:#fff;border:1px solid #E7E0E3;border-radius:16px;text-align:center}
img{border-radius:12px}h1{font-size:21px;margin:14px 0 6px}p{margin:0 0 20px;color:#6A5F65}
a{display:inline-block;padding:12px 20px;border-radius:10px;background:#D5053F;color:#fff;font-weight:600;text-decoration:none}</style></head>
<body><main><img src="/icon.png" alt="" width="56" height="56"><h1>${esc(title)}</h1><p>${esc(body)}</p>
<a href="${esc(deep)}">Ouvrir Elengi Mall</a></main>
<script>setTimeout(function(){location.href=${JSON.stringify(deep)}},300)</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

export const GET = page;
export const POST = page;
