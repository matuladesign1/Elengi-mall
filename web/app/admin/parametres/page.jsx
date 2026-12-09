import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { date, tr, pct } from '@/lib/format';
import { addRate, saveSetting, toggleCountry } from '@/app/actions';

export const metadata = { title: 'Paramètres' };
const here = '/admin/parametres';

export default async function Settings({ searchParams }) {
  const s = await staffPage('settings.manage');
  const [{ data: rates }, { data: settings }, { data: currencies }, { data: countries }] = await Promise.all([
    s.supabase.from('latest_exchange_rates').select('*').order('base'),
    s.supabase.from('platform_settings').select('*'),
    s.supabase.from('currencies').select('code, name').eq('enabled', true).order('code'),
    s.supabase.from('countries').select('code, name, currency, enabled').order('code'),
  ]);
  const setting = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  return (
    <>
      <PageHead title="Paramètres" sub="Devises, commission et pays ouverts. Chaque modification est inscrite au journal d’audit." />
      <Flash searchParams={searchParams} />
      <div className="grid2">
        <section className="card">
          <h2>Commission et TVA</h2>
          <form action={saveSetting} className="row" style={{ marginBottom: 12 }}>
            <input type="hidden" name="key" value="commission_rate" /><Back to={here} />
            <label>Commission Elengi Mall (%)<input name="percent" inputMode="decimal" defaultValue={Number(setting.commission_rate ?? 0) * 100} /></label>
            <button className="btn">Enregistrer</button>
          </form>
          <p className="muted">Actuellement {pct(setting.commission_rate)}. Elle s’applique aux nouvelles commandes, déduite du montant reversé au vendeur.</p>
          <form action={saveSetting} className="row">
            <input type="hidden" name="key" value="vat_rate_cd" /><Back to={here} />
            <label>TVA RD Congo (%)<input name="percent" inputMode="decimal" defaultValue={Number(setting.vat_rate_cd ?? 0.16) * 100} /></label>
            <button className="btn ghost">Enregistrer</button>
          </form>
        </section>
        <section className="card">
          <h2>Taux de change</h2>
          <p className="muted">L’application convertit les prix avec le dernier taux saisi ici. Indiquez la source (banque, BCC…).</p>
          <form action={addRate} className="row" style={{ marginBottom: 14 }}>
            <Back to={here} />
            <label>1 unité de<select name="base" defaultValue="USD">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
            <label>vaut (en)<select name="quote" defaultValue="CDF">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
            <label>Taux<input name="rate" inputMode="decimal" required /></label>
            <label>Source<input name="source" placeholder="Ex. : BCC, taux du jour" /></label>
            <button className="btn">Ajouter</button>
          </form>
          {!rates?.length ? <Empty>Aucun taux saisi : l’application affiche les prix dans la devise du vendeur.</Empty> : (
            <table><thead><tr><th>Paire</th><th className="num">Taux</th><th>Source</th><th>Saisi le</th></tr></thead>
              <tbody>{rates.map((r) => <tr key={r.base + r.quote}><td>{r.base} → {r.quote}</td><td className="num">{Number(r.rate).toLocaleString('fr-FR')}</td><td className="muted">{r.source}</td><td className="muted">{date(r.fetched_at)}</td></tr>)}</tbody></table>
          )}
        </section>
      </div>
      <section className="card">
        <h2>Pays ouverts</h2>
        <p className="muted">Lancement en RD Congo ; ouvrez les autres pays quand la logistique et les paiements y sont prêts.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Pays</th><th>Devise</th><th>Statut</th><th></th></tr></thead>
          <tbody>{(countries ?? []).map((c) => (
            <tr key={c.code}><td>{tr(c.name)}</td><td>{c.currency}</td><td>{c.enabled ? 'Ouvert' : 'Fermé'}</td>
              <td><form action={toggleCountry} className="inline"><input type="hidden" name="code" value={c.code} /><input type="hidden" name="enabled" value={String(!c.enabled)} /><Back to={here} />
                <button className="btn small ghost">{c.enabled ? 'Fermer' : 'Ouvrir'}</button></form></td></tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
