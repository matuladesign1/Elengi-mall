// Monétisation · Paramètres des commissions (migration 0023).
// Une règle en vigueur ne se modifie jamais : on la remplace (l'ancienne se termine quand la nouvelle commence) ou on la termine.
// Les commandes déjà payées gardent le taux figé au moment de leur paiement.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { fmtRate, SCOPES, RULE_STATE } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';
import { saveCommissionRule, endCommissionRule } from '@/app/actions';

export const metadata = { title: 'Commissions' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/commissions';
const tr = (j) => (j && (j.fr || j.en)) || '';

function target(r) {
  if (r.scope === 'plan') return `Formule ${r.plan_key}`;
  if (r.scope === 'category') return tr(r.category);
  if (r.scope === 'store') return r.store;
  if (r.scope === 'product') return r.product;
  return 'Toutes les boutiques';
}

export default async function Commissions({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const manage = s.can('monetization.manage');
  const all = sp.historique === '1';
  const [{ data: rules, error }, { data: plans }, { data: cats }, { data: stores }, { data: products }] = await Promise.all([
    s.supabase.rpc('admin_commission_rules', { p_include_ended: all }),
    s.supabase.from('seller_plans').select('key, name, tier').order('sort'),
    s.supabase.from('categories').select('id, name, parent_id').eq('is_active', true).order('sort').limit(500),
    s.supabase.from('stores').select('id, name, plan_key').order('name').limit(500),
    s.supabase.from('products').select('id, title, stores(name)').order('created_at', { ascending: false }).limit(500),
  ]);
  const list = rules ?? [];
  const byScope = (sc) => list.filter((r) => r.scope === sc && r.state !== 'ended');
  const planRate = (k) => byScope('plan').find((r) => r.plan_key === k && r.state === 'active')?.rate;
  const catName = (c) => (c.parent_id ? `— ${tr(c.name)}` : tr(c.name));

  return (
    <>
      <div className="g-head">
        <div>
          <h1>Paramètres des commissions</h1>
          <p>La commission est calculée par la base, ligne par ligne, au moment où le paiement est confirmé par le serveur (prestataire ou virement constaté). Elle porte sur le prix des produits moins les remises, hors livraison et taxes. La règle la plus précise l’emporte : produit, puis boutique, puis catégorie, puis commandes B2B, puis formule. Une priorité plus haute passe avant, ce qui sert aux promotions.</p>
        </div>
      </div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <Stats items={(plans ?? []).map((p) => ({ label: `Formule ${tr(p.name)}`, value: planRate(p.key) != null ? fmtRate(planRate(p.key)) : '—', sub: 'Taux en vigueur' }))
        .concat([{ label: 'Règles particulières', value: String(list.filter((r) => r.scope !== 'plan' && r.state !== 'ended').length), sub: 'En vigueur ou programmées' }])} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Règles {all ? '(historique complet)' : 'en vigueur et programmées'}</h2></div>
          <a className="g-link" href={all ? here : `${here}?historique=1`}>{all ? 'Masquer les règles terminées' : 'Voir l’historique des taux'}</a></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Type</th><th>S’applique à</th><th className="g-num">Taux</th><th>Priorité</th><th>Période</th><th>Libellé</th><th>État</th>{manage && <th />}</tr></thead>
          <tbody>
            {list.map((r) => {
              const [st, tone] = RULE_STATE[r.state] ?? ['—', 'neutral'];
              return (
                <tr key={r.id}>
                  <td>{SCOPES[r.scope]}{r.b2b_only && r.scope !== 'b2b' ? ' · B2B' : ''}{r.is_promo ? <span className="pill wait" style={{ marginLeft: 6 }}>Promo</span> : null}</td>
                  <td>{target(r)}</td>
                  <td className="g-num"><b>{fmtRate(r.rate)}</b></td>
                  <td>{r.priority}</td>
                  <td className="g-nowrap">du {dateTime(r.starts_at, 'fr')}<br />{r.ends_at ? `au ${dateTime(r.ends_at, 'fr')}` : 'sans fin'}</td>
                  <td>{r.label ?? '—'}{r.contract_ref ? <><br /><small>Contrat {r.contract_ref}</small></> : null}<br /><small>par {r.created_by ?? 'système'}</small></td>
                  <td><span className={`pill ${tone}`}>{st}</span></td>
                  {manage && (
                    <td>{r.state !== 'ended' && (
                      <form action={endCommissionRule} className="m-inline">
                        <input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={r.id} />
                        <button className="m-btn" type="submit">Terminer</button>
                      </form>
                    )}</td>
                  )}
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={8}>Aucune règle.</td></tr>}
          </tbody>
        </table></div>
      </section>

      {manage ? (
        <section className="g-card">
          <div className="g-card-head"><div><h2>Nouvelle règle ou nouveau taux</h2>
            <span className="g-sub">Pour changer un taux, choisissez la règle à remplacer : elle se termine quand la nouvelle entre en vigueur, et l’historique reste consultable.</span></div></div>
          <form action={saveCommissionRule} className="m-toolbar" style={{ flexWrap: 'wrap', alignItems: 'end', gap: 12 }}>
            <input type="hidden" name="_back" value={here} />
            <label>Type<br /><select name="scope" defaultValue="plan">{Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Formule<br /><select name="plan_key" defaultValue=""><option value="">—</option>{(plans ?? []).map((p) => <option key={p.key} value={p.key}>{tr(p.name)}</option>)}</select></label>
            <label>Catégorie<br /><select name="category_id" defaultValue=""><option value="">—</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{catName(c)}</option>)}</select></label>
            <label>Boutique<br /><select name="store_id" defaultValue=""><option value="">—</option>{(stores ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label>Produit<br /><select name="product_id" defaultValue=""><option value="">—</option>{(products ?? []).map((p) => <option key={p.id} value={p.id}>{p.title} · {p.stores?.name}</option>)}</select></label>
            <label>Taux (%)<br /><input name="rate" inputMode="decimal" required size={6} placeholder="5" /></label>
            <label>Début<br /><input type="datetime-local" name="starts_at" /></label>
            <label>Fin<br /><input type="datetime-local" name="ends_at" /></label>
            <label>Priorité<br /><input name="priority" inputMode="numeric" size={4} placeholder="0" /></label>
            <label><input type="checkbox" name="b2b_only" /> Commandes B2B seulement</label>
            <label><input type="checkbox" name="is_promo" /> Promotion</label>
            <label>Libellé<br /><input name="label" maxLength={120} placeholder="Ex. Lancement peinture" /></label>
            <label>Référence du contrat<br /><input name="contract_ref" maxLength={120} /></label>
            <label>Remplace la règle<br /><select name="replaces" defaultValue=""><option value="">Aucune (règle nouvelle)</option>
              {list.filter((r) => r.state !== 'ended').map((r) => <option key={r.id} value={r.id}>{SCOPES[r.scope]} · {target(r)} · {fmtRate(r.rate)}</option>)}</select></label>
            <button className="m-btn primary" type="submit">Enregistrer</button>
          </form>
          <p className="g-note">Début vide : la règle s’applique tout de suite. Heures à l’heure de Kinshasa. Taux de 0 à 50 %. Une promotion reçoit la priorité 100 si aucune priorité n’est saisie.</p>
        </section>
      ) : (
        <p className="g-note">Votre rôle permet de consulter les règles. Leur modification demande la permission Monétisation.</p>
      )}
    </>
  );
}
