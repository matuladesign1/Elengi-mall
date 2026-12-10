import Legal, { Contact, supportEmail } from '@/components/Legal';

export const metadata = {
  title: 'Conditions d’utilisation',
  description: 'Règles d’utilisation d’Elengi Mall pour les acheteurs et les vendeurs : comptes, commandes, paiements, livraison, litiges.',
  robots: { index: true, follow: true },
};

export default async function Terms() {
  const email = await supportEmail();
  return (
    <Legal title="Conditions d’utilisation"
      intro="Ces conditions s’appliquent à toute personne qui utilise Elengi Mall, dans l’application mobile ou sur le web, pour acheter ou pour vendre. En créant un compte, vous les acceptez.">

      <h2>1. Le rôle d’Elengi Mall</h2>
      <p>Elengi Mall est une place de marché : elle permet aux acheteurs de trouver des fournisseurs, de discuter avec eux, de demander des devis et de commander. Chaque produit est vendu par la boutique qui le publie ; Elengi Mall vérifie les vendeurs, encaisse les paiements des commandes passées sur la plateforme, les conserve jusqu’à la livraison et arbitre les litiges.</p>

      <h2>2. Votre compte</h2>
      <ul>
        <li>Vous devez être majeur et donner des informations exactes.</li>
        <li>Vous êtes responsable de la confidentialité de votre mot de passe et des actions faites avec votre compte.</li>
        <li>Vous pouvez supprimer votre compte à tout moment (<a href="/suppression-compte">voir comment</a>).</li>
      </ul>

      <h2>3. Règles de la messagerie</h2>
      <ul>
        <li>Restez courtois et ne partagez que des contenus liés à vos achats et ventes.</li>
        <li>Les numéros de téléphone et adresses e-mail sont masqués automatiquement, et les invitations à payer ou à discuter hors de l’application sont signalées à l’équipe : les échanges, les paiements et les preuves de livraison restent dans Elengi Mall, ce qui permet de vous protéger en cas de litige.</li>
        <li>Les traductions, transcriptions et réponses de l’assistant IA sont produites automatiquement et peuvent contenir des erreurs. Seuls la fiche produit, le devis accepté et la commande engagent le vendeur.</li>
        <li>Vous pouvez signaler un message ou bloquer un interlocuteur depuis la conversation.</li>
      </ul>

      <h2>4. Commandes et paiements</h2>
      <ul>
        <li>Une commande est créée depuis le panier ou un devis accepté. Le prix, la quantité et les frais affichés au moment de la commande s’appliquent.</li>
        <li>Le paiement se fait avec les moyens affichés dans l’application. Pour un virement bancaire, indiquez le numéro de commande comme motif : la commande passe « payée » seulement après réception du virement, confirmée par l’équipe Elengi Mall. Aucune commande n’est considérée payée sans cette confirmation.</li>
        <li>Ne payez jamais un vendeur en dehors d’Elengi Mall : un paiement extérieur n’est pas protégé.</li>
        <li>Vous pouvez annuler une commande tant qu’elle n’est pas payée.</li>
        <li>Les coupons sont offerts et financés par les boutiques, dans les conditions affichées (montant minimum, dates, nombre d’utilisations).</li>
      </ul>

      <h2>5. Livraison et réception</h2>
      <ul>
        <li>Le vendeur prépare la commande après paiement, l’expédie et indique les étapes du suivi, visibles dans l’application.</li>
        <li>À la réception, vérifiez la marchandise puis confirmez-la dans l’application. Cette confirmation déclenche le reversement au vendeur.</li>
      </ul>

      <h2>6. Litiges et remboursements</h2>
      <ul>
        <li>Si une commande n’arrive pas, arrive en retard, endommagée ou non conforme, ouvrez un litige depuis la commande, avec photos si possible.</li>
        <li>Tant qu’un litige est ouvert, l’argent n’est pas reversé au vendeur. L’équipe Elengi Mall examine les échanges, le suivi et les preuves, puis décide : remboursement total ou partiel, renvoi, ou paiement du vendeur.</li>
        <li>Les engagements détaillés sont présentés dans « Protection des commandes » sur chaque fiche produit.</li>
      </ul>

      <h2>7. Obligations des vendeurs</h2>
      <ul>
        <li>Faire vérifier leur entreprise et fournir des documents authentiques.</li>
        <li>Publier des produits réels, autorisés, décrits honnêtement, avec des prix, quantités minimales et délais exacts.</li>
        <li>Ne pas vendre de contrefaçons, de produits interdits ou dangereux.</li>
        <li>Répondre aux acheteurs, respecter les devis envoyés et expédier les commandes payées dans les délais annoncés.</li>
        <li>Pour chaque commande, le vendeur voit le montant qui lui sera reversé après déduction de la commission d’Elengi Mall.</li>
      </ul>

      <h2>8. Avis</h2>
      <p>Seul un acheteur dont la commande a été livrée peut noter la boutique. Les avis doivent être sincères ; l’équipe peut masquer un avis abusif. Les vendeurs peuvent répondre publiquement.</p>

      <h2>9. Contenus que vous publiez</h2>
      <p>Vous restez propriétaire des photos, textes et documents que vous publiez. Vous autorisez Elengi Mall à les afficher et à les adapter (taille, traduction) pour faire fonctionner la plateforme. Vous garantissez avoir le droit de les publier.</p>

      <h2>10. Suspension</h2>
      <p>En cas de fraude, de contenu interdit, de tentative de paiement hors plateforme ou de manquements répétés, l’équipe peut retirer un produit, suspendre une boutique ou un compte. La décision est expliquée à la personne concernée, qui peut la contester auprès de l’assistance.</p>

      <h2>11. Disponibilité</h2>
      <p>Nous faisons le nécessaire pour que le service fonctionne en continu, mais des interruptions pour maintenance ou pour des raisons techniques peuvent survenir. Certaines fonctions (appels, intelligence artificielle, moyens de paiement) ne sont proposées que lorsqu’elles sont activées.</p>

      <h2>12. Modifications</h2>
      <p>Nous pouvons faire évoluer ces conditions. Les changements importants sont annoncés dans l’application avant de s’appliquer ; les commandes en cours restent soumises aux conditions en vigueur lors de la commande.</p>

      <h2>13. Contact</h2>
      <p>Pour toute question, <Contact email={email} />.</p>
    </Legal>
  );
}
