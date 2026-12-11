// Espace vendeur · Reversements : l'argent de la boutique, du séquestre jusqu'au retrait sur son propre compte.
// Les règles sont tenues par la base (migration 0019) : seul le propriétaire ajoute un compte ou demande un retrait,
// un nouveau compte n'est utilisable qu'après 72 heures, et l'équipe finance paie avec la référence d'un vrai virement.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { LOCALE, num, dateOnly, dateTime } from '@/lib/console-i18n';
import { PAYOUT_STATUS, ORDER_STATUS, label } from '@/lib/console-labels';
import { OPERATORS, accountName, accountNumber, accountReady } from '@/lib/payout-accounts';
import { Flash } from '@/components/ui';
import Icon from '@/components/console/Icon';
import { Stats } from '@/components/console/Module';
import { addPayoutAccount, removePayoutAccount, requestWithdrawal, cancelWithdrawal } from '@/app/actions';

export const metadata = { title: 'Reversements' };
export const dynamic = 'force-dynamic';
const lang = 'fr';
const here = '/vendeur/reversements';

const fmt = (v, cur) => {
  try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(Number(v) || 0); }
  catch { return `${v} ${cur}`; }
};
// Totaux par devise : aucun montant n'est converti ni additionné entre devises
const totals = (rows) => {
  const m = {};
  for (const r of rows) m[r.currency] = (m[r.currency] ?? 0) + Number(r.amount || 0);
  return m;
};
const byCurrency = (rows) => {
  const parts = Object.entries(totals(rows)).map(([cur, v]) => fmt(v, cur));
  return parts.length ? parts.join(' · ') : fmt(0, 'USD');
};
const plural = (n, one, many) => `${num(n, lang)} ${n > 1 ? many : one}`;
const FILTERS = [['', 'Tous'], ['held', 'En séquestre'], ['releasable', 'Disponibles'], ['released', 'Versés'], ['cancelled', 'Annulés']];
// Vu du vendeur : « requested » attend le virement, « awaiting_approval » est un virement fait en cours de vérification
const W_STATUS = {
  requested: { fr: 'En attente du virement', tone: 'wait' },
  awaiting_approval: { fr: 'Virement en vérification', tone: 'wait' },
  paid: { fr: 'Payé', tone: 'good' },
  cancelled: { fr: 'Annulé', tone: 'neutral' },
};

