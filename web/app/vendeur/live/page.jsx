// Espace vendeur · Elengi Live Studio : tableau de bord, live en cours ou à venir, historique et rapports.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Stats } from '@/components/console/Module';
import { pub } from './_data';

export const metadata = { title: 'Elengi Live Studio' };
export const dynamic = 'force-dynamic';
const usd = (v) => `${(Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $US`;
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'medium', timeStyle: 'short' }) : '—');
const STATUS = { draft: 'En préparation', scheduled: 'Programmé', live: 'En direct', paused: 'En pause', ended: 'Terminé', cancelled: 'Annulé', banned: 'Arrêté par Elengi Mall' };

export default async function LiveStudioHome() {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data: d, error } = await s.supabase.rpc('live_studio', { p_store: b.id });
  const t = d?.totals ?? {};
  const cur = d?.current;
  return (
    <>
      <div className="g-head"><div>
        <h1>Elengi Live Studio</h1>
        <p>Présentez vos produits en direct et vendez pendant la diffusion. Vous pouvez diffuser depuis l’application, depuis le navigateur de n’importe quel téléphone, tablette ou ordinateur, ou depuis un logiciel comme OBS relié à un appareil photo professionnel.</p>
      </div>
      <div className="m-actions"><Link className="btn" href="/vendeur/live/nouveau">Préparer un live</Link> <Link className="m-btn" href="/vendeur/live/revenus">Mes revenus Elengi Live</Link></div></div>
      {error ? <p className="w-warn">{error.message}</p> : null}
      {d?.ban ? <p className="w-warn">Elengi Live est suspendu pour votre boutique{d.ban.until ? ` jusqu’au ${when(d.ban.until)}` : ''} : {d.ban.reason}</p> : null}
      {d && !d.enabled ? <p className="w-warn">Elengi Live est momentanément fermé par Elengi Mall.</p> : null}
      {b.status !== 'verified' ? <p className="w-warn">Votre boutique doit être vérifiée par Elengi Mall avant de pouvoir faire un live.</p> : null}
      <Stats items={[
        { label: 'Lives réalisés', value: String(t.lives ?? 0) }, { label: 'Spectateurs cumulés', value: String(t.viewers ?? 0) },
        { label: 'Abonnés obtenus', value: String(t.followers ?? 0) }, { label: 'Likes', value: String(t.likes ?? 0) },
        { label: 'Commentaires', value: String(t.comments ?? 0) }, { label: 'Cadeaux reçus', value: `${t.gifts ?? 0}`, sub: `${t.gifts_coins ?? 0} pièces E` },
        { label: 'Revenus des cadeaux', value: usd(t.revenue_usd), sub: 'Après commission Elengi Mall' }, { label: 'Commandes pendant les lives', value: String(t.orders ?? 0) },
        { label: 'Taux de conversion', value: t.conversion_pct != null ? `${String(t.conversion_pct).replace('.', ',')} %` : '—', sub: 'Commandes / spectateurs uniques' },
      ]} />
      {cur ? (
        <section className="g-card lv-current">
          <div className="g-card-head"><div><h2>{cur.status === 'live' || cur.status === 'paused' ? 'Live en cours' : cur.status === 'scheduled' ? 'Live programmé' : 'Live en préparation'}</h2>
            <span className="g-sub">{STATUS[cur.status]}{cur.scheduled_at ? ` · ${when(cur.scheduled_at)}` : ''} · {cur.product_count} produit(s)</span></div></div>
          <div className="lv-row">
            {cur.cover_path ? <img src={pub('live-media', cur.cover_path)} alt="" /> : null}
            <div><b>{cur.title}</b>
              <p className="m-actions"><Link className="btn" href={`/vendeur/live/${cur.id}`}>Ouvrir le studio</Link> {['draft', 'scheduled'].includes(cur.status) ? <Link className="m-btn" href={`/vendeur/live/${cur.id}/modifier`}>Modifier</Link> : null}</p></div>
          </div>
        </section>
      ) : null}
      {(d?.upcoming ?? []).filter((u) => u.id !== cur?.id).length ? (
        <section className="g-card"><div className="g-card-head"><div><h2>Lives programmés</h2></div></div>
          <ul className="g-list">{d.upcoming.filter((u) => u.id !== cur?.id).map((u) => <li key={u.id}><Link href={`/vendeur/live/${u.id}`}>{u.title}</Link> · {when(u.scheduled_at)}</li>)}</ul>
        </section>
      ) : null}
      <section className="g-card">
        <div className="g-card-head"><div><h2>Historique des diffusions</h2><span className="g-sub">Chaque live garde son rapport</span></div></div>
        {(d?.history ?? []).length ? (
          <div className="m-tablewrap"><table className="m-table">
            <thead><tr><th>Live</th><th>Date</th><th>Statut</th><th className="g-num">Spectateurs</th><th className="g-num">Likes</th><th className="g-num">Cadeaux (net)</th><th className="g-num">Commandes</th><th /></tr></thead>
            <tbody>{d.history.map((h) => (
              <tr key={h.id}><td>{h.title}</td><td>{when(h.started_at ?? h.ended_at)}</td><td>{STATUS[h.status]}</td><td className="g-num">{h.unique_viewers}</td>
                <td className="g-num">{h.likes}</td><td className="g-num">{usd(h.gifts_net_usd)}</td><td className="g-num">{h.orders}</td><td><Link href={`/vendeur/live/${h.id}`}>Rapport</Link></td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="g-note">Aucun live terminé pour l’instant.</p>}
      </section>
    </>
  );
}
