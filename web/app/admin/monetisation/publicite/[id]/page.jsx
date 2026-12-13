// Console · détail d'une campagne Elengi Ads
import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import CampaignStats from '@/components/ads/CampaignStats';

export const metadata = { title: 'Campagne Elengi Ads' };
export const dynamic = 'force-dynamic';

export default async function Campaign({ params }) {
  const { id } = await params;
  const s = await staffPage(['payments.read', 'marketing.manage']);
  const { data, error } = await s.supabase.rpc('ad_campaign_stats', { p_id: id });
  if (error || !data) notFound();
  return <CampaignStats data={data} back="/admin/monetisation/publicite" />;
}
