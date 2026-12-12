// Fiches produit complètes : caractéristiques attendues selon la catégorie, et options que l'acheteur choisit
// (couleur, taille, capacité…). Les caractéristiques sont enregistrées dans products.attributes ([{k, v}]),
// les options deviennent des déclinaisons (product_variants) : une par combinaison, ex. « Rouge · XL ».

export type Spec = { k: string; en: string; options?: string[]; required?: boolean; hint?: string };
export type Axis = { key: string; en: string; presets: string[]; required?: boolean; colors?: boolean; custom?: boolean };
export type Template = { id: string; specs: Spec[]; axes: Axis[] };

// Couleurs proposées (nom affiché + teinte de la pastille)
export const COLORS: [string, string, string][] = [
  ['Noir', 'Black', '#111111'], ['Blanc', 'White', '#FFFFFF'], ['Gris', 'Grey', '#8C8C8C'], ['Argent', 'Silver', '#C9CCD1'], ['Or', 'Gold', '#D4AF37'],
  ['Rouge', 'Red', '#D01C1F'], ['Bordeaux', 'Burgundy', '#7A1E2C'], ['Rose', 'Pink', '#F08DB0'], ['Orange', 'Orange', '#F57C00'], ['Jaune', 'Yellow', '#F5D000'],
  ['Vert', 'Green', '#2E8B3D'], ['Vert olive', 'Olive', '#6B7A2F'], ['Bleu', 'Blue', '#1E5BD8'], ['Bleu ciel', 'Sky blue', '#7EC8F2'], ['Bleu marine', 'Navy', '#1B2A4A'],
  ['Violet', 'Purple', '#6E3FA3'], ['Marron', 'Brown', '#6B4226'], ['Beige', 'Beige', '#E8D9B5'], ['Crème', 'Cream', '#F6EEDC'], ['Kaki', 'Khaki', '#B4A46A'],
  ['Multicolore', 'Multicolour', 'multi'],
];
export const colorHex = (name: string) => COLORS.find((c) => c[0].toLowerCase() === name.toLowerCase() || c[1].toLowerCase() === name.toLowerCase())?.[2] ?? null;

const CLOTH_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '4XL', '5XL'];
const SHOE_SIZES = ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];
const KID_SIZES = ['0-3 mois', '3-6 mois', '6-12 mois', '1-2 ans', '2-3 ans', '3-4 ans', '4-5 ans', '6-7 ans', '8-9 ans', '10-11 ans', '12-13 ans'];
const ORIGIN: Spec = { k: 'Origine', en: 'Origin', options: ['RD Congo', 'Chine', 'Turquie', 'Dubaï', 'Inde', 'Afrique du Sud', 'Europe', 'États-Unis', 'Nigeria', 'Ghana'] };
const BRAND: Spec = { k: 'Marque', en: 'Brand' };
const WARRANTY: Spec = { k: 'Garantie', en: 'Warranty', options: ['Sans garantie', '3 mois', '6 mois', '1 an', '2 ans', '3 ans', '5 ans'] };
const CONDITION: Spec = { k: 'État', en: 'Condition', options: ['Neuf', 'Reconditionné', 'Occasion'], required: true };
const GENDER: Spec = { k: 'Genre', en: 'Gender', options: ['Homme', 'Femme', 'Mixte', 'Garçon', 'Fille'], required: true };
const COLOR_AXIS: Axis = { key: 'Couleur', en: 'Colour', presets: COLORS.map((c) => c[0]), colors: true, custom: true };

