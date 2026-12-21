// Écrit version.json, publié avec chaque version de l'application : numéro, date, taille et nouveautés.
// L'application installée le lit pour proposer la mise à jour, la console pour comparer Android et iPhone.
//   node scripts/version.js <fichier de sortie> [fichier APK]
// Nouveautés : nouveautes.json (à réécrire à chaque changement de version dans app.json).
// « minimum » : numéro de compilation en dessous duquel la mise à jour devient obligatoire (0 : jamais).
const fs = require('fs');
const path = require('path');
const { version } = require('../app.json').expo;
const news = require('../nouveautes.json');

const [out, apk] = process.argv.slice(2);
if (!out) { console.error('Usage : node scripts/version.js <fichier de sortie> [fichier APK]'); process.exit(1); }

const current = news.version === version;
if (!current) console.warn(`::warning::nouveautes.json décrit la version ${news.version}, app.json la version ${version} : version publiée sans liste de nouveautés`);

const commit = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 7);
const info = {
  version,
  build: parseInt(process.env.BUILD_NUMBER || '', 10) || 0,
  id: commit || Date.now().toString(36),
  date: new Date().toISOString(),
  size: apk ? fs.statSync(apk).size : 0,
  minimum: parseInt(news.minimum, 10) || 0,
  notes: current ? news.notes : {},
};
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, `${JSON.stringify(info, null, 2)}\n`);
console.log(`${out} : version ${info.version}, compilation ${info.build || 'sans numéro'}, ${info.size} octets`);
