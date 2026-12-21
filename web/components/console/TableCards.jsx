'use client';
// Tableaux écrits dans les pages : sur téléphone, chaque ligne devient une fiche où chaque valeur porte le nom de sa
// colonne (style dans console.css). Un tableau de chiffres garde ses colonnes, la première restant visible.
// Les étiquettes sont posées avant l'affichage, y compris quand le contenu arrive après la coque.
import { useEffect } from 'react';

function label(root) {
  for (const table of root.querySelectorAll('table:not([role]):not(.m-matrix):not(.g-figures table)')) {
    const head = [...table.querySelectorAll('thead th')];
    if (head.length < 3) continue; // deux colonnes tiennent sur un téléphone
    const kind = head.slice(1).every((h) => h.classList.contains('num')) ? 'chiffres' : 'fiches';
    if (table.dataset.mobile !== kind) table.dataset.mobile = kind;
    if (kind !== 'fiches') continue;
    const names = head.map((h) => h.textContent.trim());
    for (const row of table.querySelectorAll('tbody tr')) {
      [...row.children].forEach((cell, i) => { if (names[i] && cell.dataset.label !== names[i] && cell.colSpan === 1) cell.dataset.label = names[i]; });
    }
  }
}

export default function TableCards() {
  useEffect(() => {
    const root = document.querySelector('.c-main');
    if (!root) return undefined;
    label(root);
    const watch = new MutationObserver(() => label(root));
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return null;
}
