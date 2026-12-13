// Espace vendeur · Mes revenus : portefeuille de la boutique calculé sur le grand livre (migration 0023),
// formule et taux de commission en vigueur, et chaque mouvement d'argent avec sa commande.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Stats } from '@/components/console/Module';
import { fmtMoney, fmtRate, TX_KINDS, ACCOUNTS } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';

export const metadata = { title: 'Mes revenus' };
export const dynamic = 'force-dynamic';
const PAGE = 50;
const tr = (j) => (j && (j.fr || j.en)) || '';

export default async function Revenue({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const page = Math.max(0, Number.parseInt(sp.page ?? '0', 10) || 0);
  const [{ data: wallet, error }, { data: rates }, { data: hist }] = await Promise.all([
    s.supabase.rpc('seller_wallet', { p_store: b.id }),
    s.supabase.rpc('store_commission_rates', { p_store: b.id }),
    s.supabase.rpc('seller_wallet_history', { p_store: b.id, p_limit: PAGE, p_offset: page * PAGE }),
  ]);
  const curs = wallet?.currencies ?? [];
  const history = hist ?? [];

  return (
    <>
      <div className="g-head"><div>
        <h1>Mes revenus</h1>
        <p>Votre argent, calculé à partir de chaque paiement confirmé : la part de chaque commande reste en attente jusqu’à la livraison, devient disponible ensuite, et peut être bloquée pendant un litige. Retirez le disponible depuis <a href="/vendeur/reversements">Reversements</a>.</p>
      </div></div>
      {error ? <p className="w-warn">{error.message}</p> : null}
      <section className="g-card">
        <div className="g-card-head"><div><h2>Formule {tr(wallet?.plan?.name) || b.plan_key}</h2>
          <span className="g-sub">Commission standard {rates?.standard ? fmtRate(rates.standard.rate) : '—'} · Commandes B2B {rates?.b2b ? fmtRate(rates.b2b.rate) : '—'}</span></div></div>
        {(rates?.special ?? []).length ? (
          <ul className="g-list">{rates.special.map((r, i) => (
            <li key={i}>{fmtRate(r.rate)} · {r.product ?? tr(r.category) ?? 'Votre boutique'}{r.b2b_only ? ' (B2B)' : ''}{r.is_promo ? ' · promotion' : ''}{r.ends_at ? ` · jusqu’au ${dateTime(r.ends_at, 'fr')}` : ''}{r.label ? ` · ${r.label}` : ''}</li>
          ))}</ul>
        ) : <p className="g-note">Aucun taux particulier : la commission de votre formule s’applique à toutes vos ventes. Le taux est figé au paiement de chaque commande.</p>}
      </section>
      {!curs.length && <p className="g-note">Aucun revenu pour l’instant : votre première commande payée apparaîtra ici.</p>}
      {curs.map((w) => (
        <section key={w.currency} className="g-card">
          <div className="g-card-head"><div><h2>Seller Wallet · {w.currency}</h2></div></div>
          <Stats items={[
            { label: 'Disponible', value: fmtMoney(w.available, w.currency), sub: Number(w.available) < 0 ? 'Somme due après un remboursement : retenue sur vos prochaines ventes' : 'Retirable vers votre compte' },
            { label: 'En attente', value: fmtMoney(w.pending, w.currency), sub: 'Commandes pas encore livrées' },
            { label: 'Bloqué', value: fmtMoney(w.blocked, w.currency), sub: 'Commandes en litige' },
            { label: 'Revenus nets', value: fmtMoney(w.earned, w.currency), sub: `Après ${fmtMoney(w.commission, w.currency)} de commission` },
            { label: 'Retraits', value: fmtMoney(w.withdrawn, w.currency), sub: 'Déjà versés sur votre compte' },
            { label: 'Remboursements et dépenses', value: fmtMoney(Number(w.refunded) + Number(w.spent), w.currency), sub: `Remboursements ${fmtMoney(w.refunded, w.currency)} · Abonnements et publicité ${fmtMoney(w.spent, w.currency)}` },
          ]} />
        </section>
      ))}
      <section className="g-card">
        <div className="g-card-head"><div><h2>Historique</h2><span className="g-sub">+ ce que vous recevez, − ce qui sort</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Date</th><th>Opération</th><th>Commande</th><th>Compte</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            {history.map((h, i) => (
              <tr key={i}>
                <td className="g-nowrap">{dateTime(h.at, 'fr')}</td>
                <td>{TX_KINDS[h.kind] ?? h.kind}<br /><small>{h.memo}</small></td>
                <td>{h.order_number ?? ''}</td>
                <td>{(ACCOUNTS[h.account] ?? h.account).replace('Vendeur : ', '')}</td>
                <td className="g-num" style={{ color: Number(h.amount) < 0 ? 'var(--c-bad, #b42318)' : undefined }}>{Number(h.amount) > 0 ? '+' : ''}{fmtMoney(h.amount, h.currency)}</td>
              </tr>
            ))}
            {!history.length && <tr><td colSpan={5}>Aucun mouvement.</td></tr>}
          </tbody>
        </table></div>
        <div className="m-pager">
          {page > 0 && <a className="m-btn" href={`/vendeur/revenus?page=${page - 1}`}>Plus récents</a>}
          {history.length === PAGE && <a className="m-btn" href={`/vendeur/revenus?page=${page + 1}`}>Plus anciens</a>}
        </div>
      </section>
    </>
  );
}
