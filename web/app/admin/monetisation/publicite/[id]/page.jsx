// Console · détail d'une publicité : résultats, valider, suspendre, relancer ou retirer (migration 0031)
import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import { Flash, Back } from '@/components/ui';
import Icon from '@/components/console/Icon';
import CampaignStats from '@/components/ads/CampaignStats';
import { reviewAdCampaign, setAdCampaign } from '@/app/actions';

export const metadata = { title: 'Publicité' };
export const dynamic = 'force-dynamic';
const home = '/admin/monetisation/publicite';

export default async function Campaign({ params, searchParams }) {
  const { id } = await params;
  const s = await staffPage(['payments.read', 'marketing.manage']);
  const { data, error } = await s.supabase.rpc('ad_campaign_stats', { p_id: id });
  if (error || !data?.row) notFound();
  const c = data.row, here = `${home}/${id}`;
  const Hidden = ({ action }) => <><Back to={here} /><input type="hidden" name="id" value={id} />{action ? <input type="hidden" name="action" value={action} /> : null}</>;
  const actions = s.can('marketing.manage') && ['pending', 'active', 'paused'].includes(c.status) ? (
    <div className="ad-actions">
      {c.status === 'pending' ? <><form action={reviewAdCampaign}><Hidden /><input type="hidden" name="decision" value="approve" /><button className="m-btn primary" type="submit"><Icon name="check" size={15} />Accepter</button></form>
        <form action={reviewAdCampaign} className="ad-refuse"><Hidden /><input type="hidden" name="decision" value="reject" /><input name="reason" placeholder="Motif du refus (envoyé au vendeur)" required maxLength={300} aria-label="Motif du refus" /><button className="m-btn" type="submit">Refuser</button></form></> : null}
      {c.status === 'active' ? <form action={setAdCampaign}><Hidden action="pause" /><button className="m-btn" type="submit"><Icon name="pause" size={15} />Suspendre</button></form> : null}
      {c.status === 'paused' ? <form action={setAdCampaign}><Hidden action="resume" /><button className="m-btn" type="submit"><Icon name="play" size={15} />Relancer</button></form> : null}
      {c.status !== 'pending' ? <form action={setAdCampaign} className="ad-refuse"><Hidden action="end" /><input name="reason" placeholder="Motif du retrait (envoyé au vendeur)" required maxLength={300} aria-label="Motif du retrait" /><button className="m-btn danger" type="submit">Retirer</button></form> : null}
    </div>
  ) : null;
  return <CampaignStats data={data} back={home} actions={actions} notice={<Flash searchParams={searchParams} />} staff />;
}