const T: Record<string, Template> = {
  clothing: { id: 'clothing', specs: [
    { k: 'Matière', en: 'Material', options: ['Coton', 'Polyester', 'Laine', 'Lin', 'Soie', 'Viscose', 'Wax', 'Jean (denim)', 'Cuir', 'Mélange coton-polyester'], required: true },
    GENDER,
    { k: 'Coupe', en: 'Fit', options: ['Ajustée (slim)', 'Classique', 'Ample', 'Oversize'] },
    { k: 'Style', en: 'Style', options: ['Classique', 'Moderne', 'Africain', 'Décontracté', 'Cérémonie', 'Sport', 'Professionnel'] },
    { k: 'Manches', en: 'Sleeves', options: ['Longues', 'Courtes', 'Trois-quarts', 'Sans manches'] },
    { k: 'Saison', en: 'Season', options: ['Toutes saisons', 'Saison sèche', 'Saison des pluies'] },
    { k: 'Entretien', en: 'Care', options: ['Lavage en machine', 'Lavage à la main', 'Nettoyage à sec'] },
    { k: 'Pièces incluses', en: 'Pieces included', hint: 'Ex. : veste + pantalon' },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS, required: true }, { key: 'Taille', en: 'Size', presets: CLOTH_SIZES, required: true, custom: true }] },
  fabric: { id: 'fabric', specs: [
    { k: 'Matière', en: 'Material', options: ['Wax', 'Super wax', 'Java', 'Bazin', 'Kente', 'Coton', 'Soie', 'Dentelle', 'Satin'], required: true },
    { k: 'Longueur', en: 'Length', options: ['6 yards', '12 yards', '3 mètres', '6 mètres', 'Au mètre'], required: true },
    { k: 'Motif', en: 'Pattern', hint: 'Ex. : fleurs, géométrique' },
    { k: 'Qualité', en: 'Grade', options: ['Standard', 'Supérieure', 'Premium'] },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS, required: true }] },
  shoes: { id: 'shoes', specs: [
    { k: 'Matière (dessus)', en: 'Upper material', options: ['Cuir', 'Daim', 'Synthétique', 'Toile', 'Tissu maille'], required: true },
    { k: 'Semelle', en: 'Sole', options: ['Caoutchouc', 'Cuir', 'EVA', 'Gomme'] },
    GENDER,
    { k: 'Type', en: 'Type', options: ['Mocassin', 'Richelieu', 'Basket', 'Sandale', 'Escarpin', 'Botte', 'Babouche', 'Sécurité'] },
    { k: 'Fermeture', en: 'Closure', options: ['Lacets', 'Sans lacets', 'Scratch', 'Boucle', 'Fermeture éclair'] },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS, required: true }, { key: 'Pointure', en: 'Shoe size', presets: SHOE_SIZES, required: true, custom: true }] },
  bags: { id: 'bags', specs: [
    { k: 'Matière', en: 'Material', options: ['Cuir', 'Simili cuir', 'Toile', 'Nylon', 'Polyester', 'Paille'], required: true },
    { k: 'Dimensions', en: 'Dimensions', hint: 'Ex. : 30 × 20 × 12 cm', required: true },
    { k: 'Fermeture', en: 'Closure', options: ['Fermeture éclair', 'Aimant', 'Boucle', 'Cordon', 'Ouvert'] },
    { k: 'Genre', en: 'Gender', options: ['Homme', 'Femme', 'Mixte', 'Enfant'] },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS, required: true }] },
  jewelry: { id: 'jewelry', specs: [
    { k: 'Matière / métal', en: 'Material / metal', options: ['Or 18 carats', 'Or 14 carats', 'Plaqué or', 'Argent 925', 'Acier inoxydable', 'Titane', 'Cuivre', 'Laiton', 'Perles', 'Cuir'], required: true },
    { k: 'Pierre', en: 'Stone', options: ['Sans pierre', 'Diamant', 'Zircon', 'Strass', 'Perle', 'Pierre naturelle'] },
    { k: 'Mouvement (montres)', en: 'Movement (watches)', options: ['Quartz', 'Automatique', 'Numérique', 'Connectée'] },
    { k: 'Étanchéité', en: 'Water resistance', options: ['Non étanche', '3 ATM', '5 ATM', '10 ATM'] },
    { k: 'Genre', en: 'Gender', options: ['Homme', 'Femme', 'Mixte'] },
    BRAND,
  ], axes: [{ ...COLOR_AXIS }, { key: 'Taille', en: 'Size', presets: ['Unique', '16 mm', '17 mm', '18 mm', '19 mm', '20 mm', '45 cm', '50 cm'], custom: true }] },
  kids: { id: 'kids', specs: [
    { k: 'Matière', en: 'Material', options: ['Coton', 'Coton bio', 'Polyester', 'Laine', 'Plastique sans BPA', 'Bois'], required: true },
    { k: 'Genre', en: 'Gender', options: ['Garçon', 'Fille', 'Mixte'], required: true },
    { k: 'Âge conseillé', en: 'Recommended age', hint: 'Ex. : 3 à 6 ans' },
    { k: 'Entretien', en: 'Care', options: ['Lavage en machine', 'Lavage à la main'] },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS }, { key: 'Taille', en: 'Size', presets: KID_SIZES, custom: true }] },
  phones: { id: 'phones', specs: [
    { ...BRAND, required: true }, { k: 'Modèle', en: 'Model', required: true, hint: 'Ex. : Galaxy A15' }, CONDITION,
    { k: 'Mémoire vive (RAM)', en: 'RAM', options: ['2 Go', '3 Go', '4 Go', '6 Go', '8 Go', '12 Go', '16 Go', '32 Go'] },
    { k: 'Écran', en: 'Screen', hint: 'Ex. : 6,5 pouces' },
    { k: 'Batterie', en: 'Battery', hint: 'Ex. : 5000 mAh' },
    { k: 'Réseau', en: 'Network', options: ['3G', '4G', '5G', 'Wi-Fi uniquement'] },
    { k: 'Double SIM', en: 'Dual SIM', options: ['Oui', 'Non'] },
    { ...WARRANTY, required: true },
  ], axes: [{ ...COLOR_AXIS }, { key: 'Stockage', en: 'Storage', presets: ['32 Go', '64 Go', '128 Go', '256 Go', '512 Go', '1 To'], custom: true }] },
  electronics: { id: 'electronics', specs: [
    { ...BRAND, required: true }, { k: 'Modèle', en: 'Model', required: true }, CONDITION,
    { k: 'Puissance', en: 'Power', hint: 'Ex. : 65 W' },
    { k: 'Connectique', en: 'Connectivity', hint: 'Ex. : USB-C, Bluetooth 5.3, HDMI' },
    { k: 'Contenu de la boîte', en: 'In the box' },
    { ...WARRANTY, required: true },
  ], axes: [{ ...COLOR_AXIS }, { key: 'Modèle / capacité', en: 'Model / capacity', presets: [], custom: true }] },
  beauty: { id: 'beauty', specs: [
    BRAND, { k: 'Contenance', en: 'Volume', hint: 'Ex. : 250 ml, 100 g', required: true },
    { k: 'Type de peau / cheveux', en: 'Skin / hair type', options: ['Tous types', 'Peau sèche', 'Peau grasse', 'Peau mixte', 'Peau sensible', 'Cheveux crépus', 'Cheveux bouclés', 'Cheveux lisses'] },
    { k: 'Ingrédients principaux', en: 'Key ingredients', hint: 'Ex. : beurre de karité, aloe vera' },
    { k: 'Date de péremption', en: 'Expiry', hint: 'Ex. : 12/2027' },
    ORIGIN,
  ], axes: [{ key: 'Teinte', en: 'Shade', presets: [], custom: true }, { key: 'Contenance', en: 'Volume', presets: ['50 ml', '100 ml', '250 ml', '500 ml', '1 L'], custom: true }] },
  wigs: { id: 'wigs', specs: [
    { k: 'Type de cheveux', en: 'Hair type', options: ['Naturels (humains)', 'Synthétiques', 'Mélange'], required: true },
    { k: 'Texture', en: 'Texture', options: ['Lisse', 'Ondulé', 'Bouclé', 'Crépu', 'Body wave', 'Deep wave'] },
    { k: 'Type de perruque', en: 'Wig type', options: ['Lace frontal', 'Lace closure', 'Full lace', 'Sans lace', 'Mèches / tissage'] },
    { k: 'Densité', en: 'Density', options: ['130 %', '150 %', '180 %', '200 %'] },
    ORIGIN,
  ], axes: [{ ...COLOR_AXIS }, { key: 'Longueur', en: 'Length', presets: ['8 pouces', '10 pouces', '12 pouces', '14 pouces', '16 pouces', '18 pouces', '20 pouces', '22 pouces', '24 pouces', '26 pouces', '30 pouces'], custom: true }] },
  home: { id: 'home', specs: [
    BRAND, { k: 'Matière', en: 'Material', options: ['Bois massif', 'Bois aggloméré', 'Métal', 'Inox', 'Verre', 'Plastique', 'Céramique', 'Tissu', 'Cuir'], required: true },
    { k: 'Dimensions', en: 'Dimensions', hint: 'L × l × H', required: true },
    { k: 'Capacité', en: 'Capacity', hint: 'Ex. : 5 L, 6 places' },
    { k: 'Puissance', en: 'Power', hint: 'Appareils électriques : ex. 1500 W' },
    { k: 'Montage', en: 'Assembly', options: ['Livré monté', 'À monter', 'Montage offert'] },
    WARRANTY,
  ], axes: [{ ...COLOR_AXIS }, { key: 'Taille', en: 'Size', presets: [], custom: true }] },
  solar: { id: 'solar', specs: [
    { ...BRAND, required: true }, { k: 'Puissance', en: 'Power', hint: 'Ex. : 450 W, 5 kVA', required: true },
    { k: 'Tension', en: 'Voltage', options: ['12 V', '24 V', '48 V', '220 V', '380 V'] },
    { k: 'Capacité', en: 'Capacity', hint: 'Batteries : ex. 200 Ah' },
    { k: 'Technologie', en: 'Technology', options: ['Monocristallin', 'Polycristallin', 'Lithium', 'Gel', 'Plomb-acide', 'Onde pure', 'Hybride'] },
    { ...WARRANTY, required: true }, ORIGIN,
  ], axes: [{ key: 'Puissance', en: 'Power', presets: [], custom: true }] },
  auto: { id: 'auto', specs: [
    BRAND, { k: 'Véhicules compatibles', en: 'Compatible vehicles', hint: 'Ex. : Toyota Hilux 2015-2022', required: true },
    { k: 'Référence (OEM)', en: 'Part number (OEM)' }, CONDITION, WARRANTY, ORIGIN,
  ], axes: [{ key: 'Version', en: 'Version', presets: [], custom: true }] },
  vehicles: { id: 'vehicles', specs: [
    { ...BRAND, required: true }, { k: 'Modèle', en: 'Model', required: true }, { k: 'Année', en: 'Year', required: true },
    { k: 'Kilométrage', en: 'Mileage', hint: 'Ex. : 85 000 km' },
    { k: 'Carburant', en: 'Fuel', options: ['Essence', 'Diesel', 'Hybride', 'Électrique'], required: true },
    { k: 'Boîte de vitesses', en: 'Gearbox', options: ['Manuelle', 'Automatique'], required: true },
    { k: 'Direction', en: 'Steering', options: ['Volant à gauche', 'Volant à droite'] },
    CONDITION, ORIGIN,
  ], axes: [{ ...COLOR_AXIS }] },
  machines: { id: 'machines', specs: [
    { ...BRAND, required: true }, { k: 'Modèle', en: 'Model' }, { k: 'Puissance', en: 'Power', required: true },
    { k: 'Tension', en: 'Voltage', options: ['220 V', '380 V', 'Diesel', 'Essence'] },
    { k: 'Capacité de production', en: 'Output capacity' }, { k: 'Dimensions', en: 'Dimensions' }, { k: 'Poids', en: 'Weight' },
    CONDITION, { ...WARRANTY, required: true }, ORIGIN,
  ], axes: [{ key: 'Modèle', en: 'Model', presets: [], custom: true }] },
  building: { id: 'building', specs: [
    BRAND, { k: 'Matière', en: 'Material', required: true },
    { k: 'Dimensions / calibre', en: 'Dimensions / gauge', hint: 'Ex. : fer de 12 mm, tôle 0,4 mm', required: true },
    { k: 'Norme / qualité', en: 'Standard / grade', hint: 'Ex. : CEM II 42,5' },
    { k: 'Conditionnement', en: 'Packaging', hint: 'Ex. : sac de 50 kg, barre de 12 m' }, ORIGIN,
  ], axes: [{ key: 'Dimension', en: 'Size', presets: [], custom: true }, { ...COLOR_AXIS }] },
  food: { id: 'food', specs: [
    BRAND, { k: 'Conditionnement', en: 'Packaging', hint: 'Ex. : sac de 25 kg, carton de 24 bouteilles', required: true },
    { k: 'Poids / volume net', en: 'Net weight / volume', required: true },
    { k: 'Durée de conservation', en: 'Shelf life', hint: 'Ex. : 12 mois' },
    { k: 'Bio', en: 'Organic', options: ['Oui', 'Non'] },
    { ...ORIGIN, required: true },
  ], axes: [{ key: 'Conditionnement', en: 'Packaging', presets: ['1 kg', '5 kg', '10 kg', '25 kg', '50 kg'], custom: true }] },
  health: { id: 'health', specs: [
    BRAND, { k: 'Dosage / contenance', en: 'Strength / volume', required: true },
    { k: 'Usage', en: 'Use', hint: 'Ex. : usage professionnel, à domicile' },
    { k: 'Certification', en: 'Certification', options: ['CE', 'FDA', 'ISO 13485', 'OMS', 'Aucune'] },
    { k: 'Date de péremption', en: 'Expiry' }, ORIGIN,
  ], axes: [{ key: 'Taille', en: 'Size', presets: ['S', 'M', 'L', 'XL'], custom: true }] },
  office: { id: 'office', specs: [
    BRAND, { k: 'Format', en: 'Format', options: ['A3', 'A4', 'A5', 'Lettre'] },
    { k: 'Matière', en: 'Material' }, { k: 'Quantité par paquet', en: 'Quantity per pack', required: true }, ORIGIN,
  ], axes: [{ ...COLOR_AXIS }] },
  packaging: { id: 'packaging', specs: [
    { k: 'Matière', en: 'Material', options: ['Carton', 'Kraft', 'Plastique PET', 'PEHD', 'Polypropylène', 'Verre', 'Aluminium', 'Papier'], required: true },
    { k: 'Dimensions', en: 'Dimensions', required: true }, { k: 'Capacité', en: 'Capacity', hint: 'Ex. : 500 ml' },
    { k: 'Épaisseur', en: 'Thickness' }, { k: 'Quantité par carton', en: 'Quantity per carton', required: true },
    { k: 'Impression personnalisée', en: 'Custom print', options: ['Possible', 'Non'] },
  ], axes: [{ key: 'Taille', en: 'Size', presets: [], custom: true }, { ...COLOR_AXIS }] },
  default: { id: 'default', specs: [BRAND, { k: 'Matière', en: 'Material' }, { k: 'Dimensions', en: 'Dimensions' }, ORIGIN, WARRANTY],
    axes: [{ ...COLOR_AXIS }, { key: 'Taille', en: 'Size', presets: [], custom: true }] },
};

