// Finances · Portefeuilles : la plateforme, chaque boutique, et la balance du grand livre (migration 0023).
// Tous les soldes sont calculés sur les écritures du grand livre ; aucune devise n'est convertie ni additionnée à une autre.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { fmtMoney, ACCOUNTS } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';

export const metadata = { title: 'Portefeuilles' };
export const dynamic = 'force-dynamic';

export default async function Wallets({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const q = typeof sp.q === 'string' ? sp.q.trim() : '';
  const [{ data: platform, error }, { data: stores }, { data: trial }] = await Promise.all([
    s.supabase.rpc('admin_platform_wallet'),
    s.supabase.rpc('admin_store_wallets', { p_search: q || null, p_limit: 100 }),
    s.supabase.rpc('admin_trial_balance'),
  ]);
  const balanced = (trial ?? []).reduce((m, r) => ({ ...m, [r.currency]: (m[r.currency] ?? 0) + Number(r.balance) }), {});

  return (
    <>
      <div className="g-head"><div>
        <h1>Portefeuilles</h1>
        <p>Les soldes viennent du grand livre en partie double : chaque paiement, livraison, versement, litige et remboursement y passe une écriture équilibrée qui ne se modifie jamais. L’argent dû aux vendeurs est séparé des revenus de la plateforme.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {!(platform ?? []).length && <p className="g-note">Aucune écriture pour l’instant : le premier paiement confirmé apparaîtra ici.</p>}
      {(platform ?? []).map((w) => (
        <section key={w.currency} className="g-card">
          <div className="g-card-head"><div><h2>Elengi Platform Wallet · {w.currency}</h2>
            <span className="g-sub">{Number(balanced[w.currency] ?? 0) === 0 ? 'Grand livre équilibré' : 'Grand livre déséquilibré : à vérifier'}</span></div></div>
          <Stats items={[
            { label: 'Trésorerie encaissée', value: fmtMoney(w.cash, w.currency), sub: 'Chez les prestataires et en banque' },
            { label: 'Revenus de la plateforme', value: fmtMoney(w.platform_revenue, w.currency), sub: `Commissions ${fmtMoney(w.commission_revenue, w.currency)} · Abonnements ${fmtMoney(w.subscription_revenue, w.currency)} · Pub ${fmtMoney(w.ads_revenue, w.currency)} · Livraison ${fmtMoney(w.logistics_revenue, w.currency)}` },
            { label: 'Dû aux vendeurs', value: fmtMoney(Number(w.sellers_pending) + Number(w.sellers_available) + Number(w.sellers_blocked) + Number(w.sellers_ads_credit ?? 0), w.currency), sub: `Disponible ${fmtMoney(w.sellers_available, w.currency)} · En attente ${fmtMoney(w.sellers_pending, w.currency)} · Bloqué ${fmtMoney(w.sellers_blocked, w.currency)} · Crédit publicitaire ${fmtMoney(w.sellers_ads_credit ?? 0, w.currency)}` },
            { label: 'Dû aux livreurs et acheteurs', value: fmtMoney(Number(w.couriers_owed) + Number(w.delivery_held ?? 0) + Number(w.refunds_owed), w.currency), sub: `Livreurs ${fmtMoney(w.couriers_owed, w.currency)} · Livraisons encaissées à effectuer ${fmtMoney(w.delivery_held ?? 0, w.currency)} · Remboursements ${fmtMoney(w.refunds_owed, w.currency)}` },
          ]} />
        </section>
      ))}

      <section className="g-card">
        <div className="g-card-head"><div><h2>Seller Wallets</h2><span className="g-sub">Une ligne par boutique et par devise</span></div>
          <form className="m-inline"><input name="q" defaultValue={q} placeholder="Rechercher une boutique" /><button className="m-btn" type="submit">Chercher</button></form></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Boutique</th><th>Formule</th><th className="g-num">Disponible</th><th className="g-num">En attente</th><th className="g-num">Bloqué</th><th className="g-num">Revenus nets</th><th className="g-num">Versé</th><th className="g-num">Remboursé</th><th>Dernière opération</th><th /></tr></thead>
          <tbody>
            {(stores ?? []).map((r) => (
              <tr key={`${r.store_id}-${r.currency}`}>
                <td>{r.store_name}</td><td>{r.plan_key}</td>
                <td className="g-num"><b>{fmtMoney(r.available, r.currency)}</b></td><td className="g-num">{fmtMoney(r.pending, r.currency)}</td>
                <td className="g-num">{fmtMoney(r.blocked, r.currency)}</td><td className="g-num">{fmtMoney(r.earned, r.currency)}</td>
                <td className="g-num">{fmtMoney(r.withdrawn, r.currency)}</td><td className="g-num">{fmtMoney(r.refunded, r.currency)}</td>
                <td>{dateTime(r.last_at, 'fr')}</td>
                <td><a className="g-link" href={`/admin/finances/grand-livre?boutique=${r.store_id}`}>Écritures</a></td>
              </tr>
            ))}
            {!(stores ?? []).length && <tr><td colSpan={10}>Aucun portefeuille vendeur.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Balance générale</h2><span className="g-sub">Débits moins crédits par compte ; chaque devise doit totaliser zéro</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Devise</th><th>Compte</th><th className="g-num">Débits</th><th className="g-num">Crédits</th><th className="g-num">Solde</th></tr></thead>
          <tbody>{(trial ?? []).map((r) => (
            <tr key={`${r.currency}-${r.account}`}><td>{r.currency}</td><td>{ACCOUNTS[r.account] ?? r.account}</td>
              <td className="g-num">{fmtMoney(r.debit, r.currency)}</td><td className="g-num">{fmtMoney(r.credit, r.currency)}</td><td className="g-num">{fmtMoney(r.balance, r.currency)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
