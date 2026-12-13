// Monétisation · Formules vendeurs (Free, Premium, Business) : prix, limites, avantages, et formule de chaque boutique.
// Les abonnements payés se suivent dans « Abonnements vendeurs » ; ici la formule d'une boutique peut aussi être fixée
// à la main (contrat négocié), sans échéance, et chaque changement est journalisé.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { fmtMoney, PLAN_FEATURES } from '@/lib/finance';
import { saveSellerPlan, setStorePlan } from '@/app/actions';

export const metadata = { title: 'Formules vendeurs' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/formules';
const tr = (j) => (j && (j.fr || j.en)) || '';

export default async function Plans({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const manage = s.can('monetization.manage');
  const [{ data: plans }, { data: stores }, { data: curs }] = await Promise.all([
    s.supabase.from('seller_plans').select('*').order('sort'),
    s.supabase.from('stores').select('id, name, plan_key, status').order('name').limit(500),
    s.supabase.from('currencies').select('code').eq('enabled', true).order('code'),
  ]);
  const count = (k) => (stores ?? []).filter((b) => b.plan_key === k).length;

  return (
    <>
      <div className="g-head"><div>
        <h1>Formules vendeurs</h1>
        <p>Prix, limites et avantages de chaque formule. Le taux de commission de chaque formule se règle dans les paramètres des commissions. Aucun abonnement n’est prélevé automatiquement : un vendeur ne passe à une formule payante qu’après un paiement confirmé.</p>
      </div></div>
      <Flash searchParams={sp} />
      <div className="g-grid">
        {(plans ?? []).map((p) => (
          <section key={p.key} className="g-card g-c4">
            <div className="g-card-head"><div><h2>{tr(p.name)}</h2><span className="g-sub">{count(p.key)} boutique{count(p.key) > 1 ? 's' : ''} · {p.is_active ? 'active' : 'désactivée'}</span></div>
              <b>{fmtMoney(p.price_month, p.currency)} / mois</b></div>
            {manage ? (
              <form action={saveSellerPlan} className="m-kv" style={{ display: 'grid', gap: 8 }}>
                <input type="hidden" name="_back" value={here} /><input type="hidden" name="key" value={p.key} />
                <label>Nom<br /><input name="name_fr" defaultValue={p.name?.fr} required /></label>
                <label>Nom (anglais)<br /><input name="name_en" defaultValue={p.name?.en} /></label>
                <label>Prix mensuel<br /><input name="price_month" inputMode="decimal" defaultValue={p.price_month} required /></label>
                <label>Prix annuel<br /><input name="price_year" inputMode="decimal" defaultValue={p.price_year ?? ''} /></label>
                <label>Devise<br /><select name="currency" defaultValue={p.currency}>{(curs ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
                <label>Produits au maximum (vide = sans limite)<br /><input name="max_products" inputMode="numeric" defaultValue={p.limits?.max_products ?? ''} /></label>
                <label>Membres d’équipe au maximum<br /><input name="max_team" inputMode="numeric" defaultValue={p.limits?.max_team ?? ''} /></label>
                <label>Avantages (un code par ligne)<br /><textarea name="features" rows={6} defaultValue={(p.features ?? []).join('\n')} /></label>
                <small>{(p.features ?? []).map((f) => PLAN_FEATURES[f] ?? f).join(' · ')}</small>
                <input type="hidden" name="tier" value={p.tier} /><input type="hidden" name="sort" value={p.sort} />
                <label><input type="checkbox" name="is_public" defaultChecked={p.is_public} /> Proposée aux vendeurs</label>
                <label><input type="checkbox" name="is_active" defaultChecked={p.is_active} /> Active</label>
                <button className="m-btn primary" type="submit">Enregistrer</button>
              </form>
            ) : (
              <ul className="g-list">
                <li>Annuel : {p.price_year != null ? fmtMoney(p.price_year, p.currency) : '—'}</li>
                <li>Produits : {p.limits?.max_products ?? 'sans limite'}</li>
                {(p.features ?? []).map((f) => <li key={f}>{PLAN_FEATURES[f] ?? f}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Formule de chaque boutique</h2><span className="g-sub">À utiliser pour un contrat négocié ou un geste commercial ; le changement est journalisé.</span></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Boutique</th><th>Statut</th><th>Formule</th>{manage && <th>Changer</th>}</tr></thead>
          <tbody>{(stores ?? []).map((b) => (
            <tr key={b.id}>
              <td>{b.name}</td><td>{b.status}</td><td>{tr((plans ?? []).find((p) => p.key === b.plan_key)?.name) || b.plan_key}</td>
              {manage && (
                <td><form action={setStorePlan} className="m-inline">
                  <input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} />
                  <select name="plan_key" defaultValue={b.plan_key}>{(plans ?? []).filter((p) => p.is_active).map((p) => <option key={p.key} value={p.key}>{tr(p.name)}</option>)}</select>
                  <input name="note" placeholder="Motif (contrat…)" maxLength={300} />
                  <button className="m-btn" type="submit">Appliquer</button>
                </form></td>
              )}
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
