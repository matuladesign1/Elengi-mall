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

export const R = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

export const shadow = {
  elevation: 2, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 },
};
