// Logistique · Partenaires de livraison (migration 0026). Lire : orders.read. Ajouter, modifier : orders.manage.
// Le coût propre à un partenaire (au lieu de celui du tarif) se règle avec monetization.manage.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { fmtMoney, DELIVERY_SERVICE, PARTNER_KIND, costLabel } from '@/lib/finance';
import { saveDeliveryPartner } from '@/app/actions';

export const metadata = { title: 'Partenaires de livraison' };
export const dynamic = 'force-dynamic';
const here = '/admin/livraison/partenaires';

function PartnerForm({ p, canPrice }) {
  return (
    <form action={saveDeliveryPartner} className="m-kv" style={{ display: 'grid', gap: 8 }}>
      <input type="hidden" name="_back" value={here} />{p ? <input type="hidden" name="id" value={p.id} /> : null}
      <label>Type<br /><select name="kind" defaultValue={p?.kind ?? 'courier'}>
        {Object.entries(PARTNER_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Nom<br /><input name="name" defaultValue={p?.name ?? ''} required maxLength={120} /></label>
      {p ? <p className="g-sub">Compte : {p.email}</p>
        : <label>E-mail de son compte Elengi Mall<br /><input name="email" type="email" required placeholder="Le partenaire doit d’abord s’inscrire" /></label>}
      <label>Téléphone<br /><input name="phone" defaultValue={p?.phone ?? ''} placeholder="+243 81 234 5678" /></label>
      <label>Villes couvertes (séparées par des virgules)<br /><input name="cities" defaultValue={(p?.cities ?? []).join(', ')} /></label>
      <fieldset><legend>Services</legend>
        {Object.entries(DELIVERY_SERVICE).map(([k, l]) => (
          <label key={k} style={{ marginRight: 12 }}><input type="checkbox" name={`svc_${k}`} defaultChecked={(p?.services ?? ['standard']).includes(k)} /> {l}</label>))}
      </fieldset>
      {canPrice ? (
        <fieldset><legend>Coût propre à ce partenaire (sinon celui du tarif)</legend>
          <label><input type="radio" name="cost_mode" value="" defaultChecked={!p?.cost_mode} /> Celui du tarif</label>{' '}
          <label><input type="radio" name="cost_mode" value="percent" defaultChecked={p?.cost_mode === 'percent'} /> % du prix</label>{' '}
          <label><input type="radio" name="cost_mode" value="fixed" defaultChecked={p?.cost_mode === 'fixed'} /> Montant fixe</label>
          <input name="cost_value" inputMode="decimal"
            defaultValue={p?.cost_mode === 'percent' ? Math.round(Number(p.cost_value) * 10000) / 100 : (p?.cost_value ?? '')} />
        </fieldset>
      ) : (p?.cost_mode ? <>
        <input type="hidden" name="cost_mode" value={p.cost_mode} />
        <input type="hidden" name="cost_value" value={p.cost_mode === 'percent' ? Math.round(Number(p.cost_value) * 10000) / 100 : p.cost_value} />
      </> : null)}
      <label>Statut<br /><select name="status" defaultValue={p?.status ?? 'active'}><option value="active">Actif</option><option value="suspended">Suspendu</option></select></label>
      <label>Note interne<br /><input name="note" defaultValue={p?.note ?? ''} maxLength={500} /></label>
      <button className="m-btn primary" type="submit">{p ? 'Enregistrer' : 'Ajouter le partenaire'}</button>
    </form>
  );
}

export default async function Partners({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('orders.read');
  const { data: d, error } = await s.supabase.rpc('admin_delivery');
  const manage = !!d?.can_manage;
  const partners = d?.partners ?? [];
  return (
    <>
      <div className="g-head"><div>
        <h1>Partenaires de livraison</h1>
        <p>Un partenaire est un livreur indépendant ou une société de livraison qui a un compte Elengi Mall. Il voit ses courses dans l’espace livreur, prend le colis chez le vendeur, le remet avec une photo, et retire ce qu’il a gagné vers un compte qu’il a déclaré.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <section className="g-card">
        {!partners.length ? <p className="g-note">Aucun partenaire pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Partenaire</th><th>Services</th><th>Villes</th><th>Coût</th><th className="g-num">En cours</th><th className="g-num">Livrées</th><th className="g-num">Dû (attente · disponible)</th><th>Statut</th>{manage ? <th /> : null}</tr></thead>
            <tbody>{partners.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.name}</strong><br /><span className="g-sub">{PARTNER_KIND[p.kind]} · {p.email}{p.phone ? ` · ${p.phone}` : ''}</span></td>
                <td>{(p.services ?? []).map((k) => DELIVERY_SERVICE[k]).join(', ')}</td>
                <td>{(p.cities ?? []).join(', ') || '—'}</td>
                <td>{p.cost_mode ? costLabel(p.cost_mode, p.cost_value, 'USD') : 'Celui du tarif'}</td>
                <td className="g-num">{p.active_shipments}</td><td className="g-num">{p.delivered}</td>
                <td className="g-num g-nowrap">{(p.wallet ?? []).length ? p.wallet.map((w) => `${fmtMoney(w.pending, w.currency)} · ${fmtMoney(w.available, w.currency)}`).join(' ; ') : '—'}</td>
                <td><span className={`pill ${p.status === 'active' ? 'good' : 'bad'}`}>{p.status === 'active' ? 'Actif' : 'Suspendu'}</span></td>
                {manage ? <td><details><summary className="m-btn">Modifier</summary><PartnerForm p={p} canPrice={!!d?.can_price} /></details></td> : null}
              </tr>))}</tbody>
          </table></div>
        )}
        {manage ? <details style={{ marginTop: 12 }}><summary className="m-btn primary">Ajouter un partenaire</summary><PartnerForm canPrice={!!d?.can_price} /></details> : null}
      </section>
    </>
  );
}
