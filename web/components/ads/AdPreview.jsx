// L'annonce telle qu'un acheteur la voit dans l'application (toujours sur fond clair, comme l'application).
import { publicUrl } from '@/lib/media';
import { fmtMoney } from '@/lib/finance';
import { ctaText } from '@/lib/ads';
import { UNITS } from '@/lib/format';

export const priceRange = (p) => (p?.price_min == null ? '' : Number(p.price_min) === Number(p.price_max) || p.price_max == null ? fmtMoney(p.price_min, p.currency) : `${fmtMoney(p.price_min, p.currency)} – ${fmtMoney(p.price_max, p.currency)}`);

export default function AdPreview({ store, product, goal = 'auto', kind = 'feed' }) {
  const logo = store?.logo_path ? publicUrl('store-assets', store.logo_path) : null;
  const head = (
    <div className="ad-pv-head">
      {logo ? <img src={logo} alt="" /> : <i>{store?.name?.[0] ?? 'E'}</i>}
      <span><b>{store?.name}</b><small>Sponsorisé</small></span>
    </div>
  );
  const cta = <span className="ad-pv-cta">{ctaText(goal, !product)}</span>;
  if (!product) {
    return (
      <div className="ad-pv">{head}<div className="ad-pv-body">
        <small>{[store?.city, Number(store?.rating_count) > 0 ? `★ ${Number(store.rating).toFixed(1)}` : null, Number(store?.followers) > 0 ? `${store.followers} abonnés` : null].filter(Boolean).join(' · ')}</small>{cta}</div></div>
    );
  }
  const img = product.image ? <img src={publicUrl('product-media', product.image)} alt="" /> : <i />;
  if (kind === 'search') {
    return (
      <div className="ad-pv row"><div className="ad-pv-img">{img}</div>
        <div className="ad-pv-body"><span className="ad-pv-title">{product.title}</span><b className="ad-pv-price">{priceRange(product)}</b><small>{store?.name} · Sponsorisé</small>{cta}</div></div>
    );
  }
  return (
    <div className="ad-pv">{head}<div className="ad-pv-img">{img}</div>
      <div className="ad-pv-body"><span className="ad-pv-title">{product.title}</span>
        <b className="ad-pv-price">{priceRange(product)}</b>{product.moq ? <small>Commande minimale : {product.moq} {UNITS[product.unit] ?? product.unit ?? ''}</small> : null}{cta}</div></div>
  );
}
