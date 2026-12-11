// Compteurs de la cloche : ce qui attend une décision, selon les permissions de la personne (fonction admin_badges)
export const BADGES = [
  ['disputes', '/admin/litiges', { fr: 'litiges ouverts', en: 'open disputes' }, 'bad'],
  ['refunds', '/admin/m/refunds', { fr: 'remboursements à traiter', en: 'refunds to process' }],
  ['payments', '/admin/paiements', { fr: 'paiements en attente', en: 'pending payments' }],
  ['withdrawals', '/admin/m/withdrawal-approvals', { fr: 'demandes de retrait des vendeurs à payer ou valider', en: 'seller withdrawal requests to pay or approve' }],
  ['payouts', '/admin/m/withdrawal-approvals', { fr: 'versements vendeurs à libérer', en: 'seller payouts to release' }],
  ['payment_attention', '/admin/m/treasury', { fr: 'paiements en ligne à vérifier', en: 'online payments to check' }, 'bad'],
  ['tickets', '/admin/assistance', { fr: 'demandes d’assistance sans réponse', en: 'support requests awaiting a reply' }],
  ['stores', '/admin/boutiques?statut=pending', { fr: 'boutiques à vérifier', en: 'stores to verify' }],
  ['kyc', '/admin/m/kyc', { fr: 'documents KYC à examiner', en: 'KYC documents to review' }],
  ['certifications', '/admin/certifications', { fr: 'certifications à vérifier', en: 'certifications to verify' }],
  ['products', '/admin/produits?statut=pending_review', { fr: 'produits à modérer', en: 'products to moderate' }],
  ['product_reports', '/admin/avis?statut=signalements', { fr: 'produits signalés', en: 'reported products' }],
  ['message_reports', '/admin/messages?statut=signalements', { fr: 'messages signalés', en: 'reported messages' }],
  ['app_errors', '/admin/m/system-logs', { fr: 'erreurs de l’application (24 h)', en: 'app errors (24 h)' }, 'bad'],
];
