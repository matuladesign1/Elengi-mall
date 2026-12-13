// Monétisation · Elengi Ads : campagnes à valider et en cours, recharges à encaisser, revenus (migration 0025).
// Valider ou retirer une campagne : marketing.manage. Enregistrer un paiement reçu : payments.manage (référence unique, montant exact).
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import { publicUrl } from '@/lib/media';
import { fmtMoney, AD_BILLING, AD_STATUS, AD_END, PAY_METHODS, ctr } from '@/lib/finance';
import { reviewAdCampaign, setAdCampaign, confirmAdTopup, voidAdTopup } from '@/app/actions';

export const metadata = { title: 'Elengi Ads' };
export const dynamic = 'force-dynamic';
const here = '/admin/monetisation/publicite';
const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');
const METHODS = ['bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'other'];

export default async function AdminAds({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage(['payments.read', 'marketing.manage']);
  const mkt = s.can('marketing.manage');
  const pay = s.can('payments.manage');
  const q = typeof sp.q === 'string' && sp.q.trim() ? sp.q.trim() : null;
  const status = Object.keys(AD_STATUS).includes(sp.status) ? sp.status : null;
  const [{ data: d, error }, { data: placements }] = await Promise.all([
    s.supabase.rpc('admin_ads', { p_status: status, p_search: q }),
    s.supabase.from('ad_placements').select('key, name, is_active').order('sort'),
  ]);
  const plName = (k) => (placements ?? []).find((p) => p.key === k)?.name?.fr ?? k;
  const camps = d?.campaigns ?? [];
  const pending = camps.filter((c) => c.status === 'pending');
  const openTop = (d?.topups ?? []).filter((t) => t.status === 'open');
  const counts = d?.counts ?? {};
  const inactive = (placements ?? []).filter((p) => !p.is_active).length;

  return (
    <>
      <div className="g-head"><div>
        <h1>Elengi Ads</h1>
        <p>Les vendeurs paient leur crédit publicitaire d’avance, puis envoient leurs campagnes. Une campagne n’est diffusée qu’après validation ici ; elle porte toujours la mention « Sponsorisé » et s’arrête à son budget. Les tarifs se règlent dans <a href="/admin/monetisation/emplacements">Emplacements et tarifs</a>.</p>
      </div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{error.message}</p> : null}
      {inactive > 0 ? <p className="w-warn">{inactive} emplacement{inactive > 1 ? 's' : ''} désactivé{inactive > 1 ? 's' : ''} : les vendeurs ne peuvent pas les acheter. Vérifiez les tarifs et activez ceux que vous voulez ouvrir.</p> : null}
      <Stats items={[
        { label: 'À valider', value: String(counts.pending ?? 0) },
        { label: 'En cours', value: String((counts.active ?? 0) + (counts.paused ?? 0)) },
        { label: 'Recharges à encaisser', value: String(openTop.length) },
        ...(d?.totals ?? []).map((t) => ({ label: `Revenus ${t.currency}`, value: fmtMoney(t.revenue_month, t.currency), sub: `Ce mois · ${fmtMoney(t.revenue, t.currency)} au total · crédit non dépensé ${fmtMoney(t.credit_owed, t.currency)}` })),
      ]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Campagnes à valider</h2><span className="g-sub">Vérifiez le produit, l’image et le texte : rien de trompeur, rien d’interdit</span></div></div>
        {!pending.length && <p className="g-note">Aucune campagne en attente.</p>}
        {pending.map((c) => (
          <div key={c.id} className="g-card" style={{ marginBottom: 10 }}>
            <div className="g-card-head"><div><h3><a href={`${here}/${c.id}`}>{c.name || c.product_title || c.title || 'Campagne'}</a></h3>
              <span className="g-sub">{c.store_name} · {plName(c.placement_key)} · {AD_BILLING[c.billing]} {fmtMoney(c.bid, c.currency)} · budget {fmtMoney(c.budget, c.currency)} · {day(c.starts_at)} → {day(c.ends_at)}</span></div></div>
            <ul className="g-list">
              {c.product_title ? <li>Produit : {c.product_title}</li> : null}
              {c.keywords?.length ? <li>Mots-clés : {c.keywords.join(', ')}</li> : null}
              {c.title ? <li>Titre : {c.title}</li> : null}
            </ul>
            {c.image_path ? <img src={publicUrl('store-assets', c.image_path)} alt="" style={{ maxWidth: '100%', maxHeight: 180, borderRadius: 8 }} /> : null}
            {mkt && (
              <div className="m-actions" style={{ marginTop: 8 }}>
                <form action={reviewAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="decision" value="approve" /><button className="m-btn primary" type="submit">Accepter</button></form>
                <form action={reviewAdCampaign} className="m-inline"><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="decision" value="reject" /><input type="text" name="reason" placeholder="Motif du refus (envoyé au vendeur)" required maxLength={300} />
                  <button className="m-btn" type="submit">Refuser</button></form>
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Recharges à encaisser</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Recharge</th><th>Boutique</th><th>Échéance</th><th className="g-num">Montant</th>{pay && <th>Paiement reçu</th>}</tr></thead>
          <tbody>
            {openTop.map((t) => (
              <tr key={t.id}>
                <td><a href={`${here}/recharge/${t.id}`}>{t.number}</a></td><td>{t.store_name}</td><td className="g-nowrap">{day(t.due_at)}</td>
                <td className="g-num">{fmtMoney(t.amount, t.currency)}</td>
                {pay && (
                  <td>
                    <form action={confirmAdTopup} className="m-inline">
                      <input type="hidden" name="_back" value={here} /><input type="hidden" name="topup_id" value={t.id} />
                      <select name="method" defaultValue="bank_transfer">{METHODS.map((m) => <option key={m} value={m}>{PAY_METHODS[m]}</option>)}</select>
                      <input type="text" className="m-ref" name="reference" placeholder="Référence de l’opération" required minLength={4} maxLength={120} />
                      <input type="text" name="amount" inputMode="decimal" placeholder={`Montant (${t.currency})`} required />
                      <button className="m-btn primary" type="submit">Enregistrer</button>
                    </form>
                    <form action={voidAdTopup} className="m-inline">
                      <input type="hidden" name="_back" value={here} /><input type="hidden" name="topup_id" value={t.id} />
                      <input type="text" name="reason" placeholder="Motif d’annulation" maxLength={300} /><button className="m-btn" type="submit">Annuler</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
            {!openTop.length && <tr><td colSpan={pay ? 5 : 4}>Aucune recharge en attente.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Toutes les campagnes</h2></div></div>
        <form className="m-toolbar" method="get">
          <input type="text" name="q" defaultValue={q ?? ''} placeholder="Boutique ou campagne" />
          <select name="status" defaultValue={status ?? ''}><option value="">Tous les états</option>
            {Object.entries(AD_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="m-btn" type="submit">Filtrer</button>
        </form>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Campagne</th><th>Boutique</th><th>Emplacement</th><th>Dates</th><th className="g-num">Affichages</th><th className="g-num">Clics</th><th className="g-num">Dépensé / budget</th><th>État</th>{mkt && <th></th>}</tr></thead>
          <tbody>
            {camps.map((c) => {
              const [st, tone] = AD_STATUS[c.status] ?? [c.status, 'neutral'];
              return (
                <tr key={c.id}>
                  <td><a href={`${here}/${c.id}`}>{c.name || c.product_title || c.title || 'Campagne'}</a><br /><small>{AD_BILLING[c.billing]}</small></td>
                  <td>{c.store_name}</td><td>{plName(c.placement_key)}</td><td className="g-nowrap">{day(c.starts_at)} → {day(c.ends_at)}</td>
                  <td className="g-num">{c.impressions}</td><td className="g-num">{c.clicks}<br /><small>{ctr(c.clicks, c.impressions)}</small></td>
                  <td className="g-num">{fmtMoney(c.spent, c.currency)} / {fmtMoney(c.budget, c.currency)}</td>
                  <td><span className={`pill ${tone}`}>{st}</span>{c.end_reason ? <><br /><small>{AD_END[c.end_reason]}</small></> : null}</td>
                  {mkt && <td>{['active', 'paused'].includes(c.status) && (
                    <div className="m-actions">
                      {c.status === 'active' && <Act id={c.id} action="pause" label="Suspendre" />}
                      {c.status === 'paused' && <Act id={c.id} action="resume" label="Relancer" />}
                      <form action={setAdCampaign} className="m-inline"><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="action" value="end" /><input type="text" name="reason" placeholder="Motif du retrait" maxLength={300} />
                        <button className="m-btn" type="submit">Retirer</button></form>
                    </div>
                  )}</td>}
                </tr>
              );
            })}
            {!camps.length && <tr><td colSpan={mkt ? 9 : 8}>Aucune campagne.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

function Act({ id, action, label }) {
  return (
    <form action={setAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} /><button className="m-btn" type="submit">{label}</button></form>
  );
}
