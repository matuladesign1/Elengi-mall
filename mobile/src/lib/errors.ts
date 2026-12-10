// Filet de sécurité : une erreur de l'application est enregistrée (table app_errors, lue par l'équipe dans la
// console) au lieu de fermer l'application. Les erreurs d'affichage sont rattrapées par l'écran « Réessayer »
// (ErrorBoundary de app/_layout.tsx) ; celles des appuis, minuteries et abonnements passent par le gestionnaire global.
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

let screen = '';
let lastKey = '';
let lastAt = 0;
let installed = false;

export function setCurrentScreen(path: string) { screen = path.slice(0, 120); }

const version = () => {
  const c: any = Constants.expoConfig ?? {};
  const build = c.extra?.buildNumber;
  return `${c.version ?? '?'}${build ? ` (${build})` : ''}`.slice(0, 40);
};

export function reportError(error: unknown, fatal: boolean, where: string) {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
  const message = `${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message || 'Erreur inconnue'}`.slice(0, 500);
  // Marqueur lu par le test automatique sur téléphone virtuel
  console.error(`ELENGI_ERREUR [${where}${fatal ? ', fatale' : ''}] ${screen} : ${message}\n${(e.stack ?? '').slice(0, 1500)}`);
  const key = `${where}|${message}`;
  const now = Date.now();
  if (key === lastKey && now - lastAt < 60_000) return; // la même erreur n'est envoyée qu'une fois par minute
  lastKey = key; lastAt = now;
  supabase.from('app_errors').insert({
    message, stack: (e.stack ?? '').slice(0, 4000), screen, source: where.slice(0, 40), fatal, platform: Platform.OS, app_version: version(),
  }).then(() => undefined, () => undefined);
}

// À appeler une fois au démarrage. onFatal : prévenir la personne sans fermer l'application.
export function installErrorHandler(onFatal: () => void) {
  if (installed) return;
  installed = true;
  const eu: any = (globalThis as any).ErrorUtils;
  if (!eu?.setGlobalHandler) return;
  const previous = eu.getGlobalHandler?.();
  eu.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    reportError(error, !!isFatal, 'global');
    if (__DEV__) { previous?.(error, isFatal); return; }
    if (isFatal) { try { onFatal(); } catch { /* rien */ } }
  });
}
