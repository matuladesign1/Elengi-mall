// Logistique · Zones et tarifs de la livraison Elengi (migration 0026).
// Lire : orders.read ou monetization.manage. Modifier zones, tarifs et ouverture : monetization.manage.
// Le prix est calculé par la base au panier ; rien n'est converti d'une devise à l'autre.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { fmtMoney, DELIVERY_SERVICE, costLabel } from '@/lib/finance';
import { saveDeliverySettings, saveDeliveryZone, saveDeliveryRate } from '@/app/actions';

export const metadata = { title: 'Zones et tarifs de livraison' };
export const dynamic = 'force-dynamic';
const here = '/admin/livraison';

// Exemple de prix pour 1 kg et pour 10 kg, avec la marge d'Elengi Mall
function sample(r, zone, kg) {
  const price = Math.max(Number(r.base_price) + Number(r.per_kg) * Math.ceil(kg * 2) / 2 + Number(r.per_km) * Number(zone?.distance_km ?? 0), Number(r.min_price));
  const cost = r.cost_mode === 'percent' ? price * Number(r.cost_value) : Number(r.cost_value);
  return { price, cost, margin: price - cost };
}

function ZoneForm({ z, countries }) {
  return (
    <form action={saveDeliveryZone} className="m-kv" style={{ display: 'grid', gap: 8 }}>
      <input type="hidden" name="_back" value={here} />{z ? <input type="hidden" name="id" value={z.id} /> : null}
      <label>Nom affiché<br /><input name="name" defaultValue={z?.name ?? ''} placeholder="Ex. : Kinshasa · Gombe" required maxLength={120} /></label>
      <label>Pays<br /><select name="country" defaultValue={z?.country_code ?? 'CD'}>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.name?.fr ?? c.code}</option>)}</select></label>
      <label>Ville (vide : tout le pays)<br /><input name="city" defaultValue={z?.city ?? ''} maxLength={120} /></label>
      <label>Commune (vide : toute la ville)<br /><input name="commune" defaultValue={z?.commune ?? ''} maxLength={120} /></label>
      <label>Distance depuis le dépôt (km)<br /><input name="distance_km" inputMode="decimal" defaultValue={z?.distance_km ?? 0} /></label>
      <label><input type="checkbox" name="is_active" defaultChecked={!!z?.is_active} /> Zone desservie</label>
      <button className="m-btn primary" type="submit">{z ? 'Enregistrer' : 'Ajouter la zone'}</button>
    </form>
  );
}

