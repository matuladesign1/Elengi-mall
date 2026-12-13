// Paiements · Prestataires et rapprochement (migration 0027). Lire : payments.read. Relancer : payments.manage.
// Un prestataire n'est dit « vérifié » qu'après un vrai paiement relu chez lui et confirmé par le serveur. Des clés
// présentes ne suffisent pas : elles sont seulement « configurées ».
import Link from 'next/link';
import { staffPage } from '@/lib/supabase-server';
import { Stats } from '@/components/console/Module';
import { fmtMoney } from '@/lib/finance';
import ReconcileButton from '@/components/payments/ReconcileButton';

export const metadata = { title: 'Prestataires et rapprochement' };
export const dynamic = 'force-dynamic';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');
const NAMES = { stripe: ['Stripe', 'Cartes bancaires (Visa, Mastercard…)'], cinetpay: ['CinetPay', 'Mobile Money : M-Pesa, Airtel Money, Orange Money, selon les pays ouverts sur votre compte CinetPay'] };
const PURPOSE = { orders: 'Commandes', subscription: 'Abonnement', ads_topup: 'Recharge pub' };

function providerState(p) {
  if (!p.key_present) return ['Non configuré', 'neutral', 'Aucune clé n’est enregistrée sur le serveur de paiement.'];
  if (p.verified_at) return [`Vérifié${p.verified_mode === 'test' ? ' en mode test' : ''}`, p.verified_mode === 'test' ? 'wait' : 'good',
    `Un vrai paiement a été relu chez le prestataire et confirmé le ${when(p.verified_at)}.`];
  return ['Configuré, pas encore vérifié', 'wait', 'Les clés sont présentes, mais aucun paiement réel n’a encore été confirmé par ce prestataire.'];
}

