// Espace vendeur · Modifier un live programmé ou en préparation
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import LivePrepare from '@/components/live/LivePrepare';
import { studioData } from '../../_data';

export const metadata = { title: 'Modifier le live' };
export const dynamic = 'force-dynamic';

export default async function EditLive({ params }) {
  const { id } = await params;
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: v, error }, { products, categories }] = await Promise.all([s.supabase.rpc('live_host_view', { p_stream: id }), studioData(s, b.id)]);
  if (error || !v) return <p className="w-warn">{error?.message ?? 'Live introuvable.'}</p>;
  return (
    <>
      <div className="g-head"><div><h1>Modifier le live</h1></div></div>
      <LivePrepare store={{ id: b.id }} products={products} categories={categories} stream={v} />
    </>
  );
}
