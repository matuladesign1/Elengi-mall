// Paiements · Journal des notifications des prestataires (migration 0027). Lire : payments.read.
// Chaque message reçu de Stripe ou CinetPay, avec le contrôle de signature, le résultat du traitement et les renvois.
import Link from 'next/link';
import { staffPage } from '@/lib/supabase-server';

export const metadata = { title: 'Notifications des prestataires' };
export const dynamic = 'force-dynamic';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'medium' }) : '—');
const STATUS = { received: ['Reçue', 'wait'], processed: ['Traitée', 'good'], ignored: ['Sans effet', 'neutral'], failed: ['En échec', 'bad'] };
const SIGN = { valid: ['Valide', 'good'], invalid: ['Invalide', 'bad'], not_configured: ['Non contrôlée', 'neutral'] };
const PROV = { stripe: 'Stripe', cinetpay: 'CinetPay' };

export default async function WebhookLog({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const provider = PROV[sp.prestataire] ? sp.prestataire : null;
  const status = STATUS[sp.statut] ? sp.statut : null;
  const s = await staffPage('payments.read');
  const { data, error } = await s.supabase.rpc('admin_webhook_events', { p_provider: provider, p_status: status, p_limit: 200 });
  const q = (o) => `?${new URLSearchParams(Object.entries({ prestataire: provider, statut: status, ...o }).filter(([, v]) => v))}`;
  return (
    <>
      <div className="g-head"><div>
        <h1>Notifications des prestataires</h1>
        <p>Messages envoyés par Stripe et CinetPay au serveur de paiement. Un même message renvoyé n’est traité qu’une fois. Le contenu d’une notification ne suffit jamais : le paiement est toujours relu chez le prestataire avant d’être confirmé.</p>
      </div></div>
      {error ? <p className="w-warn">{error.message}</p> : null}
      <div className="m-actions">
        <Link className={`m-btn${!provider ? ' primary' : ''}`} href={q({ prestataire: null })}>Tous</Link>
        {Object.entries(PROV).map(([k, v]) => <Link key={k} className={`m-btn${provider === k ? ' primary' : ''}`} href={q({ prestataire: k })}>{v}</Link>)}
        <span className="g-sub">·</span>
        <Link className={`m-btn${!status ? ' primary' : ''}`} href={q({ statut: null })}>Tous états</Link>
        {Object.entries(STATUS).map(([k, [v]]) => <Link key={k} className={`m-btn${status === k ? ' primary' : ''}`} href={q({ statut: k })}>{v}</Link>)}
      </div>
      <section className="g-card">
        {!(data ?? []).length ? <p className="g-note">Aucune notification reçue pour l’instant. Elles apparaîtront ici dès que les adresses de notification seront enregistrées chez Stripe et CinetPay.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Reçue</th><th>Prestataire</th><th>Type</th><th>Signature</th><th>État</th><th className="g-num">Envois</th><th>Erreur</th></tr></thead>
            <tbody>{data.map((w) => {
              const [sl, st] = STATUS[w.status] ?? [w.status, 'neutral'];
              const [gl, gt] = SIGN[w.signature] ?? [w.signature, 'neutral'];
              return (
                <tr key={w.id}>
                  <td className="g-nowrap">{when(w.last_received_at)}</td>
                  <td>{PROV[w.provider] ?? w.provider}{w.livemode === false ? <><br /><span className="g-sub">mode test</span></> : null}</td>
                  <td>{w.event_type}<br /><span className="g-sub"><code>{w.event_id}</code></span></td>
                  <td><span className={`pill ${gt}`}>{gl}</span></td>
                  <td><span className={`pill ${st}`}>{sl}</span></td>
                  <td className="g-num">{w.deliveries}</td>
                  <td>{w.error ?? ''}</td>
                </tr>);
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
