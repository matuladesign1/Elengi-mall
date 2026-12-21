// Libellés de la console en français et en anglais (statuts, moyens de paiement, journal d'audit)

export const ORDER_STATUS = {
  pending_payment: { fr: 'Paiement attendu', en: 'Awaiting payment', tone: 'wait' },
  paid: { fr: 'Payée', en: 'Paid', tone: 'good' },
  preparing: { fr: 'En préparation', en: 'Preparing', tone: 'neutral' },
  shipped: { fr: 'Expédiée', en: 'Shipped', tone: 'neutral' },
  delivered: { fr: 'Livrée', en: 'Delivered', tone: 'good' },
  completed: { fr: 'Terminée', en: 'Completed', tone: 'good' },
  cancelled: { fr: 'Annulée', en: 'Cancelled', tone: 'bad' },
  refunded: { fr: 'Remboursée', en: 'Refunded', tone: 'neutral' },
  disputed: { fr: 'En litige', en: 'Disputed', tone: 'bad' },
};

// Ce que l'équipe peut décider selon le statut : jamais « terminer » avant le paiement, rien sur une commande close.
// « Payée », « remboursée » et « paiement attendu » viennent du prestataire de paiement (la base refuse de les choisir).
export const ORDER_ACTIONS = { completed: 'Terminer', disputed: 'Placer en litige', cancelled: 'Annuler' };
export const ORDER_NEXT = {
  pending_payment: ['cancelled'], paid: ['completed', 'disputed', 'cancelled'], preparing: ['completed', 'disputed', 'cancelled'],
  shipped: ['completed', 'disputed', 'cancelled'], delivered: ['completed', 'disputed', 'cancelled'],
  disputed: ['completed', 'cancelled'], completed: ['disputed'], cancelled: [], refunded: [],
};

// États regroupés pour les graphiques ; tone : couleur fixe (--st-… dans console.css)
export const ORDER_GROUPS = [
  { key: 'done', fr: 'Livrées', en: 'Delivered', tone: 'good', keys: ['delivered', 'completed'] },
  { key: 'run', fr: 'Payées, en cours', en: 'Paid, in progress', tone: 'run', keys: ['paid', 'preparing', 'shipped'] },
  { key: 'wait', fr: 'Paiement attendu', en: 'Awaiting payment', tone: 'wait', keys: ['pending_payment'] },
  { key: 'off', fr: 'Annulées ou remboursées', en: 'Cancelled or refunded', tone: 'off', keys: ['cancelled', 'refunded'] },
  { key: 'bad', fr: 'En litige', en: 'Disputed', tone: 'bad', keys: ['disputed'] },
];
export const PAYMENT_GROUPS = [
  { key: 'ok', fr: 'Confirmés', en: 'Confirmed', tone: 'good', keys: ['confirmed'] },
  { key: 'wait', fr: 'En attente', en: 'Pending', tone: 'wait', keys: ['pending'] },
  { key: 'off', fr: 'Annulés ou remboursés', en: 'Cancelled or refunded', tone: 'off', keys: ['cancelled', 'refunded'] },
  { key: 'bad', fr: 'Échoués ou contestés', en: 'Failed or disputed', tone: 'bad', keys: ['failed', 'disputed'] },
];

export const PAYMENT_STATUS = {
  pending: { fr: 'En attente', en: 'Pending', tone: 'wait' },
  confirmed: { fr: 'Confirmé', en: 'Confirmed', tone: 'good' },
  failed: { fr: 'Échoué', en: 'Failed', tone: 'bad' },
  cancelled: { fr: 'Annulé', en: 'Cancelled', tone: 'neutral' },
  refunded: { fr: 'Remboursé', en: 'Refunded', tone: 'neutral' },
  disputed: { fr: 'Contesté', en: 'Disputed', tone: 'bad' },
};

