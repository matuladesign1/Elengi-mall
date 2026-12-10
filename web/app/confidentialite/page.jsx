import Legal, { Contact, supportEmail } from '@/components/Legal';

export const metadata = {
  title: 'Politique de confidentialité',
  description: 'Données collectées par Elengi Mall, pourquoi, avec qui elles sont partagées et comment exercer vos droits.',
  robots: { index: true, follow: true },
};

export default async function Privacy() {
  const email = await supportEmail();
  return (
    <Legal title="Politique de confidentialité"
      intro="Elengi Mall est une place de marché qui met en relation des acheteurs et des fournisseurs, dans l’application mobile et sur le web. Cette page explique quelles données nous traitons, pourquoi, avec qui elles sont partagées et comment vous gardez la main sur elles.">

      <h2>1. Les données que nous traitons</h2>
      <h3>Votre compte</h3>
      <ul>
        <li>Nom, adresse e-mail, mot de passe (enregistré sous forme chiffrée, jamais lisible par l’équipe), photo de profil si vous en ajoutez une.</li>
        <li>Pays, langue et devise choisis, numéro de téléphone si vous le renseignez.</li>
        <li>Si vous les ajoutez : nom et adresse de votre entreprise, votre rôle, vos informations fiscales, la fréquence et le budget de vos achats.</li>
        <li>Vos adresses de livraison.</li>
      </ul>
      <h3>Votre activité sur Elengi Mall</h3>
      <ul>
        <li>Commandes, demandes de devis, devis, coupons utilisés, paiements (montant, moyen de paiement, référence du virement), litiges et avis.</li>
        <li>Messages échangés avec les boutiques : textes, photos, documents et messages vocaux. Les appels vocaux et vidéo passent en direct entre les participants et ne sont pas enregistrés.</li>
        <li>Recherches, produits consultés, favoris, boutiques suivies et étiquettes que vous donnez à vos conversations.</li>
        <li>Demandes envoyées à l’assistance et avis que vous donnez sur l’application.</li>
      </ul>
      <h3>Si vous vendez sur Elengi Mall</h3>
      <ul>
        <li>Informations de la boutique et de l’entreprise, produits, photos, certifications.</li>
        <li>Documents de vérification (pièce d’identité, RCCM, attestation fiscale…). Ils sont conservés dans un espace privé et ne sont consultés que par l’équipe chargée de la vérification.</li>
      </ul>
      <h3>Données techniques</h3>
      <ul>
        <li>Version de l’application, type d’appareil (Android, iPhone, web), jeton de notification pour vous prévenir d’un message ou d’une commande.</li>
        <li>Elengi Mall n’utilise pas votre position GPS.</li>
      </ul>

      <h2>2. Autorisations de l’application</h2>
      <ul>
        <li><b>Appareil photo</b> : recherche par photo, scan des codes QR Elengi Mall, appels vidéo et envoi de photos aux vendeurs, seulement quand vous utilisez ces fonctions.</li>
        <li><b>Micro</b> : messages vocaux, recherche vocale et appels.</li>
        <li><b>Photos</b> : uniquement les photos que vous choisissez d’envoyer ou de rechercher.</li>
      </ul>

      <h2>3. Pourquoi nous utilisons ces données</h2>
      <ul>
        <li>Faire fonctionner la place de marché : compte, recherche, messagerie, devis, commandes, livraison, paiement et assistance.</li>
        <li>Protéger les utilisateurs : vérification des vendeurs, masquage automatique des numéros et e-mails dans les messages, traitement des signalements et des litiges, prévention de la fraude.</li>
        <li>Tenir la comptabilité des commandes et des paiements, et respecter nos obligations légales.</li>
        <li>Améliorer l’application à partir des avis et des problèmes signalés.</li>
      </ul>
      <p>Nous ne vendons pas vos données et nous ne les utilisons pas pour de la publicité ciblée.</p>

      <h2>4. Fonctions d’intelligence artificielle</h2>
      <p>Certaines fonctions envoient le contenu nécessaire à un prestataire d’intelligence artificielle, uniquement au moment où elles sont utilisées :</p>
      <ul>
        <li>traduction d’un message ou de votre saisie, transcription d’un message vocal ;</li>
        <li>recherche par photo et questions sur une photo : la photo est analysée pour proposer des produits, puis elle n’est pas conservée par Elengi Mall ;</li>
        <li>Mode IA : votre demande sert à chercher des produits et fournisseurs publiés sur Elengi Mall ;</li>
        <li>assistant des boutiques : quand une boutique l’a activé et ne répond pas, il répond à votre message à partir des informations publiées par cette boutique. Ses réponses portent la mention « Assistant IA ».</li>
      </ul>
      <p>Les textes produits automatiquement peuvent contenir des erreurs : seuls la fiche produit, le devis et la commande font foi. Le prestataire utilisé est Anthropic (modèles Claude) ; la traduction et la transcription peuvent aussi passer par un service spécialisé lorsque l’équipe l’active.</p>

      <h2>5. Avec qui vos données sont partagées</h2>
      <ul>
        <li><b>Les boutiques avec qui vous échangez</b> : votre nom, votre pays, votre langue, vos messages et demandes, et pour une commande, l’adresse de livraison et le contact nécessaires pour la livrer.</li>
        <li><b>Les acheteurs</b>, si vous vendez : les informations publiques de votre boutique. Vos numéros et e-mails ne sont jamais affichés.</li>
        <li><b>L’équipe Elengi Mall</b>, selon son rôle (vérification, assistance, litiges, paiements), avec un journal des actions sensibles.</li>
        <li><b>Nos prestataires techniques</b>, qui traitent les données pour notre compte : Supabase (base de données et fichiers, serveurs en Allemagne), Vercel (site web), LiveKit (appels vocaux et vidéo), le prestataire d’intelligence artificielle cité plus haut, et les services de notification d’Apple et de Google. Certains de ces prestataires peuvent traiter des données hors de votre pays, notamment aux États-Unis.</li>
        <li><b>Les autorités</b>, uniquement lorsque la loi nous y oblige.</li>
      </ul>

      <h2>6. Durée de conservation</h2>
      <ul>
        <li>Les données de votre compte sont conservées tant que votre compte existe.</li>
        <li>Quand vous supprimez votre compte, vos informations personnelles sont effacées (voir <a href="/suppression-compte">Supprimer mon compte</a>). Les commandes, paiements et factures sont conservés sans votre nom pendant la durée imposée par la loi pour les pièces comptables. Les messages déjà envoyés restent visibles par leurs destinataires, sans votre nom.</li>
        <li>Les documents de vérification d’un vendeur sont conservés tant que la boutique est active, puis pendant la durée nécessaire au traitement d’un éventuel litige.</li>
      </ul>

      <h2>7. Sécurité</h2>
      <p>Les échanges sont chiffrés (HTTPS). Chaque donnée n’est accessible qu’aux personnes autorisées par des règles appliquées directement dans la base de données. Les photos et fichiers de la messagerie et les documents de vérification sont stockés dans des espaces privés, ouverts seulement par des liens temporaires.</p>

      <h2>8. Vos droits</h2>
      <ul>
        <li>Consulter et corriger vos informations : Mon Elengi → Mon profil.</li>
        <li>Choisir vos notifications : Réglages → Notifications.</li>
        <li>Supprimer votre compte : Réglages → Supprimer mon compte, ou depuis la page <a href="/suppression-compte">Supprimer mon compte</a>.</li>
        <li>Obtenir une copie de vos données ou vous opposer à un traitement : <Contact email={email} />.</li>
      </ul>

      <h2>9. Âge minimum</h2>
      <p>Elengi Mall s’adresse aux personnes majeures qui achètent ou vendent pour elles-mêmes ou pour une entreprise.</p>

      <h2>10. Modifications</h2>
      <p>Si cette politique change de manière importante, nous vous prévenons dans l’application avant que le changement s’applique.</p>

      <h2>11. Contact</h2>
      <p>Pour toute question sur vos données, <Contact email={email} />.</p>
    </Legal>
  );
}
