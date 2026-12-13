// Libellés et mise en forme du module finances (grand livre, commissions, portefeuilles · migration 0023).
export const fmtMoney = (v, cur = 'USD') => {
  try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(Number(v) || 0); }
  catch { return `${v} ${cur}`; }
};
export const fmtRate = (r) => `${(Math.round(Number(r || 0) * 100000) / 1000).toLocaleString('fr-FR')} %`;
export const SCOPES = {
  plan: 'Formule vendeur', category: 'Catégorie (et sous-catégories)', store: 'Boutique (contrat)', product: 'Produit', b2b: 'Toutes les commandes B2B',
};
export const RULE_STATE = { active: ['En vigueur', 'good'], scheduled: ['Programmée', 'wait'], ended: ['Terminée', 'neutral'] };
export const TX_KINDS = {
  order_payment: 'Paiement de commande', payout_releasable: 'Livraison : montant disponible', payout_paid: 'Versement au vendeur',
  payout_cancelled: 'Versement annulé', dispute_block: 'Litige : montant bloqué', dispute_unblock: 'Fin de litige', refund: 'Remboursement',
  subscription: 'Abonnement', ads: 'Elengi Ads', ads_topup: 'Recharge Elengi Ads', logistics: 'Livraison', delivery_release: 'Course : montant disponible', courier_payout: 'Retrait livreur', adjustment: 'Correction', opening: 'Reprise',
};
export const ACCOUNTS = {
  platform_cash: 'Trésorerie de la plateforme', commission_revenue: 'Revenus : commissions', subscription_revenue: 'Revenus : abonnements',
  ads_revenue: 'Revenus : Elengi Ads', logistics_revenue: 'Revenus : livraison', refunds_payable: 'Remboursements dus aux acheteurs',
  seller_pending: 'Vendeur : en attente', seller_available: 'Vendeur : disponible', seller_blocked: 'Vendeur : bloqué', seller_ads_credit: 'Vendeur : crédit publicitaire',
  courier_pending: 'Livreur : en attente', courier_available: 'Livreur : disponible', delivery_held: 'Livraison encaissée, à effectuer', suspense: 'Compte d’attente',
};
export const PLAN_FEATURES = {
  shop: 'Création d’une boutique', products_limited: 'Produits en nombre limité', more_products: 'Plus de produits', unlimited_products: 'Produits sans limite',
  orders: 'Gestion des commandes', buyer_messages: 'Messagerie avec les acheteurs', basic_stats: 'Statistiques de base', advanced_stats: 'Statistiques avancées',
  standard_commission: 'Commission standard', preferred_commission: 'Commission préférentielle', negotiable_commission: 'Commission négociable',
  promo_tools: 'Outils promotionnels', shop_customization: 'Personnalisation de la boutique', ads: 'Campagnes Elengi Ads',
  stock_management: 'Gestion avancée des stocks', business_reports: 'Rapports commerciaux', team: 'Gestion des équipes', b2b_tools: 'Outils B2B',
  priority_visibility: 'Priorité dans certains emplacements',
};
// Abonnements (migration 0024)
export const PERIODS = { month: 'mois', year: 'an' };
export const SUB_STATUS = { active: ['Active', 'good'], expired: ['Expirée', 'neutral'], cancelled: ['Annulée', 'neutral'], replaced: ['Remplacée', 'neutral'] };
export const INVOICE_STATUS = { open: ['À payer', 'wait'], paid: ['Payée', 'good'], void: ['Annulée', 'neutral'], expired: ['Expirée', 'neutral'] };
export const INVOICE_KIND = { new: 'Souscription', renewal: 'Renouvellement', change: 'Changement de formule' };
export const PAY_METHODS = {
  bank_transfer: 'Virement bancaire', mobile_money: 'Mobile Money', mpesa: 'M-Pesa', airtel_money: 'Airtel Money',
  orange_money: 'Orange Money', afrimoney: 'Afrimoney', card: 'Carte', other: 'Autre',
};
export const BANK_LABELS = { beneficiary: 'Bénéficiaire', bank: 'Banque', account: 'Compte', iban: 'IBAN', swift: 'SWIFT/BIC', branch: 'Agence', currency: 'Devise' };
// Elengi Ads (migration 0025)
export const AD_BILLING = { cpc: 'Au clic (CPC)', cpm: 'Pour 1 000 affichages (CPM)', daily: 'Forfait par jour', weekly: 'Forfait par semaine', monthly: 'Forfait par mois' };
export const AD_STATUS = {
  draft: ['Brouillon', 'neutral'], pending: ['À valider', 'wait'], active: ['Active', 'good'], paused: ['En pause', 'wait'],
  ended: ['Terminée', 'neutral'], rejected: ['Refusée', 'bad'],
};
export const AD_END = { date: 'date de fin', budget: 'budget atteint', stopped: 'arrêtée', removed: 'retirée par l’équipe' };
export const AD_FORMAT = { product: 'Produit', store: 'Boutique', banner: 'Bannière' };
export const ctr = (clicks, imp) => (Number(imp) > 0 ? `${(Math.round((Number(clicks) / Number(imp)) * 10000) / 100).toLocaleString('fr-FR')} %` : '—');

// Livraison Elengi (migration 0026)
export const DELIVERY_SERVICE = { standard: 'Standard', express: 'Express', international: 'International' };
export const PARTNER_KIND = { courier: 'Livreur indépendant', company: 'Société de livraison' };
export const WITHDRAWAL_STATUS = { requested: ['En attente du paiement', 'wait'], paid: ['Payé', 'good'], cancelled: ['Annulé', 'neutral'] };
// Coût du transporteur : stocké en fraction (0,8) pour un pourcentage, affiché en % (80)
export const costLabel = (mode, value, cur) => (mode == null ? '—' : mode === 'percent'
  ? `${(Math.round(Number(value) * 10000) / 100).toLocaleString('fr-FR')} % du prix` : fmtMoney(value, cur));
