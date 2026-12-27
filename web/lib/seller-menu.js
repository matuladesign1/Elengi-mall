// Menu de l'espace vendeur (même coque que la console) et compteurs réels de ce qui attend une action.
const head = { count: 'exact', head: true };

export async function sellerCounts(db, storeId) {
  // Un seul appel (fonction seller_badges, migration 0019) ; à défaut, sept lectures en parallèle
  const { data: badges, error } = await db.rpc('seller_badges', { p_store: storeId });
  if (!error && badges) return Object.fromEntries(Object.entries(badges).map(([k, v]) => [k, Number(v) || 0]));
  const [conv, rfqs, prepare, ship, quoteChanges, productsRejected, docsRejected] = await Promise.all([
    db.from('conversations').select('store_unread').eq('store_id', storeId).gt('store_unread', 0),
    db.from('rfqs').select('id', head).eq('store_id', storeId).eq('status', 'open'),
    db.from('orders').select('id', head).eq('store_id', storeId).eq('status', 'paid'),
    db.from('orders').select('id', head).eq('store_id', storeId).eq('status', 'preparing'),
    db.from('quotes').select('id', head).eq('store_id', storeId).eq('status', 'change_requested'),
    db.from('products').select('id', head).eq('store_id', storeId).eq('status', 'rejected'),
    db.from('kyc_documents').select('id', head).eq('store_id', storeId).eq('status', 'rejected'),
  ]);
  return {
    unread: (conv.data ?? []).reduce((a, r) => a + (r.store_unread || 0), 0),
    rfqs: rfqs.count ?? 0, prepare: prepare.count ?? 0, ship: ship.count ?? 0,
    quoteChanges: quoteChanges.count ?? 0, productsRejected: productsRejected.count ?? 0, docsRejected: docsRejected.count ?? 0,
  };
}

// Sans boutique, seul l'écran d'ouverture est proposé
export function sellerMenu(store, c = {}) {
  if (!store) {
    return [{ key: 'main', icon: 'store', fr: 'Ma boutique', en: 'My store', items: [{ fr: 'Ouvrir ma boutique', en: 'Open my store', href: '/vendeur' }] }];
  }
  return [
    { key: 'main', icon: 'grid', fr: 'Tableau de bord', en: 'Dashboard', items: [
      { fr: 'Vue d’ensemble', en: 'Overview', href: '/vendeur' },
    ] },
    { key: 'store', icon: 'store', fr: 'Ma boutique', en: 'My store', items: [
      { fr: 'Profil et vérification', en: 'Profile and verification', href: '/vendeur/boutique', n: c.docsRejected },
      { fr: 'Vitrine de la boutique', en: 'Storefront', href: '/vendeur/vitrine' },
      { fr: 'Certifications', en: 'Certifications', href: '/vendeur/certifications' },
    ] },
    { key: 'catalog', icon: 'box', fr: 'Catalogue', en: 'Catalog', items: [
      { fr: 'Produits', en: 'Products', href: '/vendeur/produits', n: c.productsRejected },
      { fr: 'Importer (.CSV)', en: 'Import (.CSV)', href: '/vendeur/produits/importer' },
    ] },
    { key: 'live', icon: 'live', fr: 'Elengi Live', en: 'Elengi Live', items: [
      { fr: 'Elengi Live Studio', en: 'Elengi Live Studio', href: '/vendeur/live' },
      { fr: 'Préparer un live', en: 'Prepare a live', href: '/vendeur/live/nouveau' },
      { fr: 'Mes revenus Elengi Live', en: 'My Elengi Live earnings', href: '/vendeur/live/revenus' },
    ] },
    { key: 'ads', icon: 'megaphone', fr: 'Publicité', en: 'Advertising', items: [
      { fr: 'Elengi Ads', en: 'Elengi Ads', href: '/vendeur/publicite' },
      { fr: 'Booster un produit', en: 'Boost a product', href: '/vendeur/publicite/booster' },
    ] },
    { key: 'sales', icon: 'cart', fr: 'Ventes', en: 'Sales', items: [
      { fr: 'Demandes et devis', en: 'Requests and quotes', href: '/vendeur/demandes', n: (c.rfqs ?? 0) + (c.quoteChanges ?? 0) },
      { fr: 'Commandes', en: 'Orders', href: '/vendeur/commandes', n: (c.prepare ?? 0) + (c.ship ?? 0) },
      { fr: 'Liens de paiement', en: 'Payment links', href: '/vendeur/liens' },
      { fr: 'Coupons', en: 'Coupons', href: '/vendeur/coupons' },
    ] },
    { key: 'customers', icon: 'users', fr: 'Clients', en: 'Customers', items: [
      { fr: 'Messages', en: 'Messages', href: '/vendeur/messages', n: c.unread },
      { fr: 'Avis clients', en: 'Reviews', href: '/vendeur/avis' },
    ] },
    { key: 'ai', icon: 'spark', fr: 'Assistant IA', en: 'AI assistant', items: [
      { fr: 'Assistant des acheteurs', en: 'Buyer assistant', href: '/vendeur/assistant' },
    ] },
    { key: 'finance', icon: 'wallet', fr: 'Finances', en: 'Finance', items: [
      { fr: 'Mes revenus', en: 'My earnings', href: '/vendeur/revenus' },
      { fr: 'Mon abonnement', en: 'My plan', href: '/vendeur/abonnement' },
      { fr: 'Reversements', en: 'Payouts', href: '/vendeur/reversements', n: c.available },
    ] },
  ];
}

// Cloche : uniquement ce qui demande une action du vendeur
export function sellerNotifications(c = {}) {
  return [
    { n: c.unread ?? 0, href: '/vendeur/messages', label: 'messages non lus' },
    { n: c.rfqs ?? 0, href: '/vendeur/demandes', label: 'demandes de devis à traiter' },
    { n: c.quoteChanges ?? 0, href: '/vendeur/demandes', label: 'devis à modifier à la demande de l’acheteur' },
    { n: c.prepare ?? 0, href: '/vendeur/commandes', label: 'commandes payées à préparer' },
    { n: c.ship ?? 0, href: '/vendeur/commandes', label: 'commandes à expédier' },
    { n: c.productsRejected ?? 0, href: '/vendeur/produits', label: 'produits refusés à corriger', tone: 'bad' },
    { n: c.docsRejected ?? 0, href: '/vendeur/boutique', label: 'documents refusés à renvoyer', tone: 'bad' },
    { n: c.available ?? 0, href: '/vendeur/reversements', label: 'commandes livrées dont l’argent est disponible au retrait' },
  ];
}
