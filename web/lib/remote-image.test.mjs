import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { directLink, fetchImage, imageType, publicIp } from './remote-image.js';

test('réseau interne refusé, internet accepté', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.1.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254', '64:ff9b::7f00:1', '2002:7f00:1::', 'pas-une-ip']) assert.equal(publicIp(ip), false, ip);
  for (const ip of ['8.8.8.8', '104.16.1.1', '2606:4700::1111', '::ffff:8.8.8.8']) assert.equal(publicIp(ip), true, ip);
});
test('liens de partage transformés en liens directs', () => {
  assert.equal(directLink('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing'), 'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK');
  assert.match(directLink('https://www.dropbox.com/s/x/photo.jpg?dl=0'), /raw=1$/);
  assert.equal(directLink('https://exemple.cd/a b.jpg'), 'https://exemple.cd/a%20b.jpg');
});
test('adresses interdites et liens piégés', async () => {
  for (const u of ['http://127.0.0.1/x.jpg', 'http://localhost/x.jpg', 'http://[::1]/x.jpg', 'http://169.254.169.254/latest', 'https://exemple.cd:8443/x.jpg', 'ftp://exemple.cd/x.jpg', 'https://a:b@exemple.cd/x.jpg', 'rien', 'http://2130706433/x.jpg', 'http://0x7f.1/x.jpg']) await assert.rejects(fetchImage(u, { timeout: 1500 }), undefined, u);
});
test('vraie image lue, faux contenu, redirection et poids contrôlés', async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
  const srv = http.createServer((q, r) => {
    if (q.url === '/ok.jpg') { r.end(jpg); return; }
    if (q.url === '/page') { r.setHeader('content-type', 'image/jpeg'); r.end('<html>non</html>'); return; }
    if (q.url === '/vers') { r.writeHead(302, { location: '/ok.jpg' }); r.end(); return; }
    if (q.url === '/boucle') { r.writeHead(302, { location: '/boucle' }); r.end(); return; }
    if (q.url === '/gros') { r.write(jpg); r.end(Buffer.alloc(5000)); return; }
    r.writeHead(404); r.end();
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const b = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await fetchImage(`${b}/ok.jpg`, { local: true })).ext, 'jpg');
    assert.equal((await fetchImage(`${b}/vers`, { local: true })).mime, 'image/jpeg');
    await assert.rejects(fetchImage(`${b}/page`, { local: true }), /pas une photo/);
    await assert.rejects(fetchImage(`${b}/boucle`, { local: true }), /redirections/);
    await assert.rejects(fetchImage(`${b}/gros`, { local: true, max: 1000 }), /trop lourde/);
    await assert.rejects(fetchImage(`${b}/rien`, { local: true }), /introuvable/);
    await assert.rejects(fetchImage(`${b}/ok.jpg`), /non accept|non autoris/);
  } finally { srv.close(); }
  assert.equal(imageType(Buffer.from('GIF89a..........')), null);
});
