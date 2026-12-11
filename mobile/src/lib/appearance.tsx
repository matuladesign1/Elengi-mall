// Mode clair, sombre ou automatique (suit le réglage du téléphone). Le choix est gardé sur le téléphone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext } from 'react';

export type ThemeMode = 'auto' | 'light' | 'dark';
export const THEME_KEY = 'elengi.theme';

export async function loadThemeMode(): Promise<ThemeMode> {
  try {
    const v = await AsyncStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch { return 'auto'; }
}
export function saveThemeMode(m: ThemeMode) { AsyncStorage.setItem(THEME_KEY, m).catch(() => undefined); }

export const AppearanceContext = createContext<{ mode: ThemeMode; setMode: (m: ThemeMode) => void; dark: boolean }>({
  mode: 'auto', setMode: () => undefined, dark: false,
});
export const useAppearance = () => useContext(AppearanceContext);
