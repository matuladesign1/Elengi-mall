# Elengi Mall

Marketplace B2B et B2C pour la RD Congo puis l’Afrique : catalogue avec prix par quantité, demandes de devis, messagerie traduite (français, anglais, lingala, swahili) avec messages vocaux et appels, commandes et paiements sous séquestre.

| Dossier | Contenu | Hébergement |
|---|---|---|
| `supabase/` | Base de données (migrations SQL, règles d’accès RLS, fonctions métier), fonctions serveur (IA, appels, suppression de compte), tests | Supabase, projet `elengi-store` (`xcnbfywbzoxzcohapwnq`, Francfort) |
| `web/` | Console d’administration (`/admin`), espace vendeur (`/vendeur`, messagerie comprise) et pages publiques partagées (`/p/…` produit, `/b/…` boutique), Next.js | Vercel, racine du projet : `web` |
| `mobile/` | Application acheteur et vendeur, Expo (React Native) | Google Play et App Store, compilée avec EAS Build |

## Principes

- **Aucun paiement simulé.** Une commande passe à « payée » seulement par un prestataire de paiement connecté, ou par un virement constaté par la finance avec sa référence et le montant exact (`confirm_bank_transfer`).
- **Toutes les autorisations sont dans la base** : RLS activée sur les 53 tables, 148 règles, rôles et permissions (`super_admin`, `admin`, `moderator`, `finance`, `support`, `logistics`, `courier`, `seller`, `buyer`). Les applications n’utilisent que la clé publique.
- **Le vendeur ne s’auto-valide jamais** : boutique vérifiée et produits publiés uniquement par l’équipe ; un nom d’entreprise modifié repasse en vérification.
- **Anti-contournement** : numéros et e-mails masqués dans la messagerie, détection des tentatives de paiement hors plateforme (français, anglais, lingala, swahili), texte original conservé pour la modération dans le journal d’audit.
- **Journal d’audit** non modifiable pour chaque décision sensible.
- **Aucun chiffre déclaratif sur la vitrine** : ventes, vues, notes, acheteurs servis, temps de réponse, expédition dans les délais et taux de litiges sont calculés par la base sur l’activité réelle ; les avis viennent seulement d’acheteurs livrés ; les certifications et la mention « Marque déposée » s’affichent après vérification par l’équipe.

## Vitrine (fiche produit et boutique)

- Fiche produit : galerie photos, options et vidéo ; prix par quantité ; note et quantités vendues ; fournisseur vérifié (badge bleu) ; protection des commandes et moyens de paiement réellement en service ; caractéristiques ; temps de traitement par quantité ; avis vérifiés avec photos et réponse du vendeur ; indicateurs du fournisseur ; produits similaires, meilleures ventes, « nos clients ont aussi aimé » ; certifications vérifiées ; avertissement ; description ; FAQ ; autres produits en défilement sans fin ; partage et signalement.
- Boutique : Accueil (bannières, certificats, clients, meilleures ventes, contact), Produits (recherche, choix marchand, catégories) et Profil de l’entreprise.
- Fonctions de la base : `product_page`, `store_profile`, `browse_products`, `related_products`, `list_reviews`, `review_summary`, `track_product_view`, `reply_review`, `checkout_store_cart` (migration `0006`).

## Base de données

```bash
supabase link --project-ref xcnbfywbzoxzcohapwnq
supabase db push            # applique les migrations de supabase/migrations
./supabase/tests/run_local.sh supabase/tests/flows_test.sql   # parcours complets sur une base locale (PostgreSQL 16)
```

Le premier super administrateur est le compte dont l’adresse e-mail est listée dans `private.bootstrap_admins` (migration `0005`), dès que cette adresse est confirmée.

### Fonctions serveur et secrets

| Fonction | Rôle | Secrets à définir (`supabase secrets set …`) |
|---|---|---|
| `ai` | Traduction des messages, transcription des vocaux, recherche par photo | `GOOGLE_TRANSLATE_API_KEY` ou `ANTHROPIC_API_KEY` ; `TRANSCRIBE_API_KEY` (API compatible Whisper, `TRANSCRIBE_API_URL` et `TRANSCRIBE_MODEL` facultatifs) |
| `call-token` | Appels vocaux et vidéo (LiveKit) | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| `delete-account` | Suppression du compte depuis l’application (exigée par Apple et Google) | aucun |

Sans ces secrets, les fonctions répondent « service non configuré » (503) et l’application l’indique à l’utilisateur.

## Console web (`web/`)

Variables d’environnement : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (voir `web/.env.example`).

```bash
cd web && npm install && npm run dev
```

## Application mobile (`mobile/`)

Voir `mobile/README.md` : installation, compilation Android (AAB) et iOS (IPA) avec EAS, publication sur les stores.
