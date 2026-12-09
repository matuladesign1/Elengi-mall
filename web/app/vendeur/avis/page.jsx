import { getSession, myStore } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { date, stars } from '@/lib/format';
import { publicUrl } from '@/lib/media';
import { replyReview } from '@/app/actions';

export const metadata = { title: 'Avis clients' };
const here = '/vendeur/avis';

export default async function Reviews({ searchParams }) {
  const s = await getSession();
  const b = await myStore(s);
  if (!b) return <><PageHead title="Avis clients" /><Empty>Créez d’abord votre boutique depuis « Ma boutique ».</Empty></>;
  const [{ data: rows }, { data: sum }] = await Promise.all([
    s.supabase.rpc('list_reviews', { p_store: b.id, p_limit: 50 }),
    s.supabase.rpc('review_summary', { p_store: b.id }),
  ]);
  return (
    <>
      <PageHead title="Avis clients" sub="Avis laissés par les acheteurs après livraison. Répondez poliment et concrètement : votre réponse est publique." />
      <Flash searchParams={searchParams} />
      {sum?.count > 0 && (
        <section className="card">
          <dl className="facts">
            <div><dt>Note moyenne</dt><dd>{Number(sum.avg).toFixed(1)} / 5</dd></div>
            <div><dt>Avis publiés</dt><dd>{sum.count}</dd></div>
            <div><dt>Ces 90 derniers jours</dt><dd>{sum.last_90d}</dd></div>
            <div><dt>Avec photos</dt><dd>{sum.with_photos}</dd></div>
          </dl>
        </section>
      )}
      {!rows?.length ? <Empty>Aucun avis pour l’instant. Les acheteurs peuvent noter vos produits et votre service une fois leur commande livrée.</Empty> : rows.map((r) => (
        <section key={r.id} className="card review">
          <div className="review-head">
            <span className="stars" aria-label={`${r.rating} sur 5`}>{stars(r.rating)}</span>
            <b>{r.buyer_label}</b>{r.repeat_buyer && <span className="pill wait">Acheteur régulier</span>}
            <span className="muted">{date(r.created_at)}</span>
          </div>
          <div className="muted">{r.product_title ?? 'Avis sur la boutique'}</div>
          {r.comment && <p>{r.comment}</p>}
          {(r.photo_paths ?? []).length > 0 && <div className="media">{r.photo_paths.map((p) => <a key={p} href={publicUrl('avatars', p)} target="_blank" rel="noopener noreferrer"><img src={publicUrl('avatars', p)} alt="Photo de l’acheteur" style={{ width: 88, height: 88 }} /></a>)}</div>}
          <form action={replyReview} className="stack" style={{ marginTop: 10 }}>
            <input type="hidden" name="id" value={r.id} /><Back to={here} />
            <label>{r.seller_reply ? `Votre réponse (publiée le ${date(r.seller_replied_at)})` : 'Votre réponse'}
              <textarea name="reply" defaultValue={r.seller_reply ?? ''} maxLength={2000} placeholder="Merci pour votre commande…" />
            </label>
            <div><button className="btn small">{r.seller_reply ? 'Modifier la réponse' : 'Publier la réponse'}</button></div>
          </form>
        </section>
      ))}
    </>
  );
}
