# Elengi Mall — application mobile (Android et iOS)

Expo SDK 58 (React Native 0.88), Expo Router, Supabase. Acheteurs : catalogue, recherche texte, vocale et par photo, fiches produit avec prix par quantité, panier, demandes de devis, devis à accepter, commandes. Acheteurs et vendeurs : messagerie en temps réel avec photos, messages vocaux, traduction (français, anglais, lingala, swahili), appels vocaux et vidéo. Suppression du compte depuis l’application.

## Télécharger l’application Android

Chaque modification du dossier `mobile` sur la branche en ligne (`main` ou `plateforme-elengi-mall`) relance le workflow **Application Android — fichier APK** (GitHub Actions, sans compte Expo). Il compile l’APK, l’ouvre sur des téléphones virtuels Android 7, 11 et 14, et ne le publie que si l’application reste ouverte sur tous les écrans testés. Le lien reste le même :

https://github.com/matuladesign1/Elengi-mall/releases/latest/download/elengi-mall.apk

Ouvrez ce lien sur le téléphone (Android 7.0 ou plus récent), ouvrez le fichier téléchargé, puis autorisez l’installation si Android le demande. Cet APK est signé avec la clé de test du modèle Expo : pour Google Play, utilisez l’AAB du profil `production` ci-dessous. Une application installée depuis l’APK doit être désinstallée avant d’installer la version du Play Store.

## Publier une mise à jour

1. Changez le numéro dans `app.json` (`version`) et dans `nouveautes.json` (`version`), puis réécrivez les nouveautés en français, anglais, lingala et swahili : l’application les montre avant et après l’installation.
2. Pour essayer sans rien publier : **Actions → Application Android — fichier APK → Run workflow** sur la branche de travail. L’APK compilé et testé est joint à l’exécution.
3. Fusionnez dans la branche en ligne : la version part aussitôt. Les applications Android installées la proposent à l’ouverture suivante ; sur iPhone, la version web se met à jour après la mise en production du projet Vercel `elengi-mall-app`.

Pour rendre une mise à jour obligatoire (faille, version qui ne marche plus), mettez dans `nouveautes.json`, à `minimum`, le premier numéro de compilation encore accepté : les versions plus anciennes ne s’ouvrent plus que sur l’écran de mise à jour. Laissez `0` dans tous les autres cas.

## Compiler avec EAS (compte Expo)

1. Créez un compte sur [expo.dev](https://expo.dev), puis un jeton : **Account settings → Access tokens**.
2. Dans GitHub : **Settings → Secrets and variables → Actions → New repository secret**, nom `EXPO_TOKEN`.
3. Onglet **Actions → Application mobile — compilation → Run workflow** :
   - `android` + `preview` : un APK à installer directement sur un téléphone pour tester ;
   - `android` + `production` : le fichier AAB pour Google Play ;
   - `ios` + `production` : le fichier pour l’App Store (voir la section iOS avant).
4. Le lien de téléchargement apparaît sur expo.dev, rubrique **Builds**.

## Compiler depuis un ordinateur

```bash
cd mobile
npm install
npx expo install --check        # aligne les versions sur le SDK 58
npx eas-cli login
npx eas-cli init                # crée le projet Expo et enregistre son identifiant
npx eas-cli build -p android --profile production
npx eas-cli build -p ios --profile production
```

Pour développer : `npx eas-cli build -p android --profile development`, installez l’application obtenue, puis `npm start`.

## Publier

**Google Play** (compte développeur Google Play) : créez l’application « Elengi Mall », envoyez l’AAB en test interne, remplissez la fiche (captures, description), le questionnaire « Sécurité des données », la classification du contenu, l’URL de la politique de confidentialité et l’URL de suppression de compte. `npx eas-cli submit -p android` peut envoyer l’AAB automatiquement.

**App Store** (Apple Developer Program) : la première compilation iOS se lance depuis un ordinateur (`eas build -p ios`) pour qu’EAS crée les certificats avec votre compte Apple ; ensuite GitHub Actions peut compiler seul. Envoi : `npx eas-cli submit -p ios`, puis TestFlight et soumission dans App Store Connect avec un compte de test pour la revue d’Apple.

## Identifiants de l’application

`com.elengimall.app` pour Android et iOS (`app.json`). Ils deviennent définitifs à la première publication : changez-les avant si vous préférez un autre identifiant (par exemple celui de votre nom de domaine).

## Services à activer côté serveur

| Fonction | Secrets Supabase |
|---|---|
| Traduction des messages | `GOOGLE_TRANSLATE_API_KEY` (Google Cloud Translation) ou `ANTHROPIC_API_KEY` |
| Transcription des vocaux et recherche vocale | `TRANSCRIBE_API_KEY` (API compatible Whisper ; `TRANSCRIBE_API_URL`, `TRANSCRIBE_MODEL` facultatifs) |
| Recherche par photo | `ANTHROPIC_API_KEY` |
| Appels vocaux et vidéo | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (LiveKit Cloud ou serveur LiveKit) |

Tant qu’un secret manque, l’application affiche « Ce service sera activé très bientôt » au lieu d’échouer.

Les traductions lingala et swahili de l’interface (`src/lib/i18n.ts`) sont une première version à faire relire par des locuteurs natifs.
