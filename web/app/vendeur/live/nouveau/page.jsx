// Espace vendeur · Préparer un live
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import LivePrepare from '@/components/live/LivePrepare';
import { studioData } from '../_data';

export const metadata = { title: 'Préparer un live' };
export const dynamic = 'force-dynamic';

export default async function NewLive() {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { products, categories } = await studioData(s, b.id);
  return (
    <>
      <div className="g-head"><div><h1>Préparer un live</h1>
        <p>Choisissez ce que vous présentez. Vous pourrez encore ajouter, retirer, épingler ou réordonner les produits pendant le direct.</p></div></div>
      <LivePrepare store={{ id: b.id }} products={products} categories={categories} />
    </>
  );
}
