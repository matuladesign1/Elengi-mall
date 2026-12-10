// Espace vendeur · Reversements : ce qu'Elengi Mall doit à la boutique, commande par commande, avec la référence du virement.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { LOCALE, num, dateOnly } from '@/lib/console-i18n';
import { PAYOUT_STATUS, ORDER_STATUS, label } from '@/lib/console-labels';
import Icon from '@/components/console/Icon';
import { Stats } from '@/components/console/Module';

export const metadata = { title: 'Reversements' };
export const dynamic = 'force-dynamic';
const lang = 'fr';

const fmt = (v, cur) => {
  try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(Number(v) || 0); }
  catch { return `${v} ${cur}`; }
};
// Totaux par devise : aucun montant n'est converti ni additionné entre devises
const byCurrency = (rows) => {
  const m = {};
  for (const r of rows) m[r.currency] = (m[r.currency] ?? 0) + Number(r.amount || 0);
  const parts = Object.entries(m).map(([cur, v]) => fmt(v, cur));
  return parts.length ? parts.join(' · ') : fmt(0, 'USD');
};
const FILTERS = [['', 'Tous'], ['held', 'En séquestre'], ['releasable', 'À libérer'], ['released', 'Versés'], ['cancelled', 'Annulés']];

export default async function Payouts({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const f = FILTERS.some(([k]) => k === sp.statut) ? sp.statut : '';

  const [{ data: all, error }, { data: priv }] = await Promise.all([
    s.supabase.from('payouts').select('id, amount, currency, status, released_at, provider_ref, created_at, orders(number, status)')
      .eq('store_id', b.id).order('created_at', { ascending: false }).limit(500),
    s.supabase.from('store_private').select('payout_method').eq('store_id', b.id).maybeSingle(),
  ]);
  const rows = all ?? [];
  const of = (st) => rows.filter((r) => r.status === st);
  const shown = f ? of(f) : rows;
  const account = priv?.payout_method?.details;

  return (
    <>
      <div className="g-head">
        <div>
          <h1>Reversements</h1>
          <p>Pour chaque commande payée, Elengi Mall garde votre part (total moins la commission) en séquestre jusqu’à la livraison confirmée par l’acheteur, puis vous la verse par virement. La référence du virement apparaît ici dès qu’il est fait.</p>
        </div>
      </div>
      <Stats items={[
        { label: 'En séquestre', value: byCurrency(of('held')), sub: `${num(of('held').length, lang)} commande${of('held').length > 1 ? 's' : ''} pas encore livrée${of('held').length > 1 ? 's' : ''}` },
        { label: 'À libérer', value: byCurrency(of('releasable')), sub: 'Livrées : virement en préparation' },
        { label: 'Versés', value: byCurrency(of('released')), sub: `${num(of('released').length, lang)} virement${of('released').length > 1 ? 's' : ''} depuis l’ouverture` },
      ]} />
      <div className={account ? 'g-banner ok' : 'g-banner'} role="note">
        <Icon name={account ? 'check' : 'alert'} size={18} />
        <span>{account ? <>Compte de reversement : <b>{account}</b></> : <><b>Aucun compte de reversement enregistré.</b> Elengi Mall ne peut pas vous verser vos ventes sans lui.</>}</span>
        <a className="m-btn" href="/vendeur/boutique">{account ? 'Modifier' : 'Ajouter mon compte'}</a>
      </div>
      <div className="m-toolbar">
        <nav className="m-filters" aria-label="Filtrer">
          {FILTERS.map(([k, l]) => <a key={k || 'all'} href={k ? `/vendeur/reversements?statut=${k}` : '/vendeur/reversements'} aria-current={k === f ? 'true' : undefined}>{l}</a>)}
        </nav>
      </div>
      {error ? (
        <div className="m-tablewrap"><div className="m-empty"><b>Lecture impossible</b>La base a refusé la lecture des reversements. Réessayez dans un instant.</div></div>
      ) : shown.length === 0 ? (
        <div className="m-tablewrap"><div className="m-empty"><b>Aucun reversement {f ? 'dans ce filtre' : 'pour l’instant'}</b>Un reversement apparaît dès qu’une commande de votre boutique est payée.</div></div>
      ) : (
        <div className="m-tablewrap">
          <table className="m-table">
            <thead><tr><th>Commande</th><th className="num">Montant</th><th>Reversement</th><th>Référence du virement</th><th>Versé le</th><th>Créé le</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td><b>{r.orders?.number ?? '—'}</b>{r.orders?.status && <span className="sub">{label(ORDER_STATUS, r.orders.status, lang)}</span>}</td>
                <td className="num">{fmt(r.amount, r.currency)}</td>
                <td><span className={`pill ${PAYOUT_STATUS[r.status]?.tone ?? 'neutral'}`}>{label(PAYOUT_STATUS, r.status, lang)}</span></td>
                <td>{r.provider_ref ? <code>{r.provider_ref}</code> : <span className="sub">—</span>}</td>
                <td>{r.released_at ? dateOnly(r.released_at, lang) : <span className="sub">—</span>}</td>
                <td>{dateOnly(r.created_at, lang)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="g-note">Les montants restent dans la devise de chaque commande. Une question sur un versement ? Écrivez à l’équipe Elengi Mall depuis l’assistance de l’application en citant le numéro de commande.</p>
    </>
  );
}
