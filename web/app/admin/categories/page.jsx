import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Back } from '@/components/ui';
import { saveCategory } from '@/app/actions';

export const metadata = { title: 'Catégories' };

function Fields({ c = {}, parents }) {
  return (
    <>
      <div className="row">
        <label>Français<input name="fr" defaultValue={c.name?.fr} required /></label>
        <label>English<input name="en" defaultValue={c.name?.en} /></label>
        <label>Lingála<input name="ln" defaultValue={c.name?.ln} /></label>
        <label>Kiswahili<input name="sw" defaultValue={c.name?.sw} /></label>
      </div>
      <div className="row">
        <label>Identifiant d’URL<input name="slug" defaultValue={c.slug} placeholder="genere-depuis-le-nom" /></label>
        <label>Catégorie parente
          <select name="parent_id" defaultValue={c.parent_id ?? ''}>
            <option value="">Aucune (catégorie principale)</option>
            {parents.filter((p) => p.id !== c.id).map((p) => <option key={p.id} value={p.id}>{p.name?.fr}</option>)}
          </select>
        </label>
        <label>Ordre<input name="sort" type="number" defaultValue={c.sort ?? 0} /></label>
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="is_active" defaultChecked={c.is_active ?? true} style={{ width: 'auto' }} /> Visible</label>
      </div>
    </>
  );
}

export default async function Categories({ searchParams }) {
  const s = await staffPage('catalog.manage');
  const { data: cats } = await s.supabase.from('categories').select('*').order('sort');
  const parents = (cats ?? []).filter((c) => !c.parent_id);
  return (
    <>
      <PageHead title="Catégories" sub="Les noms s’affichent dans la langue de chaque utilisateur de l’application." />
      <Flash searchParams={searchParams} />
      <section className="card">
        <h2>Nouvelle catégorie</h2>
        <form action={saveCategory} className="stack"><Back to="/admin/categories" /><Fields parents={parents} /><div><button className="btn">Créer la catégorie</button></div></form>
      </section>
      {(cats ?? []).map((c) => (
        <details key={c.id} className="card">
          <summary><b>{c.name?.fr}</b> <span className="muted">· {c.name?.en} · {c.name?.ln} · {c.name?.sw}{c.parent_id ? ' · sous-catégorie' : ''}{c.is_active ? '' : ' · masquée'}</span></summary>
          <form action={saveCategory} className="stack" style={{ marginTop: 14 }}>
            <input type="hidden" name="id" value={c.id} /><Back to="/admin/categories" />
            <Fields c={c} parents={parents} />
            <div><button className="btn">Enregistrer</button></div>
          </form>
        </details>
      ))}
    </>
  );
}
