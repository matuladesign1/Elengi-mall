'use client';
// Rafraîchit la page serveur quand une ligne surveillée change (ex. : nouvelle conversation, nouveau message reçu),
// ou toutes les « every » secondes quand la page est affichée (résultats d'une publicité)
import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

export default function LiveRefresh({ table, filter, every }) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), []);
  useEffect(() => {
    if (every) { const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, every * 1000); return () => clearInterval(t); }
    let timer;
    const ch = supabase.channel(`live-${table}-${filter ?? 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 400);
      })
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(ch); };
  }, [table, filter, every]);
  return null;
}