export const PAYMENT_METHOD = {
  mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney', mtn_momo: 'MTN MoMo',
  moov_money: 'Moov Money', wave: 'Wave', multicaixa: 'Multicaixa', card: { fr: 'Carte bancaire', en: 'Card' },
  bank_transfer: { fr: 'Virement bancaire', en: 'Bank transfer' }, mobile_money: { fr: 'Mobile money', en: 'Mobile money' },
};

export const WITHDRAWAL_STATUS = {
  requested: { fr: 'À payer', en: 'To pay', tone: 'wait' },
  awaiting_approval: { fr: 'À valider', en: 'To approve', tone: 'wait' },
  paid: { fr: 'Payé', en: 'Paid', tone: 'good' },
  cancelled: { fr: 'Annulé', en: 'Cancelled', tone: 'neutral' },
};

export const OPERATOR = { mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney' };

export const PAYOUT_STATUS = {
  held: { fr: 'Bloqué (séquestre)', en: 'Held (escrow)', tone: 'wait' },
  releasable: { fr: 'À libérer', en: 'Ready to release', tone: 'wait' },
  released: { fr: 'Versé', en: 'Released', tone: 'good' },
  cancelled: { fr: 'Annulé', en: 'Cancelled', tone: 'neutral' },
};

export const VERIFICATION_STATUS = {
  draft: { fr: 'Brouillon', en: 'Draft', tone: 'neutral' },
  pending: { fr: 'En attente', en: 'Pending', tone: 'wait' },
  in_review: { fr: 'En examen', en: 'In review', tone: 'wait' },
  verified: { fr: 'Vérifiée', en: 'Verified', tone: 'good' },
  rejected: { fr: 'Refusée', en: 'Rejected', tone: 'bad' },
  suspended: { fr: 'Suspendue', en: 'Suspended', tone: 'bad' },
};

export const PRODUCT_STATUS = {
  draft: { fr: 'Brouillon', en: 'Draft', tone: 'neutral' },
  pending_review: { fr: 'À modérer', en: 'To review', tone: 'wait' },
  published: { fr: 'Publié', en: 'Published', tone: 'good' },
  rejected: { fr: 'Refusé', en: 'Rejected', tone: 'bad' },
  archived: { fr: 'Archivé', en: 'Archived', tone: 'neutral' },
};

export const SHIPMENT_STATUS = {
  pending: { fr: 'À préparer', en: 'Pending', tone: 'wait' },
  ready: { fr: 'Prêt', en: 'Ready', tone: 'neutral' },
  picked_up: { fr: 'Pris en charge', en: 'Picked up', tone: 'neutral' },
  in_transit: { fr: 'En transit', en: 'In transit', tone: 'neutral' },
  out_for_delivery: { fr: 'En livraison', en: 'Out for delivery', tone: 'neutral' },
  delivered: { fr: 'Livré', en: 'Delivered', tone: 'good' },
  delayed: { fr: 'Retardé', en: 'Delayed', tone: 'wait' },
  lost: { fr: 'Perdu', en: 'Lost', tone: 'bad' },
  returned: { fr: 'Retourné', en: 'Returned', tone: 'bad' },
};

export const REFUND_STATUS = {
  requested: { fr: 'Demandé', en: 'Requested', tone: 'wait' },
  approved: { fr: 'Approuvé', en: 'Approved', tone: 'wait' },
  processed: { fr: 'Effectué', en: 'Processed', tone: 'good' },
  rejected: { fr: 'Refusé', en: 'Rejected', tone: 'bad' },
};

export const DISPUTE_STATUS = {
  open: { fr: 'Ouvert', en: 'Open', tone: 'bad' },
  under_review: { fr: 'En examen', en: 'Under review', tone: 'wait' },
  resolved_buyer: { fr: 'Tranché pour l’acheteur', en: 'Resolved for buyer', tone: 'good' },
  resolved_seller: { fr: 'Tranché pour le vendeur', en: 'Resolved for seller', tone: 'good' },
  closed: { fr: 'Clos', en: 'Closed', tone: 'neutral' },
};

export const PROFILE_STATUS = {
  active: { fr: 'Actif', en: 'Active', tone: 'good' },
  suspended: { fr: 'Suspendu', en: 'Suspended', tone: 'bad' },
  deleted: { fr: 'Supprimé', en: 'Deleted', tone: 'neutral' },
};

const ENTITY = {
  categories: { fr: 'catégorie', en: 'category' }, role_permissions: { fr: 'permission de rôle', en: 'role permission' },
  countries: { fr: 'pays', en: 'country' }, currencies: { fr: 'devise', en: 'currency' }, user_roles: { fr: 'rôle d’une personne', en: 'user role' },
  platform_settings: { fr: 'paramètre de la plateforme', en: 'platform setting' }, stores: { fr: 'boutique', en: 'store' },
  kyc_documents: { fr: 'document KYC', en: 'KYC document' }, certifications: { fr: 'certification', en: 'certification' },
  products: { fr: 'produit', en: 'product' }, orders: { fr: 'commande', en: 'order' }, payments: { fr: 'paiement', en: 'payment' },
  payouts: { fr: 'versement vendeur', en: 'seller payout' }, refunds: { fr: 'remboursement', en: 'refund' }, disputes: { fr: 'litige', en: 'dispute' },
  profiles: { fr: 'profil', en: 'profile' }, coupons: { fr: 'coupon', en: 'coupon' }, roles: { fr: 'rôle', en: 'role' },
  exchange_rates: { fr: 'taux de change', en: 'exchange rate' }, support_tickets: { fr: 'demande d’assistance', en: 'support request' },
  reviews: { fr: 'avis', en: 'review' }, product_reports: { fr: 'signalement de produit', en: 'product report' }, payout_releases: { fr: 'libération de versement', en: 'payout release' },
  seller_plans: { fr: 'formule vendeur', en: 'seller plan' }, seller_subscriptions: { fr: 'abonnement vendeur', en: 'seller subscription' }, subscription_invoices: { fr: 'facture d’abonnement', en: 'subscription invoice' },
  commission_rules: { fr: 'règle de commission', en: 'commission rule' }, ad_placements: { fr: 'emplacement publicitaire', en: 'ad placement' }, ad_campaigns: { fr: 'campagne publicitaire', en: 'ad campaign' },
  ad_topups: { fr: 'recharge publicitaire', en: 'ad top-up' }, delivery_zones: { fr: 'zone de livraison', en: 'delivery zone' }, delivery_rates: { fr: 'tarif de livraison', en: 'delivery rate' },
  delivery_partners: { fr: 'livreur partenaire', en: 'delivery partner' }, delivery_payout_accounts: { fr: 'compte de versement livreur', en: 'courier payout account' }, delivery_withdrawals: { fr: 'retrait livreur', en: 'courier withdrawal' },
};
const ACTION = {
  insert: { fr: 'Création', en: 'Created' }, update: { fr: 'Modification', en: 'Updated' }, delete: { fr: 'Suppression', en: 'Deleted' },
};

export function label(map, key, lang = 'fr') {
  const v = map?.[key];
  if (v == null) return key ?? '—';
  return typeof v === 'string' ? v : v[lang] ?? v.fr;
}
export const tone = (map, key) => map?.[key]?.tone ?? 'neutral';
export function auditText(a, lang = 'fr') {
  const act = ACTION[a.action]?.[lang] ?? a.action;
  const ent = ENTITY[a.entity]?.[lang] ?? a.entity;
  return `${act} · ${ent}`;
}

// Nom d'un pays (colonne jsonb { fr, en, ln, sw })
export const countryName = (name, lang = 'fr') => (name && typeof name === 'object' ? name[lang] ?? name.fr ?? name.en : name) ?? '';
