import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { money, day } from '@/lib/format';
import { createCoupon, setCouponActive } from '@/app/actions';

export const metadata = { title: 'Coupons' };
const here = '/vendeur/coupons';

function state(c) {
  const now = Date.now();
  if (!c.is_active) return ['Désactivé', 'neutral'];
  if (c.ends_at && Date.parse(c.ends_at) < now) return ['Expiré', 'bad'];
  if (c.usage_limit != null && c.used_count >= c.usage_limit) return ['Épuisé', 'bad'];
  if (Date.parse(c.starts_at) > now) return ['Programmé', 'wait'];
  return ['Actif', 'good'];
}
const reduction = (c) => (c.discount_type === 'percent' ? `${Number(c.value)} %` : money(c.value, c.currency));

export default async function Coupons({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Coupons" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const [{ data: coupons }, { data: currencies }, { data: claims }] = await Promise.all([
    s.supabase.from('coupons').select('*').eq('store_id', b.id).order('created_at', { ascending: false }),
    s.supabase.from('currencies').select('code, name').eq('enabled', true).order('code'),
    s.supabase.from('coupon_claims').select('coupon_id, used_at, coupons!inner(store_id)').eq('coupons.store_id', b.id).limit(5000),
  ]);
  const claimed = {};
  for (const c of claims ?? []) claimed[c.coupon_id] = (claimed[c.coupon_id] ?? 0) + 1;
  return (
    <>
      <PageHead title="Coupons" sub="Réductions financées par votre boutique. Les acheteurs les récupèrent sur vos fiches produit et dans leur panier ; la base vérifie chaque condition au moment de la commande." />
      <Flash searchParams={searchParams} />

      <section className="card">
        <h2>Créer un coupon</h2>
        <form action={createCoupon} className="stack">
          <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
          <div className="row">
            <label>Code<input name="code" required maxLength={32} placeholder="BIENVENUE-10" style={{ textTransform: 'uppercase' }} /></label>
            <label style={{ flex: '2 1 260px' }}>Titre affiché aux acheteurs<input name="title" maxLength={80} placeholder="Ex. : 10 % sur votre première commande" /></label>
          </div>
          <div className="row">
            <label>Type de réduction
              <select name="discount_type" defaultValue="percent">
                <option value="percent">Pourcentage</option>
                <option value="amount">Montant fixe</option>
              </select>
            </label>
            <label>Valeur<input name="value" inputMode="decimal" required placeholder="10" /></label>
            <label>Devise
              <select name="currency" defaultValue="">
                <option value="">Celle de la commande</option>
                {(currencies ?? []).map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
            </label>
            <label>Commande minimale<input name="min_order" inputMode="decimal" placeholder="0" /></label>
          </div>
          <div className="row">
            <label>Début<input name="starts_on" type="date" /></label>
            <label>Fin<input name="ends_on" type="date" /></label>
            <label>Utilisations au total<input name="usage_limit" inputMode="numeric" placeholder="Illimité" /></label>
            <label>Par acheteur<input name="per_user_limit" inputMode="numeric" defaultValue="1" /></label>
          </div>
          <label className="check"><input type="checkbox" name="is_public" defaultChecked /> Visible par tous les acheteurs (sinon, seuls ceux à qui vous donnez le code peuvent l’ajouter, dans Mon Elengi → Coupons)</label>
          <p className="muted">Pourcentage : 90 % au plus. Montant fixe ou commande minimale : choisissez la devise, le coupon ne s’applique alors qu’aux commandes dans cette devise. Dates à l’heure de Kinshasa.</p>
          <div><button className="btn">Créer le coupon</button></div>
        </form>
      </section>

      <section className="card">
        <h2>Vos coupons</h2>
        {!coupons?.length ? <Empty>Aucun coupon pour l’instant.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Code</th><th>Réduction</th><th>Conditions</th><th>Période</th><th className="num">Récupérés</th><th className="num">Utilisés</th><th>État</th><th></th></tr></thead>
            <tbody>{coupons.map((c) => {
              const [label, tone] = state(c);
              return (
                <tr key={c.id}>
                  <td><b>{c.code}</b>{c.title && <div className="muted">{c.title}</div>}{!c.is_public && <div className="muted">Code privé</div>}</td>
                  <td>{reduction(c)}</td>
                  <td className="muted">{Number(c.min_order) > 0 ? `Dès ${money(c.min_order, c.currency)}` : 'Sans minimum'} · {c.per_user_limit} par acheteur</td>
                  <td className="muted">{day(c.starts_at)} → {c.ends_at ? day(c.ends_at) : 'sans fin'}</td>
                  <td className="num">{claimed[c.id] ?? 0}</td>
                  <td className="num">{c.used_count}{c.usage_limit != null ? ` / ${c.usage_limit}` : ''}</td>
                  <td><span className={`pill ${tone}`}>{label}</span></td>
                  <td>
                    <form action={setCouponActive} className="inline">
                      <input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={String(!c.is_active)} /><Back to={here} />
                      <button className={`btn small ${c.is_active ? 'ghost' : ''}`}>{c.is_active ? 'Désactiver' : 'Réactiver'}</button>
                    </form>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
