import { Dimensions, PixelRatio } from 'react-native';

// Couleurs extraites du logo Elengi Mall (le rouge framboise et ses nuances) et couleurs de fonction
export const C = {
  brand: '#D5053F', deep: '#A10230', rose: '#DB5278', blush: '#FFE8EE', mist: '#FFF5F7',
  ink: '#000000', text: '#1F1A1C', muted: '#6A5F65', faint: '#9A9095',
  line: '#E7E0E3', paper: '#F6F4F5', white: '#FFFFFF',
  good: '#0D6B43', goodBg: '#E2F3E9', wait: '#8A4A00', waitBg: '#FCEFD8', danger: '#A3101C',
  blue: '#1B5FD9', blueBg: '#EAF1FF', star: '#F08C1A', online: '#1FA855', ai: '#7A3FF2', aiBg: '#F2ECFF',
};

// Dégradés : en-têtes (accueil, Mon Elengi), bouton de recherche, Mode IA
export const G = {
  header: ['#C8043B', '#E2306A'] as const,
  headerSoft: ['#FFE3EB', '#F6F4F5'] as const,
  button: ['#E8175A', '#C8043B'] as const,
  ai: ['#8B5CF6', '#D5053F'] as const,
};

export const R = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 };

export const shadow = {
  elevation: 3, shadowColor: '#2A0A14', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 },
};
// Ombre des surfaces flottantes (barre d'onglets, messages éphémères)
export const float = {
  elevation: 10, shadowColor: '#2A0A14', shadowOpacity: 0.14, shadowRadius: 22, shadowOffset: { width: 0, height: 8 },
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
