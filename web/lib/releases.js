// Versions de l'application réellement en ligne : Android (Releases GitHub, un fichier APK par publication),
// iPhone (application web : /version.json, publié avec elle depuis la version 5.4) et console (Vercel).
const REPO = 'matuladesign1/Elengi-mall';
export const APK_URL = `https://github.com/${REPO}/releases/latest/download/elengi-mall.apk`;
export const IPHONE_URL = 'https://elengi-mall-app.vercel.app';

// « android-5.3.0-26 » → { version: '5.3.0', build: 26 }
export function parseTag(tag) {
  const m = /^android-(\d+(?:\.\d+)*)-(\d+)$/.exec(tag ?? '');
  return m ? { version: m[1], build: Number(m[2]) } : null;
}
// Négatif si a est plus ancienne que b, 0 si c'est la même
export function compareVersions(a, b) {
  const x = String(a ?? '').split('.').map(Number), y = String(b ?? '').split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}
// Publications Android, de la plus récente à la plus ancienne
export function androidReleases(json) {
  return (Array.isArray(json) ? json : []).filter((r) => !r.draft && !r.prerelease).map((r) => {
    const v = parseTag(r.tag_name);
    const apk = (r.assets ?? []).find((a) => a.name === 'elengi-mall.apk');
    return v && apk ? { ...v, date: r.published_at, downloads: Number(apk.download_count) || 0, size: Number(apk.size) || 0, url: r.html_url } : null;
  }).filter(Boolean).sort((a, b) => b.build - a.build);
}
// État de la version iPhone face à Android : 'ok', 'late' (en retard) ou 'unknown' (adresse injoignable).
// Sans version.json, l'application web en ligne date d'avant la 5.4.
export function iphoneState(answer, android) {
  if (answer.status === 200 && answer.json?.version) return { version: answer.json.version, date: answer.json.date ?? null, state: android && compareVersions(answer.json.version, android.version) < 0 ? 'late' : 'ok' };
  if (answer.status === 404) return { version: null, date: null, state: android && compareVersions(android.version, '5.3.0') >= 0 ? 'late' : 'unknown' };
  return { version: null, date: null, state: 'unknown' };
}

async function get(url) {
  try {
    const r = await fetch(url, { next: { revalidate: 600 }, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    const type = r.headers?.get?.('content-type') ?? 'application/json';
    // L'application web répond par sa page d'accueil quand un fichier n'existe pas : ce n'est pas un numéro de version
    if (r.ok && !type.includes('json')) return { status: 404, json: null };
    return { status: r.status, json: r.ok ? await r.json() : null };
  } catch { return { status: 0, json: null }; }
}
export async function liveVersions() {
  const [gh, web] = await Promise.all([get(`https://api.github.com/repos/${REPO}/releases?per_page=30`), get(`${IPHONE_URL}/version.json`)]);
  const releases = androidReleases(gh.json);
  return { releases, android: releases[0] ?? null, iphone: iphoneState(web, releases[0]), commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null };
}
