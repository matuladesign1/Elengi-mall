import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Empty } from '@/components/ui';
import { date } from '@/lib/format';

export const metadata = { title: 'Journal d’audit' };

export default async function Audit({ searchParams }) {
  const s = await staffPage('audit.read');
  const { data: rows } = await s.supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(200);
  return (
    <>
      <PageHead title="Journal d’audit" sub="Chaque décision sensible est enregistrée ici et ne peut être ni modifiée ni supprimée depuis l’application." />
      <Flash searchParams={searchParams} />
      {!rows?.length ? <Empty>Le journal est vide.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Élément</th><th>Détail</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(r.created_at)}</td>
              <td className="muted">{r.actor_id ? r.actor_id.slice(0, 8) : 'système'}</td>
              <td><b>{r.action}</b></td>
              <td>{r.entity}<div className="muted">{r.entity_id?.slice(0, 18)}</div></td>
              <td><details><summary>Voir</summary><pre className="json">{JSON.stringify(r.data, null, 2)}</pre></details></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
