// Modules de la console globale (/admin/m/<clé>). Chaque entrée dit d'où viennent ses données :
//  table   : lecture d'une table sous RLS, avec recherche, filtres, pagination et export CSV
//  people  : fonction admin_people (personnes, rôles, commandes, dépenses)
//  rpc     : fonction SQL qui renvoie { count, rows } (pagination côté base)
//  rows    : fonction SQL qui renvoie une liste (recherche et pagination dans la page)
//  report  : page de synthèse dédiée (voir components/console/Reports.jsx)
//  planned : module dont le traitement n'existe pas encore côté serveur : la page présente le modèle de
//            données et le contrat d'API prévus, clairement signalés, sans aucun chiffre inventé.
import { MENU } from './console-menu';
import {
  ORDER_STATUS, PAYMENT_STATUS, PAYOUT_STATUS, VERIFICATION_STATUS, PRODUCT_STATUS, SHIPMENT_STATUS, REFUND_STATUS,
  DISPUTE_STATUS, PROFILE_STATUS, WITHDRAWAL_STATUS,
} from './console-labels';

// Titre, section et permission de chaque module, repris du menu
export const MODULE_META = (() => {
  const meta = {};
  for (const sec of MENU) {
    for (const it of sec.items) {
      const m = it.href.match(/^\/admin\/m\/(.+)$/);
      if (m && !meta[m[1]]) meta[m[1]] = { fr: it.fr, en: it.en, perm: it.perm, section: { key: sec.key, fr: sec.fr, en: sec.en } };
    }
  }
  return meta;
})();

const S = (fr, en) => ({ fr, en });
const ACTIVE_ORDER = ['paid', 'preparing', 'shipped', 'delivered', 'completed'];
const MOBILE_MONEY = ['mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'mtn_momo', 'moov_money', 'wave', 'multicaixa'];
const ACCOUNT_KIND = { bank: { fr: 'Banque', en: 'Bank', tone: 'neutral' }, mobile_money: { fr: 'Mobile Money', en: 'Mobile money', tone: 'neutral' } };
const TICKET_STATUS = { open: { fr: 'Ouverte', en: 'Open', tone: 'wait' }, pending: { fr: 'En attente du client', en: 'Waiting on customer', tone: 'neutral' }, closed: { fr: 'Close', en: 'Closed', tone: 'good' } };
const DOC_STATUS = { pending: { fr: 'À examiner', en: 'To review', tone: 'wait' }, approved: { fr: 'Accepté', en: 'Approved', tone: 'good' }, verified: { fr: 'Vérifié', en: 'Verified', tone: 'good' }, rejected: { fr: 'Refusé', en: 'Rejected', tone: 'bad' } };
const CAMPAIGN_STATUS = { draft: { fr: 'Brouillon', en: 'Draft', tone: 'neutral' }, active: { fr: 'Active', en: 'Active', tone: 'good' }, paused: { fr: 'En pause', en: 'Paused', tone: 'wait' }, ended: { fr: 'Terminée', en: 'Ended', tone: 'neutral' } };

// ---------- Colonnes réutilisées ----------
const C = {
  orderNo: ['number', 'N°', 'No.', 'link', { href: (r) => `/admin/m/invoices/${r.id}` }],
  store: ['stores.name', 'Boutique', 'Store', 'link', { href: (r) => (r.store_id ? `/admin/boutiques/${r.store_id}` : null) }],
  buyer: ['buyer_id', 'Acheteur', 'Buyer', 'person'],
  orderStatus: ['status', 'Statut', 'Status', 'status', { map: ORDER_STATUS }],
  total: ['total', 'Total', 'Total', 'money', { cur: 'currency' }],
  created: ['created_at', 'Créé le', 'Created', 'datetime'],
  updated: ['updated_at', 'Mis à jour', 'Updated', 'ago'],
};

const ORDER_SELECT = 'id, number, status, total, currency, created_at, paid_at, store_id, buyer_id, commission_amount, commission_rate, discount_amount, shipping_fee, tax_amount, stores(name, country_code)';
const ORDER_COLS = [C.orderNo, C.store, C.buyer, C.orderStatus, C.total, C.created];
const ORDER_FILTERS = [
  { key: '', fr: 'Toutes', en: 'All' },
  ...Object.entries(ORDER_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) })),
];
const orders = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'orders', select: ORDER_SELECT, order: 'created_at', search: ['number'], cols: ORDER_COLS, desc, apply, ...extra,
});

const PAY_SELECT = 'id, method, provider, amount, currency, status, provider_ref, failure_reason, created_at, confirmed_at, updated_at, payer_id, order_id, orders(number, store_id, stores(name))';
const PAY_COLS = [
  ['orders.number', 'Commande', 'Order', 'link', { href: (r) => (r.order_id ? `/admin/m/invoices/${r.order_id}` : null) }],
  ['orders.stores.name', 'Boutique', 'Store', 'text'],
  ['payer_id', 'Payeur', 'Payer', 'person'],
  ['method', 'Moyen', 'Method', 'method'],
  ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }],
  ['status', 'Statut', 'Status', 'status', { map: PAYMENT_STATUS }],
  ['provider_ref', 'Référence', 'Reference', 'mono'],
  C.created,
];
const PAY_FILTERS = [
  { key: '', fr: 'Tous', en: 'All' },
  ...Object.entries(PAYMENT_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) })),
];
const payments = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'payments', select: PAY_SELECT, order: 'created_at', search: ['provider_ref'], cols: PAY_COLS, filters: PAY_FILTERS, desc, apply,
  links: [{ fr: 'Confirmer ou refuser un paiement', en: 'Confirm or reject a payment', href: '/admin/paiements' }], ...extra,
});

const PAYOUT_COLS = [
  ['stores.name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.store_id}` }],
  ['orders.number', 'Commande', 'Order', 'link', { href: (r) => (r.order_id ? `/admin/m/invoices/${r.order_id}` : null) }],
  ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }],
  ['status', 'Statut', 'Status', 'status', { map: PAYOUT_STATUS }],
  ['release_after', 'Libérable après', 'Releasable after', 'date'],
  ['released_at', 'Versé le', 'Released', 'date'],
  ['provider_ref', 'Référence', 'Reference', 'mono'],
];
const payouts = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'payouts', select: 'id, store_id, order_id, amount, currency, status, release_after, released_at, provider_ref, created_at, stores(name), orders(number)',
  order: 'created_at', cols: PAYOUT_COLS, desc, apply,
  filters: [{ key: '', fr: 'Tous', en: 'All' }, ...Object.entries(PAYOUT_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
  ...extra,
});

const PRODUCT_SELECT = 'id, title, status, price_min, price_max, currency, moq, unit, stock, sku, sold_count, view_count, rating, rating_count, featured, is_sponsored, created_at, store_id, stores(name), categories(name)';
const PRODUCT_COLS = [
  ['title', 'Produit', 'Product', 'link', { href: (r) => `/p/${r.id}`, external: true }],
  C.store,
  ['categories.name', 'Catégorie', 'Category', 'jsonname'],
  ['price_min', 'Prix dès', 'From', 'money', { cur: 'currency' }],
  ['moq', 'Min.', 'MOQ', 'num'],
  ['stock', 'Stock', 'Stock', 'num'],
  ['sold_count', 'Vendus', 'Sold', 'num'],
  ['status', 'Statut', 'Status', 'status', { map: PRODUCT_STATUS }],
];
const products = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'products', select: PRODUCT_SELECT, order: 'created_at', search: ['title', 'sku'], cols: PRODUCT_COLS, desc, apply,
  filters: [{ key: '', fr: 'Tous', en: 'All' }, ...Object.entries(PRODUCT_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
  links: [{ fr: 'Modérer les produits', en: 'Moderate products', href: '/admin/produits' }], ...extra,
});

const SHIP_COLS = [
  ['orders.number', 'Commande', 'Order', 'link', { href: (r) => `/admin/m/invoices/${r.order_id}` }],
  ['orders.stores.name', 'Boutique', 'Store', 'text'],
  ['carrier', 'Transporteur', 'Carrier', 'text'],
  ['tracking_number', 'N° de suivi', 'Tracking no.', 'mono'],
  ['courier_id', 'Livreur', 'Courier', 'person'],
  ['status', 'Statut', 'Status', 'status', { map: SHIPMENT_STATUS }],
  ['eta', 'Arrivée prévue', 'ETA', 'date'],
  C.updated,
];
const shipments = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'shipments', select: 'id, order_id, carrier, tracking_number, courier_id, status, eta, proof_pickup_path, proof_delivery_path, created_at, updated_at, orders(number, stores(name))',
  order: 'updated_at', search: ['tracking_number', 'carrier'], cols: SHIP_COLS, desc, apply,
  filters: [{ key: '', fr: 'Tous', en: 'All' }, ...Object.entries(SHIPMENT_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
  ...extra,
});

