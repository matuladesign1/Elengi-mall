import { staffPage } from '@/lib/supabase-server';
import { PageHead, Flash, Back, Empty } from '@/components/ui';
import { date, tr, pct, PAYMENT_METHODS, PROTECTION_ITEMS, LANGS, AI_ACTIONS } from '@/lib/format';
import { aiStatus } from '@/lib/ai';
import { addRate, saveSetting, toggleCountry, savePaymentMethods, saveProtection, saveSupportEmail, saveBankDetails } from '@/app/actions';

const BANK = [
  ['beneficiary', 'Bénéficiaire (titulaire du compte)', 'Nom exact du titulaire'], ['bank', 'Banque', 'Ex. : Rawbank, Equity BCDC'],
  ['account', 'Numéro de compte', ''], ['iban', 'IBAN', 'Si la banque en fournit un'], ['swift', 'Code SWIFT / BIC', 'Pour les virements internationaux'],
  ['branch', 'Agence', 'Ville ou agence'], ['currency', 'Devise du compte', 'Ex. : USD'],
];
const SERVICES_AI = [['translate', 'Traduction des messages'], ['transcribe', 'Transcription des vocaux'], ['vision', 'Recherche et questions par photo'], ['sourcing', 'Mode IA'], ['assistant', 'Assistant des boutiques']];

export const metadata = { title: 'Paramètres' };
const here = '/admin/parametres';

