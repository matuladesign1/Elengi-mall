# Elengi Mall

Marketplace B2B et B2C pour la RD Congo puis l’Afrique : catalogue avec prix par quantité, demandes de devis, messagerie traduite (français, anglais, lingala, swahili) avec messages vocaux et appels, commandes et paiements sous séquestre.

| Dossier | Contenu | Hébergement |
|---|---|---|
| `supabase/` | Base de données (migrations SQL, règles d’accès RLS, fonctions métier), fonctions serveur (IA, appels, suppression de compte), tests | Supabase, projet `elengi-store` (`xcnbfywbzoxzcohapwnq`, Francfort) |
| `web/` | Console d’administration (`/admin`) et espace vendeur (`/vendeur`), Next.js | Vercel, racine du projet : `web` |
| `mobile/` | Application acheteur et vendeur, Expo (React Native) | Google Play et App Store, compilée avec EAS Build |

## Principes

- **Aucun paiement simulé.** Une commande passe à « payée » seulement par un prestataire de paiement connecté, ou par un virement constaté par la finance avec sa référence et le montant exact (`confirm_bank_transfer`).
- **Toutes les autorisations sont dans la base** : RLS activée sur les 48 tables, 132 règles, rôles et permissions (`super_admin`, `admin`, `moderator`, `finance`, `support`, `logistics`, `courier`, `seller`, `buyer`). Les applications n’utilisent que la clé publique.
- **Le vendeur ne s’auto-valide jamais** : boutique vérifiée et produits publiés uniquement par l’équipe ; un nom d’entreprise modifié repasse en vérification.
- **Anti-contournement** : numéros et e-mails masqués dans la messagerie, détection des tentatives de paiement hors plateforme (français, anglais, lingala, swahili), texte original conservé pour la modération dans le journal d’audit.
- **Journal d’audit** non modifiable pour chaque décision sensible.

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