export default async function Providers({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const days = [7, 30, 90].includes(Number(sp.jours)) ? Number(sp.jours) : 30;
  const s = await staffPage('payments.read');
  const manage = s.can('payments.manage');
  const [{ data: r, error }, cfg] = await Promise.all([
    s.supabase.rpc('admin_payment_reconciliation', { p_days: days }),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  const providers = r?.providers ?? [];
  const gaps = (r?.attempt_without_payment?.length ?? 0) + (r?.purpose_not_applied?.length ?? 0) + (r?.payment_ledger_gap?.length ?? 0);
  return (
    <>
      <div className="g-head"><div>
        <h1>Prestataires et rapprochement</h1>
        <p>État réel de chaque prestataire de paiement, et écarts entre ce que les prestataires ont encaissé, les commandes payées et le grand livre. Les clés secrètes restent sur le serveur de paiement : elles ne sont jamais affichées ici.</p>
      </div></div>
      {error ? <p className="w-warn">{error.message}</p> : null}
      <div className="m-actions">
        {[7, 30, 90].map((d) => <Link key={d} className={`m-btn${d === days ? ' primary' : ''}`} href={`?jours=${d}`}>{d} jours</Link>)}
      </div>
      <Stats items={[
        { label: 'Écarts à vérifier', value: String(gaps) },
        { label: 'Paiements à surveiller', value: String(r?.attention?.length ?? 0) },
        { label: 'En attente depuis plus de 2 h', value: String(r?.stuck?.length ?? 0) },
        { label: 'Notifications reçues', value: String(r?.webhooks?.received ?? 0), sub: `${r?.webhooks?.duplicates ?? 0} doublon(s) écarté(s) · ${r?.webhooks?.invalid_signature ?? 0} signature(s) invalide(s)` },
      ]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Prestataires</h2><span className="g-sub">Les moyens proposés aux clients se cochent dans Paramètres ; un moyen n’apparaît que si son prestataire a ses clés</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Prestataire</th><th>État</th><th>Mode</th><th>Signature des notifications</th><th>Dernière notification</th><th>Dernier contrôle</th></tr></thead>
          <tbody>{providers.map((p) => {
            const [lab, tone, why] = providerState(p);
            const [name, sub] = NAMES[p.provider] ?? [p.provider, ''];
            return (
              <tr key={p.provider}>
                <td>{name}<br /><span className="g-sub">{sub}</span></td>
                <td><span className={`pill ${tone}`}>{lab}</span><br /><span className="g-sub">{why}</span></td>
                <td>{p.mode === 'live' ? 'Réel' : p.mode === 'test' ? 'Test' : '—'}</td>
                <td>{p.webhook_secret_present ? 'Clé de signature présente' : <span className="w-warn">Clé de signature absente</span>}
                  {p.rejected_count ? <><br /><span className="g-sub">{p.rejected_count} message(s) refusé(s), dernier le {when(p.last_rejected_at)}</span></> : null}</td>
                <td>{when(p.last_webhook_ok_at)}</td>
                <td>{p.last_check_ok_at ? `Réussi le ${when(p.last_check_ok_at)}` : '—'}
                  {p.last_check_error ? <><br /><span className="w-warn">{p.last_check_error} ({when(p.last_check_error_at)})</span></> : null}</td>
              </tr>);
          })}</tbody>
        </table></div>
        {cfg?.data && !cfg.data.stripe_ready && !cfg.data.cinetpay_ready ? (
          <p className="g-note">Aucun prestataire n’a encore toutes ses clés. Elles s’ajoutent dans les secrets des fonctions Supabase : STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET pour Stripe ; CINETPAY_API_KEY, CINETPAY_SITE_ID et CINETPAY_SECRET_KEY pour CinetPay.</p>
        ) : null}
        {manage ? <ReconcileButton /> : null}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Totaux par prestataire</h2><span className="g-sub">Tentatives de paiement en ligne sur {days} jours, par devise : jamais additionnées entre devises</span></div></div>
        {!(r?.totals ?? []).length ? <p className="g-note">Aucun paiement en ligne sur la période.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Prestataire</th><th className="g-num">Réussis</th><th className="g-num">Encaissé</th><th className="g-num">En cours</th><th className="g-num">Échoués</th><th className="g-num">Abandonnés</th></tr></thead>
            <tbody>{r.totals.map((t) => (
              <tr key={`${t.provider}-${t.currency}`}><td>{NAMES[t.provider]?.[0] ?? t.provider} · {t.currency}</td>
                <td className="g-num">{t.succeeded}</td><td className="g-num">{fmtMoney(t.succeeded_amount, t.currency)}</td>
                <td className="g-num">{t.open}</td><td className="g-num">{t.failed}</td><td className="g-num">{t.abandoned}</td></tr>))}</tbody>
          </table></div>
        )}
      </section>

      <Gap title="Paiement réussi sans commande payée" sub="Le prestataire a encaissé, mais aucun paiement n’a été enregistré pour les commandes" rows={r?.attempt_without_payment}
        cols={[['Prestataire', (x) => NAMES[x.provider]?.[0]], ['Référence', (x) => <code>{x.ref}</code>], ['Montant', (x) => fmtMoney(x.amount, x.currency)], ['Le', (x) => when(x.at)]]} />
      <Gap title="Facture payée en ligne mais toujours ouverte" sub="Abonnement ou recharge publicitaire encaissé sans être appliqué" rows={r?.purpose_not_applied}
        cols={[['Objet', (x) => PURPOSE[x.purpose]], ['Prestataire', (x) => NAMES[x.provider]?.[0]], ['Montant', (x) => fmtMoney(x.amount, x.currency)], ['Le', (x) => when(x.at)]]} />
      <Gap title="Paiement confirmé absent du grand livre" sub="Le montant encaissé au grand livre diffère du paiement, ou manque" rows={r?.payment_ledger_gap}
        cols={[['Commande', (x) => x.number], ['Paiement', (x) => fmtMoney(x.amount, x.currency)], ['Grand livre', (x) => (x.ledger_cash == null ? 'aucune écriture' : fmtMoney(x.ledger_cash, x.currency))], ['Le', (x) => when(x.at)]]} />
      <Gap title="Commande payée sans paiement confirmé" sub="Commande marquée payée alors qu’aucun paiement confirmé ne lui est rattaché" rows={r?.paid_order_without_payment}
        cols={[['Commande', (x) => x.number], ['Total', (x) => fmtMoney(x.total, x.currency)], ['Statut', (x) => x.status], ['Payée le', (x) => when(x.paid_at)]]} />
      <Gap title="Paiements à surveiller" sub="Montant différent, ou paiement reçu pour une commande ou une facture qui ne l’attendait plus : à vérifier chez le prestataire, voire à rembourser" rows={r?.attention}
        cols={[['Objet', (x) => PURPOSE[x.purpose]], ['Prestataire', (x) => NAMES[x.provider]?.[0]], ['Référence', (x) => <code>{x.ref}</code>], ['Montant attendu', (x) => fmtMoney(x.amount, x.currency)], ['Motif', (x) => x.attention]]} />
      <Gap title="En attente depuis plus de 2 heures" sub="Le client a ouvert la page de paiement sans retour du prestataire ; la relance les relit" rows={r?.stuck}
        cols={[['Objet', (x) => PURPOSE[x.purpose]], ['Prestataire', (x) => NAMES[x.provider]?.[0]], ['Montant', (x) => fmtMoney(x.amount, x.currency)], ['Ouvert le', (x) => when(x.created_at)], ['Dernière relecture', (x) => when(x.checked_at)]]} />
      <Gap title="Notifications en échec" sub="Le prestataire les renvoie d’ordinaire lui-même ; détail dans le journal des notifications" rows={r?.webhook_failures}
        cols={[['Prestataire', (x) => NAMES[x.provider]?.[0]], ['Type', (x) => x.event_type], ['Erreur', (x) => x.error], ['Envois', (x) => x.deliveries], ['Dernier', (x) => when(x.at)]]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Dernières relances</h2></div><Link className="m-btn" href="/admin/paiements/notifications">Journal des notifications</Link></div>
        {!(r?.runs ?? []).length ? <p className="g-note">Aucune relance pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Le</th><th className="g-num">Relus</th><th className="g-num">Confirmés</th><th className="g-num">Clos</th><th className="g-num">En cours</th><th className="g-num">Erreurs</th></tr></thead>
            <tbody>{r.runs.map((x) => <tr key={x.id}><td>{when(x.created_at)}</td><td className="g-num">{x.checked}</td><td className="g-num">{x.confirmed}</td>
              <td className="g-num">{x.closed}</td><td className="g-num">{x.still_pending}</td><td className="g-num">{x.errors}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function Gap({ title, sub, rows, cols }) {
  if (!rows?.length) return null;
  return (
    <section className="g-card">
      <div className="g-card-head"><div><h2>{title} <span className="pill bad">{rows.length}</span></h2><span className="g-sub">{sub}</span></div></div>
      <div className="m-tablewrap"><table className="m-table">
        <thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((x, i) => <tr key={i}>{cols.map(([h, f]) => <td key={h}>{f(x) ?? '—'}</td>)}</tr>)}</tbody>
      </table></div>
    </section>
  );
}