export default async function Payouts({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const owner = b.owner_id === s.user.id;
  const f = FILTERS.some(([k]) => k === sp.statut) ? sp.statut : '';

  const [{ data: all, error }, { data: accs }, { data: reqs }, { data: curs }] = await Promise.all([
    s.supabase.from('payouts').select('id, amount, currency, status, released_at, provider_ref, created_at, orders(number, status)')
      .eq('store_id', b.id).order('created_at', { ascending: false }).limit(500),
    s.supabase.from('payout_accounts').select('id, kind, holder, bank_name, account_number, operator, phone, currency, status, active_from, created_at')
      .eq('store_id', b.id).eq('status', 'active').order('created_at'),
    s.supabase.from('withdrawal_requests').select('id, amount, currency, status, requested_at, paid_reference, paid_at, payout_ids, payout_accounts(kind, bank_name, account_number, operator, phone)')
      .eq('store_id', b.id).order('requested_at', { ascending: false }).limit(30),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
  ]);
  const rows = all ?? [];
  const accounts = accs ?? [];
  const requests = reqs ?? [];
  const open = requests.filter((w) => w.status === 'requested' || w.status === 'awaiting_approval');
  const reserved = new Set(open.flatMap((w) => w.payout_ids ?? []));
  const of = (st) => rows.filter((r) => r.status === st);
  const available = of('releasable').filter((r) => !reserved.has(r.id));
  const shown = f ? of(f) : rows;
  const now = Date.now();
  const ready = accounts.filter((a) => accountReady(a, now));

  // Une ligne « Retirer » par devise disponible, ou la demande déjà en cours dans cette devise
  const avail = totals(available);
  const counts = Object.fromEntries(Object.keys(avail).map((c) => [c, available.filter((r) => r.currency === c).length]));
  const currencies = [...new Set([...Object.keys(avail), ...open.map((w) => w.currency)])].sort();

  return (
    <>
      <div className="g-head">
        <div>
          <h1>Reversements</h1>
          <p>Pour chaque commande payée, votre part (total moins la commission) reste en séquestre jusqu’à la livraison confirmée par l’acheteur. Elle devient alors disponible : vous la retirez vers votre compte bancaire ou Mobile Money, et l’équipe Elengi Mall fait le virement.</p>
        </div>
      </div>
      <Flash searchParams={sp} />
      <Stats items={[
        { label: 'Disponible au retrait', value: byCurrency(available), sub: available.length ? plural(available.length, 'commande livrée', 'commandes livrées') : 'Rien à retirer pour l’instant' },
        { label: 'En séquestre', value: byCurrency(of('held')), sub: plural(of('held').length, 'commande pas encore livrée', 'commandes pas encore livrées') },
        { label: 'Retraits en cours', value: byCurrency(open), sub: open.length ? 'En attente du virement' : 'Aucune demande en cours' },
        { label: 'Déjà versé', value: byCurrency(of('released')), sub: plural(of('released').length, 'commande payée', 'commandes payées') },
      ]} />

      <div className="g-grid">
        <section className="g-card g-c7" aria-labelledby="w-title">
          <div className="g-card-head"><div><h2 id="w-title">Retirer mon argent</h2><span className="g-sub">Tout le disponible d’une devise part en un seul virement</span></div></div>
          {!currencies.length ? (
            <p className="g-empty-chart" style={{ textAlign: 'left' }}>
              Rien à retirer pour l’instant. Un montant devient disponible dès que l’acheteur confirme la livraison de sa commande.
            </p>
          ) : (
            <div className="w-rows">
              {currencies.map((cur) => {
                const pending = open.find((w) => w.currency === cur);
                if (pending) {
                  return (
                    <div key={cur} className="w-row">
                      <div className="w-amount"><small>{cur}</small><b>{fmt(pending.amount, cur)}</b><span>Demandé le {dateTime(pending.requested_at, lang)}</span></div>
                      <span className={`pill ${W_STATUS[pending.status].tone}`}>{W_STATUS[pending.status].fr}</span>
                      {avail[cur] ? <span className="g-sub">Encore {fmt(avail[cur], cur)} disponible après ce virement</span> : null}
                    </div>
                  );
                }
                const usable = ready.filter((a) => !a.currency || a.currency === cur);
                return (
                  <form key={cur} action={requestWithdrawal} className="w-row">
                    <input type="hidden" name="_back" value={here} /><input type="hidden" name="currency" value={cur} />
                    <div className="w-amount"><small>{cur}</small><b>{fmt(avail[cur], cur)}</b><span>{plural(counts[cur], 'commande livrée', 'commandes livrées')}</span></div>
                    {!owner ? (
                      <span className="g-sub w-why">Seul le propriétaire de la boutique peut demander un retrait.</span>
                    ) : usable.length ? (
                      <div className="w-act">
                        <label className="w-to">Vers
                          <select name="account_id" required defaultValue={usable[0].id}>
                            {usable.map((a) => <option key={a.id} value={a.id}>{accountName(a)} {accountNumber(a)}</option>)}
                          </select>
                        </label>
                        <button className="m-btn primary" type="submit">Retirer</button>
                      </div>
                    ) : (
                      <span className="g-sub w-why">
                        {accounts.some((a) => !a.currency || a.currency === cur)
                          ? `Votre compte sera utilisable le ${dateTime(accounts.filter((a) => !a.currency || a.currency === cur).map((a) => a.active_from).sort()[0], lang)}.`
                          : 'Ajoutez un compte qui reçoit cette devise pour retirer ce montant.'}
                      </span>
                    )}
                  </form>
                );
              })}
            </div>
          )}
          <p className="g-note">Le virement arrive sur le compte choisi ; vous recevez une notification avec sa référence. Les montants restent dans la devise de chaque commande, sans conversion.</p>
        </section>

        <section className="g-card g-c5" aria-labelledby="acc-title" id="comptes">
          <div className="g-card-head"><div><h2 id="acc-title">Comptes de reversement</h2><span className="g-sub">{plural(accounts.length, 'compte', 'comptes')} sur 5</span></div></div>
          {accounts.length ? (
            <ul className="g-list">
              {accounts.map((a) => {
                const ok = accountReady(a, now);
                return (
                  <li key={a.id}>
                    <span className={`g-ico ${ok ? 'ok' : 'warn'}`}><Icon name={a.kind === 'bank' ? 'bank' : 'phone'} size={16} /></span>
                    <span className="g-grow">
                      <b>{accountName(a)} <span className="w-num">{accountNumber(a)}</span></b>
                      <small>{a.holder}{a.currency ? ` · ${a.currency} seulement` : ''} · {ok ? 'Utilisable' : `Utilisable le ${dateTime(a.active_from, lang)}`}</small>
                    </span>
                    {owner && (
                      <form action={removePayoutAccount} className="m-inline">
                        <input type="hidden" name="_back" value={`${here}#comptes`} /><input type="hidden" name="id" value={a.id} />
                        <button className="m-btn" type="submit" aria-label={`Supprimer le compte ${accountName(a)} ${accountNumber(a)}`}>Supprimer</button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="g-empty-chart" style={{ textAlign: 'left' }}>Aucun compte enregistré. Ajoutez le compte bancaire ou Mobile Money qui recevra vos ventes.</p>
          )}
          {owner && accounts.length < 5 && (
            <div className="w-add">
              <details>
                <summary><Icon name="bank" size={16} /> Ajouter un compte bancaire</summary>
                <form action={addPayoutAccount} className="stack">
                  <input type="hidden" name="_back" value={`${here}#comptes`} /><input type="hidden" name="store_id" value={b.id} /><input type="hidden" name="kind" value="bank" />
                  <label>Titulaire du compte<input name="holder" required minLength={2} maxLength={120} autoComplete="off" placeholder="Nom de l’entreprise ou du gérant" /></label>
                  <div className="row">
                    <label>Banque<input name="bank_name" required maxLength={120} autoComplete="off" placeholder="Ex. Rawbank" /></label>
                    <label>Code SWIFT/BIC<input name="swift" maxLength={14} autoComplete="off" placeholder="Facultatif" /></label>
                  </div>
                  <label>Numéro de compte ou IBAN<input name="account_number" required maxLength={40} autoComplete="off" inputMode="text" spellCheck={false} /></label>
                  <CurrencySelect curs={curs} />
                  <div><button className="m-btn primary" type="submit">Ajouter ce compte</button></div>
                </form>
              </details>
              <details>
                <summary><Icon name="phone" size={16} /> Ajouter un compte Mobile Money</summary>
                <form action={addPayoutAccount} className="stack">
                  <input type="hidden" name="_back" value={`${here}#comptes`} /><input type="hidden" name="store_id" value={b.id} /><input type="hidden" name="kind" value="mobile_money" />
                  <div className="row">
                    <label>Opérateur
                      <select name="operator" required defaultValue="">
                        <option value="" disabled>Choisir</option>
                        {OPERATORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </label>
                    <label>Numéro<input name="phone" type="tel" required maxLength={20} autoComplete="off" inputMode="tel" placeholder="+243 81 234 5678" /></label>
                  </div>
                  <label>Nom inscrit sur le compte<input name="holder" required minLength={2} maxLength={120} autoComplete="off" /></label>
                  <CurrencySelect curs={curs} />
                  <div><button className="m-btn primary" type="submit">Ajouter ce compte</button></div>
                </form>
              </details>
            </div>
          )}
          <p className="g-note">
            <Icon name="lock" size={14} style={{ verticalAlign: -2 }} /> Pour votre sécurité, un nouveau compte n’est utilisable qu’après 72 heures et toute l’équipe de la boutique en est avertie. Si vous n’êtes pas à l’origine d’un ajout, supprimez le compte et écrivez à Elengi Mall.
            {!owner && ' Seul le propriétaire de la boutique peut ajouter ou supprimer un compte.'}
          </p>
        </section>
      </div>

      {requests.length > 0 && (
        <>
          <h2 className="m-section-title">Mes demandes de retrait</h2>
          <div className="m-tablewrap">
            <table className="m-table">
              <thead><tr><th>Demandé le</th><th className="num">Montant</th><th>Compte</th><th>Statut</th><th>Référence du virement</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>{requests.map((w) => (
                <tr key={w.id}>
                  <td>{dateTime(w.requested_at, lang)}</td>
                  <td className="num">{fmt(w.amount, w.currency)}</td>
                  <td>{accountName(w.payout_accounts)} <span className="sub">{accountNumber(w.payout_accounts)}</span></td>
                  <td><span className={`pill ${W_STATUS[w.status]?.tone ?? 'neutral'}`}>{W_STATUS[w.status]?.fr ?? w.status}</span></td>
                  <td>{w.status === 'paid' && w.paid_reference ? <code>{w.paid_reference}</code> : <span className="sub">—</span>}</td>
                  <td>
                    {owner && w.status === 'requested' ? (
                      <form action={cancelWithdrawal} className="m-inline">
                        <input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={w.id} />
                        <button className="m-btn" type="submit">Annuler</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}

      <h2 className="m-section-title">Détail par commande</h2>
      <div className="m-toolbar">
        <nav className="m-filters" aria-label="Filtrer">
          {FILTERS.map(([k, l]) => <a key={k || 'all'} href={k ? `${here}?statut=${k}` : here} aria-current={k === f ? 'true' : undefined}>{l}</a>)}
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
                <td>{reserved.has(r.id) ? <span className="pill wait">Retrait demandé</span>
                  : r.status === 'releasable' ? <span className="pill good">Disponible</span>
                    : <span className={`pill ${PAYOUT_STATUS[r.status]?.tone ?? 'neutral'}`}>{label(PAYOUT_STATUS, r.status, lang)}</span>}</td>
                <td>{r.provider_ref ? <code>{r.provider_ref}</code> : <span className="sub">—</span>}</td>
                <td>{r.released_at ? dateOnly(r.released_at, lang) : <span className="sub">—</span>}</td>
                <td>{dateOnly(r.created_at, lang)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="g-note">Une question sur un versement ? Écrivez à l’équipe Elengi Mall depuis l’assistance de l’application en citant le numéro de commande.</p>
    </>
  );
}

function CurrencySelect({ curs }) {
  return (
    <label>Devise reçue
      <select name="currency" defaultValue="">
        <option value="">Toutes les devises</option>
        {(curs ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} seulement</option>)}
      </select>
    </label>
  );
}
