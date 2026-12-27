// Listes paginées (défilement sans fin, actualisation) et petites aides partagées
import { useCallback, useEffect, useRef, useState } from 'react';
import { dedupe } from '../shop';

// fetchPage(offset, limit) renvoie une page ; la liste se recharge quand une des dépendances change
export function usePaged<T extends { id: string }>(fetchPage: (offset: number, limit: number) => Promise<T[] | null>, deps: any[], limit = 20, enabled = true, keep = false) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [end, setEnd] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const st = useRef({ offset: 0, loading: false, end: false, run: 0 });
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(async (reset: boolean) => {
    const s = st.current;
    if (!reset && (s.loading || s.end)) return;
    const run = reset ? ++s.run : s.run;
    const offset = reset ? 0 : s.offset;
    s.loading = true; setLoading(true);
    let got: T[] = [];
    let ok = true;
    try { got = (await fetchRef.current(offset, limit)) ?? []; } catch { ok = false; }
    if (run !== s.run) return;
    s.offset = offset + got.length;
    s.end = ok && got.length < limit;
    s.loading = false;
    setLoading(false); setEnd(s.end);
    setRows((r) => dedupe([...(reset || !r ? [] : r), ...got]));
  }, [limit]);

  useEffect(() => {
    if (!enabled) return;
    st.current.end = false;
    // keep : on garde ce qui est affiché (cache ou page d'avant) pendant le chargement, sans écran vide
    if (!keep) setRows(null);
    setEnd(false);
    load(true);
  }, [enabled, ...deps]);

  const refresh = useCallback(async () => { setRefreshing(true); await load(true); setRefreshing(false); }, [load]);
  const more = useCallback(() => { load(false); }, [load]);
  return { rows, loading, end, refreshing, refresh, more, setRows };
}

// Valeur retardée (recherche pendant la saisie)
export function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => { const h = setTimeout(() => setV(value), ms); return () => clearTimeout(h); }, [value, ms]);
  return v;
}

// Grille de produits : 2 colonnes sur téléphone, 3 sur petite tablette ou téléphone en paysage, 4 sur grande tablette
export const gridCols = (width: number) => (width >= 1000 ? 4 : width >= 680 ? 3 : 2);
// Largeur d'une carte : pad = marges gauche et droite cumulées, gap = espace entre deux cartes
export const gridW = (width: number, pad: number, gap: number) => { const c = gridCols(width); return Math.floor((width - pad - gap * (c - 1)) / c); };
// Listes longues : moins de cartes préparées hors écran, défilement plus fluide sur les téléphones modestes
export const LIST_PERF = { initialNumToRender: 8, maxToRenderPerBatch: 8, windowSize: 9 } as const;
