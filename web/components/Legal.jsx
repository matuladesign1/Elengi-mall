// Mise en page des pages publiques d'information (confidentialité, conditions, suppression du compte).
import { serverClient } from '@/lib/supabase-server';

export const UPDATED = '10 décembre 2026';

// Adresse du service client saisie dans la console (Paramètres) ; null tant qu'elle n'est pas renseignée
export async function supportEmail() {
  try {
    const db = await serverClient();
    const { data } = await db.rpc('public_settings');
    const v = data?.support_email;
    return typeof v === 'string' && v.includes('@') ? v : null;
  } catch {
    return null;
  }
}

export function Contact({ email }) {
  return email
    ? <>écrivez à <a href={`mailto:${email}`}>{email}</a> ou utilisez l’assistance de l’application (Mon Elengi → Assistance)</>
    : <>utilisez l’assistance de l’application (Mon Elengi → Assistance)</>;
}

export default function Legal({ title, intro, children }) {
  return (
    <div className="pub">
      <header className="pub-top">
        <span className="pub-brand"><img src="/icon.png" alt="" width="34" height="34" /><span>Elengi Mall</span></span>
      </header>
      <main className="legal">
        <h1>{title}</h1>
        <p className="legal-date">Dernière mise à jour : {UPDATED}</p>
        {intro && <p className="legal-intro">{intro}</p>}
        {children}
        <nav className="legal-nav" aria-label="Informations légales">
          <a href="/confidentialite">Politique de confidentialité</a>
          <a href="/conditions">Conditions d’utilisation</a>
          <a href="/suppression-compte">Supprimer mon compte</a>
        </nav>
      </main>
    </div>
  );
}
