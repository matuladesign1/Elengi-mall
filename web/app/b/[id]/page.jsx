// Page boutique publique : ouverte par les liens « Partager » de l'application.
import { notFound } from 'next/navigation';
import { serverClient } from '@/lib/supabase-server';
import { loadStore, CARD, firstImage, img, asset, flag, range, unit, SELLER, pick, years, statItems, SERVICES, CUSTOM } from '@/lib/storefront';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const sp = await loadStore(id);
  if (!sp) return { title: 'Boutique introuvable', robots: { index: false } };
  const description = `${SELLER[sp.seller_type] ?? 'Fournisseur'} vérifié à ${sp.city} · ${sp.product_count} produits sur Elengi Mall`;
  return {
    title: sp.name, description, robots: { index: true, follow: true },
    openGraph: { title: sp.name, description, type: 'website', images: sp.logo_path ? [{ url: asset(sp.logo_path) }] : [] },
  };
}

export default async function PublicStore({ params }) {
  const { id } = await params;
  const sp = await loadStore(id);
  if (!sp) notFound();
  const db = await serverClient();
  const { data: products } = await db.rpc('browse_products', { p_store: id, p_limit: 40 }).select(CARD);
  const banners = sp.media.filter((m) => m.kind === 'banner');
  const company = sp.media.filter((m) => m.kind !== 'banner');
  const stats = statItems(sp.stats);
  const app = `elengimall://store/${id}`;
  return (
    <div className="pub">
      <header className="pub-top">
        <span className="pub-brand"><img src="/icon.png" alt="" width="34" height="34" /><span>Elengi Mall</span></span>
        <a className="btn pub-open" href={app}>Ouvrir dans l’application</a>
      </header>
      <main className="pub-main">
        {banners[0] && <img className="pub-banner" src={asset(banners[0].path)} alt={banners[0].caption ?? sp.name} />}
        <section className="pub-block pub-company">
          <div className="pub-company-head">
            <img src={asset(sp.logo_path) ?? '/icon.png'} alt="" />
            <div>
              <p>{sp.verified && <span className="verified">Vérifié</span>} <b>{SELLER[sp.seller_type] ?? sp.seller_type}</b></p>
              <h1>{sp.name}</h1>
              <p>{sp.rating_count > 0 && `${Number(sp.rating).toFixed(1)}/5 · `}{years(sp.joined_at)} · {sp.province || sp.city} {flag(sp.country_code)}</p>
            </div>
          </div>
          {sp.trademark_verified && <p>✓ Marque déposée</p>}
          {(sp.customization ?? []).length > 0 && <p className="pub-tags">{sp.customization.map((c) => <span key={c} className="tag outline">✓ {CUSTOM[c]}</span>)}</p>}
          <div className="pub-stats">
            <h3>Présentation de l’entreprise</h3>
            {stats.length ? <dl>{stats.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>
              : <p className="muted">Nouveau fournisseur : ces indicateurs s’afficheront après ses premières commandes.</p>}
          </div>
          <div className="pub-cta">
            <a className="btn" href={app}>Discuter maintenant</a>
            <a className="btn ghost" href={app}>Envoyer une demande</a>
          </div>
        </section>

        <section className="pub-block">
          <h2>Produits ({sp.product_count})</h2>
          {!products?.length ? <p className="muted">Aucun produit publié pour l’instant.</p> : (
            <div className="pub-cards">
              {products.map((x) => (
                <a key={x.id} href={`/p/${x.id}`} className="pub-card">
                  <img src={img(firstImage(x)) ?? '/icon.png'} alt={x.title} loading="lazy" />
                  {(x.certifications ?? []).length > 0 && <span className="chip green">Certifié</span>}
                  <span className="pub-card-title">{x.title}</span>
                  <b>{range(x.price_min, x.price_max, x.currency)}</b>
                  <span className="muted">Commande min. {x.moq} {unit(x.unit, x.moq)}</span>
                </a>
              ))}
            </div>
          )}
        </section>

        {sp.certifications.length > 0 && (
          <section className="pub-block">
            <h2>Certifications vérifiées</h2>
            <div className="pub-certs">
              {sp.certifications.map((c) => (
                <div key={c.id}>
                  {c.image_path ? <img src={asset(c.image_path)} alt="" /> : <span className="pub-cert-icon">✓</span>}
                  <span><b>{c.name}</b>{c.issuer && <span className="muted">Délivré par {c.issuer}</span>}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        {sp.description && <section className="pub-block"><h2>À propos de ce fournisseur</h2><p className="pub-long">{sp.description}</p></section>}
        {(sp.year_established || sp.employees_range || sp.factory_area_m2 || (sp.main_markets ?? []).length > 0) && (
          <section className="pub-block">
            <h2>Profil de l’entreprise</h2>
            <dl className="pub-specs">
              {sp.year_established && <div><dt>Année de création</dt><dd>{sp.year_established}</dd></div>}
              {sp.employees_range && <div><dt>Employés</dt><dd>{sp.employees_range}</dd></div>}
              {sp.factory_area_m2 && <div><dt>Surface de l’usine</dt><dd>{new Intl.NumberFormat('fr-FR').format(sp.factory_area_m2)} m²</dd></div>}
              {(sp.main_markets ?? []).length > 0 && <div><dt>Marchés principaux</dt><dd>{sp.main_markets.join(', ')}</dd></div>}
            </dl>
          </section>
        )}
        {(sp.services ?? []).length > 0 && (
          <section className="pub-block"><h2>Possibilités de personnalisation</h2><ul className="pub-services">{sp.services.map((sv) => <li key={sv}>{SERVICES[sv] ?? sv}</li>)}</ul></section>
        )}
        {company.length > 0 && (
          <section className="pub-block">
            <h2>L’entreprise en images</h2>
            <div className="pub-strip">{company.map((m) => <img key={m.id} src={asset(m.path)} alt={m.caption ?? ''} className="pub-company-img" loading="lazy" />)}</div>
          </section>
        )}
        {sp.faqs.length > 0 && (
          <section className="pub-block">
            <h2>FAQ</h2>
            {sp.faqs.map((f, i) => <details key={i} className="pub-faq"><summary>Q{i + 1} : {f.q}</summary><p>{f.a}</p></details>)}
          </section>
        )}
        <section className="pub-block">
          <h2>Votre contact</h2>
          <div className="pub-contact">
            <img src={asset(sp.contact_avatar_path || sp.logo_path) ?? '/icon.png'} alt="" />
            <div><b>{sp.contact_name || sp.name}</b>{sp.contact_title && <span className="muted">{sp.contact_title}</span>}</div>
          </div>
          <p className="muted">Les coordonnées restent protégées : échangez avec ce fournisseur dans l’application Elengi Mall.</p>
        </section>
      </main>
      <footer className="pub-foot">Elengi Mall · Les vendeurs sont vérifiés par l’équipe ; les paiements se font toujours dans Elengi Mall.</footer>
    </div>
  );
}
