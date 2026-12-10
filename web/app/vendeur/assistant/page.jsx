// Espace vendeur · Assistant IA : état réel du service, réglages de la messagerie, sources des réponses et activité.
import { redirect } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import { Flash, Back } from '@/components/ui';
import { TIMEZONES } from '@/lib/format';
import { aiStatus } from '@/lib/ai';
import { num, ago, dateTime } from '@/lib/console-i18n';
import Icon from '@/components/console/Icon';
import { Stats } from '@/components/console/Module';
import { Sparkline } from '@/components/console/Charts';
import { saveAssistant } from '@/app/actions';

export const metadata = { title: 'Assistant IA' };
export const dynamic = 'force-dynamic';
const here = '/vendeur/assistant';
const lang = 'fr';

function Source({ ok, title, detail, href, action }) {
  return (
    <li>
      <span className={`g-ico ${ok ? 'ok' : 'warn'}`}><Icon name={ok ? 'check' : 'alert'} size={16} /></span>
      <span className="g-grow"><b>{title}</b><small>{detail}</small></span>
      <a className="g-link" href={href}>{action}</a>
    </li>
  );
}

export default async function Assistant({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');

  const [ai, { data: o }, { data: langs }, { data: replies }, certs, tiers] = await Promise.all([
    aiStatus(s.supabase),
    s.supabase.rpc('seller_overview', { p_store: b.id, p_days: 30 }),
    s.supabase.from('languages').select('code, name').order('sort'),
    s.supabase.from('messages').select('id, body, created_at, conversation_id, conversations!inner(store_id)')
      .eq('ai_generated', true).eq('conversations.store_id', b.id).order('created_at', { ascending: false }).limit(8),
    s.supabase.from('certifications').select('id', { count: 'exact', head: true }).eq('store_id', b.id).eq('status', 'verified'),
    s.supabase.from('price_tiers').select('product_id, products!inner(store_id)').eq('products.store_id', b.id).limit(1000),
  ]);
  const a = o?.ai ?? {};
  const service = ai == null ? 'unknown' : ai.assistant ? 'on' : 'off';
  const verified = b.status === 'verified';
  const answering = service === 'on' && b.ai_assistant !== false && verified;
  const published = Number(o?.products?.published) || 0;
  const tiered = new Set((tiers.data ?? []).map((r) => r.product_id)).size;
  const showcase = [b.description, b.year_established, b.employees_range, b.contact_name].filter(Boolean).length;

  return (
    <>
      <div className="g-head">
        <div>
          <h1>Assistant des acheteurs</h1>
          <p>Quand vous n’avez pas écrit dans une conversation depuis 15 minutes, l’assistant répond à l’acheteur dans sa langue, à partir de ce que votre boutique a publié. Chaque réponse porte la mention « Assistant IA » et vous pouvez reprendre la conversation à tout moment.</p>
        </div>
      </div>
      <Flash searchParams={sp} />
      {!answering && (
        <div className="g-banner" role="status">
          <Icon name="alert" size={18} />
          <span>
            <b>L’assistant ne répond pas en ce moment.</b>{' '}
            {b.ai_assistant === false ? 'Vous l’avez désactivé dans les réglages ci-dessous. ' : ''}
            {!verified ? 'Il ne répond que pour les boutiques vérifiées par Elengi Mall. ' : ''}
            {service === 'off' ? 'Le service d’IA n’est pas encore activé par l’équipe Elengi Mall. ' : ''}
            {service === 'unknown' ? 'L’état du service d’IA n’a pas pu être vérifié. ' : ''}
          </span>
        </div>
      )}

      <Stats items={[
        { label: 'Service d’IA d’Elengi Mall', value: service === 'on' ? 'Actif' : service === 'off' ? 'Pas encore activé' : 'Non vérifiable', sub: 'Activé par l’équipe de la plateforme' },
        { label: 'Votre réglage', value: b.ai_assistant === false ? 'Désactivé' : 'Activé', sub: 'Modifiable ci-dessous' },
        { label: 'Réponses sur 30 jours', value: num(a.replies ?? 0, lang), sub: `${num(a.conversations ?? 0, lang)} conversation${(a.conversations ?? 0) > 1 ? 's' : ''}` },
        { label: 'Dernière réponse', value: a.last_at ? ago(a.last_at, lang) : 'Aucune', sub: a.last_at ? dateTime(a.last_at, lang) : 'Rien n’a encore été envoyé' },
      ]} />

      <div className="g-grid">
        <section className="g-card g-c6">
          <div className="g-card-head"><div><h2>Messagerie et assistant</h2><span className="g-sub">Ces réglages valent pour toutes les conversations de la boutique</span></div></div>
          <form action={saveAssistant} className="stack">
            <input type="hidden" name="store_id" value={b.id} /><Back to={here} />
            <label className="check"><input type="checkbox" name="ai_assistant" defaultChecked={b.ai_assistant !== false} /> Laisser l’assistant IA répondre aux acheteurs quand je ne suis pas disponible</label>
            <div className="row">
              <label>Langue dans laquelle vous écrivez
                <select name="lang" defaultValue={b.lang ?? 'fr'}>{(langs ?? []).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
              </label>
              <label>Fuseau horaire de la boutique
                <select name="timezone" defaultValue={b.timezone ?? ''}>
                  <option value="">Celui du pays de la boutique</option>
                  {Object.entries(TIMEZONES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
            </div>
            <p className="muted">Les acheteurs voient votre heure locale dans la discussion. Les messages qu’ils écrivent dans une autre langue peuvent être traduits dans la vôtre.</p>
            <div><button className="btn">Enregistrer</button></div>
          </form>
        </section>
        <section className="g-card g-c6">
          <div className="g-card-head"><div><h2>Ce qu’il sait de votre boutique</h2><span className="g-sub">Il ne promet ni prix, ni stock, ni délai absents de ces sources</span></div></div>
          <ul className="g-list">
            <Source ok={published > 0} title="Fiches produit publiées" detail={`${num(published, lang)} publiée${published > 1 ? 's' : ''} sur ${num(o?.products?.total ?? 0, lang)}`} href="/vendeur/produits" action="Produits" />
            <Source ok={tiered > 0} title="Prix par quantité" detail={tiered ? `${num(tiered, lang)} produit${tiered > 1 ? 's' : ''} avec paliers de prix` : 'Aucun palier : il ne peut citer que le prix de base'} href="/vendeur/produits" action="Ajouter" />
            <Source ok={showcase >= 2} title="Vitrine de l’entreprise" detail={showcase >= 2 ? 'Présentation, effectif et contact renseignés' : 'Présentation de l’entreprise incomplète'} href="/vendeur/vitrine" action="Vitrine" />
            <Source ok={(certs.count ?? 0) > 0} title="Certifications vérifiées" detail={`${num(certs.count ?? 0, lang)} vérifiée${(certs.count ?? 0) > 1 ? 's' : ''} par l’équipe`} href="/vendeur/certifications" action="Certifications" />
            <Source ok={(a.faqs ?? 0) > 0} title="Questions fréquentes" detail={`${num(a.faqs ?? 0, lang)} question${(a.faqs ?? 0) > 1 ? 's' : ''} avec réponse`} href="/vendeur/vitrine" action="Questions" />
          </ul>
        </section>
      </div>

      <div className="g-grid">
        <section className="g-card g-c4">
          <div className="g-card-head"><div><h2>Activité</h2><span className="g-sub">Réponses envoyées par jour, 30 derniers jours</span></div></div>
          <div className="g-ai">
            <b className="g-kpi-value">{num(a.replies ?? 0, lang)}</b>
            {Array.isArray(a.series) && <Sparkline id="ai-30" data={a.series} fluid />}
            <span className="g-sub">{num(a.replies_prev ?? 0, lang)} sur les 30 jours précédents</span>
          </div>
        </section>
        <section className="g-card g-c8">
          <div className="g-card-head"><div><h2>Dernières réponses de l’assistant</h2><span className="g-sub">Ouvrez la conversation pour reprendre la main</span></div></div>
          {(replies ?? []).length ? (
            <ul className="g-list">
              {replies.map((m) => (
                <li key={m.id}>
                  <span className="g-ico"><Icon name="spark" size={16} /></span>
                  <span className="g-grow"><b><a href={`/vendeur/messages/${m.conversation_id}`}>{(m.body || '').slice(0, 140)}{(m.body || '').length > 140 ? '…' : ''}</a></b><small>{dateTime(m.created_at, lang)}</small></span>
                  <span className="g-sub">{ago(m.created_at, lang)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="g-empty-chart" style={{ textAlign: 'left' }}>Aucune réponse envoyée pour l’instant. Elles apparaîtront ici avec un lien vers la conversation.</p>}
        </section>
      </div>
    </>
  );
}
