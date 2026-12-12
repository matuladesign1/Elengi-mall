'use client';
// Formulaire « Ajouter un vendeur » de la console : crée le compte du vendeur (ou reprend le compte existant
// du même e-mail) et sa boutique, par la fonction serveur admin-sellers, puis donne le lien d'invitation.
import { useMemo, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { SELLER_TYPES } from '@/lib/format';

const STATUSES = [
  ['pending', 'En attente de vérification (documents à fournir)'],
  ['verified', 'Vérifiée : visible tout de suite par les acheteurs'],
  ['draft', 'Brouillon : le vendeur complète sa boutique avant envoi'],
];

export default function NewSellerForm({ prefill = null }) {
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [copied, setCopied] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(['email', 'full_name', 'phone', 'store_name', 'city', 'seller_type', 'status', 'description'].map((k) => [k, String(f.get(k) ?? '').trim()]));
    body.send_email = f.get('send_email') === 'on';
    if (prefill?.id) body.application_id = prefill.id;
    body.redirect_to = `${window.location.origin}/bienvenue`;
    setBusy(true); setErr('');
    const { data, error } = await supabase.functions.invoke('admin-sellers', { body });
    setBusy(false);
    if (error) {
      let msg = 'Le vendeur n’a pas pu être ajouté. Réessayez.';
      try { msg = (await error.context.json()).error || msg; } catch { /* réponse illisible */ }
      setErr(msg);
      return;
    }
    setDone(data);
  }

  if (done) {
    return (
      <section className="card stack">
        <p className="flash ok">Vendeur ajouté : la boutique « {done.store_name} » est créée.</p>
        {done.invite === 'email' && <p>Une invitation a été envoyée par e-mail. Le vendeur ouvre le lien reçu, choisit son mot de passe, puis gère sa boutique.</p>}
        {done.invite === 'existing' && <p>Ce vendeur avait déjà un compte Elengi Mall : il se connecte avec son mot de passe habituel et trouve sa boutique dans l’espace vendeur.</p>}
        {done.invite === 'link' && (
          <>
            <p>L’e-mail d’invitation n’a pas pu partir. Envoyez ce lien au vendeur (WhatsApp, SMS ou e-mail) : il l’ouvre pour choisir son mot de passe.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input readOnly value={done.link ?? ''} style={{ flex: 1 }} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="btn ghost" onClick={async () => { await navigator.clipboard.writeText(done.link ?? ''); setCopied(true); }}>{copied ? 'Copié' : 'Copier'}</button>
            </div>
          </>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="btn" href={`/admin/boutiques/${done.store_id}`}>Ouvrir la boutique</a>
          <button type="button" className="btn ghost" onClick={() => { setDone(null); setCopied(false); }}>Ajouter un autre vendeur</button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card stack">
      {err && <p className="flash err">{err}</p>}
      <h2>Responsable</h2>
      {prefill && <p className="flash ok">Candidature reçue depuis l’application. Vérifiez les informations, choisissez le statut de la boutique, puis validez : le demandeur est prévenu et retrouve sa boutique dans l’espace vendeur.</p>}
      <label>Nom complet<input name="full_name" required minLength={2} maxLength={120} autoComplete="off" defaultValue={prefill?.full_name ?? ''} /></label>
      <label>Adresse e-mail{prefill ? ' (compte du demandeur)' : ''}<input name="email" type="email" required autoComplete="off" defaultValue={prefill?.email ?? ''} readOnly={!!prefill?.email} /></label>
      <label>Téléphone (facultatif)<input name="phone" type="tel" placeholder="+243 …" maxLength={40} defaultValue={prefill ? `${prefill.phone_country ?? ''} ${prefill.phone ?? ''}`.trim() : ''} /></label>
      <h2>Boutique</h2>
      <label>Nom de la boutique ou de l’entreprise<input name="store_name" required minLength={2} maxLength={120} defaultValue={prefill?.company_name ?? ''} /></label>
      <label>Ville<input name="city" required minLength={2} maxLength={80} defaultValue={prefill?.city || 'Kinshasa'} /></label>
      <label>Type de vendeur
        <select name="seller_type" defaultValue={prefill?.business_type || 'retailer'}>
          {Object.entries(SELLER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Description (facultatif)<textarea name="description" rows={3} maxLength={2000} defaultValue={prefill?.products ?? ''} /></label>
      <label>Statut de la boutique
        <select name="status" defaultValue="pending">
          {STATUSES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" name="send_email" defaultChecked={!prefill} style={{ width: 'auto' }} /> Envoyer l’invitation par e-mail au vendeur</label>
      <div><button className="btn" disabled={busy}>{busy ? 'Ajout en cours…' : prefill ? 'Accepter et ouvrir la boutique' : 'Ajouter le vendeur'}</button></div>
    </form>
  );
}
