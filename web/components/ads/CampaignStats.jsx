// Détail d'une campagne Elengi Ads : réglages, résultats et chiffres jour par jour (ad_campaign_stats, migration 0025).
import { Stats } from '@/components/console/Module';
import { publicUrl } from '@/lib/media';
import { fmtMoney, AD_BILLING, AD_STATUS, AD_END, ctr } from '@/lib/finance';

const day = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' }) : '—');

export default function CampaignStats({ data, back }) {
  const c = data.campaign;
  const [st, tone] = AD_STATUS[c.status] ?? [c.status, 'neutral'];
  const days = data.days ?? [];
  const max = Math.max(1, ...days.map((x) => Number(x.impressions)));
  return (
    <>
      <div className="g-head"><div>
        <h1>{c.name || data.product_title || c.title || 'Campagne'}</h1>
        <p><a href={back}>Retour</a> · {data.store_name} · {data.placement?.name?.fr} · {AD_BILLING[c.billing]}{c.bid ? ` ${fmtMoney(c.bid, c.currency)}` : ''}</p>
      </div><span className={`pill ${tone}`}>{st}</span></div>
      {c.status === 'rejected' && c.reject_reason ? <p className="w-warn">Refusée : {c.reject_reason}</p> : null}
      {c.status === 'ended' && c.end_reason ? <p className="g-note">Terminée : {AD_END[c.end_reason]}{c.reject_reason && c.end_reason === 'removed' ? ` (${c.reject_reason})` : ''}.</p> : null}
      <Stats items={[
        { label: 'Affichages', value: String(c.impressions), sub: 'Un par visiteur toutes les 30 minutes' },
        { label: 'Clics', value: String(c.clicks), sub: `Taux de clic ${ctr(c.clicks, c.impressions)}` },
        { label: 'Dépensé', value: fmtMoney(Math.round(Number(c.spent) * 100) / 100, c.currency), sub: `Budget ${fmtMoney(c.budget, c.currency)}${c.daily_budget ? ` · ${fmtMoney(c.daily_budget, c.currency)} par jour` : ''}` },
        { label: 'Coût moyen', value: c.clicks > 0 ? fmtMoney(Number(c.spent) / c.clicks, c.currency) : '—', sub: 'Par clic' },
      ]} />
      <section className="g-card">
        <div className="g-card-head"><div><h2>Réglages</h2></div></div>
        <ul className="g-list">
          <li>Du {day(c.starts_at)} au {day(c.ends_at)}</li>
          {data.product_title ? <li>Produit : {data.product_title}</li> : null}
          {c.keywords?.length ? <li>Mots-clés : {c.keywords.join(', ')}</li> : null}
          {c.title ? <li>Titre : {c.title}</li> : null}
        </ul>
        {c.image_path ? <img src={publicUrl('store-assets', c.image_path)} alt="" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 10, marginTop: 8 }} /> : null}
      </section>
      <section className="g-card">
        <div className="g-card-head"><div><h2>Jour par jour</h2></div></div>
        <div className="m-tablewrap"><table className="m-table">
          <thead><tr><th>Jour</th><th>Affichages</th><th className="g-num">Clics</th><th className="g-num">Taux de clic</th><th className="g-num">Dépensé</th></tr></thead>
          <tbody>
            {days.slice().reverse().map((x) => (
              <tr key={x.day}><td className="g-nowrap">{new Date(`${x.day}T12:00:00`).toLocaleDateString('fr-FR')}</td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ display: 'inline-block', height: 8, borderRadius: 4, background: 'var(--c-brand, #1f6feb)', width: `${Math.round((Number(x.impressions) / max) * 120)}px` }} />{x.impressions}</div></td>
                <td className="g-num">{x.clicks}</td><td className="g-num">{ctr(x.clicks, x.impressions)}</td><td className="g-num">{fmtMoney(x.spend, c.currency)}</td></tr>
            ))}
            {!days.length && <tr><td colSpan={5}>Pas encore de diffusion.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}
