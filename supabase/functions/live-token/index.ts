// ELENGI · Elengi Live (LiveKit). Secrets : LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (déjà utilisés pour les appels).
// Facultatif, pour les rediffusions : LIVE_S3_ACCESS_KEY, LIVE_S3_SECRET (clés S3 du stockage Supabase).
// POST { stream_id, role: 'host' | 'viewer' }            → jeton LiveKit (publier pour la boutique, regarder pour les autres)
// POST { stream_id, action: 'ingress', input: 'rtmp'|'whip' } → adresse et clé pour OBS, un encodeur ou un appareil photo pro
// POST { stream_id, action: 'ingress_delete' }            → supprime cet accès
// POST { stream_id, action: 'record' }                    → lance l'enregistrement (rediffusion) si le stockage est configuré
// POST { action: 'status' }                               → ce qui est configuré
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function jwt(claims: Record<string, unknown>, ttl: number) {
  const t = Math.floor(Date.now() / 1000);
  const head = b64(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64(enc.encode(JSON.stringify({ iss: env('LIVEKIT_API_KEY'), nbf: t - 10, exp: t + ttl, ...claims })));
  const key = await crypto.subtle.importKey('raw', enc.encode(env('LIVEKIT_API_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64(sig)}`;
}

// API serveur de LiveKit (Twirp, JSON)
async function lk(service: string, method: string, body: unknown, grants: Record<string, unknown>) {
  const host = env('LIVEKIT_URL').replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/$/, '');
  const token = await jwt({ sub: 'elengi-server', video: grants }, 120);
  const r = await fetch(`${host}/twirp/livekit.${service}/${method}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const text = await r.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = { msg: text }; }
  if (!r.ok) throw Object.assign(new Error(data?.msg || `LiveKit ${r.status}`), { status: r.status, code: data?.code });
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data: u } = await db.auth.getUser(auth.replace('Bearer ', ''));
  const me = u?.user ?? null;
  const body = await req.json().catch(() => ({}));
  const configured = Boolean(env('LIVEKIT_URL') && env('LIVEKIT_API_KEY') && env('LIVEKIT_API_SECRET'));
  const recording = Boolean(env('LIVE_S3_ACCESS_KEY') && env('LIVE_S3_SECRET'));

  if (body.action === 'status') return json({ configured, recording });
  if (!configured) return json({ error: 'live_not_configured' }, 503);
  if (typeof body.stream_id !== 'string') return json({ error: 'bad_request' }, 400);

  const role = body.role === 'host' || ['ingress', 'ingress_delete', 'record'].includes(body.action) ? 'host' : 'viewer';
  if (role === 'host' && !me) return json({ error: 'unauthorized' }, 401);
  const { data: chk, error: chkErr } = await db.rpc('live_token_check', { p_stream: body.stream_id, p_role: role });
  if (chkErr) return json({ error: chkErr.message }, 403);
  if (!chk?.ok) return json({ error: chk?.error ?? 'not_found' }, chk?.error === 'not_found' ? 404 : 409);
  const room = String(chk.room);

  try {
    if (body.action === 'ingress') {
      const input = body.input === 'whip' ? 'whip' : 'rtmp';
      // un seul accès encodeur par live : l'ancien est remplacé
      const { data: old } = await admin.rpc('live_ingress_get', { p_stream: room });
      if (old?.ingress_id) await lk('Ingress', 'DeleteIngress', { ingress_id: old.ingress_id }, { ingressAdmin: true }).catch(() => undefined);
      const ing = await lk('Ingress', 'CreateIngress', {
        input_type: input === 'whip' ? 'WHIP_INPUT' : 'RTMP_INPUT', name: `elengi-${room}`, room_name: room,
        participant_identity: `encoder-${room}`, participant_name: String(chk.name ?? 'Elengi Live'),
        ...(input === 'whip' ? { bypass_transcoding: false } : {}),
      }, { ingressAdmin: true });
      const url = input === 'whip' && ing.stream_key && !String(ing.url).endsWith(ing.stream_key) ? `${String(ing.url).replace(/\/$/, '')}/${ing.stream_key}` : ing.url;
      await admin.rpc('live_ingress_save', { p_stream: room, p_ingress: ing.ingress_id, p_input: input, p_url: url, p_key: input === 'rtmp' ? ing.stream_key : null });
      return json({ input, url, stream_key: input === 'rtmp' ? ing.stream_key : null });
    }
    if (body.action === 'ingress_delete') {
      const { data: old } = await admin.rpc('live_ingress_get', { p_stream: room });
      if (old?.ingress_id) await lk('Ingress', 'DeleteIngress', { ingress_id: old.ingress_id }, { ingressAdmin: true }).catch(() => undefined);
      await admin.rpc('live_ingress_save', { p_stream: room, p_ingress: null, p_input: null, p_url: null, p_key: null });
      return json({ ok: true });
    }
    if (body.action === 'record') {
      if (!recording) return json({ error: 'recording_not_configured' }, 503);
      const ref = new URL(env('SUPABASE_URL')).hostname.split('.')[0];
      const path = `live/${room}.mp4`;
      await lk('Egress', 'StartRoomCompositeEgress', {
        room_name: room, layout: 'speaker', file_outputs: [{
          file_type: 'MP4', filepath: path,
          s3: { access_key: env('LIVE_S3_ACCESS_KEY'), secret: env('LIVE_S3_SECRET'), region: env('LIVE_S3_REGION') || 'eu-central-1',
                endpoint: `https://${ref}.storage.supabase.co/storage/v1/s3`, bucket: 'live-media', force_path_style: true },
        }],
      }, { roomRecord: true });
      await admin.rpc('live_recording_save', { p_stream: room, p_path: path });
      return json({ ok: true, path });
    }
  } catch (e) {
    const err = e as Error & { status?: number; code?: string };
    console.error(`[live] ${body.action} ${err.status ?? ''} ${err.code ?? ''} ${err.message}`);
    return json({ error: 'livekit_error', detail: err.message, code: err.code ?? null }, 502);
  }

  // Jeton : la boutique publie (caméra, micro, écran), les spectateurs regardent seulement
  const identity = role === 'host' ? `host-${me!.id}-${crypto.randomUUID().slice(0, 6)}` : me ? `v-${me.id}` : `anon-${crypto.randomUUID().slice(0, 12)}`;
  const token = await jwt({
    sub: identity, name: role === 'host' ? String(chk.name ?? 'Elengi Live') : (me?.user_metadata?.full_name ?? 'Spectateur'),
    video: role === 'host'
      ? { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true }
      : { room, roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: false, hidden: true },
  }, role === 'host' ? 12 * 3600 : 6 * 3600);
  return json({ url: env('LIVEKIT_URL'), token, room, role, identity });
});
