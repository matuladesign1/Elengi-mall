// Récupère une photo depuis un lien donné par un vendeur (import CSV), sans jamais joindre le réseau interne du serveur :
// adresses privées refusées au moment même de la connexion, ports web seulement, taille et durée limitées, vraie image exigée.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const blocked = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) blocked.addSubnet(a, n, 'ipv6');

export function publicIp(ip) {
  const v = net.isIP(ip);
  if (!v) return false;
  if (v === 4) return !blocked.check(ip, 'ipv4');
  const m = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (m) { const four = m[1] ?? [parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255, parseInt(m[3], 16) >> 8, parseInt(m[3], 16) & 255].join('.'); return !blocked.check(four, 'ipv4'); }
  if (/^::/.test(ip)) return false; // adresses IPv4 anciennes écrites en IPv6
  return !blocked.check(ip, 'ipv6');
}

// Liens de partage courants : transformés en lien direct vers le fichier
export function directLink(url) {
  const u = new URL(url);
  const drive = /(?:^|\.)drive\.google\.com$/.test(u.hostname) ? /\/file\/d\/([\w-]{10,})/.exec(u.pathname)?.[1] ?? u.searchParams.get('id') : null;
  if (drive) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(drive)}`;
  if (/(?:^|\.)dropbox\.com$/.test(u.hostname)) { u.searchParams.delete('dl'); u.searchParams.set('raw', '1'); return u.toString(); }
  return u.toString();
}

export function imageType(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

const lookup = (host, opts, cb) => dns.lookup(host, { all: true }, (e, list) => {
  if (e) { cb(new Error('Adresse introuvable')); return; }
  if (!list.length || list.some((a) => !publicIp(a.address))) { cb(new Error('Adresse non autorisée')); return; }
  if (opts?.all) cb(null, list); else cb(null, list[0].address, list[0].family);
});

export function fetchImage(url, { max = 8 * 1024 * 1024, timeout = 12_000, hops = 4, local = false } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { reject(new Error('Lien illisible')); return; }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) { reject(new Error('Lien non accepté')); return; }
    if (!local) {
      if (u.port && !['80', '443'].includes(u.port)) { reject(new Error('Lien non accepté')); return; }
      const host = u.hostname.replace(/^\[|\]$/g, '');
      if (net.isIP(host) && !publicIp(host)) { reject(new Error('Adresse non autorisée')); return; }
    }
    const req = (u.protocol === 'https:' ? https : http).get(u, { timeout, ...(local ? {} : { lookup }), headers: { 'User-Agent': 'ElengiMall/1.0 (import de photos)', Accept: 'image/avif;q=0,image/webp,image/png,image/jpeg,*/*;q=0.5' } }, (res) => {
      const { statusCode: code, headers } = res;
      if (code >= 300 && code < 400 && headers.location) {
        res.resume();
        if (hops <= 0) { reject(new Error('Trop de redirections')); return; }
        let next; try { next = new URL(headers.location, u).toString(); } catch { reject(new Error('Lien illisible')); return; }
        fetchImage(next, { max, timeout, hops: hops - 1, local }).then(resolve, reject); return;
      }
      if (code !== 200) { res.resume(); reject(new Error(code === 404 ? 'Photo introuvable' : `Le site a répondu ${code}`)); return; }
      if (Number(headers['content-length']) > max) { res.destroy(); reject(new Error('Photo trop lourde (8 Mo au plus)')); return; }
      const parts = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > max) { res.destroy(); reject(new Error('Photo trop lourde (8 Mo au plus)')); } else parts.push(c); });
      res.on('end', () => { const body = Buffer.concat(parts); const type = imageType(body); if (type) resolve({ body, ...type }); else reject(new Error('Ce lien n’est pas une photo JPG, PNG ou WebP')); });
      res.on('error', () => reject(new Error('Lecture interrompue')));
    });
    const kill = setTimeout(() => req.destroy(new Error('Le site met trop de temps à répondre')), timeout * 1.5);
    req.on('timeout', () => req.destroy(new Error('Le site met trop de temps à répondre')));
    req.on('error', (e) => reject(e));
    req.on('close', () => clearTimeout(kill));
  });
}
