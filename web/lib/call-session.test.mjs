// npm test   (depuis web/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Deux fichiers servent au site et à l'application : une correction doit être recopiée des deux côtés
for (const file of ['call-session.js', 'insights.js']) {
  test(`${file} : identique dans web/lib et mobile/src`, () => {
    const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
    assert.equal(read(`../../mobile/src/${file}`), read(`./${file}`));
  });
}
