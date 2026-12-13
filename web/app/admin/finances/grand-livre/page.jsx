// Finances · Comptabilité : le grand livre en partie double, filtrable par devise, type d'opération et boutique (migration 0023).
import { staffPage } from '@/lib/supabase-server';
import { fmtMoney, TX_KINDS, ACCOUNTS } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';

export const metadata = { title: 'Grand livre' };
export const dynamic = 'force-dynamic';
const PAGE = 100;
const here = '/admin/finances/grand-livre';
const uuid = (v) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export default async function Ledger({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const page = Math.max(0, Number.parseInt(sp.page ?? '0', 10) || 0);
  const cur = typeof sp.devise === 'string' && /^[A-Z]{3}$/.test(sp.devise) ? sp.devise : null;
  const kind = TX_KINDS[sp.type] ? sp.type : null;
  const store = uuid(sp.boutique);
  const [{ data: rows, error }, { data: curs }] = await Promise.all([
    s.supabase.rpc('admin_ledger', { p_currency: cur, p_kind: kind, p_store: store, p_limit: PAGE, p_offset: page * PAGE }),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
  ]);
  const list = rows ?? [];
  const qs = (p) => { const u = new URLSearchParams(); if (cur) u.set('devise', cur); if (kind) u.set('type', kind); if (store) u.set('boutique', store); u.set('page', String(p)); return `${here}?${u}`; };

  return (
    <>
      <div className="g-head"><div>
        <h1>Grand livre</h1>
        <p>Chaque opération est une écriture équilibrée (total des débits = total des crédits, dans une seule devise). Les écritures ne se modifient ni ne se suppriment : une erreur se corrige par une écriture inverse.</p>
      </div></div>
      {error ? <p className="w-warn">{error.message}</p> : null}
      <form className="m-toolbar">
        <select name="devise" defaultValue={cur ?? ''}><option value="">Toutes les devises</option>{(curs ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select>
        <select name="type" defaultValue={kind ?? ''}><option value="">Toutes les opérations</option>{Object.entries(TX_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {store && <input type="hidden" name="boutique" value={store} />}
        <button className="m-btn" type="submit">Filtrer</button>
        {store && <a className="g-link" href={here}>Toutes les boutiques</a>}
      </form>
      <section className="g-card">
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Date</th><th>Opération</th><th>Compte</th><th>Boutique</th><th>Commande</th><th className="g-num">Débit</th><th className="g-num">Crédit</th></tr></thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={`${r.tx_id}-${i}`} style={i > 0 && list[i - 1].tx_id === r.tx_id ? { borderTop: 'none' } : undefined}>
                <td className="g-nowrap">{i > 0 && list[i - 1].tx_id === r.tx_id ? '' : dateTime(r.at, 'fr')}</td>
                <td>{i > 0 && list[i - 1].tx_id === r.tx_id ? '' : <><b>{TX_KINDS[r.tx_kind] ?? r.tx_kind}</b><br /><small>{r.memo}</small></>}</td>
                <td>{ACCOUNTS[r.account] ?? r.account}</td>
                <td>{r.store_name ?? ''}</td>
                <td>{r.order_number ?? ''}</td>
                <td className="g-num">{r.debit != null ? fmtMoney(r.debit, r.currency) : ''}</td>
                <td className="g-num">{r.credit != null ? fmtMoney(r.credit, r.currency) : ''}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={7}>Aucune écriture.</td></tr>}
          </tbody>
        </table></div>
        <div className="m-pager">
          {page > 0 && <a className="m-btn" href={qs(page - 1)}>Plus récentes</a>}
          {list.length === PAGE && <a className="m-btn" href={qs(page + 1)}>Plus anciennes</a>}
        </div>
      </section>
    </>
  );
}
