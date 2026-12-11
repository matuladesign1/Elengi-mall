import { Dimensions, PixelRatio } from 'react-native';

// Couleurs extraites du logo Elengi Mall (le rouge framboise et ses nuances) et couleurs de fonction.
// « card » est le fond des cartes et des en-têtes (blanc en mode clair), « white » reste toujours blanc
// (texte sur le rouge de la marque), « chip » est le fond des petites pastilles foncées.
const LIGHT = {
  brand: '#D5053F', deep: '#A10230', rose: '#DB5278', blush: '#FFE8EE', mist: '#FFF5F7',
  ink: '#000000', text: '#1F1A1C', muted: '#6A5F65', faint: '#9A9095',
  line: '#E7E0E3', paper: '#F6F4F5', white: '#FFFFFF', card: '#FFFFFF', soft: '#F6F7F8', chip: '#000000',
  good: '#0D6B43', goodBg: '#E2F3E9', wait: '#8A4A00', waitBg: '#FCEFD8', danger: '#A3101C', dangerBg: '#FCE4E6',
  blue: '#1B5FD9', blueBg: '#EAF1FF', star: '#F08C1A', online: '#1FA855', ai: '#7A3FF2', aiBg: '#F2ECFF',
};
// Mode sombre : fonds presque noirs, textes clairs, couleurs de fonction éclaircies pour rester lisibles
const DARK: typeof LIGHT = {
  brand: '#E8285C', deep: '#FF7A9A', rose: '#E86A8E', blush: '#3A1A24', mist: '#2A161D',
  ink: '#F5F2F3', text: '#E7E1E4', muted: '#B0A5AB', faint: '#7E7479',
  line: '#3A3337', paper: '#121012', white: '#FFFFFF', card: '#1E1A1D', soft: '#262125', chip: '#3A3236',
  good: '#4FD38F', goodBg: '#12301F', wait: '#F2B35B', waitBg: '#33260F', danger: '#FF6B78', dangerBg: '#3A1418',
  blue: '#6FA0FF', blueBg: '#16233D', star: '#F5A33A', online: '#2FCB6E', ai: '#A98BFF', aiBg: '#241B3A',
};
// Palette en cours : modifiée sur place au changement de mode, puis l'application se redessine
export const C = { ...LIGHT };
// Palette claire fixe, pour les écrans de caméra et d'appel qui gardent leur propre aspect
export const CL: typeof LIGHT = Object.freeze({ ...LIGHT });

// Dégradés : en-têtes (accueil, Mon Elengi), bouton de recherche, Mode IA
const G_LIGHT = {
  header: ['#C8043B', '#E2306A'] as readonly [string, string],
  headerSoft: ['#FFE3EB', '#F6F4F5'] as readonly [string, string],
  button: ['#E8175A', '#C8043B'] as readonly [string, string],
  ai: ['#8B5CF6', '#D5053F'] as readonly [string, string],
};
const G_DARK: typeof G_LIGHT = {
  header: ['#9E0330', '#C21E55'], headerSoft: ['#2A161D', '#121012'], button: ['#E8175A', '#C8043B'], ai: ['#7C4FE0', '#C8043B'],
};
export const G = { ...G_LIGHT };

// Styles créés une fois (StyleSheet) : recalculés au changement de mode
const builders: (() => void)[] = [];
export function themed<T extends object>(make: () => T): T {
  const obj = {} as T;
  const run = () => { for (const k of Object.keys(obj)) delete (obj as any)[k]; Object.assign(obj, make()); };
  run(); builders.push(run);
  return obj;
}
let dark = false;
export const isDark = () => dark;
// Barre d'état du téléphone : icônes foncées sur fond clair, claires sur fond sombre
export const barStyle = (): 'dark' | 'light' => (dark ? 'light' : 'dark');
export function setDark(d: boolean) {
  dark = d;
  Object.assign(C, d ? DARK : LIGHT);
  Object.assign(G, d ? G_DARK : G_LIGHT);
  for (const b of builders) b();
}

export const R = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

export const shadow = {
  elevation: 2, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 },
};

// Tailles réelles, comme sur les grandes applications d'achat (Alibaba, AliExpress) :
// les tailles écrites dans le code sont ramenées vers 11-14 pour le texte courant,
// puis ajustées légèrement à la largeur du téléphone (petit écran un peu plus petit,
// grand écran un peu plus grand), pour un rendu identique sur tous les téléphones.
const SCREEN_W = Math.min(Dimensions.get('window').width || 390, 520);
const K = Math.min(1.06, Math.max(0.92, 1 + (SCREEN_W / 390 - 1) * 0.5));
// Taille de texte : 11 et moins restent tels quels, au-delà l'écart est réduit d'un tiers
export const fs = (n: number) => PixelRatio.roundToNearestPixel((n <= 11 ? n : 11 + (n - 11) * 0.65) * K);
// Interligne, réduit avec le texte en gardant une lecture aérée
export const lh = (n: number) => PixelRatio.roundToNearestPixel((n <= 14 ? n : 14 + (n - 14) * 0.7) * K);
// Icônes et éléments (boutons, vignettes) : suivent la largeur du téléphone
export const sz = (n: number) => Math.round(n * K);
// Le réglage « grande police » du téléphone peut agrandir le texte d'au plus 10 %
export const MAX_FONT_SCALE = 1.1;
