import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Tabs, Empty, Back } from '@/components/ui';
import { day, SELLER_TYPES } from '@/lib/format';
import { reviewApplication } from '@/app/actions';

// Candidatures envoyées depuis l'application (« Commencez à vendre sur Elengi Mall »).
// L'équipe contacte le demandeur, puis accepte (création de la boutique) ou refuse avec un message.
export const metadata = { title: 'Candidatures vendeurs' };
const TABS = [['pending', 'Nouvelles'], ['contacted', 'Contactées'], ['approved', 'Acceptées'], ['rejected', 'Refusées'], ['all', 'Toutes']];
const LABEL = { pending: ['Nouvelle', 'wait'], contacted: ['Contactée', 'neutral'], approved: ['Acceptée', 'good'], rejected: ['Refusée', 'bad'] };

export default async function Applications({ searchParams }) {
  const s = await staffPage('sellers.read');
  const sp = await searchParams;
  const statut = sp?.statut ?? 'pending';
  let q = s.supabase.from('seller_applications').select('*').order('created_at', { ascending: false }).limit(300);
  if (statut !== 'all') q = q.eq('status', statut);
  const [{ data: rows }, { count: fresh }] = await Promise.all([
    q, s.supabase.from('seller_applications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const canAct = s.can('sellers.verify');
  const back = `/admin/candidatures?statut=${statut}`;
  return (
    <>
      <PageHead title="Candidatures vendeurs" sub={`${fresh ?? 0} nouvelle(s) candidature(s) envoyée(s) depuis l’application. Contactez le demandeur, puis acceptez pour ouvrir sa boutique.`} />
      <Flash searchParams={searchParams} />
      <Tabs base="/admin/candidatures" current={statut} items={TABS} />
      {!rows?.length ? <Empty>Aucune candidature dans cette liste.</Empty> : (
        <div className="stack">
          {rows.map((a) => {
            const phone = `${a.phone_country ?? ''}${a.phone ?? ''}`.replace(/[^0-9+]/g, '');
            const [lab, tone] = LABEL[a.status] ?? [a.status, ''];
            return (
              <section key={a.id} className="card stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{a.company_name}</h2>
                    <p className="muted" style={{ margin: '4px 0 0' }}>{SELLER_TYPES[a.business_type] ?? a.business_type ?? '—'} · {a.city ?? '—'} · envoyée le {day(a.created_at)}</p>
                  </div>
                  <span className={`pill ${tone}`}>{lab}</span>
                </div>
                <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                  <div><span className="muted">Responsable</span><br /><b>{a.full_name}</b></div>
                  <div><span className="muted">Téléphone</span><br /><a href={`tel:${phone}`}><b>{a.phone_country} {a.phone}</b></a> · <a href={`https://wa.me/${phone.replace('+', '')}`} target="_blank" rel="noreferrer">WhatsApp</a></div>
                  <div><span className="muted">E-mail du compte</span><br />{a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : '—'}</div>
                </div>
                {a.products && <p style={{ margin: 0 }}><span className="muted">Produits : </span>{a.products}</p>}
                {a.admin_note && <p style={{ margin: 0 }}><span className="muted">Note : </span>{a.admin_note}</p>}
                {a.store_id && <p style={{ margin: 0 }}><a href={`/admin/boutiques/${a.store_id}`}>Ouvrir la boutique créée →</a></p>}
                {canAct && ['pending', 'contacted'].includes(a.status) && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <a className="btn" href={`/admin/boutiques/nouveau?candidature=${a.id}`}>Accepter et créer la boutique</a>
                    {a.status === 'pending' && (
                      <form action={reviewApplication}>
                        <Back to={back} /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="contacted" />
                        <button className="btn ghost">Marquer « contactée »</button>
                      </form>
                    )}
                    <details>
                      <summary className="btn ghost" style={{ listStyle: 'none', cursor: 'pointer' }}>Refuser…</summary>
                      <form action={reviewApplication} className="stack" style={{ marginTop: 8, minWidth: 280 }}>
                        <Back to={back} /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="rejected" />
                        <label>Message au demandeur<textarea name="note" rows={3} maxLength={600} placeholder="Ex. : documents incomplets, activité non autorisée…" /></label>
                        <button className="btn danger">Refuser la candidature</button>
                      </form>
                    </details>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
