export const money = (v, cur = 'USD') =>
  v == null ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(Number(v));
export const date = (d) =>
  d ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Kinshasa' }).format(new Date(d)) : '—';
export const day = (d) => (d ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Kinshasa' }).format(new Date(d)) : '—');
export const tr = (j, lang = 'fr') => (j && (j[lang] || j.fr || j.en)) || '';
export const pct = (v) => `${Math.round(Number(v || 0) * 10000) / 100} %`;

export const LABELS = {
  draft: 'Brouillon', pending: 'En attente', in_review: 'En examen', verified: 'Vérifiée', rejected: 'Refusé', suspended: 'Suspendu',
  pending_review: 'À modérer', published: 'Publié', archived: 'Archivé', open: 'Ouvert', quoted: 'Devis envoyé', closed: 'Clôturé',
  cancelled: 'Annulé', sent: 'Envoyé', accepted: 'Accepté', declined: 'Refusé', change_requested: 'Révision demandée', expired: 'Expiré',
  pending_payment: 'Attente de paiement', paid: 'Payée', preparing: 'En préparation', shipped: 'Expédiée', delivered: 'Livrée',
  completed: 'Terminée', refunded: 'Remboursée', disputed: 'En litige', confirmed: 'Confirmé', failed: 'Échoué',
  held: 'En séquestre', releasable: 'Libérable', released: 'Versé', under_review: 'En examen', resolved_buyer: 'Résolu (acheteur)',
  resolved_seller: 'Résolu (vendeur)', approved: 'Approuvé', active: 'Actif', ok: 'Normal', reviewed: 'Examiné', hidden: 'Masqué',
  actioned: 'Traité', deleted: 'Supprimé', requested: 'Demandé', processed: 'Traité',
};
const GOOD = 'verified published paid confirmed approved delivered completed accepted released active resolved_buyer resolved_seller processed';
const WAIT = 'pending in_review pending_review pending_payment open sent change_requested preparing shipped held under_review releasable requested quoted';
const BAD = 'rejected suspended declined cancelled failed disputed hidden expired deleted';
export const tone = (s) => (GOOD.split(' ').includes(s) ? 'good' : WAIT.split(' ').includes(s) ? 'wait' : BAD.split(' ').includes(s) ? 'bad' : 'neutral');

export const DOC_TYPES = {
  id_card: "Carte d'identité", passport: 'Passeport', rccm: 'RCCM', id_nat: 'Identification nationale',
  tax_certificate: 'Attestation fiscale', proof_of_address: 'Justificatif d’adresse', other: 'Autre document',
};
export const SELLER_TYPES = {
  manufacturer: 'Fabricant', wholesaler: 'Grossiste', distributor: 'Distributeur', importer: 'Importateur',
  retailer: 'Détaillant', artisan: 'Artisan', company: 'Entreprise',
};
export const UNITS = { piece: 'pièce', bag: 'sac', can: 'bidon', box: 'boîte', carton: 'carton', kg: 'kg', ton: 'tonne', litre: 'litre', metre: 'mètre', set: 'lot', pair: 'paire', pallet: 'palette' };
export const RISK = { phone: 'Numéro de téléphone', email: 'Adresse e-mail', external_app: 'Application externe', off_platform_payment: 'Paiement hors plateforme' };
