// État réel de diffusion d'une publicité, et ligne d'une publicité dans une liste
import { DELIVERY, dayShort, endText, goalName, isLive, mainResult } from '@/lib/ads';
import { fmtMoney } from '@/lib/finance';
import { publicUrl } from '@/lib/media';

export const deliveryOf = (c) => c.delivery ?? c.status;
export function Delivery({ c }) {
  const [l, t] = DELIVERY[deliveryOf(c)] ?? [deliveryOf(c), 'neutral'];
  return <span className={`pill ${t}`}>{l}</span>;
}
export const adImage = (c) => (c.image ? publicUrl('product-media', c.image) : c.banner ? publicUrl('store-assets', c.banner) : c.store_logo ? publicUrl('store-assets', c.store_logo) : null);
export const whenText = (c) => (c.status === 'active' ? endText(c.ends_at) : c.status === 'ended' ? `terminée le ${dayShort(c.ended_at ?? c.ends_at)}` : c.status === 'pending' ? `envoyée le ${dayShort(c.submitted_at ?? c.created_at)}` : dayShort(c.created_at));

export function AdThumb({ c, size = 52 }) {
  const src = adImage(c);
  return src ? <img className="ad-thumb" src={src} alt="" width={size} height={size} loading="lazy" /> : <i className="ad-thumb" style={{ width: size, height: size }} />;
}
// Carte d'une publicité : photo, état, résultat principal, dépense
export function AdRow({ c, href }) {
  const r = mainResult(c);
  return (
    <a className="ad-row" href={href}>
      <AdThumb c={c} />
      <span className="ad-row-t"><b>{c.title}</b><span><Delivery c={c} /> <small>{whenText(c)}</small></span>
        <small>{c.is_boost ? goalName(c.goal) : c.placement_name?.fr ?? 'Campagne détaillée'}</small></span>
      {['draft', 'pending', 'rejected'].includes(c.status) ? <span className="ad-row-n"><b>{fmtMoney(c.budget, c.currency)}</b><small>budget</small></span>
        : <span className="ad-row-n"><b>{new Intl.NumberFormat('fr-FR').format(r.value)}</b><small>{r.label}</small><small>{fmtMoney(c.spent, c.currency)}</small></span>}
    </a>
  );
}
export { isLive };
