// Espace vendeur · Studio d'un live : diffusion depuis ce navigateur ou un encodeur, produits, commentaires, rapport.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import LiveStudio from '@/components/live/LiveStudio';
import { boostLive } from '@/app/live-actions';
import { studioData } from '../_data';

export const metadata = { title: 'Studio Elengi Live' };
export const dynamic = 'force-dynamic';

export default async function StudioPage({ params, searchParams }) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const [{ data: v, error }, { products }, { data: boost }] = await Promise.all([
    s.supabase.rpc('live_host_view', { p_stream: id }), studioData(s, b.id), s.supabase.rpc('boost_start', { p_store: b.id, p_product: null }),
  ]);
  if (error || !v) return <p className="w-warn">{error?.message ?? 'Live introuvable.'}</p>;
  const here = `/vendeur/live/${id}`;
  const cfg = boost?.cfg ?? {};
  const open = ['draft', 'scheduled', 'live', 'paused'].includes(v.status);
  return (
    <>
      <div className="g-head"><div>
        <p className="m-crumb"><Link href="/vendeur/live">Elengi Live Studio</Link></p>
        <h1>{v.title}</h1>
        <p>{v.scheduled_at && v.status === 'scheduled' ? `Programmé le ${new Date(v.scheduled_at).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'full', timeStyle: 'short' })}. Vous pouvez lancer plus tôt.` : 'Gardez cette page ouverte pendant toute la diffusion.'}</p>
      </div>{['draft', 'scheduled'].includes(v.status) ? <Link className="m-btn" href={`${here}/modifier`}>Modifier la préparation</Link> : null}</div>
      <Flash searchParams={sp} />
      {open && (sp.boost || v.sponsored_request) && !v.sponsored ? (
        <section className="g-card">
          <div className="g-card-head"><div><h2>Sponsoriser ce live</h2><span className="g-sub">Mis en avant dans Elengi Live et le fil d’accueil, toujours marqué « Sponsorisé ». Payé avec votre crédit publicitaire ({boost?.available ?? 0} $US disponibles).</span></div></div>
          <form action={boostLive} className="lv-boost">
            <input type="hidden" name="_back" value={here} /><input type="hidden" name="stream_id" value={id} />
            <fieldset className="lv-dur"><legend>Durée</legend>
              {[[1, '24 heures'], [3, '3 jours'], [7, '7 jours'], [15, '15 jours'], [30, '30 jours']].filter(([d]) => d <= (Number(cfg.max_days) || 30)).map(([d, l]) => (
                <label key={d}><input type="radio" name="days" value={d} defaultChecked={d === 1} /> {l}</label>
              ))}
            </fieldset>
            <label className="lv-field">Budget par jour ($US, de {cfg.min_daily ?? 1} à {cfg.max_daily ?? 500})
              <input name="daily" type="number" step="0.5" min={cfg.min_daily ?? 1} max={cfg.max_daily ?? 500} defaultValue={Math.max(Number(cfg.min_daily) || 1, 2.5)} required /></label>
            <button className="btn" type="submit">Lancer le boost</button>
            <p className="g-note">Pas assez de crédit ? <Link href="/vendeur/publicite">Rechargez votre crédit publicitaire</Link>. Le reste non dépensé vous revient.</p>
          </form>
        </section>
      ) : null}
      <LiveStudio streamId={id} storeProducts={products} />
    </>
  );
}
