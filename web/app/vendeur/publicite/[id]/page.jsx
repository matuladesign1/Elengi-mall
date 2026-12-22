// Espace vendeur · résultats d'une publicité : pause, relance, arrêt, budget en plus, booster à nouveau (migration 0031)
import { redirect, notFound } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import Icon from '@/components/console/Icon';
import CampaignStats from '@/components/ads/CampaignStats';
import ExtendBoost from '@/components/ads/ExtendBoost';
import LiveRefresh from '@/components/LiveRefresh';
import { setAdCampaign, submitAdCampaign, discardBoost } from '@/app/actions';

export const metadata = { title: 'Publicité' };
export const dynamic = 'force-dynamic';
const home = '/vendeur/publicite';

export default async function Campaign({ params, searchParams }) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data, error }, { data: pay }] = await Promise.all([
    s.supabase.rpc('ad_campaign_stats', { p_id: id }),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
  ]);
  if (error || !data?.row || data.row.store_id !== b.id) notFound();
  const c = data.row, here = `${home}/${id}`, owner = b.owner_id === s.user.id;
  const pc = { card: !!pay?.card, mobile: !!pay?.mobile };
  const again = c.product_id ? `${home}/booster?produit=${c.product_id}` : `${home}/booster?boutique=1`;
  const actions = data.can_manage ? (
    <div className="ad-actions">
      {c.is_boost && ['active', 'paused'].includes(c.status) ? <ExtendBoost c={c} cfg={data.cfg} owner={owner} pay={pc} minTopup={Number(data.min_topup) || 1} /> : null}
      {c.status === 'active' && ['cpc', 'cpm'].includes(c.billing) ? <Act id={id} here={here} action="pause" icon="pause" label="Mettre en pause" /> : null}
      {c.status === 'paused' ? <Act id={id} here={here} action="resume" icon="play" label="Relancer" /> : null}
      {['active', 'paused', 'pending'].includes(c.status) ? <Act id={id} here={here} action="end" icon="stop" label="Arrêter" /> : null}
      {c.is_boost && ['ended', 'rejected'].includes(c.status) ? <a className="m-btn primary" href={again}><Icon name="trend" size={16} />Booster à nouveau</a> : null}
      {c.is_boost && c.status === 'draft' ? <a className="m-btn primary" href={again}><Icon name="trend" size={16} />Reprendre et payer</a> : null}
      {c.is_boost && c.status === 'draft' ? <form action={discardBoost}><input type="hidden" name="_back" value={home} /><input type="hidden" name="id" value={id} /><button className="m-btn" type="submit"><Icon name="trash" size={15} />Supprimer</button></form> : null}
      {!c.is_boost && ['draft', 'rejected'].includes(c.status) ? <a className="m-btn" href={`${home}?modifier=${id}#campagne`}>Modifier</a> : null}
      {!c.is_boost && c.status === 'draft' ? <form action={submitAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={id} /><button className="m-btn primary" type="submit">Envoyer à la validation</button></form> : null}
    </div>
  ) : null;
  const notice = (
    <>
      <Flash searchParams={sp} />
      {sp.lance === 'active' ? <p className="flash ok" role="status">C’est lancé. Votre annonce est montrée dès maintenant dans l’application.</p> : null}
      {sp.lance === 'pending' ? <p className="flash ok" role="status">Annonce envoyée. L’équipe la vérifie ; la durée payée commence quand elle est acceptée.</p> : null}
      {c.is_boost && c.status === 'draft' ? <p className="w-warn">Ce boost n’est pas encore payé. Reprenez-le pour choisir le moyen de paiement : il part dès le paiement confirmé.</p> : null}
    </>
  );
  return <>{['active', 'pending'].includes(c.status) ? <LiveRefresh every={60} /> : null}<CampaignStats data={data} back={home} actions={actions} notice={notice} /></>;
}
function Act({ id, here, action, icon, label }) {
  return <form action={setAdCampaign}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={id} /><input type="hidden" name="action" value={action} /><button className="m-btn" type="submit"><Icon name={icon} size={15} />{label}</button></form>;
}
