// Comptes de reversement des vendeurs : libellés et numéros masqués (les 4 derniers chiffres seulement à l'écran).
import { OPERATOR } from './console-labels';

export const OPERATORS = Object.entries(OPERATOR);

// +243812345678 → +243 81 234 5678 ; autres pays : tel quel
export function prettyPhone(v) {
  const m = String(v || '').match(/^\+243(\d{2})(\d{3})(\d{4})$/);
  return m ? `+243 ${m[1]} ${m[2]} ${m[3]}` : String(v || '');
}

export function accountName(a) {
  if (!a) return 'Compte retiré';
  return a.kind === 'bank' ? a.bank_name || 'Compte bancaire' : OPERATOR[a.operator] ?? 'Mobile Money';
}

// full : numéro complet, pour l'équipe finance qui fait le virement
export function accountNumber(a, full = false) {
  if (!a) return '';
  const v = a.kind === 'bank' ? a.account_number : a.phone;
  if (!v) return '';
  if (full) return a.kind === 'bank' ? String(v).replace(/(.{4})(?=.)/g, '$1 ') : prettyPhone(v);
  return `•••• ${String(v).slice(-4)}`;
}

export const accountReady = (a, now = Date.now()) => a?.status === 'active' && new Date(a.active_from).getTime() <= now;
