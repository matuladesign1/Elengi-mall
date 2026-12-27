// Espace vendeur · Mes revenus Elengi Live : gains des cadeaux (en attente puis disponibles), commission, retraits.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { liveWithdraw, liveWithdrawCancel } from '@/app/live-actions';

export const metadata = { title: 'Mes revenus Elengi Live' };
export const dynamic = 'force-dynamic';
const usd = (v) => `${(Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $US`;
const day = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'medium', timeStyle: 'short' }) : '—');
const WST = { requested: 'Demandé', approved: 'Validé, en cours de versement', paid: 'Versé', rejected: 'Refusé', cancelled: 'Annulé' };
const OPS = { mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney' };

export default async function LiveRevenue({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const here = '/vendeur/live/revenus';
  const { data: e, error } = await s.supabase.rpc('live_earnings', { p_store: b.id });
  const ready = (e?.accounts ?? []).filter((a) => a.ready);
  const pendingW = (e?.withdrawals ?? []).find((w) => ['requested', 'approved'].includes(w.status));
  return (
    <>
      <div className="g-head"><div>
        <p className="m-crumb"><Link href="/vendeur/live">Elengi Live Studio</Link></p>
        <h1>Mes revenus Elengi Live</h1>
        <p>Chaque cadeau reçu pendant vos lives vous rapporte sa valeur moins la commission Elengi Mall ({e?.commission_pct ?? '—'} %). Les gains restent en attente {e?.hold_days ?? 7} jours (contrôle des paiements), puis deviennent disponibles au retrait.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Stats items={[
        { label: 'Gains du jour', value: usd(e?.today) }, { label: 'Gains de la semaine', value: usd(e?.week) }, { label: 'Gains du mois', value: usd(e?.month) },
        { label: 'Gains cumulés', value: usd(e?.total) }, { label: 'Pièces reçues', value: `${(Number(e?.coins) || 0).toLocaleString('fr-FR')} E`, sub: `Valeur estimée ${usd(e?.gross_usd)}` },
        { label: 'Commission de la plateforme', value: usd(e?.commission_usd) }, { label: 'Solde disponible', value: usd(e?.available), sub: 'Retirable' },
        { label: 'Solde en attente', value: usd(e?.pending), sub: `Disponible après ${e?.hold_days ?? 7} jours` },
      ]} />
      <section className="g-card">
        <div className="g-card-head"><div><h2>Demander un retrait</h2><span className="g-sub">Minimum {usd(e?.min_withdrawal)} · validé par la finance Elengi Mall</span></div></div>
        {pendingW ? <p className="g-note">Un retrait de {usd(pendingW.amount)} est en cours ({WST[pendingW.status]}).</p>
          : !ready.length ? <p className="g-note">Ajoutez d’abord un compte de versement dans <Link href="/vendeur/reversements">Reversements</Link> (utilisable 72 heures après son ajout, par sécurité).</p>
          : (
            <form action={liveWithdraw} className="lv-two">
              <input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} />
              <label className="lv-field">Montant ($US)<input name="amount" type="number" step="0.01" min={e?.min_withdrawal ?? 10} max={e?.available ?? 0} defaultValue={e?.available ?? 0} required /></label>
              <label className="lv-field">Compte de versement
                <select name="account_id" required>{ready.map((a) => <option key={a.id} value={a.id}>{a.kind === 'bank' ? `${a.bank_name} ····${a.last4}` : `${OPS[a.operator] ?? a.operator} ····${a.last4}`} · {a.holder}</option>)}</select></label>
              <button className="btn" type="submit" disabled={Number(e?.available) < Number(e?.min_withdrawal)}>Demander le retrait</button>
            </form>
          )}
      </section>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Historique des retraits</h2></div></div>
        {(e?.withdrawals ?? []).length ? (
          <div className="m-tablewrap"><table className="m-table"><thead><tr><th>Date</th><th className="g-num">Montant</th><th>Compte</th><th>Statut</th><th>Détail</th><th /></tr></thead>
            <tbody>{e.withdrawals.map((w) => (
              <tr key={w.id}><td>{day(w.created_at)}</td><td className="g-num">{usd(w.amount)}</td><td>{w.account ? `${w.account.kind === 'bank' ? 'Banque' : OPS[w.account.operator] ?? 'Mobile money'} ····${w.account.last4}` : '—'}</td>
                <td>{WST[w.status]}</td><td>{w.status === 'rejected' ? w.reason : w.status === 'paid' ? `Réf. ${w.reference} · ${day(w.paid_at)}` : ''}</td>
                <td>{w.status === 'requested' ? <form action={liveWithdrawCancel}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={w.id} /><button className="linkish" type="submit">Annuler</button></form> : null}</td></tr>
            ))}</tbody></table></div>
        ) : <p className="g-note">Aucun retrait pour l’instant.</p>}
      </section>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Derniers cadeaux reçus</h2></div></div>
        {(e?.recent ?? []).length ? (
          <ul className="g-list">{e.recent.map((g) => <li key={g.id}>{g.icon} {g.name?.fr} × {g.qty} · {g.sender ?? 'Client'} · {g.coins} E · <b>{usd(g.net_usd)}</b> · {g.status === 'pending' ? `disponible le ${day(g.available_at)}` : g.status === 'available' ? 'disponible' : 'annulé'}</li>)}</ul>
        ) : <p className="g-note">Aucun cadeau reçu pour l’instant.</p>}
      </section>
    </>
  );
}
