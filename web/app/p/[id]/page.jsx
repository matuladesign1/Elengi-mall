// Fiche produit publique : ouverte par les liens « Partager » de l'application (WhatsApp, SMS, réseaux sociaux).
import { notFound } from 'next/navigation';
import { serverClient } from '@/lib/supabase-server';
import {
  loadProduct, CARD, firstImage, img, asset, flag, price, range, unit, SELLER, pick, years, statItems, SERVICES, CUSTOM, PAY,
} from '@/lib/storefront';
import { publicUrl } from '@/lib/media';

const PROTECTION = ['secure_payment', 'refund_policy', 'support', 'data_privacy'];
const satisfaction = (a) => (a >= 4.5 ? 'Très satisfait(e)' : a >= 3.5 ? 'Satisfait(e)' : a >= 2.5 ? 'Moyen' : 'Peu satisfait(e)');
const stars = (v) => '★★★★★'.slice(0, Math.round(v)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(v));
const day = (d) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Kinshasa' }).format(new Date(d));

export async function generateMetadata({ params }) {
  const { id } = await params;
  const d = await loadProduct(id);
  if (!d) return { title: 'Produit introuvable', robots: { index: false } };
  const p = d.product;
  const description = `${range(p.price_min, p.price_max, p.currency)} · Commande minimale : ${p.moq} ${unit(p.unit, p.moq)} · ${d.store.name}`;
  const image = img(firstImage(d));
  return {
    title: p.title, description, robots: { index: true, follow: true },
    openGraph: { title: p.title, description, type: 'website', images: image ? [{ url: image }] : [] },
  };
}

function Strip({ title, items, more }) {
  if (!items?.length) return null;
  return (
    <section className="pub-block">
      <div className="pub-head"><h2>{title}</h2>{more}</div>
      <div className="pub-strip">
        {items.map((x) => (
          <a key={x.id} href={`/p/${x.id}`} className="pub-mini">
            <img src={img(firstImage(x)) ?? '/icon.png'} alt={x.title} loading="lazy" />
            <b>{range(x.price_min, x.price_max, x.currency)}</b>
            <span>{x.title}</span>
          </a>
        ))}
      </div>
    </section>
  );
}

