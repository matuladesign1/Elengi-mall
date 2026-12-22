// Monétisation · Emplacements et tarifs Elengi Ads (migration 0025). Modifier : monetization.manage.
// Les tarifs livrés sont des propositions : chaque emplacement reste fermé tant qu'il n'est pas activé ici.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { fmtMoney, AD_BILLING, AD_FORMAT } from '@/lib/finance';
import { saveAdPlacement } from '@/app/actions';

export const metadata = { title: 'Emplacements publicitaires' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/emplacements';

export default async function Placements({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage('payments.read');
  const manage = s.can('monetization.manage');
  const { data: rows, error } = await s.supabase.from('ad_placements').select('*').neq('key', 'boost').order('sort');
  return (
    <>
      <div className="g-head"><div>
        <h1>Emplacements et tarifs</h1>
        <p>Chaque emplacement a ses modes de facturation et ses prix. Au clic (CPC) et pour 1 000 affichages (CPM), le prix indiqué est le minimum : le vendeur peut proposer plus pour être montré plus souvent. Les forfaits sont payés par jour, semaine ou mois, avec un nombre de places limité. Un changement de tarif s’applique aux nouvelles campagnes. Les prix du Boost se règlent dans <a href="/admin/monetisation/publicite?vue=reglages">Elengi Ads, Réglages</a> ; il se montre partout, même là où un emplacement est fermé à la vente directe.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      <div className="g-grid">
        {(rows ?? []).map((p) => (
          <section key={p.key} className="g-card g-c4">
            <div className="g-card-head"><div><h2>{p.name?.fr}</h2><span className="g-sub">{AD_FORMAT[p.format]} · {p.description}</span></div>
              <span className={`pill ${p.is_active ? 'good' : 'neutral'}`}>{p.is_active ? 'Ouvert' : 'Fermé'}</span></div>
            {manage ? (
              <form action={saveAdPlacement} className="m-kv" style={{ display: 'grid', gap: 8 }}>
                <input type="hidden" name="_back" value={here} /><input type="hidden" name="key" value={p.key} />
                <label>Nom<br /><input name="name_fr" defaultValue={p.name?.fr} required /></label>
                <label>Description<br /><input name="description" defaultValue={p.description ?? ''} maxLength={200} /></label>
                <fieldset><legend>Facturation proposée</legend>
                  {Object.entries(AD_BILLING).filter(([k]) => p.format === 'product' || !['cpc', 'cpm'].includes(k)).map(([k, l]) => (
                    <label key={k} style={{ display: 'block' }}><input type="checkbox" name={`b_${k}`} defaultChecked={(p.billing ?? []).includes(k)} /> {l}</label>
                  ))}
                </fieldset>
                {p.format === 'product' && <>
                  <label>Prix minimum par clic ({p.currency})<br /><input name="min_cpc" inputMode="decimal" defaultValue={p.min_cpc ?? ''} /></label>
                  <label>Prix minimum pour 1 000 affichages<br /><input name="min_cpm" inputMode="decimal" defaultValue={p.min_cpm ?? ''} /></label>
                </>}
                <label>Forfait par jour<br /><input name="rate_daily" inputMode="decimal" defaultValue={p.rate_daily ?? ''} /></label>
                <label>Forfait par semaine<br /><input name="rate_weekly" inputMode="decimal" defaultValue={p.rate_weekly ?? ''} /></label>
                <label>Forfait par mois<br /><input name="rate_monthly" inputMode="decimal" defaultValue={p.rate_monthly ?? ''} /></label>
                <label>Places au forfait en même temps{p.needs_category ? ' (par catégorie)' : ''}<br /><input name="max_slots" inputMode="numeric" defaultValue={p.max_slots ?? ''} /></label>
                <label>Annonces montrées à la fois<br /><input name="per_request" inputMode="numeric" defaultValue={p.per_request} required /></label>
                <label><input type="checkbox" name="is_active" defaultChecked={p.is_active} /> Ouvert aux vendeurs</label>
                <button className="m-btn primary" type="submit">Enregistrer</button>
              </form>
            ) : (
              <ul className="g-list">
                {(p.billing ?? []).map((b) => <li key={b}>{AD_BILLING[b]} : {fmtMoney({ cpc: p.min_cpc, cpm: p.min_cpm, daily: p.rate_daily, weekly: p.rate_weekly, monthly: p.rate_monthly }[b], p.currency)}</li>)}
                {p.max_slots ? <li>{p.max_slots} places au forfait</li> : null}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