const STORE_SELECT = 'id, name, status, seller_type, country_code, city, rating, rating_count, followers_count, logo_path, banner_path, description, ai_assistant, lang, timezone, created_at, verified_at';
const STORE_COLS = [
  ['name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.id}` }],
  ['country_code', 'Pays', 'Country', 'code'],
  ['city', 'Ville', 'City', 'text'],
  ['seller_type', 'Type', 'Type', 'text'],
  ['status', 'Statut', 'Status', 'status', { map: VERIFICATION_STATUS }],
  ['rating', 'Note', 'Rating', 'num', { digits: 1 }],
  C.created,
];
const stores = (desc, apply, extra = {}) => ({
  kind: 'table', table: 'stores', select: STORE_SELECT, order: 'created_at', search: ['name', 'slug'], cols: STORE_COLS, desc, apply,
  filters: [{ key: '', fr: 'Toutes', en: 'All' }, ...Object.entries(VERIFICATION_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
  links: [{ fr: 'Vérifier une boutique', en: 'Verify a store', href: '/admin/boutiques?statut=pending' }], ...extra,
});

const people = (people, desc, extra = {}) => ({ kind: 'people', people, desc, ...extra });

const TICKET_COLS = [
  ['subject', 'Sujet', 'Subject', 'link', { href: (r) => `/admin/assistance/${r.id}` }],
  ['user_id', 'Demandeur', 'Requester', 'person'],
  ['orders.number', 'Commande', 'Order', 'text'],
  ['status', 'Statut', 'Status', 'status', { map: TICKET_STATUS }],
  C.created, C.updated,
];

const planned = (desc, model, api, related = []) => ({ kind: 'planned', desc, model, api, related });

// ---------- Registre ----------
export const MODULES = {
  // A · Tableau de bord
  executive: { kind: 'report', report: 'executive', desc: S('Les chiffres clés pour la direction : ventes, marge de la plateforme, croissance et décisions en attente.', 'Key figures for leadership: sales, platform margin, growth and pending decisions.') },
  analytics: { kind: 'report', report: 'analytics', desc: S('Évolution mois par mois des ventes, commandes, clients, boutiques et transactions.', 'Month-by-month trend of sales, orders, customers, stores and transactions.') },
  bi: { kind: 'report', report: 'bi', desc: S('Ratios calculés sur les données réelles : panier moyen, taux de réussite des paiements, fidélité, commission effective.', 'Ratios computed from live data: average basket, payment success rate, loyalty, effective commission.') },
  realtime: { kind: 'report', report: 'realtime', desc: S('Compteurs mis à jour en direct dès qu’une commande, un paiement, un litige ou une demande d’assistance change.', 'Counters update live when an order, payment, dispute or support request changes.') },
  notifications: { kind: 'report', report: 'notifications', desc: S('Ce qui attend une décision de l’équipe, et vos propres notifications.', 'What is waiting for a team decision, and your own notifications.') },

  // B · Organisation
  'org-overview': { kind: 'report', report: 'org', desc: S('Pays, devises, langues et équipe de la plateforme.', 'Countries, currencies, languages and team of the platform.') },
  company: { kind: 'report', report: 'company', desc: S('Réglages de la plateforme enregistrés dans la base (lecture seule ; modification dans Réglages généraux).', 'Platform settings stored in the database (read-only; edit them in General settings).') },
  countries: {
    kind: 'table', table: 'countries', select: 'code, name, region, currency, phone_prefix, enabled', order: 'code', asc: true, search: ['code'], pageSize: 50,
    desc: S('Pays reconnus par la plateforme et ceux ouverts à la vente.', 'Countries known to the platform and those open for sales.'),
    cols: [['code', 'Code', 'Code', 'code'], ['name', 'Pays', 'Country', 'jsonname'], ['region', 'Région', 'Region', 'text'], ['currency', 'Devise', 'Currency', 'text'], ['phone_prefix', 'Indicatif', 'Dial code', 'text'], ['enabled', 'Ouvert à la vente', 'Open for sales', 'bool']],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'open', fr: 'Ouverts', en: 'Open', apply: (q) => q.eq('enabled', true) }, { key: 'closed', fr: 'Fermés', en: 'Closed', apply: (q) => q.eq('enabled', false) }],
    action: 'toggleCountry',
  },
  regions: { kind: 'report', report: 'regions', desc: S('Régions du monde et d’Afrique : pays configurés, pays ouverts, boutiques et clients.', 'World and African regions: configured countries, open countries, stores and customers.') },
  cities: { kind: 'report', report: 'cities', desc: S('Villes déclarées par les boutiques et les clients.', 'Cities declared by stores and customers.') },
  departments: planned(S('Départements de l’entreprise (finance, logistique, assistance…) avec un responsable et des employés.', 'Company departments (finance, logistics, support…) with a manager and staff.'),
    ['departments : id, name { fr, en }, parent_id, manager_id → auth.users, country_code, created_at', 'department_members : department_id, user_id, title, since'],
    ['rpc admin_departments() → liste avec effectifs', 'rpc admin_department_save(p_id, p_name, p_manager, p_country)', 'Permission : roles.manage'],
    [{ fr: 'Rôles actuels de l’équipe', en: 'Current team roles', href: '/admin/m/roles' }]),
  branches: planned(S('Agences et bureaux physiques par pays et par ville.', 'Physical branches and offices by country and city.'),
    ['branches : id, name, country_code, city, address, phone, manager_id, opened_at, is_active'],
    ['rpc admin_branches()', 'rpc admin_branch_save(...)', 'Permission : settings.manage']),
  'org-structure': { kind: 'report', report: 'roles', variant: 'structure', desc: S('Hiérarchie des rôles et permissions accordées à chacun.', 'Role hierarchy and the permissions granted to each.') },

  // C · Administration et équipe
  admins: people('admins', S('Personnes ayant le rôle Administrateur.', 'People with the Administrator role.')),
  'super-admins': people('super_admins', S('Personnes ayant tous les droits sur la plateforme.', 'People with full rights on the platform.')),
  employees: people('staff', S('Toute l’équipe : chaque personne qui a au moins un rôle d’équipe.', 'The whole team: everyone with at least one staff role.'), { links: [{ fr: 'Attribuer un rôle', en: 'Assign a role', href: '/admin/utilisateurs' }] }),
  'dept-managers': planned(S('Responsables de chaque département, avec leurs équipes.', 'Managers of each department, with their teams.'),
    ['department_members.title = « manager »', 'Vue : départements × responsable × effectif'], ['rpc admin_departments()', 'Permission : users.read'],
    [{ fr: 'Équipe actuelle', en: 'Current team', href: '/admin/m/employees' }]),
  teams: planned(S('Équipes de travail transverses (lancement d’un pays, campagne…).', 'Cross-functional work teams (country launch, campaign…).'),
    ['teams : id, name, lead_id, created_at', 'team_members : team_id, user_id, role'], ['rpc admin_teams()', 'rpc admin_team_save(...)', 'Permission : users.manage']),
  roles: { kind: 'report', report: 'roles', desc: S('Rôles de la plateforme et permissions de chacun. Attribuer un rôle à une personne se fait dans Utilisateurs.', 'Platform roles and their permissions. Assign a role to someone in Users.') },
  access: { kind: 'report', report: 'roles', variant: 'access', desc: S('Pour chaque permission, les rôles qui la donnent. Toute attribution ou modification de rôle est enregistrée dans le journal d’audit.', 'For each permission, the roles that grant it. Every role grant or change is recorded in the audit log.') },
  attendance: planned(S('Pointage des présences de l’équipe (arrivée, départ, absences).', 'Team attendance (check-in, check-out, absences).'),
    ['attendance : id, user_id, day, check_in, check_out, status (present | absent | leave), note'], ['rpc admin_attendance(p_day)', 'rpc attendance_check_in()', 'Permission : users.read']),
  'staff-activity': { kind: 'rows', rpc: 'admin_staff_activity', args: { p_days: 30 }, desc: S('Actions enregistrées dans le journal par chaque membre de l’équipe ces 30 derniers jours.', 'Actions recorded in the log by each team member over the last 30 days.'),
    search: ['full_name', 'email'], cols: [['full_name', 'Personne', 'Person', 'text', { sub: 'email' }], ['roles', 'Rôles', 'Roles', 'list'], ['actions', 'Actions (30 j)', 'Actions (30 d)', 'num'], ['support_replies', 'Réponses assistance', 'Support replies', 'num'], ['last_action', 'Dernière action', 'Last action', 'ago'], ['last_sign_in_at', 'Dernière connexion', 'Last sign-in', 'ago']] },
  logins: { kind: 'report', report: 'sessions', variant: 'logins', desc: S('Dernières connexions des comptes.', 'Latest account sign-ins.') },

  // D · Vendeurs
  'seller-registrations': stores(S('Boutiques dans l’ordre d’inscription, avec leur état de vérification.', 'Stores in sign-up order, with their verification state.'), null),
  kyc: {
    kind: 'table', table: 'kyc_documents', select: 'id, store_id, doc_type, status, note, created_at, reviewed_at, stores(name)', order: 'created_at', defaultFilter: 'pending',
    desc: S('Pièces d’identité et documents d’entreprise envoyés par les vendeurs.', 'Identity and company documents sent by sellers.'),
    cols: [['stores.name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.store_id}` }], ['doc_type', 'Document', 'Document', 'doctype'], ['status', 'Statut', 'Status', 'status', { map: DOC_STATUS }], ['note', 'Note', 'Note', 'text'], C.created, ['reviewed_at', 'Examiné le', 'Reviewed', 'date']],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'pending', fr: 'À examiner', en: 'To review', apply: (q) => q.eq('status', 'pending') }, { key: 'approved', fr: 'Acceptés', en: 'Approved', apply: (q) => q.in('status', ['approved', 'verified']) }, { key: 'rejected', fr: 'Refusés', en: 'Rejected', apply: (q) => q.eq('status', 'rejected') }],
    links: [{ fr: 'Examiner les documents depuis la fiche boutique', en: 'Review documents from the store page', href: '/admin/boutiques?statut=pending' }],
  },
  subscriptions: planned(S('Abonnements payants des vendeurs (formules, échéances, renouvellements).', 'Paid seller subscriptions (plans, due dates, renewals).'),
    ['plans : id, name, price, currency, period (month | year), features jsonb', 'subscriptions : id, store_id, plan_id, status, current_period_end, provider_ref'],
    ['rpc admin_subscriptions(p_status)', 'Le paiement passe par un vrai prestataire : aucun abonnement n’est marqué payé sans confirmation.', 'Permission : sellers.read']),
  'premium-sellers': planned(S('Vendeurs ayant une formule premium.', 'Sellers on a premium plan.'),
    ['subscriptions.plan_id → plans.tier = « premium »'], ['rpc admin_subscriptions(p_tier := \'premium\')'], [{ fr: 'Toutes les boutiques', en: 'All stores', href: '/admin/boutiques' }]),
  'seller-performance': { kind: 'rpc', rpc: 'admin_store_performance', paged: true, searchArg: 'p_search', desc: S('Ventes, commission, note, litiges et fidélité de chaque boutique.', 'Sales, commission, rating, disputes and loyalty for each store.'),
    cols: [['name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.id}` }], ['status', 'Statut', 'Status', 'status', { map: VERIFICATION_STATUS }], ['products', 'Produits', 'Products', 'num'], ['orders', 'Commandes', 'Orders', 'num'], ['revenue_usd', 'Ventes', 'Sales', 'usd'], ['commission_usd', 'Commission', 'Commission', 'usd'], ['rating', 'Note', 'Rating', 'num', { digits: 1 }], ['disputes', 'Litiges', 'Disputes', 'num'], ['repeat_buyers', 'Clients fidèles', 'Repeat buyers', 'num']] },
  'seller-complaints': {
    kind: 'table', table: 'disputes', select: 'id, order_id, opened_by, reason, status, created_at, updated_at, orders(number, store_id, stores(name))', order: 'created_at',
    desc: S('Litiges ouverts par les acheteurs contre une boutique.', 'Disputes opened by buyers against a store.'),
    cols: [['orders.number', 'Commande', 'Order', 'link', { href: (r) => `/admin/m/invoices/${r.order_id}` }], ['orders.stores.name', 'Boutique', 'Store', 'text'], ['opened_by', 'Ouvert par', 'Opened by', 'person'], ['reason', 'Motif', 'Reason', 'text'], ['status', 'Statut', 'Status', 'status', { map: DISPUTE_STATUS }], C.created],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, ...Object.entries(DISPUTE_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
    links: [{ fr: 'Trancher un litige', en: 'Resolve a dispute', href: '/admin/litiges' }],
  },
  commissions: orders(S('Commission prélevée sur chaque commande payée.', 'Commission taken on each paid order.'), (q) => q.not('paid_at', 'is', null), {
    cols: [C.orderNo, C.store, C.total, ['commission_rate', 'Taux', 'Rate', 'pct'], ['commission_amount', 'Commission', 'Commission', 'money', { cur: 'currency' }], ['paid_at', 'Payée le', 'Paid', 'datetime']], order: 'paid_at' }),

  // E · Clients
  customers: people('customers', S('Tous les comptes clients (hors équipe).', 'All customer accounts (excluding staff).')),
  'customer-profiles': {
    kind: 'table', table: 'profiles', select: 'id, full_name, account_type, company_name, country_code, city, lang, currency, status, created_at', order: 'created_at', search: ['full_name', 'company_name'],
    desc: S('Profils déclarés : particulier ou entreprise, pays, ville, langue et devise.', 'Declared profiles: individual or business, country, city, language and currency.'),
    cols: [['full_name', 'Nom', 'Name', 'text'], ['account_type', 'Type', 'Type', 'text'], ['company_name', 'Entreprise', 'Company', 'text'], ['country_code', 'Pays', 'Country', 'code'], ['city', 'Ville', 'City', 'text'], ['lang', 'Langue', 'Language', 'text'], ['currency', 'Devise', 'Currency', 'text'], ['status', 'Statut', 'Status', 'status', { map: PROFILE_STATUS }], C.created],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'business', fr: 'Entreprises', en: 'Businesses', apply: (q) => q.eq('account_type', 'business') }, { key: 'individual', fr: 'Particuliers', en: 'Individuals', apply: (q) => q.neq('account_type', 'business') }],
  },
  'customer-verification': people('unverified', S('Comptes dont l’adresse e-mail n’est pas encore confirmée.', 'Accounts whose email address is not confirmed yet.')),
  'active-customers': people('active', S('Clients connectés ces 30 derniers jours.', 'Customers who signed in over the last 30 days.')),
  'suspended-accounts': people('suspended', S('Comptes suspendus par l’équipe.', 'Accounts suspended by the team.'), { links: [{ fr: 'Suspendre ou réactiver un compte', en: 'Suspend or reactivate an account', href: '/admin/utilisateurs' }] }),
  segments: { kind: 'report', report: 'segments', desc: S('Répartition des clients selon leurs achats payés et leur pays.', 'Customers split by paid purchases and country.') },
  loyalty: people('repeat', S('Clients ayant passé au moins deux commandes.', 'Customers with at least two orders.')),
  'customer-complaints': { kind: 'table', table: 'support_tickets', select: 'id, user_id, subject, status, created_at, updated_at, orders(number)', order: 'created_at', search: ['subject'], cols: TICKET_COLS,
    desc: S('Demandes d’assistance envoyées depuis l’application.', 'Support requests sent from the app.'),
    filters: [{ key: '', fr: 'Toutes', en: 'All' }, ...Object.entries(TICKET_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))] },
  'customer-activity': { kind: 'report', report: 'customer-activity', desc: S('Dernières actions des clients : commandes, avis et demandes d’assistance.', 'Latest customer actions: orders, reviews and support requests.') },

  // F · Boutiques
  'active-stores': stores(S('Boutiques vérifiées, visibles par les acheteurs.', 'Verified stores, visible to buyers.'), (q) => q.eq('status', 'verified'), { filters: null }),
  'premium-stores': planned(S('Boutiques ayant une formule premium.', 'Stores on a premium plan.'), ['subscriptions.plan_id → plans.tier'], ['rpc admin_subscriptions(p_tier := \'premium\')'], [{ fr: 'Boutiques actives', en: 'Active stores', href: '/admin/m/active-stores' }]),
  'store-customization': stores(S('État de la vitrine de chaque boutique : logo, bannière, présentation, assistant IA, langue et fuseau horaire.', 'Storefront state of each store: logo, banner, description, AI assistant, language and time zone.'), null, {
    cols: [['name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.id}` }], ['logo_path', 'Logo', 'Logo', 'has'], ['banner_path', 'Bannière', 'Banner', 'has'], ['description', 'Présentation', 'Description', 'has'], ['ai_assistant', 'Assistant IA', 'AI assistant', 'bool'], ['lang', 'Langue', 'Language', 'text'], ['timezone', 'Fuseau', 'Time zone', 'text']] }),
  'store-performance': { ref: 'seller-performance' },

  // G · Produits
  products: products(S('Tous les produits, quel que soit leur statut.', 'All products, whatever their status.'), null),
  subcategories: { kind: 'table', table: 'categories', select: 'id, slug, name, sort, is_active, parent_id, parent:categories!categories_parent_id_fkey(name)', order: 'sort', asc: true, pageSize: 50,
    apply: (q) => q.not('parent_id', 'is', null), search: ['slug'],
    desc: S('Sous-catégories du catalogue et leur catégorie parente.', 'Catalog subcategories and their parent category.'),
    cols: [['name', 'Sous-catégorie', 'Subcategory', 'jsonname'], ['parent.name', 'Catégorie', 'Category', 'jsonname'], ['slug', 'Adresse', 'Slug', 'mono'], ['is_active', 'Active', 'Active', 'bool']],
    links: [{ fr: 'Modifier les catégories', en: 'Edit categories', href: '/admin/categories' }] },
  brands: planned(S('Marques des produits, avec vérification des marques déposées.', 'Product brands, with trademark verification.'),
    ['brands : id, name, logo_path, owner_store_id, trademark_number, verified', 'products.brand_id → brands'], ['rpc admin_brands(p_search)', 'Permission : catalog.manage'],
    [{ fr: 'Boutiques avec marque vérifiée', en: 'Stores with a verified trademark', href: '/admin/boutiques' }]),
  attributes: { kind: 'report', report: 'attributes', desc: S('Caractéristiques saisies par les vendeurs sur leurs produits (matière, taille…), avec leur fréquence.', 'Specifications sellers enter on their products (material, size…), with their frequency.') },
  variants: { kind: 'table', table: 'product_variants', select: 'id, product_id, name, sku, stock, price, created_at, products(title, currency)', order: 'created_at', search: ['name', 'sku'],
    desc: S('Options de produits (couleur, taille…) avec leur stock et leur prix.', 'Product options (color, size…) with stock and price.'),
    cols: [['products.title', 'Produit', 'Product', 'link', { href: (r) => `/p/${r.product_id}`, external: true }], ['name', 'Option', 'Option', 'text'], ['sku', 'Référence', 'SKU', 'mono'], ['stock', 'Stock', 'Stock', 'num'], ['price', 'Prix', 'Price', 'money', { cur: 'products.currency' }], C.created] },
  inventory: products(S('Stock déclaré par produit. Le filtre « Stock bas » montre les produits à 10 unités ou moins.', 'Declared stock per product. The “Low stock” filter shows products at 10 units or fewer.'), null, {
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'low', fr: 'Stock bas', en: 'Low stock', apply: (q) => q.lte('stock', 10) }, { key: 'out', fr: 'Épuisés', en: 'Out of stock', apply: (q) => q.lte('stock', 0) }] }),
  featured: products(S('Produits mis en avant sur l’accueil de l’application.', 'Products featured on the app home.'), (q) => q.eq('featured', true), { filters: null }),
  sponsored: products(S('Produits sponsorisés par leur boutique.', 'Products sponsored by their store.'), (q) => q.eq('is_sponsored', true), { filters: null,
    links: [{ fr: 'Campagnes publicitaires', en: 'Advertising campaigns', href: '/admin/m/campaigns' }] }),

  // H · Commandes
  orders: orders(S('Toutes les commandes de la plateforme.', 'All platform orders.'), null, { filters: ORDER_FILTERS, links: [{ fr: 'Suivre une commande', en: 'Track an order', href: '/admin/commandes' }] }),
  'orders-pending': orders(S('Commandes créées dont le paiement n’est pas encore confirmé.', 'Orders created whose payment is not confirmed yet.'), (q) => q.eq('status', 'pending_payment')),
  'orders-confirmed': orders(S('Paiement confirmé, la boutique n’a pas encore commencé la préparation.', 'Payment confirmed, the store has not started preparing yet.'), (q) => q.eq('status', 'paid')),
  'orders-paid': orders(S('Toutes les commandes dont le paiement a été confirmé, quel que soit leur état actuel.', 'All orders whose payment was confirmed, whatever their current state.'), (q) => q.not('paid_at', 'is', null), { order: 'paid_at' }),
  'orders-processing': orders(S('Commandes en préparation chez le vendeur.', 'Orders being prepared by the seller.'), (q) => q.eq('status', 'preparing')),
  'orders-shipped': orders(S('Commandes remises au transporteur.', 'Orders handed to the carrier.'), (q) => q.eq('status', 'shipped')),
  'orders-delivered': orders(S('Commandes livrées ou terminées.', 'Delivered or completed orders.'), (q) => q.in('status', ['delivered', 'completed'])),
  'orders-cancelled': orders(S('Commandes annulées ou remboursées.', 'Cancelled or refunded orders.'), (q) => q.in('status', ['cancelled', 'refunded'])),
  'orders-disputed': orders(S('Commandes faisant l’objet d’un litige.', 'Orders under dispute.'), (q) => q.eq('status', 'disputed'), { links: [{ fr: 'Litiges', en: 'Disputes', href: '/admin/litiges' }] }),
  'orders-international': { kind: 'rpc', rpc: 'admin_orders_international', paged: true, desc: S('Commandes livrées dans un autre pays que celui de la boutique.', 'Orders shipped to a different country than the store’s.'),
    cols: [['number', 'N°', 'No.', 'link', { href: (r) => `/admin/m/invoices/${r.id}` }], ['store', 'Boutique', 'Store', 'text'], ['store_country', 'Départ', 'From', 'code'], ['ship_country', 'Destination', 'To', 'code'], ['status', 'Statut', 'Status', 'status', { map: ORDER_STATUS }], ['total', 'Total', 'Total', 'money', { cur: 'currency' }], C.created] },
  returns: { kind: 'redirect', href: '/admin/retours' },
  refunds: { kind: 'table', table: 'refunds', select: 'id, order_id, payment_id, amount, currency, reason, status, requested_by, created_at, processed_at, orders(number)', order: 'created_at',
    desc: S('Demandes de remboursement et leur traitement.', 'Refund requests and how they were handled.'),
    cols: [['orders.number', 'Commande', 'Order', 'link', { href: (r) => `/admin/m/invoices/${r.order_id}` }], ['requested_by', 'Demandé par', 'Requested by', 'person'], ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }], ['reason', 'Motif', 'Reason', 'text'], ['status', 'Statut', 'Status', 'status', { map: REFUND_STATUS }], C.created, ['processed_at', 'Traité le', 'Processed', 'date']],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, ...Object.entries(REFUND_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
    links: [{ fr: 'Retours et remboursements', en: 'Returns and refunds', href: '/admin/retours' }] },
  invoices: orders(S('Une facture par commande payée, établie à partir des montants enregistrés. Ouvrez-la pour l’imprimer ou l’enregistrer en PDF.', 'One invoice per paid order, built from the recorded amounts. Open it to print or save as PDF.'), (q) => q.not('paid_at', 'is', null), { order: 'paid_at' }),

  // I · Finances
  finance: { kind: 'report', report: 'finance', desc: S('Ventes, commission, taxes, remboursements et versements aux vendeurs, mois par mois.', 'Sales, commission, taxes, refunds and seller payouts, month by month.') },
  transactions: payments(S('Tous les paiements enregistrés, quel que soit leur statut.', 'All recorded payments, whatever their status.'), null),
  'payments-in': payments(S('Paiements confirmés par le prestataire.', 'Payments confirmed by the provider.'), (q) => q.eq('status', 'confirmed'), { filters: null }),
  payouts: payouts(S('Sommes dues aux vendeurs pour chaque commande : bloquées pendant la protection de l’acheteur, puis libérables.', 'Amounts owed to sellers for each order: held during buyer protection, then releasable.'), null),
  treasury: { kind: 'report', report: 'treasury', desc: S('L’argent de la plateforme : ce qui a été encaissé, ce qui est dû aux vendeurs, la commission gagnée et le solde chez le prestataire de cartes.', 'The platform’s money: what was collected, what is owed to sellers, commission earned and the card provider balance.') },
  withdrawals: { kind: 'table', table: 'withdrawal_requests', order: 'requested_at', search: ['paid_reference'],
    select: 'id, store_id, amount, currency, status, requested_by, requested_at, paid_reference, paid_at, paid_by, approved_by, stores(name), payout_accounts(kind)',
    desc: S('Demandes de retrait faites par les vendeurs depuis leur espace, avec la référence du virement une fois payées. Pour payer ou valider : Validation des retraits.', 'Withdrawal requests made by sellers from their space, with the transfer reference once paid. To pay or approve: Withdrawal approvals.'),
    cols: [['stores.name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.store_id}` }], ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }],
      ['payout_accounts.kind', 'Compte', 'Account', 'status', { map: ACCOUNT_KIND }], ['status', 'Statut', 'Status', 'status', { map: WITHDRAWAL_STATUS }],
      ['requested_by', 'Demandé par', 'Requested by', 'person'], ['requested_at', 'Demandé le', 'Requested', 'datetime'], ['paid_reference', 'Référence du virement', 'Transfer reference', 'mono'],
      ['paid_by', 'Payé par', 'Paid by', 'person'], ['approved_by', 'Validé par', 'Approved by', 'person'], ['paid_at', 'Payé le', 'Paid', 'datetime']],
    filters: [{ key: '', fr: 'Toutes', en: 'All' }, ...Object.entries(WITHDRAWAL_STATUS).map(([k, v]) => ({ key: k, fr: v.fr, en: v.en, apply: (q) => q.eq('status', k) }))],
    links: [{ fr: 'Validation des retraits', en: 'Withdrawal approvals', href: '/admin/m/withdrawal-approvals' }] },
  'withdrawal-approvals': { kind: 'report', report: 'withdrawals', desc: S('Retraits demandés par les vendeurs et versements prêts à être libérés. Rien n’est marqué payé sans la référence d’un vrai virement ; au-delà du seuil, ou quand le taux de change est inconnu, une seconde personne doit valider.', 'Withdrawals requested by sellers and payouts ready to release. Nothing is marked paid without the reference of a real transfer; above the threshold, or when the exchange rate is unknown, a second person must approve.') },
  earnings: { kind: 'rpc', rpc: 'admin_seller_earnings', paged: true, desc: S('Ce que chaque boutique a gagné : bloqué, libérable et déjà versé.', 'What each store has earned: held, releasable and already paid out.'),
    cols: [['name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.id}` }], ['country_code', 'Pays', 'Country', 'code'], ['held_usd', 'Bloqué', 'Held', 'usd'], ['releasable_usd', 'Libérable', 'Releasable', 'usd'], ['released_usd', 'Versé', 'Released', 'usd'], ['payouts', 'Versements', 'Payouts', 'num'], ['last_release', 'Dernier versement', 'Last payout', 'date']] },
  'bank-transfers': payments(S('Paiements par virement bancaire.', 'Bank transfer payments.'), (q) => q.eq('method', 'bank_transfer')),
  reconciliation: { kind: 'rows', rpc: 'admin_reconciliation', args: { p_days: 30 }, desc: S('Sur 30 jours, par moyen de paiement : paiements confirmés face aux commandes payées. Une différence signale un paiement à vérifier.', 'Over 30 days, per payment method: confirmed payments against paid orders. A gap flags a payment to check.'),
    cols: [['method', 'Moyen', 'Method', 'method'], ['confirmed', 'Confirmés', 'Confirmed', 'num'], ['pending', 'En attente', 'Pending', 'num'], ['failed', 'Échoués', 'Failed', 'num'], ['confirmed_usd', 'Encaissé', 'Collected', 'usd'], ['orders_paid_usd', 'Commandes payées', 'Paid orders', 'usd'], ['confirmed_unpaid_orders', 'À vérifier', 'To check', 'num', { warnAbove: 0 }], ['fx_fees', 'Frais de change', 'FX fees', 'num', { digits: 2 }]] },
  accounting: { kind: 'report', report: 'finance', variant: 'accounting', desc: S('Tableau comptable mensuel à exporter : ventes, commission, taxes, livraison, remises, remboursements et versements.', 'Monthly accounting table to export: sales, commission, taxes, shipping, discounts, refunds and payouts.') },
  taxes: { kind: 'report', report: 'finance', variant: 'taxes', desc: S('Taxes collectées sur les commandes payées, mois par mois. Les règles de taxe par pays se règlent dans le prochain module.', 'Taxes collected on paid orders, month by month. Per-country tax rules come in the next module.') },
  'finance-audit': { kind: 'table', table: 'audit_log', select: 'id, actor_id, action, entity, entity_id, created_at', order: 'created_at',
    apply: (q) => q.in('entity', ['payments', 'payouts', 'refunds', 'orders', 'exchange_rates', 'platform_settings', 'coupons']),
    desc: S('Journal des modifications touchant à l’argent : paiements, versements, remboursements, taux de change.', 'Log of changes involving money: payments, payouts, refunds, exchange rates.'),
    cols: [['created_at', 'Date', 'Date', 'datetime'], ['actor_id', 'Personne', 'Person', 'person'], ['action', 'Action', 'Action', 'text'], ['entity', 'Élément', 'Item', 'text'], ['entity_id', 'Identifiant', 'ID', 'mono']] },

  // J · Moyens de paiement
  'payment-methods': { kind: 'report', report: 'methods', desc: S('Moyens de paiement utilisés par les acheteurs et leurs résultats.', 'Payment methods used by buyers and their outcomes.') },
  'mobile-money': payments(S('Paiements Mobile Money (M-Pesa, Airtel Money, Orange Money, MTN MoMo…).', 'Mobile Money payments (M-Pesa, Airtel Money, Orange Money, MTN MoMo…).'), (q) => q.in('method', MOBILE_MONEY)),
  'gw-mpesa': payments(S('Paiements M-Pesa.', 'M-Pesa payments.'), (q) => q.eq('method', 'mpesa')),
  'gw-airtel_money': payments(S('Paiements Airtel Money.', 'Airtel Money payments.'), (q) => q.eq('method', 'airtel_money')),
  'gw-orange_money': payments(S('Paiements Orange Money.', 'Orange Money payments.'), (q) => q.eq('method', 'orange_money')),
  'gw-card': payments(S('Paiements par carte bancaire.', 'Card payments.'), (q) => q.eq('method', 'card')),
  'payment-logs': payments(S('Réponses des prestataires de paiement : références, échecs et motifs.', 'Payment provider responses: references, failures and reasons.'), null, {
    order: 'updated_at', cols: [PAY_COLS[0], PAY_COLS[3], PAY_COLS[5], ['provider', 'Prestataire', 'Provider', 'text'], ['provider_ref', 'Référence', 'Reference', 'mono'], ['failure_reason', 'Motif d’échec', 'Failure reason', 'text'], ['updated_at', 'Mis à jour', 'Updated', 'datetime']] }),
  'payments-failed': payments(S('Paiements refusés ou échoués, avec le motif donné par le prestataire.', 'Rejected or failed payments, with the provider’s reason.'), (q) => q.eq('status', 'failed'), {
    filters: null, cols: [PAY_COLS[0], PAY_COLS[2], PAY_COLS[3], PAY_COLS[4], ['failure_reason', 'Motif', 'Reason', 'text'], C.created] }),
  'payments-pending': payments(S('Paiements en attente de confirmation par le prestataire ou par l’équipe.', 'Payments awaiting confirmation by the provider or the team.'), (q) => q.eq('status', 'pending'), { filters: null }),

  // K · Logistique
  logistics: { kind: 'report', report: 'logistics', desc: S('Colis par statut, retards, preuves de livraison et transporteurs.', 'Parcels by status, delays, proofs of delivery and carriers.') },
  shipments: shipments(S('Tous les envois, du départ chez le vendeur jusqu’à la livraison.', 'All shipments, from the seller to delivery.'), null),
  couriers: people('couriers', S('Personnes ayant le rôle Livreur.', 'People with the Courier role.')),
  carriers: { kind: 'report', report: 'carriers', desc: S('Transporteurs utilisés par les vendeurs, avec leurs volumes et leurs incidents.', 'Carriers used by sellers, with their volumes and incidents.') },
  assignments: shipments(S('Envois avec ou sans livreur affecté.', 'Shipments with or without an assigned courier.'), null, {
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'assigned', fr: 'Affectés', en: 'Assigned', apply: (q) => q.not('courier_id', 'is', null) }, { key: 'unassigned', fr: 'Sans livreur', en: 'Unassigned', apply: (q) => q.is('courier_id', null) }] }),
  tracking: { kind: 'table', table: 'shipment_events', select: 'id, shipment_id, status, note, location, created_at, shipments(tracking_number, order_id, orders(number))', order: 'created_at',
    desc: S('Chaque étape enregistrée dans le suivi des colis.', 'Every step recorded in parcel tracking.'),
    cols: [['created_at', 'Date', 'Date', 'datetime'], ['shipments.orders.number', 'Commande', 'Order', 'text'], ['shipments.tracking_number', 'N° de suivi', 'Tracking no.', 'mono'], ['status', 'Étape', 'Step', 'status', { map: SHIPMENT_STATUS }], ['location', 'Lieu', 'Location', 'text'], ['note', 'Note', 'Note', 'text']] },
  gps: planned(S('Position des livreurs en direct sur une carte.', 'Live courier positions on a map.'),
    ['courier_positions : courier_id, shipment_id, lat, lng, accuracy_m, recorded_at (conservées 30 jours)'],
    ['L’application livreur envoie sa position toutes les 30 s pendant une livraison (avec son accord)', 'Canal temps réel : courier_positions', 'Permission : orders.read'],
    [{ fr: 'Suivi des colis par étapes', en: 'Step-by-step parcel tracking', href: '/admin/m/tracking' }]),
  zones: planned(S('Zones de livraison (villes, communes) desservies par chaque transporteur.', 'Delivery zones (cities, districts) served by each carrier.'),
    ['delivery_zones : id, country_code, city, communes text[], carrier, active'], ['rpc admin_zones()', 'rpc admin_zone_save(...)', 'Permission : settings.manage']),
  'shipping-rates': planned(S('Grilles de tarifs d’expédition par zone et par poids.', 'Shipping rate tables by zone and weight.'),
    ['shipping_rates : id, zone_id, weight_min_kg, weight_max_kg, price, currency, lead_days'], ['rpc shipping_quote(p_zone, p_weight_kg) — utilisé au panier', 'Permission : settings.manage'],
    [{ fr: 'Frais de livraison réellement facturés', en: 'Shipping fees actually charged', href: '/admin/m/accounting' }]),
  'delivery-pricing': { ref: 'shipping-rates' },
  'failed-deliveries': shipments(S('Envois retardés, perdus ou retournés.', 'Delayed, lost or returned shipments.'), (q) => q.in('status', ['delayed', 'lost', 'returned']), { filters: null }),
  'delivery-complaints': { ref: 'seller-complaints' },
  proofs: shipments(S('Preuves de prise en charge et de livraison (photos) enregistrées pour chaque envoi.', 'Pickup and delivery proofs (photos) recorded for each shipment.'), null, {
    cols: [SHIP_COLS[0], SHIP_COLS[1], ['status', 'Statut', 'Status', 'status', { map: SHIPMENT_STATUS }], ['proof_pickup_path', 'Preuve de prise en charge', 'Pickup proof', 'has'], ['proof_delivery_path', 'Preuve de livraison', 'Delivery proof', 'has'], C.updated],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'with', fr: 'Avec preuve de livraison', en: 'With delivery proof', apply: (q) => q.not('proof_delivery_path', 'is', null) }, { key: 'without', fr: 'Livrés sans preuve', en: 'Delivered without proof', apply: (q) => q.eq('status', 'delivered').is('proof_delivery_path', null) }] }),
  'logistics-reports': { ref: 'logistics' },

  // L · Marketing
  marketing: { kind: 'report', report: 'marketing', desc: S('Coupons, campagnes publicitaires, produits mis en avant et appareils joignables par notification.', 'Coupons, ad campaigns, featured products and devices reachable by notification.') },
  campaigns: { kind: 'table', table: 'ad_campaigns', select: 'id, store_id, product_id, kind, budget, currency, starts_at, ends_at, status, impressions, clicks, created_at, stores(name), products(title)', order: 'created_at',
    desc: S('Campagnes publicitaires des boutiques, avec leurs affichages et leurs clics réels.', 'Store ad campaigns, with their real impressions and clicks.'),
    cols: [['stores.name', 'Boutique', 'Store', 'text'], ['products.title', 'Produit', 'Product', 'text'], ['kind', 'Type', 'Type', 'text'], ['budget', 'Budget', 'Budget', 'money', { cur: 'currency' }], ['status', 'Statut', 'Status', 'status', { map: CAMPAIGN_STATUS }], ['impressions', 'Affichages', 'Impressions', 'num'], ['clicks', 'Clics', 'Clicks', 'num'], ['starts_at', 'Début', 'Start', 'date'], ['ends_at', 'Fin', 'End', 'date']] },
  banners: planned(S('Bannières de l’accueil de l’application et du site, avec dates de diffusion.', 'Home banners for the app and website, with run dates.'),
    ['banners : id, image_path, title { fr, en, ln, sw }, link, starts_at, ends_at, sort, platforms text[]'], ['rpc home_banners() — lu par l’application', 'rpc admin_banner_save(...)', 'Permission : marketing.manage']),
  promotions: { kind: 'table', table: 'coupons', select: 'id, code, title, store_id, discount_type, value, min_order, currency, starts_at, ends_at, usage_limit, used_count, is_active, is_public, created_at', order: 'created_at',
    apply: (q) => q.is('store_id', null), search: ['code', 'title'],
    desc: S('Coupons offerts par la plateforme (valables dans toutes les boutiques).', 'Platform-wide coupons (valid in every store).'),
    cols: [['code', 'Code', 'Code', 'mono'], ['title', 'Titre', 'Title', 'text'], ['value', 'Valeur', 'Value', 'coupon'], ['min_order', 'Dès', 'Min. order', 'money', { cur: 'currency' }], ['used_count', 'Utilisés', 'Used', 'num'], ['usage_limit', 'Limite', 'Limit', 'num'], ['ends_at', 'Fin', 'Ends', 'date'], ['is_active', 'Actif', 'Active', 'bool']] },
  discounts: orders(S('Commandes payées ayant bénéficié d’une remise.', 'Paid orders that received a discount.'), (q) => q.gt('discount_amount', 0), {
    cols: [C.orderNo, C.store, ['discount_amount', 'Remise', 'Discount', 'money', { cur: 'currency' }], C.total, C.orderStatus, C.created] }),
  coupons: { kind: 'table', table: 'coupons', select: 'id, code, title, store_id, discount_type, value, min_order, currency, starts_at, ends_at, usage_limit, used_count, is_active, is_public, created_at, stores(name)', order: 'created_at', search: ['code', 'title'],
    desc: S('Tous les coupons : ceux des boutiques et ceux de la plateforme.', 'All coupons: store coupons and platform coupons.'),
    cols: [['code', 'Code', 'Code', 'mono'], ['stores.name', 'Boutique', 'Store', 'text', { empty: { fr: 'Plateforme', en: 'Platform' } }], ['value', 'Valeur', 'Value', 'coupon'], ['used_count', 'Utilisés', 'Used', 'num'], ['usage_limit', 'Limite', 'Limit', 'num'], ['ends_at', 'Fin', 'Ends', 'date'], ['is_active', 'Actif', 'Active', 'bool']],
    filters: [{ key: '', fr: 'Tous', en: 'All' }, { key: 'active', fr: 'Actifs', en: 'Active', apply: (q) => q.eq('is_active', true) }, { key: 'inactive', fr: 'Désactivés', en: 'Inactive', apply: (q) => q.eq('is_active', false) }, { key: 'platform', fr: 'Plateforme', en: 'Platform', apply: (q) => q.is('store_id', null) }] },
  'flash-sales': planned(S('Ventes flash : prix réduit sur une durée courte, avec compte à rebours.', 'Flash sales: reduced price for a short time, with a countdown.'),
    ['flash_sales : id, product_id, price, currency, starts_at, ends_at, stock_limit, sold'], ['rpc flash_sales_live() — lu par l’accueil', 'rpc admin_flash_sale_save(...)', 'Permission : marketing.manage']),
  seasonal: planned(S('Campagnes saisonnières (rentrée, fêtes, ramadan…) regroupant produits, coupons et bannières.', 'Seasonal campaigns (back to school, holidays, Ramadan…) grouping products, coupons and banners.'),
    ['seasonal_campaigns : id, name { fr, en }, starts_at, ends_at, banner_id, coupon_ids uuid[], product_ids uuid[]'], ['rpc admin_seasonal_save(...)', 'Permission : marketing.manage']),
  push: { kind: 'report', report: 'marketing', variant: 'push', desc: S('Appareils inscrits aux notifications de l’application. L’envoi de campagnes push arrive avec le prochain module.', 'Devices registered for app notifications. Sending push campaigns comes with the next module.') },
  sms: planned(S('Campagnes SMS vers les clients ayant accepté de les recevoir.', 'SMS campaigns to customers who opted in.'),
    ['sms_campaigns : id, message, audience (filtre), scheduled_at, sent, delivered, provider', 'Consentement : user_private.notification_prefs.sms'],
    ['Prestataire SMS à brancher (clé API côté serveur)', 'rpc admin_sms_send(p_campaign) — refusé sans consentement', 'Permission : marketing.manage']),
  'email-marketing': planned(S('Lettres d’information et e-mails promotionnels.', 'Newsletters and promotional emails.'),
    ['email_campaigns : id, subject, html, audience, scheduled_at, sent, opened, clicked', 'Consentement : user_private.notification_prefs.email'],
    ['Prestataire d’e-mails à brancher', 'Lien de désinscription obligatoire', 'Permission : marketing.manage']),
  affiliates: planned(S('Programme d’affiliation : liens suivis et commissions des apporteurs d’affaires.', 'Affiliate program: tracked links and referrer commissions.'),
    ['affiliates : id, user_id, code, rate', 'affiliate_events : affiliate_id, order_id, amount, status'], ['rpc admin_affiliates()', 'Permission : marketing.manage']),
  partners: planned(S('Partenaires de la plateforme (banques, transporteurs, associations professionnelles).', 'Platform partners (banks, carriers, trade associations).'),
    ['partners : id, name, kind, contact, contract_until, notes'], ['rpc admin_partners()', 'Permission : marketing.manage']),

  // M · Service client
  'support-dashboard': { kind: 'report', report: 'support', desc: S('Volumes de demandes, délai de première réponse et activité des agents.', 'Request volumes, first-response time and agent activity.') },
  'seller-support': { kind: 'rpc', rpc: 'admin_support_tickets', args: { p_kind: 'sellers' }, paged: true, desc: S('Demandes d’assistance envoyées par des vendeurs.', 'Support requests sent by sellers.'),
    cols: [['subject', 'Sujet', 'Subject', 'link', { href: (r) => `/admin/assistance/${r.id}` }], ['store', 'Boutique', 'Store', 'text'], ['full_name', 'Personne', 'Person', 'text'], ['status', 'Statut', 'Status', 'status', { map: TICKET_STATUS }], C.created] },
  'refund-disputes': { kind: 'table', table: 'refunds', select: 'id, order_id, amount, currency, reason, status, requested_by, created_at, orders(number)', order: 'created_at',
    apply: (q) => q.in('status', ['requested', 'rejected']),
    desc: S('Remboursements demandés ou refusés, à suivre avec le litige de la commande.', 'Refunds requested or rejected, to follow up with the order dispute.'),
    cols: [['orders.number', 'Commande', 'Order', 'link', { href: (r) => `/admin/m/invoices/${r.order_id}` }], ['requested_by', 'Demandé par', 'Requested by', 'person'], ['amount', 'Montant', 'Amount', 'money', { cur: 'currency' }], ['reason', 'Motif', 'Reason', 'text'], ['status', 'Statut', 'Status', 'status', { map: REFUND_STATUS }], C.created],
    links: [{ fr: 'Litiges', en: 'Disputes', href: '/admin/litiges' }] },
  'support-agents': people('support', S('Personnes ayant le rôle Assistance.', 'People with the Support role.')),
  'support-departments': planned(S('Services de l’assistance (commandes, paiements, vendeurs…) et répartition automatique des demandes.', 'Support departments (orders, payments, sellers…) and automatic request routing.'),
    ['support_queues : id, name, rules jsonb (mots-clés, type de demandeur)', 'support_tickets.queue_id'], ['rpc admin_support_queues()', 'Permission : support.manage'],
    [{ fr: 'Demandes d’assistance', en: 'Support requests', href: '/admin/assistance' }]),
  knowledge: planned(S('Base de connaissances : réponses types et articles d’aide.', 'Knowledge base: canned replies and help articles.'),
    ['kb_articles : id, title { fr, en, ln, sw }, body, tags, published'], ['rpc kb_search(p_q) — aussi pour l’assistant IA', 'Permission : support.manage']),
  'support-reports': { ref: 'support-dashboard' },

  // N · Sécurité et fraude
  security: { kind: 'report', report: 'security', desc: S('Alertes, sessions ouvertes, double authentification et comptes suspendus.', 'Alerts, open sessions, two-factor authentication and suspended accounts.') },
  'security-monitoring': { ref: 'security' },
  suspicious: { kind: 'table', table: 'messages', select: 'id, conversation_id, sender_id, kind, body, risk_reasons, moderation_status, created_at', order: 'created_at',
    apply: (q) => q.eq('risk_flag', true),
    desc: S('Messages repérés automatiquement : numéro de téléphone, e-mail, application externe ou paiement hors plateforme.', 'Automatically flagged messages: phone number, email, external app or off-platform payment.'),
    cols: [['created_at', 'Date', 'Date', 'datetime'], ['sender_id', 'Expéditeur', 'Sender', 'person'], ['body', 'Message', 'Message', 'text', { clip: 90 }], ['risk_reasons', 'Motifs', 'Reasons', 'risk'], ['moderation_status', 'Modération', 'Moderation', 'text']],
    links: [{ fr: 'Modérer la messagerie', en: 'Moderate messaging', href: '/admin/messages' }] },
  ips: { kind: 'report', report: 'sessions', variant: 'ips', desc: S('Adresses IP des sessions ouvertes, regroupées.', 'IP addresses of open sessions, grouped.') },
  devices: { kind: 'report', report: 'sessions', variant: 'devices', desc: S('Navigateurs et appareils des sessions ouvertes.', 'Browsers and devices of open sessions.') },
  sessions: { kind: 'report', report: 'sessions', desc: S('Sessions ouvertes sur la plateforme, membres de l’équipe en premier.', 'Open sessions on the platform, team members first.') },
  mfa: { kind: 'report', report: 'sessions', variant: 'mfa', desc: S('Comptes protégés par la double authentification, et membres de l’équipe qui ne le sont pas encore.', 'Accounts protected by two-factor authentication, and team members who are not yet.') },
  'access-logs': { kind: 'table', table: 'audit_log', select: 'id, actor_id, action, entity, entity_id, created_at', order: 'created_at', search: ['entity'],
    desc: S('Toutes les modifications enregistrées dans la base, avec leur auteur.', 'Every change recorded in the database, with its author.'),
    cols: [['created_at', 'Date', 'Date', 'datetime'], ['actor_id', 'Personne', 'Person', 'person'], ['action', 'Action', 'Action', 'text'], ['entity', 'Élément', 'Item', 'text'], ['entity_id', 'Identifiant', 'ID', 'mono']],
    links: [{ fr: 'Journal d’audit détaillé', en: 'Detailed audit log', href: '/admin/journal' }] },
  alerts: { ref: 'security' },
  incidents: planned(S('Registre des incidents de sécurité : détection, gravité, actions, clôture.', 'Security incident register: detection, severity, actions, closure.'),
    ['incidents : id, title, severity (low | medium | high | critical), status, opened_by, opened_at, closed_at, report'], ['rpc admin_incident_save(...)', 'Journal protégé : aucune suppression', 'Permission : audit.read']),
  'api-security': { kind: 'rows', rpc: 'admin_rls_status', desc: S('Chaque table de la base est protégée par des règles d’accès par ligne (RLS) : la liste montre leur état.', 'Every database table is protected by row-level access rules (RLS): the list shows their state.'),
    search: ['name'], cols: [['name', 'Table', 'Table', 'mono'], ['rls', 'Règles actives', 'Rules on', 'bool'], ['policies', 'Règles', 'Policies', 'num']] },
  backups: planned(S('Sauvegardes de la base de données.', 'Database backups.'),
    ['Sauvegardes quotidiennes gérées par Supabase (selon l’offre)', 'Restauration à un instant donné : option de l’offre Supabase'],
    ['Consultation : tableau de bord Supabase → Database → Backups', 'Aucune donnée de sauvegarde n’est exposée à l’application']),

  // O · Rapports et analyses
  reports: { kind: 'report', report: 'exports', variant: 'reports', desc: S('Tous les rapports de la plateforme et leurs exports.', 'All platform reports and their exports.') },
  'report-sales': { kind: 'report', report: 'sales', desc: S('Ventes payées jour par jour, avec la période précédente.', 'Paid sales day by day, with the previous period.') },
  'report-revenue': { kind: 'report', report: 'finance', variant: 'revenue', desc: S('Chiffre d’affaires et commission mois par mois.', 'Revenue and commission month by month.') },
  'report-customers': { ref: 'segments' },
  'report-products': { kind: 'report', report: 'products', desc: S('Produits par statut, meilleures ventes et produits les plus vus.', 'Products by status, best sellers and most viewed products.') },
  'report-orders': { kind: 'report', report: 'orders', desc: S('Commandes par statut et par mois.', 'Orders by status and by month.') },
  'report-marketing': { ref: 'marketing' },
  'report-countries': { kind: 'report', report: 'countries', desc: S('Ventes, commandes, clients et boutiques par pays.', 'Sales, orders, customers and stores by country.') },
  exports: { kind: 'report', report: 'exports', desc: S('Téléchargez les données au format CSV (ouvrable dans Excel) ou imprimez une page en PDF.', 'Download data as CSV (opens in Excel) or print a page to PDF.') },

  // P · International
  'markets-africa': { kind: 'report', report: 'countries', variant: 'africa', desc: S('Marchés africains : ventes, clients et boutiques par pays.', 'African markets: sales, customers and stores by country.') },
  'markets-world': { kind: 'report', report: 'countries', variant: 'world', desc: S('Marchés hors d’Afrique : pays configurés et activité.', 'Markets outside Africa: configured countries and activity.') },
  currencies: { kind: 'report', report: 'currencies', desc: S('Devises acceptées et derniers taux de change enregistrés.', 'Accepted currencies and latest recorded exchange rates.') },
  languages: { kind: 'table', table: 'languages', select: 'code, name, enabled, sort', order: 'sort', asc: true,
    desc: S('Langues de l’application et de la traduction automatique.', 'App languages and automatic translation languages.'),
    cols: [['code', 'Code', 'Code', 'mono'], ['name', 'Langue', 'Language', 'text'], ['enabled', 'Active', 'Enabled', 'bool']] },
  timezones: { kind: 'report', report: 'timezones', desc: S('Fuseaux horaires des boutiques (utilisés pour leurs horaires de réponse).', 'Store time zones (used for their response hours).') },
  'intl-shipping': { ref: 'orders-international' },
  'country-restrictions': { ref: 'countries' },
  localization: { kind: 'report', report: 'localization', desc: S('Langues, devises et pays : ce que voit chaque client selon son pays.', 'Languages, currencies and countries: what each customer sees by country.') },

  // Q · Contenus
  homepage: planned(S('Composition de l’accueil : sections, ordre, bannières et produits mis en avant.', 'Home composition: sections, order, banners and featured products.'),
    ['home_sections : id, kind (banner | categories | featured | deals | stores), title { fr, en, ln, sw }, sort, active'], ['rpc home_layout() — lu par l’application', 'Permission : marketing.manage'],
    [{ fr: 'Produits mis en avant', en: 'Featured products', href: '/admin/m/featured' }, { fr: 'Catégories', en: 'Categories', href: '/admin/categories' }]),
  pages: { kind: 'report', report: 'pages', desc: S('Pages publiques du site Elengi Mall.', 'Public pages of the Elengi Mall website.') },
  'app-content': planned(S('Textes et images de l’application modifiables sans nouvelle version (messages d’accueil, aides).', 'App texts and images editable without a new release (welcome messages, help).'),
    ['app_content : key, value { fr, en, ln, sw }, updated_at, updated_by'], ['rpc app_content(p_keys) — lu au démarrage', 'Permission : settings.manage'],
    [{ fr: 'Application mobile', en: 'Mobile app', href: '/admin/m/mobile-app' }]),
  menus: planned(S('Menus du site public.', 'Public website menus.'), ['site_menus : id, location (header | footer), items jsonb'], ['Permission : settings.manage'], [{ fr: 'Pages du site', en: 'Website pages', href: '/admin/m/pages' }]),
  footer: { ref: 'menus' },
  seo: planned(S('Titres, descriptions et partage sur les réseaux pour les pages produits et boutiques.', 'Titles, descriptions and social sharing for product and store pages.'),
    ['Les pages /p/<id> et /b/<id> génèrent déjà titre et description depuis les données', 'seo_overrides : path, title, description, image_path'], ['Plan du site (sitemap) généré depuis les produits publiés', 'Permission : settings.manage'],
    [{ fr: 'Pages du site', en: 'Website pages', href: '/admin/m/pages' }]),
  blog: planned(S('Articles du blog Elengi Mall.', 'Elengi Mall blog posts.'), ['posts : id, slug, title, body, cover_path, lang, published_at, author_id'], ['Pages publiques /blog et /blog/<slug>', 'Permission : marketing.manage']),
  'help-center': { ref: 'knowledge' },
  faq: { kind: 'table', table: 'store_faqs', select: 'id, store_id, question, answer, sort, created_at, stores(name)', order: 'created_at', search: ['question'],
    desc: S('Questions fréquentes publiées par les boutiques sur leur vitrine.', 'Frequently asked questions published by stores on their storefront.'),
    cols: [['stores.name', 'Boutique', 'Store', 'link', { href: (r) => `/admin/boutiques/${r.store_id}` }], ['question', 'Question', 'Question', 'text'], ['answer', 'Réponse', 'Answer', 'text', { clip: 120 }], C.created] },
  media: { kind: 'report', report: 'storage', desc: S('Fichiers envoyés sur la plateforme (photos de produits, logos, documents, messages vocaux), par espace de stockage.', 'Files uploaded to the platform (product photos, logos, documents, voice messages), by storage bucket.') },

  // R · Système et configuration
  identity: { kind: 'report', report: 'identity', desc: S('Nom, logos et couleurs d’Elengi Mall, tels qu’ils apparaissent dans l’application et sur le site.', 'Elengi Mall’s name, logos and colors, as they appear in the app and on the website.') },
  logos: { ref: 'identity' },
  'website-config': { ref: 'company' },
  'mobile-app': { kind: 'report', report: 'app', desc: S('Ce qui est en ligne sur Android, iPhone et les consoles, téléchargements, erreurs et avis.', 'What is live on Android, iPhone and the consoles, downloads, errors and feedback.') },
  'email-config': planned(S('E-mails envoyés par la plateforme (confirmation d’adresse, mot de passe, commandes).', 'Emails sent by the platform (address confirmation, password, orders).'),
    ['Les e-mails de connexion sont envoyés par Supabase Auth (modèles dans le tableau de bord Supabase)', 'Expéditeur personnalisé : serveur SMTP à renseigner'],
    ['Tableau de bord Supabase → Authentication → Emails', 'Permission : settings.manage']),
  'notification-settings': planned(S('Types de notifications envoyées aux utilisateurs et réglages par défaut.', 'Types of notifications sent to users and default settings.'),
    ['Chaque personne règle déjà ses notifications dans l’application (user_private.notification_prefs)', 'notification_defaults : kind, push, email, sms'], ['Permission : settings.manage'],
    [{ fr: 'Appareils inscrits', en: 'Registered devices', href: '/admin/m/push' }]),
  api: { kind: 'rows', rpc: 'admin_rpc_catalog', desc: S('Fonctions de la base appelables par l’application et le site, avec qui peut les appeler.', 'Database functions callable by the app and website, with who may call them.'),
    search: ['name'], pageSize: 50, cols: [['name', 'Fonction', 'Function', 'mono'], ['args', 'Paramètres', 'Parameters', 'text', { clip: 90 }], ['security_definer', 'Droits élevés', 'Elevated rights', 'bool'], ['anon', 'Visiteurs', 'Visitors', 'bool'], ['authenticated', 'Comptes connectés', 'Signed-in', 'bool']] },
  integrations: { kind: 'report', report: 'integrations', desc: S('Services branchés à Elengi Mall et leur état.', 'Services connected to Elengi Mall and their state.') },
  database: { kind: 'report', report: 'database', desc: S('Taille de la base, tables et connexions en cours.', 'Database size, tables and open connections.') },
  servers: planned(S('État des serveurs : site (Vercel), base de données et fonctions (Supabase).', 'Server status: website (Vercel), database and functions (Supabase).'),
    ['Site : Vercel (région automatique)', 'Base et fonctions : Supabase, région eu-central-1'],
    ['Suivi : tableaux de bord Vercel et Supabase', 'Erreurs de l’application : module Journal des erreurs'], [{ fr: 'Base de données', en: 'Database', href: '/admin/m/database' }, { fr: 'Journal des erreurs', en: 'Error log', href: '/admin/m/system-logs' }]),
  'system-logs': { kind: 'table', table: 'app_errors', select: 'id, user_id, message, screen, source, fatal, platform, app_version, created_at', order: 'created_at', search: ['message', 'screen'],
    desc: S('Erreurs remontées automatiquement par l’application mobile (écran, version, gravité).', 'Errors reported automatically by the mobile app (screen, version, severity).'),
    cols: [['created_at', 'Date', 'Date', 'datetime'], ['message', 'Erreur', 'Error', 'text', { clip: 110 }], ['screen', 'Écran', 'Screen', 'mono'], ['source', 'Origine', 'Source', 'text'], ['fatal', 'Grave', 'Severe', 'bool', { bad: true }], ['platform', 'Système', 'Platform', 'text'], ['app_version', 'Version', 'Version', 'mono']],
    filters: [{ key: '', fr: 'Toutes', en: 'All' }, { key: 'fatal', fr: 'Graves', en: 'Severe', apply: (q) => q.eq('fatal', true) }, { key: '24h', fr: 'Dernières 24 h', en: 'Last 24 h', apply: (q) => q.gt('created_at', new Date(Date.now() - 86400000).toISOString()) }] },
  maintenance: planned(S('Mode maintenance : message affiché aux utilisateurs pendant une intervention.', 'Maintenance mode: message shown to users during an intervention.'),
    ['platform_settings « maintenance » : { active, message { fr, en, ln, sw }, until }', 'L’application et le site lisent ce réglage au démarrage'], ['rpc admin_set_maintenance(p_active, p_message, p_until)', 'Permission : settings.manage']),
  updates: { ref: 'mobile-app' },
};

// Résout les alias ({ ref: 'autre' }) et renvoie le module avec son titre
export function getModule(key) {
  let mod = MODULES[key];
  let seen = 0;
  while (mod?.ref && seen++ < 5) mod = MODULES[mod.ref];
  const meta = MODULE_META[key];
  if (!mod || !meta) return null;
  return { key, ...meta, ...mod };
}
