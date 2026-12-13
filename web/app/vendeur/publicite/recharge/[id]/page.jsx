// Espace vendeur · facture de recharge Elengi Ads
import { redirect, notFound } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import TopupInvoice from '@/components/ads/TopupInvoice';

export const metadata = { title: 'Recharge Elengi Ads' };
export const dynamic = 'force-dynamic';

export default async function Topup({ params }) {
  const { id } = await params;
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data, error } = await s.supabase.rpc('ad_topup_invoice', { p_topup: id });
  if (error || !data || data.store_id !== b.id) notFound();
  return <TopupInvoice t={data} back="/vendeur/publicite" />;
}
