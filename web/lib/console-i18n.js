import { cookies } from 'next/headers';

// Langue et thème choisis dans la console (cookies posés par la barre du haut)
export async function consolePrefs() {
  const c = await cookies();
  return {
    lang: c.get('console_lang')?.value === 'en' ? 'en' : 'fr',
    theme: c.get('console_theme')?.value === 'light' ? 'light' : 'dark',
  };
}

export async function consoleLang() {
  return (await consolePrefs()).lang;
}

// Nombres et montants dans la langue de la console
export const LOCALE = { fr: 'fr-FR', en: 'en-US' };
export const num = (v, lang = 'fr', opts) => new Intl.NumberFormat(LOCALE[lang], opts).format(Number(v ?? 0));
export const usd = (v, lang = 'fr', compact = false) => new Intl.NumberFormat(LOCALE[lang], {
  style: 'currency', currency: 'USD', maximumFractionDigits: compact || Math.abs(Number(v ?? 0)) >= 1000 ? 0 : 2,
  ...(compact && Math.abs(Number(v ?? 0)) >= 10000 ? { notation: 'compact' } : {}),
}).format(Number(v ?? 0));
export const dateTime = (v, lang = 'fr') => (v ? new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v)) : '—');
export const dateOnly = (v, lang = 'fr') => (v ? new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium' }).format(new Date(v)) : '—');

// Temps écoulé : « il y a 5 min » / « 5 min ago »
export function ago(v, lang = 'fr') {
  if (!v) return '—';
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto', style: 'short' });
  if (s < 60) return rtf.format(-s, 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
  return dateOnly(v, lang);
}
