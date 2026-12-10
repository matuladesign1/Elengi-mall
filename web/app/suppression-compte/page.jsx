import Legal, { Contact, supportEmail } from '@/components/Legal';
import DeleteAccount from '@/components/DeleteAccount';
import { serverClient } from '@/lib/supabase-server';

export const metadata = {
  title: 'Supprimer mon compte',
  description: 'Comment supprimer votre compte Elengi Mall et ce qui est effacé.',
  robots: { index: true, follow: true },
};

export default async function AccountDeletion() {
  const [email, user] = await Promise.all([
    supportEmail(),
    serverClient().then((db) => db.auth.getUser()).then(({ data }) => data.user).catch(() => null),
  ]);
  return (
    <Legal title="Supprimer mon compte Elengi Mall"
      intro="Vous pouvez supprimer votre compte vous-même, à tout moment, depuis l’application ou depuis cette page. La suppression est immédiate.">

      <h2>Depuis l’application</h2>
      <ol>
        <li>Ouvrez Elengi Mall et allez dans <b>Mon Elengi</b>.</li>
        <li>Touchez l’icône des <b>Réglages</b> en haut de l’écran.</li>
        <li>Tout en bas, touchez <b>Supprimer mon compte</b>, puis confirmez.</li>
      </ol>

      <h2>Depuis cette page</h2>
      {user ? <DeleteAccount email={user.email} /> : (
        <p>Connectez-vous avec l’adresse e-mail et le mot de passe de votre compte, puis revenez ici :{' '}
          <a className="btn" href="/connexion?suite=/suppression-compte">Se connecter pour supprimer mon compte</a></p>
      )}

      <h2>Ce qui est effacé</h2>
      <ul>
        <li>Votre nom, votre photo, votre e-mail, votre téléphone et vos informations d’entreprise et fiscales.</li>
        <li>Vos adresses, votre panier, vos favoris, vos boutiques suivies, votre historique de recherche et de consultation, vos étiquettes de conversation et vos coupons non utilisés.</li>
        <li>Vos jetons de notification : vous ne recevez plus rien de notre part.</li>
        <li>Votre accès : vous ne pouvez plus vous connecter avec ce compte.</li>
      </ul>

      <h2>Ce qui est conservé, sans votre nom</h2>
      <ul>
        <li>Les commandes, paiements et factures, pendant la durée imposée par la loi pour les pièces comptables.</li>
        <li>Les messages déjà envoyés, qui restent visibles par leurs destinataires dans leurs conversations.</li>
        <li>Les avis que vous avez publiés et vos avis sur l’application, sans lien avec votre identité.</li>
        <li>Si vous étiez vendeur : votre boutique est suspendue et n’est plus visible ; ses documents de vérification sont conservés le temps nécessaire au traitement des commandes et litiges en cours.</li>
      </ul>

      <h2>Besoin d’aide ?</h2>
      <p>Si vous n’arrivez plus à vous connecter, <Contact email={email} /> en précisant l’adresse e-mail de votre compte. Nous vérifions que la demande vient bien du titulaire avant de supprimer le compte.</p>
    </Legal>
  );
}
