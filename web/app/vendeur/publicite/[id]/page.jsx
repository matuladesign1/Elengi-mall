// Espace vendeur · détail d'une campagne Elengi Ads
import { redirect, notFound } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import CampaignStats from '@/components/ads/CampaignStats';

export const metadata = { title: 'Campagne Elengi Ads' };
export const dynamic = 'force-dynamic';

export default async function Campaign({ params }) {
  const { id } = await params;
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data, error } = await s.supabase.rpc('ad_campaign_stats', { p_id: id });
  if (error || !data || data.campaign?.store_id !== b.id) notFound();
  return <CampaignStats data={data} back="/vendeur/publicite" />;
}
