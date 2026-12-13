// Espace vendeur · Elengi Ads : crédit publicitaire prépayé, recharges, campagnes et leurs résultats (migration 0025).
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import { Stats } from '@/components/console/Module';
import AdCampaignForm from '@/components/ads/AdCampaignForm';
import { fmtMoney, AD_BILLING, AD_STATUS, AD_END, INVOICE_STATUS, ctr } from '@/lib/finance';
import { dateTime } from '@/lib/console-i18n';
import { requestAdTopup, voidAdTopup, saveAdCampaign, submitAdCampaign, setAdCampaign } from '@/app/actions';
import PayOnline from '@/components/payments/PayOnline';
import PaymentReturn from '@/components/payments/PaymentReturn';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: 'Elengi Ads' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/publicite';
const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');

export default async function SellerAds({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: d, error }, { data: products }, { data: cats }, { data: pay }] = await Promise.all([
    s.supabase.rpc('seller_ads', { p_store: b.id }),
    s.supabase.from('products').select('id, title').eq('store_id', b.id).eq('status', 'published').order('title').limit(500),
    s.supabase.from('categories').select('id, slug, name').eq('is_active', true).order('sort').limit(500),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  const cur = d?.currency ?? 'USD';
  const placements = d?.placements ?? [];
  const plName = (k) => placements.find((p) => p.key === k)?.name?.fr ?? k;
  const editing = sp.modifier ? (d?.campaigns ?? []).find((c) => c.id === sp.modifier && ['draft', 'rejected'].includes(c.status)) : null;
  const open = d?.open_topup;

  return (
    <>
      <div className="g-head"><div>
        <h1>Elengi Ads</h1>
        <p>Faites voir vos produits et votre boutique. La publicité se paie d’avance : rechargez votre crédit, puis lancez des campagnes. Chaque campagne est validée par l’équipe Elengi Mall, porte la mention « Sponsorisé », et ne dépense jamais plus que son budget. Seuls les vrais affichages et clics d’acheteurs sont comptés, jamais ceux de votre équipe.</p>
      </div></div>
      <Flash searchParams={sp} />
      {UUID.test(String(sp.paiement ?? '')) ? <PaymentReturn attempt={sp.paiement} cancelled={!!sp.annule} /> : null}
      {error ? <p className="w-warn">{error.message}</p> : null}
      {d && !d.verified ? <p className="w-warn">Votre boutique doit être vérifiée pour faire de la publicité.</p> : null}

      <Stats items={[
        { label: 'Crédit publicitaire', value: fmtMoney(d?.credit, cur), sub: 'Payé et pas encore dépensé' },
        { label: 'Réservé', value: fmtMoney(d?.reserved, cur), sub: 'Budgets des campagnes en cours ou à valider' },
        { label: 'Disponible', value: fmtMoney(d?.available, cur), sub: 'Pour une nouvelle campagne' },
      ]} />

      <section className="g-card">
        <div className="g-card-head"><div><h2>Recharger le crédit</h2>
          <span className="g-sub">Rien n’est prélevé : une facture est créée, et le crédit est ajouté dès que le paiement est reçu.</span></div></div>
        {open ? (
          <div>
            <p>Recharge <b>{open.number}</b> de <b>{fmtMoney(open.amount, open.currency)}</b> en attente de paiement, à régler avant le {day(open.due_at)} avec {open.number} en motif.</p>
            <div className="m-actions">
              <a className="m-btn primary" href={`${here}/recharge/${open.id}`}>Voir la facture et les coordonnées</a>
              {d?.is_owner && <form action={voidAdTopup}><input type="hidden" name="_back" value={here} /><input type="hidden" name="topup_id" value={open.id} />
                <input type="hidden" name="reason" value="Annulée par le vendeur" /><button className="m-btn" type="submit">Annuler</button></form>}
            </div>
            {d?.is_owner ? <PayOnline purpose="ads_topup" id={open.id} card={!!pay?.card} mobile={!!pay?.mobile} returnTo="publicite" /> : null}
          </div>
        ) : d?.is_owner ? (
          <form action={requestAdTopup} className="m-inline">
            <input type="hidden" name="_back" value={here} /><input type="hidden" name="store_id" value={b.id} />
            <input type="text" name="amount" inputMode="decimal" placeholder={`Montant (minimum ${d?.min_topup ?? 5} ${cur})`} required />
            <button className="m-btn primary" type="submit">Créer la facture</button>
          </form>
        ) : <p className="g-note">Seul le propriétaire de la boutique peut recharger le crédit.</p>}
      </section>

      <section className="g-card">
        <div className="g-card-head"><div><h2>Campagnes</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Campagne</th><th>Emplacement</th><th>Dates</th><th className="g-num">Affichages</th><th className="g-num">Clics</th><th className="g-num">Taux de clic</th><th className="g-num">Dépensé / budget</th><th>État</th><th></th></tr></thead>
          <tbody>
            {(d?.campaigns ?? []).map((c) => {
              const [st, tone] = AD_STATUS[c.status] ?? [c.status, 'neutral'];
              return (
                <tr key={c.id}>
                  <td><a href={`${here}/${c.id}`}>{c.name || c.product_title || c.title || 'Sans nom'}</a><br /><small>{AD_BILLING[c.billing]}{c.bid ? ` · ${fmtMoney(c.bid, c.currency)}` : ''}</small></td>
                  <td>{plName(c.placement_key)}</td>
                  <td className="g-nowrap">{day(c.starts_at)} → {day(c.ends_at)}</td>
                  <td className="g-num">{c.impressions}</td><td className="g-num">{c.clicks}</td><td className="g-num">{ctr(c.clicks, c.impressions)}</td>
                  <td className="g-num">{fmtMoney(c.spent, c.currency)} / {fmtMoney(c.budget, c.currency)}{c.daily_budget ? <><br /><small>aujourd’hui {fmtMoney(c.spent_today, c.currency)} / {fmtMoney(c.daily_budget, c.currency)}</small></> : null}</td>
                  <td><span className={`pill ${tone}`}>{st}</span>{c.status === 'rejected' && c.reject_reason ? <><br /><small>{c.reject_reason}</small></> : null}{c.status === 'ended' && c.end_reason ? <><br /><small>{AD_END[c.end_reason]}</small></> : null}</td>
                  <td>{d?.can_manage && (
                    <div className="m-actions">
                      {['draft', 'rejected'].includes(c.status) && <a className="m-btn" href={`${here}?modifier=${c.id}#campagne`}>Modifier</a>}
                      {c.status === 'draft' && <form action={submitAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={c.id} /><button className="m-btn primary" type="submit">Envoyer</button></form>}
                      {c.status === 'active' && ['cpc', 'cpm'].includes(c.billing) && <ActBtn id={c.id} action="pause" label="Pause" />}
                      {c.status === 'paused' && <ActBtn id={c.id} action="resume" label="Relancer" />}
                      {!['ended'].includes(c.status) && <ActBtn id={c.id} action="end" label="Arrêter" />}
                    </div>
                  )}</td>
                </tr>
              );
            })}
            {!(d?.campaigns ?? []).length && <tr><td colSpan={9}>Aucune campagne pour l’instant.</td></tr>}
          </tbody>
        </table></div>
      </section>

      {d?.can_manage && d?.verified && (
        <section className="g-card" id="campagne">
          <div className="g-card-head"><div><h2>{editing ? 'Modifier la campagne' : 'Nouvelle campagne'}</h2></div></div>
          <AdCampaignForm key={editing?.id ?? 'new'} storeId={b.id} placements={placements} products={products ?? []} categories={cats ?? []}
            action={saveAdCampaign} back={here} campaign={editing} available={Number(d?.available ?? 0) + (editing ? 0 : 0)} />
        </section>
      )}

      <section className="g-card">
        <div className="g-card-head"><div><h2>Recharges</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Numéro</th><th>Créée le</th><th>Payée le</th><th>État</th><th className="g-num">Montant</th></tr></thead>
          <tbody>
            {(d?.topups ?? []).map((t) => {
              const [st, tone] = INVOICE_STATUS[t.status] ?? [t.status, 'neutral'];
              return (
                <tr key={t.id}><td><a href={`${here}/recharge/${t.id}`}>{t.number}</a></td><td>{dateTime(t.created_at, 'fr')}</td>
                  <td>{t.paid_at ? dateTime(t.paid_at, 'fr') : '—'}</td><td><span className={`pill ${tone}`}>{st}</span></td>
                  <td className="g-num">{fmtMoney(t.amount, t.currency)}</td></tr>
              );
            })}
            {!(d?.topups ?? []).length && <tr><td colSpan={5}>Aucune recharge.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

function ActBtn({ id, action, label }) {
  return (
    <form action={setAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} /><button className="m-btn" type="submit">{label}</button></form>
  );
}
