// Réglages calculés au moment de la compilation, en plus de app.json.
// BUILD_NUMBER est le numéro de compilation donné par GitHub Actions : il sert de numéro de version
// Android (versionCode, toujours croissant pour que la mise à jour s'installe par-dessus l'ancienne)
// et permet à l'écran Réglages de dire si une version plus récente est publiée.
module.exports = ({ config }) => {
  const known = parseInt(process.env.BUILD_NUMBER || '', 10) || 0; // 0 : compilation hors GitHub Actions
  const build = Math.max(1, known);
  return {
    ...config,
    android: { ...config.android, versionCode: build },
    ios: { ...config.ios, buildNumber: String(build) },
    extra: { ...(config.extra || {}), buildNumber: known },
  };
};
