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

// ---------- Vitrine, certifications, avis ----------
export const SERVICES = {
  oem: 'Fabrication à la marque du client (OEM)', odm: 'Conception de produits (ODM)', obm: 'Marque propre du fabricant (OBM)',
  private_label: 'Marque privée', samples: 'Échantillons disponibles', design: 'Service de conception',
  packaging: 'Emballage personnalisé', logistics: 'Logistique et expédition',
};
export const CUSTOMIZATION = {
  minor: 'Personnalisation simple (logo, étiquette, couleur)', from_samples: 'Personnalisation à partir d’échantillons',
  from_designs: 'Personnalisation à partir de plans', full: 'Personnalisation complète',
};
export const EMPLOYEES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];
export const MEDIA_KINDS = { banner: 'Bannière (haut de la boutique)', company: 'Entreprise', factory: 'Usine ou entrepôt', customers: 'Nos clients' };
export const REPORT_REASONS = {
  counterfeit: 'Contrefaçon', prohibited: 'Produit interdit ou dangereux', misleading: 'Description trompeuse',
  wrong_info: 'Informations erronées', scam: 'Arnaque ou fraude', other: 'Autre',
};
export const PAYMENT_METHODS = {
  bank_transfer: 'Virement bancaire', mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney',
  mtn_momo: 'MTN MoMo', moov_money: 'Moov Money', wave: 'Wave', multicaixa: 'Multicaixa', card: 'Carte bancaire', mobile_money: 'Mobile money',
};
export const PROTECTION_ITEMS = {
  secure_payment: 'Paiements sécurisés', refund_policy: 'Politique de remboursement', support: 'Service client', data_privacy: 'Confidentialité des données',
};
export const LANGS = { fr: 'Français', en: 'Anglais', ln: 'Lingala', sw: 'Swahili' };
export const EVENTS = { accept: 'Devis accepté', decline: 'Devis refusé', change: 'Modification demandée' };
export const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

// ---------- Messagerie, coupons, suivi des colis, assistance ----------
export const TIMEZONES = {
  'Africa/Kinshasa': 'Kinshasa (UTC+1)', 'Africa/Lubumbashi': 'Lubumbashi, Goma (UTC+2)', 'Africa/Brazzaville': 'Brazzaville (UTC+1)',
  'Africa/Luanda': 'Luanda (UTC+1)', 'Africa/Kigali': 'Kigali (UTC+2)', 'Africa/Bujumbura': 'Bujumbura (UTC+2)', 'Africa/Lusaka': 'Lusaka (UTC+2)',
  'Africa/Kampala': 'Kampala (UTC+3)', 'Africa/Nairobi': 'Nairobi (UTC+3)', 'Africa/Dar_es_Salaam': 'Dar es Salaam (UTC+3)',
  'Africa/Johannesburg': 'Johannesburg (UTC+2)', 'Africa/Lagos': 'Lagos (UTC+1)', 'Africa/Douala': 'Douala (UTC+1)',
  'Africa/Abidjan': 'Abidjan (UTC+0)', 'Africa/Dakar': 'Dakar (UTC+0)', 'Africa/Casablanca': 'Casablanca', 'Africa/Cairo': 'Le Caire',
  'Europe/Paris': 'Paris', 'Europe/Brussels': 'Bruxelles', 'Asia/Dubai': 'Dubaï (UTC+4)', 'Asia/Shanghai': 'Chine (UTC+8)',
  'Asia/Kolkata': 'Inde (UTC+5:30)', 'Europe/Istanbul': 'Istanbul (UTC+3)', 'America/Toronto': 'Toronto, Montréal', 'America/New_York': 'New York',
};
export const SHIP_STEPS = {
  ready: 'Colis prêt', picked_up: 'Remis au transporteur', in_transit: 'En route', out_for_delivery: 'En cours de livraison',
  delayed: 'Retard', returned: 'Retourné au vendeur', lost: 'Colis perdu', delivered: 'Livré', pending: 'En attente',
};
export const TICKET = { open: 'Nouveau message', pending: 'Réponse envoyée', closed: 'Clôturé' };
export const AI_ACTIONS = {
  translate: 'Traduction des messages', translate_text: 'Traduction en direct (saisie)', transcribe: 'Transcription des vocaux',
  image_search: 'Recherche par photo', image_ask: 'Questions sur une photo', sourcing: 'Mode IA (recherche de produits)', assistant: 'Assistant des boutiques',
};