export default async function PublicProduct({ params }) {
  const { id } = await params;
  const d = await loadProduct(id);
  if (!d) notFound();
  const db = await serverClient();
  const rel = (scope) => db.rpc('related_products', { p_product: id, p_scope: scope, p_limit: 10 }).select(CARD);
  const [{ data: similar }, { data: liked }] = await Promise.all([rel('store_similar'), rel('also_liked')]);
  const p = d.product, st = d.store, stats = statItems(st.stats);
  const images = d.media.filter((m) => m.kind !== 'video'), video = d.media.find((m) => m.kind === 'video');
  const tiers = d.tiers, certs = d.certifications, attrs = Array.isArray(p.attributes) ? p.attributes : [];
  const leads = (Array.isArray(p.lead_times) && p.lead_times.length ? p.lead_times
    : (p.lead_max_days ?? p.lead_min_days) != null ? [{ min_qty: p.moq, days: p.lead_max_days ?? p.lead_min_days }] : [])
    .map((x) => ({ min_qty: Number(x.min_qty) || 1, days: x.days == null || x.days === '' ? null : Number(x.days) })).sort((a, b) => a.min_qty - b.min_qty);
  const rank = st.stats?.top_category?.rank;
  const app = `elengimall://product/${id}`;
  const lines = String(p.description ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (
    <div className="pub">
      <header className="pub-top">
        <span className="pub-brand"><img src="/icon.png" alt="" width="34" height="34" /><span>Elengi Mall</span></span>
        <a className="btn pub-open" href={app}>Ouvrir dans l’application</a>
      </header>
      <main className="pub-main">
        <div className="pub-grid">
          <section className="pub-gallery" aria-label="Photos du produit">
            <div className="pub-slides">
              {(images.length ? images : [{ path: null }]).map((m, i) => (
                <img key={i} id={`photo-${i + 1}`} src={img(m.path) ?? '/icon.png'} alt={`${p.title}, photo ${i + 1}`} />
              ))}
              {video && <video id="video" src={publicUrl('product-media', video.path)} controls playsInline preload="metadata" />}
            </div>
            {(images.length > 1 || video) && (
              <nav className="pub-thumbs" aria-label="Choisir une photo">
                {images.map((m, i) => <a key={i} href={`#photo-${i + 1}`}><img src={img(m.path)} alt="" /></a>)}
                {video && <a href="#video" className="pub-thumb-video">Vidéo</a>}
              </nav>
            )}
          </section>

          <section className="pub-info">
            <h1>{p.title}</h1>
            <p className="pub-meta">
              {d.reviews.count > 0 && <><span className="stars">{stars(Number(d.reviews.avg))}</span> {Number(d.reviews.avg).toFixed(1)} ({d.reviews.count})</>}
              {d.reviews.count > 0 && p.sold_count > 0 && ' · '}
              {p.sold_count > 0 && `${p.sold_count} vendus`}
            </p>
            <div className="pub-tiers">
              {tiers.length ? tiers.map((t, i) => (
                <div key={t.min_qty}>
                  <b>{price(t.unit_price, p.currency)}</b>
                  <span>{i === 0 ? `Commande minimale : ${p.moq} ${unit(p.unit, p.moq)}` : tiers[i + 1] ? `${t.min_qty}-${tiers[i + 1].min_qty - 1} ${unit(p.unit, 2)}` : `≥ ${t.min_qty} ${unit(p.unit, 2)}`}</span>
                </div>
              )) : <div><span>Commande minimale : {p.moq} {unit(p.unit, p.moq)}</span></div>}
            </div>
            <div className="pub-chips">
              {d.reviews.last_90d > 0 && <a href="#avis" className="chip amber">Avis ces 90 derniers jours</a>}
              {certs[0] && <a href="#certifications" className="chip green">{certs[0].name} ›</a>}
            </div>
            <a href={`/b/${st.id}`} className="pub-supplier">
              <img src={asset(st.logo_path) ?? '/icon.png'} alt="" />
              <span>
                <span className="pub-supplier-name">{st.verified && <span className="verified">Vérifié</span>} Fournisseur : {st.name}</span>
                <span className="pub-tags">
                  {(st.customization ?? []).map((c) => <span key={c} className="tag outline">✓ {CUSTOM[c]}</span>)}
                  <span className="tag">{SELLER[st.seller_type] ?? st.seller_type}</span>
                  {rank && rank <= 10 && <span className="tag">Top #{rank} fournisseur par ventes dans {pick(st.stats.top_category.name)}</span>}
                </span>
              </span>
            </a>
            <div className="pub-cta">
              <a className="btn" href={app}>Discuter avec le fournisseur</a>
              <a className="btn ghost" href={app}>Envoyer une demande de devis</a>
            </div>
            <p className="muted">Vous avez l’application Elengi Mall ? Ces boutons ouvrent cette fiche pour discuter, demander un devis ou commander en toute sécurité.</p>
          </section>
        </div>

        <section className="pub-block">
          <h2>Protection des commandes Elengimall.com</h2>
          <p className="muted">Seules les commandes passées et payées via Elengi Mall sont protégées gratuitement.</p>
          <div className="pub-protect">
            {PROTECTION.filter((k) => d.protection?.[k]).map((k) => (
              <div key={k}><b>{pick(d.protection[k].title)}</b><span>{pick(d.protection[k].body)}</span></div>
            ))}
          </div>
          {Array.isArray(d.payment_methods) && d.payment_methods.length > 0 && (
            <p className="pub-pay">Paiements pris en charge : {d.payment_methods.map((m) => <span key={m}>{PAY[m] ?? m}</span>)}</p>
          )}
        </section>

        {attrs.length > 0 && (
          <section className="pub-block">
            <h2>Caractéristiques</h2>
            <dl className="pub-specs">{attrs.map((a, i) => <div key={i}><dt>{a.k}</dt><dd>{a.v}</dd></div>)}</dl>
          </section>
        )}

        <section className="pub-block">
          <h2>Livraison</h2>
          {leads.length > 0 && (
            <div className="pub-leads">
              <span className="muted">Temps de traitement</span>
              <div>{leads.map((x) => <div key={x.min_qty}><b>{x.days == null ? 'À négocier' : `${x.days} j`}</b><span>{x.min_qty}+ {unit(p.unit, 2)}</span></div>)}</div>
            </div>
          )}
          <p>Frais d’expédition et date de livraison à négocier avec le fournisseur dans la messagerie Elengi Mall.</p>
          {p.shipping_terms && <p className="muted">{p.shipping_terms}</p>}
        </section>

        <section className="pub-block" id="avis">
          <h2>Avis</h2>
          {d.reviews.count > 0 ? (
            <>
              <p className="pub-score"><b>{Number(d.reviews.avg).toFixed(1)}</b> <span className="stars">{stars(Number(d.reviews.avg))}</span> {satisfaction(Number(d.reviews.avg))}</p>
              <p className="good">Tous les achats sont vérifiés</p>
              {d.latest_reviews.map((r) => (
                <article key={r.id} className="pub-review">
                  <div><span className="stars">{stars(r.rating)}</span> · {r.buyer_label} {flag(r.buyer_country)} {r.repeat_buyer && <span className="chip amber">Acheteur régulier</span>} <span className="muted">{day(r.created_at)}</span></div>
                  {r.comment && <p>{r.comment}</p>}
                  {r.seller_reply && <p className="pub-reply"><b>Réponse du vendeur :</b> {r.seller_reply}</p>}
                </article>
              ))}
            </>
          ) : <p className="muted">Pas encore d’avis. Seuls les acheteurs livrés peuvent en laisser.</p>}
        </section>

        <section className="pub-block pub-company">
          <div className="pub-company-head">
            <img src={asset(st.logo_path) ?? '/icon.png'} alt="" />
            <div>
              <a href={`/b/${st.id}`}><h2>{st.name}</h2></a>
              <p><b>{SELLER[st.seller_type] ?? st.seller_type}</b></p>
              <p>{st.rating_count > 0 && `★ ${Number(st.rating).toFixed(1)}/5 · `}{years(st.joined_at)}</p>
              <p>Situé à {[st.city, st.province].filter(Boolean).join(', ')} {flag(st.country_code)}</p>
            </div>
            {st.verified && <span className="verified">Vérifié</span>}
          </div>
          {st.trademark_verified && <p>✓ Marque déposée</p>}
          <div className="pub-stats">
            <h3>Présentation de l’entreprise</h3>
            {stats.length ? <dl>{stats.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>
              : <p className="muted">Nouveau fournisseur : ces indicateurs s’afficheront après ses premières commandes.</p>}
          </div>
          <a className="btn ghost" href={`/b/${st.id}`}>Voir la boutique</a>
        </section>

        <Strip title="Produits similaires provenant de ce fournisseur" items={similar} more={<a href={`/b/${st.id}`}>Tout voir</a>} />
        <Strip title="Nos clients ont aussi aimé" items={liked} />

        {certs.length > 0 && (
          <section className="pub-block" id="certifications">
            <h2>Certifications vérifiées</h2>
            <div className="pub-certs">
              {certs.map((c) => (
                <div key={c.id}>
                  {c.image_path ? <img src={asset(c.image_path)} alt="" /> : <span className="pub-cert-icon">✓</span>}
                  <span><b>{c.name}</b>{c.issuer && <span className="muted">Délivré par {c.issuer}</span>}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {p.disclaimer && <section className="pub-block"><h2>Avertissement</h2><p>{p.disclaimer}</p></section>}

        {lines.length > 0 && (
          <section className="pub-block">
            <h2>Description du produit</h2>
            <ul className="pub-desc">{lines.map((l, i) => <li key={i} className={/^[-•*·]/.test(l) ? 'bullet' : ''}>{l.replace(/^[-•*·]\s*/, '')}</li>)}</ul>
          </section>
        )}

        {st.description && <section className="pub-block"><h2>À propos de ce fournisseur</h2><p className="pub-long">{st.description}</p></section>}
        {((st.services ?? []).length > 0 || p.customization_note) && (
          <section className="pub-block">
            <h2>Possibilités de personnalisation</h2>
            <ul className="pub-services">{(st.services ?? []).map((sv) => <li key={sv}>{SERVICES[sv] ?? sv}</li>)}</ul>
            {p.customization_note && <p>{p.customization_note}</p>}
          </section>
        )}
        {d.company_media.length > 0 && (
          <section className="pub-block">
            <h2>L’entreprise en images</h2>
            <div className="pub-strip">{d.company_media.map((m) => <img key={m.path} src={asset(m.path)} alt={m.caption ?? ''} className="pub-company-img" loading="lazy" />)}</div>
          </section>
        )}
        {d.faqs.length > 0 && (
          <section className="pub-block">
            <h2>FAQ</h2>
            {d.faqs.map((f, i) => <details key={i} className="pub-faq"><summary>Q{i + 1} : {f.q}</summary><p>{f.a}</p></details>)}
          </section>
        )}
      </main>
      <footer className="pub-foot">Elengi Mall · Les vendeurs sont vérifiés par l’équipe ; les paiements se font toujours dans Elengi Mall.</footer>
    </div>
  );
}
