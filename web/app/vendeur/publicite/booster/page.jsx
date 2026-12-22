// Espace vendeur · Booster : ?produit=<id> pour un produit, ?boutique=1 pour la boutique, sinon choix du produit.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import Icon from '@/components/console/Icon';
import BoostForm from '@/components/ads/BoostForm';
import { priceRange } from '@/components/ads/AdPreview';
import { publicUrl } from '@/lib/media';
import { plural } from '@/lib/ads';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata = { title: 'Booster' };
export const dynamic = 'force-dynamic';
const home = '/vendeur/publicite';

export default async function Boost({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const product = UUID.test(String(sp.produit ?? '')) ? sp.produit : null;
  const forStore = sp.boutique === '1';

  if (!product && !forStore) {
    const q = typeof sp.q === 'string' ? sp.q.trim() : '';
    let r = s.supabase.from('products').select('id, title, price_min, price_max, currency, view_count, product_media(path, sort, kind)').eq('store_id', b.id).eq('status', 'published').order('view_count', { ascending: false }).limit(60);
    if (q) r = r.ilike('title', `%${q.replace(/[%_\\]/g, ' ')}%`);
    const { data: rows } = await r;
    return (
      <>
        <Head title="Que voulez-vous booster ?" />
        <a className="g-card ad-pick" href={`${home}/booster?boutique=1`}><span className="ad-opt-ic"><Icon name="store" size={20} /></span><span className="ad-opt-t"><b>Ma boutique</b><small>Gagner des abonnés et des visites</small></span><Icon name="right" size={18} /></a>
        <section className="g-card">
          <div className="g-card-head"><div><h2>Un produit en ligne</h2></div><form method="get" role="search"><input type="search" name="q" defaultValue={q} placeholder="Rechercher un produit" aria-label="Rechercher un produit" /></form></div>
          {rows?.length ? <div className="ad-list">{rows.map((p) => {
            const img = [...(p.product_media ?? [])].filter((m) => m.kind !== 'video').sort((x, y) => x.sort - y.sort)[0];
            return <a key={p.id} className="ad-row" href={`${home}/booster?produit=${p.id}`}>{img ? <img className="ad-thumb" src={publicUrl('product-media', img.path)} alt="" width={52} height={52} /> : <i className="ad-thumb" style={{ width: 52, height: 52 }} />}<span className="ad-row-t"><b>{p.title}</b><small>{priceRange(p)} · {plural(p.view_count, 'vue')}</small></span><Icon name="right" size={18} /></a>;
          })}</div> : <p className="g-note">{q ? 'Aucun produit ne correspond.' : 'Aucun produit en ligne pour l’instant. Un produit peut être boosté dès que l’équipe l’a accepté.'}</p>}
        </section>
      </>
    );
  }

  const [{ data: d, error }, { data: pay }] = await Promise.all([
    s.supabase.rpc('boost_start', { p_store: b.id, p_product: product }),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  if (d?.current) redirect(`${home}/${d.current.id}`);
  const p = d?.product;
  const stop = error ? [error.code === 'PGRST202' ? 'Le Boost arrive dans quelques instants.' : error.message]
    : !d.verified ? ['Votre boutique doit être vérifiée avant de faire un boost.', '/vendeur/boutique', 'Compléter la vérification']
      : d.cfg?.enabled === false ? ['Le Boost est momentanément fermé par l’équipe Elengi Mall.']
        : !d.can_manage ? ['Seuls le propriétaire et les gérants de la boutique peuvent booster.']
          : product && !p ? ['Ce produit n’est pas dans votre boutique.']
            : product && p.status !== 'published' ? ['Ce produit n’est pas encore en ligne. Il pourra être boosté dès que l’équipe l’aura accepté.', `/vendeur/produits/${p.id}`, 'Ouvrir la fiche'] : null;
  return (
    <>
      <Head title={p ? 'Booster ce produit' : 'Booster ma boutique'} sub={p?.title ?? d?.store?.name} />
      {stop ? <section className="g-card"><p>{stop[0]}</p>{stop[1] ? <a className="m-btn primary" href={stop[1]}>{stop[2]}</a> : null}</section>
        : <BoostForm d={d} productId={product} pay={{ card: !!pay?.card, mobile: !!pay?.mobile }} home={home} />}
    </>
  );
}
const Head = ({ title, sub }) => <div className="g-head"><div><p className="m-crumb"><a href={home}>Elengi Ads</a></p><h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div></div>;
