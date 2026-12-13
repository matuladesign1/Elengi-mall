// Console · facture de recharge Elengi Ads
import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import TopupInvoice from '@/components/ads/TopupInvoice';

export const metadata = { title: 'Recharge Elengi Ads' };
export const dynamic = 'force-dynamic';

export default async function Topup({ params }) {
  const { id } = await params;
  const s = await staffPage('payments.read');
  const { data, error } = await s.supabase.rpc('ad_topup_invoice', { p_topup: id });
  if (error || !data) notFound();
  return <TopupInvoice t={data} back="/admin/monetisation/publicite" />;
}
