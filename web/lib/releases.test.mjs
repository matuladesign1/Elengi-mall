// npm test   (depuis web/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { androidReleases, compareVersions, iphoneState, parseTag } from './releases.js';

const rel = (tag, n, extra = {}) => ({ tag_name: tag, published_at: '2026-12-14T11:00:00Z', html_url: 'x', assets: [{ name: 'elengi-mall.apk', download_count: n, size: 100 }], ...extra });

test('numéro de publication', () => {
  assert.deepEqual(parseTag('android-5.3.0-26'), { version: '5.3.0', build: 26 });
  assert.equal(parseTag('v5.3.0'), null);
});
test('comparaison : 5.10 est plus récent que 5.9', () => {
  assert.equal(compareVersions('5.10.0', '5.9.0'), 1);
  assert.equal(compareVersions('5.3', '5.3.0'), 0);
  assert.equal(compareVersions('5.2.0', '5.3.0'), -1);
});
test('publications triées, sans brouillon ni publication sans fichier', () => {
  const r = androidReleases([rel('android-5.2.0-24', 9), rel('android-5.3.0-26', 4), rel('android-5.4.0-27', 0, { draft: true }), { tag_name: 'android-9.0.0-99', assets: [] }]);
  assert.deepEqual(r.map((x) => x.build), [26, 24]);
  assert.deepEqual(androidReleases({ message: 'API rate limit exceeded' }), []);
});
test('iPhone en retard : version plus ancienne, ou application en ligne sans version.json', () => {
  const android = { version: '5.3.0' };
  assert.equal(iphoneState({ status: 200, json: { version: '5.2.0' } }, android).state, 'late');
  assert.equal(iphoneState({ status: 200, json: { version: '5.3.0' } }, android).state, 'ok');
  assert.equal(iphoneState({ status: 404 }, android).state, 'late');
  assert.equal(iphoneState({ status: 0 }, android).state, 'unknown');
});
