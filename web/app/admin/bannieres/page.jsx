// Console · Bannières de l'accueil : annonces Elengi Mall montrées dans le carrousel de la grille de l'accueil, après
// les bannières payées des boutiques (Elengi Ads). Elles portent la mention « Elengi Mall », jamais celle d'une boutique.
import { staffPage } from '@/lib/supabase-server';
import { Flash } from '@/components/ui';
import HomeBannerForm from '@/components/admin/HomeBannerForm';
import { adminSaveHomeBanner, adminDeleteHomeBanner } from '@/app/live-actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Bannières de l’accueil' };
const here = '/admin/bannieres';
const when = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'short', timeStyle: 'short' }) : '—');

export default async function HomeBanners({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await staffPage(['marketing.manage']);
  const manage = s.can('marketing.manage');
  const { data, error } = await s.supabase.from('home_banners').select('*').order('sort').order('created_at');
  const rows = data ?? [];
  return (
    <>
      <div className="g-head"><div><h1>Bannières de l’accueil</h1>
        <p className="g-sub">Annonces Elengi Mall dans le carrousel de la grille de l’application. Les bannières payées des boutiques passent en premier ; viennent ensuite ces annonces, puis les repères calculés automatiquement (promotions en cours, vendeurs en direct, « Votre publicité ici »).</p></div></div>
      <Flash searchParams={sp} />
      {error ? <p className="w-warn">{/relation .* does not exist/i.test(error.message) ? 'La base n’a pas encore la migration 0036.' : error.message}</p> : null}
      {manage ? <section className="g-card"><div className="g-card-head"><h2>Nouvelle annonce</h2></div><HomeBannerForm action={adminSaveHomeBanner} back={here} /></section> : null}
      {rows.map((b) => (
        <section className="g-card" key={b.id}>
          <div className="g-card-head"><div><h2>{b.title}</h2><span className="g-sub">{b.is_active ? 'Affichée' : 'Masquée'} · du {when(b.starts_at)} au {when(b.ends_at)}</span></div>
            {manage ? <form action={adminDeleteHomeBanner}><input type="hidden" name="_back" value={here} /><input type="hidden" name="id" value={b.id} /><button className="m-btn" type="submit">Supprimer</button></form> : null}</div>
          <HomeBannerForm banner={b} action={adminSaveHomeBanner} back={here} disabled={!manage} />
        </section>
      ))}
      {!rows.length && !error ? <p className="g-note">Aucune annonce Elengi Mall pour l’instant.</p> : null}
    </>
  );
}