function RateForm({ r, zones, currencies }) {
  return (
    <form action={saveDeliveryRate} className="m-kv" style={{ display: 'grid', gap: 8 }}>
      <input type="hidden" name="_back" value={here} />{r ? <input type="hidden" name="id" value={r.id} /> : null}
      <label>Zone<br /><select name="zone_id" defaultValue={r?.zone_id ?? ''} required>
        <option value="" disabled>Choisir…</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
      <label>Service<br /><select name="service" defaultValue={r?.service ?? 'standard'}>
        {Object.entries(DELIVERY_SERVICE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Devise<br /><select name="currency" defaultValue={r?.currency ?? 'USD'}>
        {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select></label>
      <label>Prix de base<br /><input name="base_price" inputMode="decimal" defaultValue={r?.base_price ?? ''} required /></label>
      <label>Prix par kg (poids réel ou volumique, le plus grand)<br /><input name="per_kg" inputMode="decimal" defaultValue={r?.per_kg ?? 0} /></label>
      <label>Prix par km<br /><input name="per_km" inputMode="decimal" defaultValue={r?.per_km ?? 0} /></label>
      <label>Prix minimum<br /><input name="min_price" inputMode="decimal" defaultValue={r?.min_price ?? 0} /></label>
      <label>Poids maximum (kg, facultatif)<br /><input name="max_weight_kg" inputMode="decimal" defaultValue={r?.max_weight_kg ?? ''} /></label>
      <fieldset><legend>Coût du transporteur</legend>
        <label><input type="radio" name="cost_mode" value="percent" defaultChecked={(r?.cost_mode ?? 'percent') === 'percent'} /> Pourcentage du prix</label>{' '}
        <label><input type="radio" name="cost_mode" value="fixed" defaultChecked={r?.cost_mode === 'fixed'} /> Montant fixe</label>
        <input name="cost_value" inputMode="decimal" required placeholder="Ex. : 80 (%) ou 4,00"
          defaultValue={r ? (r.cost_mode === 'percent' ? Math.round(Number(r.cost_value) * 10000) / 100 : r.cost_value) : ''} />
      </fieldset>
      <label>Délai (jours) : de <input name="lead_min_days" inputMode="numeric" style={{ width: 60 }} defaultValue={r?.lead_min_days ?? 0} /> à{' '}
        <input name="lead_max_days" inputMode="numeric" style={{ width: 60 }} defaultValue={r?.lead_max_days ?? 1} /></label>
      <label><input type="checkbox" name="is_active" defaultChecked={!!r?.is_active} /> Tarif proposé aux acheteurs</label>
      <button className="m-btn primary" type="submit">{r ? 'Enregistrer' : 'Ajouter le tarif'}</button>
    </form>
  );
}

export default async function DeliveryPricing({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage(['orders.read', 'monetization.manage']);
  const [{ data: d, error }, { data: countries }, { data: currencies }] = await Promise.all([
    s.supabase.rpc('admin_delivery'),
    s.supabase.from('countries').select('code, name').order('code'),
    s.supabase.from('currencies').select('code').order('code'),
  ]);
  const edit = !!d?.can_price;
  const zones = d?.zones ?? [];
  const rates = d?.rates ?? [];
  const zoneById = Object.fromEntries(zones.map((z) => [z.id, z]));
  const activePartners = (d?.partners ?? []).filter((p) => p.status === 'active').length;
  const activeRates = rates.filter((r) => r.is_active && zoneById[r.zone_id]?.is_active).length;

  return (
    <>
      <div className="g-head"><div>
        <h1>Zones et tarifs de livraison</h1>
        <p>La livraison Elengi est un choix de l’acheteur au panier. Son prix est calculé par la base d’après la zone de l’adresse (commune, sinon ville, sinon pays), le poids et la distance. Ce prix n’est pas un bénéfice : il est gardé à part jusqu’à la livraison prouvée, puis le coût du transporteur va au livreur et seule la différence entre en revenus logistiques.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {!d?.enabled ? <p className="w-warn">La livraison Elengi est fermée : les acheteurs ne la voient pas et les vendeurs livrent eux-mêmes, comme avant.</p> : null}
      <Stats items={[
        { label: 'Livraison Elengi', value: d?.enabled ? 'Ouverte' : 'Fermée' },
        { label: 'Zones desservies', value: String(zones.filter((z) => z.is_active).length) },
        { label: 'Tarifs actifs', value: String(activeRates) },
        { label: 'Partenaires actifs', value: String(activePartners), sub: <a href="/admin/livraison/partenaires">Gérer</a> },
      ]} />

      {edit ? (
        <section className="g-card">
          <div className="g-card-head"><div><h2>Ouverture</h2><span className="g-sub">Il faut au moins une zone avec un tarif actif et un partenaire actif</span></div></div>
          <form action={saveDeliverySettings} className="m-inline" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
            <input type="hidden" name="_back" value={here} />
            <label><input type="checkbox" name="enabled" defaultChecked={!!d?.enabled} /> Proposer la livraison Elengi au panier</label>
            <label>Délai avant que la part du livreur soit disponible (jours)<br /><input name="release_days" inputMode="numeric" defaultValue={d?.release_days ?? 2} style={{ width: 80 }} /></label>
            <button className="m-btn primary" type="submit">Enregistrer</button>
          </form>
        </section>
      ) : null}

      <section className="g-card">
        <div className="g-card-head"><div><h2>Zones</h2><span className="g-sub">La zone la plus précise l’emporte : commune, puis ville, puis pays</span></div></div>
        {!zones.length ? <p className="g-note">Aucune zone pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Zone</th><th>Pays</th><th>Ville</th><th>Commune</th><th className="g-num">Distance</th><th>État</th>{edit ? <th /> : null}</tr></thead>
            <tbody>{zones.map((z) => (
              <tr key={z.id}><td>{z.name}</td><td>{z.country_code}</td><td>{z.city ?? 'Tout le pays'}</td><td>{z.commune ?? (z.city ? 'Toute la ville' : '—')}</td>
                <td className="g-num">{Number(z.distance_km).toLocaleString('fr-FR')} km</td>
                <td><span className={`pill ${z.is_active ? 'good' : 'neutral'}`}>{z.is_active ? 'Desservie' : 'Fermée'}</span></td>
                {edit ? <td><details><summary className="m-btn">Modifier</summary><ZoneForm z={z} countries={countries ?? []} /></details></td> : null}
              </tr>))}</tbody>
          </table></div>
        )}
        {edit ? <details style={{ marginTop: 12 }}><summary className="m-btn primary">Ajouter une zone</summary><ZoneForm countries={countries ?? []} /></details> : null}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Tarifs</h2><span className="g-sub">Un tarif par zone, service et devise · exemples de prix calculés pour 1 kg et 10 kg</span></div></div>
        {!rates.length ? <p className="g-note">Aucun tarif pour l’instant.</p> : (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Zone</th><th>Service</th><th className="g-num">Base · /kg · /km · min.</th><th>Coût transporteur</th><th className="g-num">1 kg : prix / marge</th><th className="g-num">10 kg : prix / marge</th><th>Délai</th><th>État</th>{edit ? <th /> : null}</tr></thead>
            <tbody>{rates.map((r) => {
              const a = sample(r, zoneById[r.zone_id], 1); const b = sample(r, zoneById[r.zone_id], 10);
              return (
                <tr key={r.id}><td>{r.zone}</td><td>{DELIVERY_SERVICE[r.service]} · {r.currency}</td>
                  <td className="g-num g-nowrap">{fmtMoney(r.base_price, r.currency)} · {fmtMoney(r.per_kg, r.currency)} · {fmtMoney(r.per_km, r.currency)} · {fmtMoney(r.min_price, r.currency)}</td>
                  <td>{costLabel(r.cost_mode, r.cost_value, r.currency)}</td>
                  <td className="g-num g-nowrap">{fmtMoney(a.price, r.currency)} / <span className={a.margin < 0 ? 'w-warn' : ''}>{fmtMoney(a.margin, r.currency)}</span></td>
                  <td className="g-num g-nowrap">{fmtMoney(b.price, r.currency)} / <span className={b.margin < 0 ? 'w-warn' : ''}>{fmtMoney(b.margin, r.currency)}</span></td>
                  <td>{r.lead_min_days}–{r.lead_max_days} j</td>
                  <td><span className={`pill ${r.is_active ? 'good' : 'neutral'}`}>{r.is_active ? 'Actif' : 'Inactif'}</span></td>
                  {edit ? <td><details><summary className="m-btn">Modifier</summary><RateForm r={r} zones={zones} currencies={currencies ?? []} /></details></td> : null}
                </tr>);
            })}</tbody>
          </table></div>
        )}
        {edit && zones.length ? <details style={{ marginTop: 12 }}><summary className="m-btn primary">Ajouter un tarif</summary><RateForm zones={zones} currencies={currencies ?? []} /></details> : null}
      </section>
    </>
  );
}