const BY_SLUG: Record<string, string> = {
  'vetements-hommes': 'clothing', 'vetements-femmes': 'clothing', 'tenues-travail': 'clothing', 'mode-textile': 'clothing',
  'pagnes-tissus': 'fabric', chaussures: 'shoes', 'sacs-bagages': 'bags', 'montres-bijoux': 'jewelry', 'enfants-bebes': 'kids',
  smartphones: 'phones', ordinateurs: 'phones', 'telephones-electronique': 'electronics',
  'beaute-soins': 'beauty', 'cheveux-perruques': 'wigs',
  'maison-cuisine': 'home', 'energie-solaire': 'solar', 'auto-pieces': 'auto', voitures: 'vehicles', 'motos-tricycles': 'vehicles', 'camions-engins': 'vehicles',
  'machines-industrie': 'machines', construction: 'building', 'agriculture-alimentation': 'food', 'machines-agricoles': 'machines',
  'sante-medical': 'health', 'bureau-papeterie': 'office', emballage: 'packaging',
};

// Modèle d'une catégorie : la sous-catégorie d'abord, puis sa catégorie mère
export function templateFor(slug?: string | null, parentSlug?: string | null): Template {
  return T[BY_SLUG[slug ?? ''] ?? BY_SLUG[parentSlug ?? ''] ?? 'default'];
}

export type Attr = { k: string; v: string };
// Déclinaisons de toutes les combinaisons des options choisies
export function combos(axes: { key: string; values: string[] }[]): Record<string, string>[] {
  const used = axes.filter((a) => a.values.length);
  return used.reduce<Record<string, string>[]>((acc, a) => acc.flatMap((o) => a.values.map((v) => ({ ...o, [a.key]: v }))), [{}]).filter((o) => Object.keys(o).length);
}
export const comboName = (o: Record<string, string>) => Object.values(o).join(' · ');

// Lecture des options d'un produit à partir de ses déclinaisons, dans l'ordre d'apparition
export function axesFromVariants(variants: { options?: Record<string, any> | null }[]) {
  const map = new Map<string, string[]>();
  for (const v of variants) for (const [k, val] of Object.entries(v.options ?? {})) {
    if (typeof val !== 'string' || !val) continue;
    const list = map.get(k) ?? []; if (!list.includes(val)) list.push(val); map.set(k, list);
  }
  return [...map.entries()].map(([key, values]) => ({ key, values }));
}
