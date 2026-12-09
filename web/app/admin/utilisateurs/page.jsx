import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Status, Back, Empty } from '@/components/ui';
import { date, tr } from '@/lib/format';
import { grantRole, revokeRole, setUserStatus } from '@/app/actions';

export const metadata = { title: 'Utilisateurs et rôles' };

export default async function Users({ searchParams }) {
  const s = await staffPage('users.read');
  const sp = await searchParams;
  const search = sp?.q ?? '';
  const here = `/admin/utilisateurs${search ? `?q=${encodeURIComponent(search)}` : ''}`;
  const [{ data: users, error }, { data: roles }] = await Promise.all([
    s.supabase.rpc('admin_list_users', { p_search: search || null, p_limit: 100, p_offset: 0 }),
    s.supabase.from('roles').select('key, name, is_staff').order('sort'),
  ]);
  const label = Object.fromEntries((roles ?? []).map((r) => [r.key, tr(r.name)]));
  const canRoles = s.can('roles.manage'), canStatus = s.can('users.manage');
  return (
    <>
      <PageHead title="Utilisateurs et rôles" sub="Attribuez les rôles d’équipe (modération, finance, assistance…) ; seul un super administrateur peut nommer un autre super administrateur." />
      <Flash searchParams={searchParams} />
      <form className="row" style={{ marginBottom: 16 }}>
        <label style={{ flex: '1 1 320px' }}>Rechercher<input name="q" defaultValue={search} placeholder="Nom ou adresse e-mail" /></label>
        <button className="btn ghost">Rechercher</button>
      </form>
      {error && <p className="flash err">{error.message}</p>}
      {!users?.length ? <Empty>Aucun utilisateur trouvé.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Compte</th><th>Rôles</th><th>Statut</th><th>Inscrit le</th><th>Dernière connexion</th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}>
              <td><b>{u.full_name || '—'}</b><div className="muted">{u.email}</div></td>
              <td>
                <div className="inline" style={{ marginBottom: 6 }}>
                  {u.roles.map((r) => canRoles && r !== 'buyer' ? (
                    <form key={r} action={revokeRole} className="inline"><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="role" value={r} /><Back to={here} />
                      <button className="pill neutral" style={{ border: 0, cursor: 'pointer' }} title="Retirer ce rôle">{label[r] ?? r} ✕</button></form>
                  ) : <span key={r} className="pill neutral">{label[r] ?? r}</span>)}
                </div>
                {canRoles && (
                  <form action={grantRole} className="inline"><input type="hidden" name="user_id" value={u.id} /><Back to={here} />
                    <select name="role" defaultValue="moderator">{(roles ?? []).filter((r) => !u.roles.includes(r.key) && r.key !== 'buyer').map((r) => <option key={r.key} value={r.key}>{tr(r.name)}</option>)}</select>
                    <button className="btn small ghost">Attribuer</button></form>
                )}
              </td>
              <td>
                <Status value={u.status} />
                {canStatus && u.id !== s.user.id && u.status !== 'deleted' && (
                  <form action={setUserStatus} className="inline" style={{ marginTop: 6 }}><input type="hidden" name="user_id" value={u.id} /><Back to={here} />
                    {u.status === 'active'
                      ? <button className="btn small danger" name="status" value="suspended">Suspendre</button>
                      : <button className="btn small ghost" name="status" value="active">Réactiver</button>}</form>
                )}
              </td>
              <td className="muted">{date(u.created_at)}</td>
              <td className="muted">{date(u.last_sign_in_at)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}
