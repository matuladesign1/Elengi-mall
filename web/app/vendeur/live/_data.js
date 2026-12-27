// Données communes des pages Elengi Live Studio (espace vendeur)
const pub = (b, p) => (p ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${b}/${p}` : null);
const money = (v, c) => (v == null ? '—' : `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${c === 'USD' ? '$US' : c}`);

export async function studioData(s, storeId) {
  const [{ data: prods }, { data: cats }] = await Promise.all([
    s.supabase.from('products').select('id, title, price_min, price_max, currency, product_media(path, sort, kind)')
      .eq('store_id', storeId).eq('status', 'published').is('deleted_at', null).order('created_at', { ascending: false }).limit(300),
    s.supabase.from('categories').select('id, name, parent_id').eq('is_active', true).order('sort').limit(500),
  ]);
  const products = (prods ?? []).map((p) => {
    const m = [...(p.product_media ?? [])].filter((x) => x.kind !== 'video').sort((a, b) => a.sort - b.sort)[0];
    return { id: p.id, title: p.title, image: pub('product-media', m?.path), price: p.price_min === p.price_max ? money(p.price_min, p.currency) : `${money(p.price_min, p.currency)} – ${money(p.price_max, p.currency)}` };
  });
  const byId = Object.fromEntries((cats ?? []).map((c) => [c.id, c]));
  const categories = (cats ?? []).map((c) => ({ id: c.id, label: `${c.parent_id && byId[c.parent_id] ? `${byId[c.parent_id].name?.fr ?? ''} › ` : ''}${c.name?.fr ?? c.name?.en ?? ''}` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  return { products, categories };
}
export { pub, money };