export default async function Settings({ searchParams }) {
  const s = await staffPage('settings.manage');
  const day1 = new Date(Date.now() - 86_400_000).toISOString(), day30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const actions = Object.keys(AI_ACTIONS);
  const [{ data: rates }, { data: settings }, { data: currencies }, { data: countries }, ai, prov, ...usage] = await Promise.all([
    s.supabase.from('latest_exchange_rates').select('*').order('base'),
    s.supabase.from('platform_settings').select('*'),
    s.supabase.from('currencies').select('code, name').eq('enabled', true).order('code'),
    s.supabase.from('countries').select('code, name, currency, enabled').order('code'),
    aiStatus(s.supabase),
    s.supabase.functions.invoke('payments', { body: { action: 'config' } }).catch(() => ({ data: null })),
    ...actions.flatMap((a) => [day1, day30].map((since) => s.supabase.from('ai_usage').select('id', { count: 'exact', head: true }).eq('action', a).gte('created_at', since))),
  ]);
  const setting = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  const bank = setting.bank_transfer_details && typeof setting.bank_transfer_details === 'object' ? setting.bank_transfer_details : {};
  const used = Object.fromEntries(actions.map((a, i) => [a, [usage[i * 2]?.count ?? 0, usage[i * 2 + 1]?.count ?? 0]]));
  return (
    <>
      <PageHead title="Paramètres" sub="Devises, commission et pays ouverts. Chaque modification est inscrite au journal d’audit." />
      <Flash searchParams={searchParams} />
      <div className="grid2">
        <section className="card">
          <h2>Commission et TVA</h2>
          <form action={saveSetting} className="row" style={{ marginBottom: 12 }}>
            <input type="hidden" name="key" value="commission_rate" /><Back to={here} />
            <label>Commission Elengi Mall (%)<input name="percent" inputMode="decimal" defaultValue={Number(setting.commission_rate ?? 0) * 100} /></label>
            <button className="btn">Enregistrer</button>
          </form>
          <p className="muted">Actuellement {pct(setting.commission_rate)}. Elle s’applique aux nouvelles commandes, déduite du montant reversé au vendeur.</p>
          <form action={saveSetting} className="row">
            <input type="hidden" name="key" value="vat_rate_cd" /><Back to={here} />
            <label>TVA RD Congo (%)<input name="percent" inputMode="decimal" defaultValue={Number(setting.vat_rate_cd ?? 0.16) * 100} /></label>
            <button className="btn ghost">Enregistrer</button>
          </form>
        </section>
        <section className="card">
          <h2>Taux de change</h2>
          <p className="muted">L’application convertit les prix avec le dernier taux saisi ici. Indiquez la source (banque, BCC…).</p>
          <form action={addRate} className="row" style={{ marginBottom: 14 }}>
            <Back to={here} />
            <label>1 unité de<select name="base" defaultValue="USD">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
            <label>vaut (en)<select name="quote" defaultValue="CDF">{(currencies ?? []).map((c) => <option key={c.code}>{c.code}</option>)}</select></label>
            <label>Taux<input name="rate" inputMode="decimal" required /></label>
            <label>Source<input name="source" placeholder="Ex. : BCC, taux du jour" /></label>
            <button className="btn">Ajouter</button>
          </form>
          {!rates?.length ? <Empty>Aucun taux saisi : l’application affiche les prix dans la devise du vendeur.</Empty> : (
            <table><thead><tr><th>Paire</th><th className="num">Taux</th><th>Source</th><th>Saisi le</th></tr></thead>
              <tbody>{rates.map((r) => <tr key={r.base + r.quote}><td>{r.base} → {r.quote}</td><td className="num">{Number(r.rate).toLocaleString('fr-FR')}</td><td className="muted">{r.source}</td><td className="muted">{date(r.fetched_at)}</td></tr>)}</tbody></table>
          )}
        </section>
      </div>
      <div className="grid2">
        <section className="card">
          <h2>Moyens de paiement affichés</h2>
          <p className="note">Cochez un moyen de paiement seulement quand il fonctionne réellement dans Elengi Mall (contrat signé et paiement confirmé automatiquement). La fiche produit l’annonce aux acheteurs.</p>
          <ProviderStatus p={prov?.data && !prov.data.error ? prov.data : null} />
          <form action={savePaymentMethods} className="stack">
            <Back to={here} />
            <fieldset className="checks">
              {Object.entries(PAYMENT_METHODS).map(([k, l]) => (
                <label key={k} className="check"><input type="checkbox" name="methods" value={k} defaultChecked={(Array.isArray(setting.accepted_payment_methods) ? setting.accepted_payment_methods : []).includes(k)} /> {l}</label>
              ))}
            </fieldset>
            <div><button className="btn">Enregistrer</button></div>
          </form>
        </section>
        <section className="card">
          <h2>Service client</h2>
          <p className="muted">Adresse affichée dans « Protection des commandes » de la fiche produit. Laissez vide pour ne rien afficher.</p>
          <form action={saveSupportEmail} className="row">
            <Back to={here} />
            <label>E-mail du service client<input name="email" type="email" defaultValue={typeof setting.support_email === 'string' ? setting.support_email : ''} placeholder="support@…" /></label>
            <button className="btn ghost">Enregistrer</button>
          </form>
        </section>
      </div>
      <div className="grid2">
        <section className="card">
          <h2>Virement bancaire</h2>
          <p className="note">Ces coordonnées s’affichent aux acheteurs à l’étape du paiement, avec le numéro de commande à indiquer comme motif. Vérifiez chaque caractère avec la banque : une erreur enverrait l’argent des clients ailleurs. Tant qu’elles sont vides, l’application indique qu’elles seront affichées dès leur publication et que l’équipe peut les communiquer par l’assistance.</p>
          <form action={saveBankDetails} className="stack">
            <Back to={here} />
            {BANK.map(([k, label, ph]) => (
              <label key={k}>{label}<input name={k} defaultValue={bank[k] ?? ''} placeholder={ph} maxLength={k === 'iban' ? 40 : 120} autoComplete="off" /></label>
            ))}
            <div><button className="btn">Enregistrer les coordonnées</button></div>
          </form>
          <p className="muted" style={{ marginTop: 8 }}>Chaque virement reçu est ensuite confirmé à la main dans « Paiements » : l’application ne marque jamais une commande payée toute seule.</p>
        </section>
        <section className="card">
          <h2>Intelligence artificielle</h2>
          {ai === null ? <p className="note">Impossible de joindre le service d’IA pour le moment.</p> : (
            <ul className="plain">
              {SERVICES_AI.map(([k, l]) => <li key={k}><span className={`pill ${ai[k] ? 'good' : 'neutral'}`}>{ai[k] ? 'Actif' : 'Inactif'}</span> {l}</li>)}
            </ul>
          )}
          <p className="muted">Pour activer : dans Supabase, Edge Functions → Secrets, ajoutez <code>ANTHROPIC_API_KEY</code> (traduction, photo, Mode IA, assistant). La transcription des vocaux demande en plus <code>TRANSCRIBE_API_KEY</code> (service compatible Whisper). Chaque compte a une limite d’utilisation par 24 heures.</p>
          <div className="table-wrap"><table>
            <thead><tr><th>Fonction</th><th className="num">24 h</th><th className="num">30 jours</th></tr></thead>
            <tbody>{actions.map((a) => <tr key={a}><td>{AI_ACTIONS[a]}</td><td className="num">{used[a][0]}</td><td className="num">{used[a][1]}</td></tr>)}</tbody>
          </table></div>
        </section>
      </div>
      <section className="card">
        <h2>Protection des commandes Elengimall.com</h2>
        <p className="muted">Textes des quatre garanties affichées sur chaque fiche produit. Ils engagent la plateforme : décrivez ce que l’équipe fait réellement. Si une langue est vide, l’application affiche le français.</p>
        <form action={saveProtection} className="stack">
          <Back to={here} />
          {Object.entries(PROTECTION_ITEMS).map(([k, label]) => (
            <details key={k} className="lang-block" open={k === 'secure_payment'}>
              <summary>{label}</summary>
              {Object.entries(LANGS).map(([l, ln]) => (
                <div key={l} className="row">
                  <label style={{ flex: '0 1 260px' }}>Titre ({ln})<input name={`${k}.title.${l}`} defaultValue={setting.order_protection?.[k]?.title?.[l] ?? ''} required={l === 'fr'} /></label>
                  <label style={{ flex: '1 1 380px' }}>Texte ({ln})<textarea name={`${k}.body.${l}`} defaultValue={setting.order_protection?.[k]?.body?.[l] ?? ''} rows={2} required={l === 'fr'} /></label>
                </div>
              ))}
            </details>
          ))}
          <div><button className="btn">Enregistrer les textes</button></div>
        </form>
      </section>
      <section className="card">
        <h2>Pays ouverts</h2>
        <p className="muted">Lancement en RD Congo ; ouvrez les autres pays quand la logistique et les paiements y sont prêts.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Pays</th><th>Devise</th><th>Statut</th><th></th></tr></thead>
          <tbody>{(countries ?? []).map((c) => (
            <tr key={c.code}><td>{tr(c.name)}</td><td>{c.currency}</td><td>{c.enabled ? 'Ouvert' : 'Fermé'}</td>
              <td><form action={toggleCountry} className="inline"><input type="hidden" name="code" value={c.code} /><input type="hidden" name="enabled" value={String(!c.enabled)} /><Back to={here} />
                <button className="btn small ghost">{c.enabled ? 'Fermer' : 'Ouvrir'}</button></form></td></tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}

// État réel des prestataires de paiement en ligne (clés présentes dans les secrets de la fonction « payments »)
function ProviderStatus({ p }) {
  if (!p) return <p className="muted">État des paiements en ligne indisponible : la fonction « payments » n’est pas encore déployée ou ne répond pas.</p>;
  const line = (ok, name, okText, koText) => (
    <li key={name}><span className={`pill ${ok ? 'good' : 'wait'}`}>{ok ? 'Prêt' : 'À configurer'}</span> <b>{name}</b> — {ok ? okText : koText}</li>
  );
  return (
    <ul className="plain" style={{ margin: '0 0 12px', paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
      {line(p.stripe_ready, 'Cartes bancaires (Stripe)', 'cochez « Carte bancaire » pour proposer le paiement par carte et l’enregistrement des cartes.', 'ajoutez STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET dans les secrets Supabase avant de cocher « Carte bancaire ».')}
      {line(p.cinetpay_ready, 'Mobile money (CinetPay)', 'cochez « Mobile money » (ou un opérateur) pour proposer M-Pesa, Airtel Money et Orange Money.', 'ajoutez CINETPAY_API_KEY et CINETPAY_SITE_ID dans les secrets Supabase avant de cocher le mobile money.')}
    </ul>
  );
}
