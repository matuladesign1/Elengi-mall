import { staffPage } from '@/lib/supabase-server';
import { PageHead, Empty } from '@/components/ui';
import { date, stars } from '@/lib/format';

export const metadata = { title: 'Avis sur l’application' };
const PLATFORMS = { android: 'Android', ios: 'iPhone', web: 'Web' };

export default async function AppFeedback() {
  const s = await staffPage('support.manage');
  const [{ data: rows }, { count: total }] = await Promise.all([
    s.supabase.from('app_feedback').select('id, user_id, rating, comment, app_version, platform, created_at').order('created_at', { ascending: false }).limit(300),
    s.supabase.from('app_feedback').select('id', { count: 'exact', head: true }),
  ]);
  const list = rows ?? [];
  const ids = [...new Set(list.map((r) => r.user_id).filter(Boolean))];
  const { data: people } = ids.length ? await s.supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  const avg = list.length ? list.reduce((a, r) => a + r.rating, 0) / list.length : 0;
  const dist = [5, 4, 3, 2, 1].map((k) => [k, list.filter((r) => r.rating === k).length]);
  return (
    <>
      <PageHead title="Avis sur l’application" sub="Notes et commentaires envoyés depuis Réglages → Donner mon avis. Ils ne sont visibles que par l’équipe." />
      {!list.length ? <Empty>Aucun avis pour l’instant.</Empty> : (
        <>
          <section className="card">
            <dl className="facts">
              <div><dt>Note moyenne{total > list.length ? ` (${list.length} derniers avis)` : ''}</dt><dd>{avg.toFixed(1)} / 5</dd></div>
              <div><dt>Avis reçus</dt><dd>{total ?? list.length}</dd></div>
              {dist.map(([k, c]) => <div key={k}><dt>{stars(k)}</dt><dd>{c}</dd></div>)}
            </dl>
          </section>
          <div className="table-wrap"><table>
            <thead><tr><th>Note</th><th>Commentaire</th><th>Version</th><th>Personne</th><th>Reçu le</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap', color: 'var(--deep)' }}>{stars(r.rating)}</td>
                <td style={{ maxWidth: 520, whiteSpace: 'pre-wrap' }}>{r.comment || <span className="muted">Sans commentaire</span>}</td>
                <td className="muted">{PLATFORMS[r.platform] ?? r.platform ?? '—'} {r.app_version ?? ''}</td>
                <td className="muted">{r.user_id ? who[r.user_id] || 'Utilisateur' : 'Compte supprimé'}</td>
                <td className="muted">{date(r.created_at)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
