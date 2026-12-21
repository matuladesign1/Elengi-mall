// Réglages calculés au moment de la compilation, en plus de app.json.
// BUILD_NUMBER est le numéro de compilation donné par GitHub Actions : il sert de numéro de version
// Android (versionCode, toujours croissant pour que la mise à jour s'installe par-dessus l'ancienne)
// et permet à l'écran Réglages de dire si une version plus récente est publiée.
// « release » : identifiant de la version web (iPhone), écrit juste avant par scripts/version.js dans
// public/version.json ; l'application ouverte le compare à celui du serveur pour savoir s'il y a du nouveau.
// google-services.json (projet Firebase) : écrit par GitHub Actions depuis le secret GOOGLE_SERVICES_JSON.
// Avec lui, les notifications arrivent même application fermée ; sans lui, elles s'affichent tant que
// l'application tourne (premier plan ou arrière-plan récent).
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const known = parseInt(process.env.BUILD_NUMBER || '', 10) || 0; // 0 : compilation hors GitHub Actions
  const build = Math.max(1, known);
  const firebase = fs.existsSync(path.join(__dirname, 'google-services.json'));
  const web = path.join(__dirname, 'public', 'version.json');
  const release = fs.existsSync(web) ? JSON.parse(fs.readFileSync(web, 'utf8')).id : '';
  return {
    ...config,
    android: { ...config.android, versionCode: build, ...(firebase ? { googleServicesFile: './google-services.json' } : {}) },
    ios: { ...config.ios, buildNumber: String(build) },
    extra: { ...(config.extra || {}), buildNumber: known, firebase, release },
  };
};
