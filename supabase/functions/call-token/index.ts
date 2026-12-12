// ELENGI · Appels vocaux et vidéo (LiveKit). Secrets : LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.
// POST { conversation_id, kind }  → lance un appel   ·  POST { call_id } → rejoint
// POST { call_id, action: 'end' | 'decline' } → termine ou refuse
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data: u } = await db.auth.getUser(auth.replace('Bearer ', ''));
  const me = u.user;
  if (!me) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  const now = new Date().toISOString();
  const configured = Boolean(env('LIVEKIT_URL') && env('LIVEKIT_API_KEY') && env('LIVEKIT_API_SECRET'));

  if (body.call_id) {
    const { data: call } = await db.from('calls').select('*').eq('id', body.call_id).maybeSingle(); // parties uniquement
    if (!call) return json({ error: 'not_found' }, 404);
    if (body.action === 'end' || body.action === 'decline') {
      const answered = call.answered_at ? new Date(call.answered_at).getTime() : null;
      await admin.from('calls').update({
        status: body.action === 'decline' ? 'declined' : answered ? 'ended' : 'missed',
        ended_at: now, duration_seconds: answered ? Math.round((Date.now() - answered) / 1000) : 0,
      }).eq('id', call.id).in('status', ['ringing', 'active']);
      return json({ ok: true });
    }
    if (!configured) return json({ error: 'calls_not_configured' }, 503);
    // Appel qui sonne depuis plus d'une minute (l'appelant a quitté sans raccrocher) : compté comme manqué
    if (call.status === 'ringing' && call.started_at && Date.now() - Date.parse(call.started_at) > 60_000) {
      await admin.from('calls').update({ status: 'missed', ended_at: now, duration_seconds: 0 }).eq('id', call.id).eq('status', 'ringing');
      return json({ error: 'call_finished' }, 410);
    }
    if (['ended', 'missed', 'declined', 'failed'].includes(call.status)) return json({ error: 'call_finished' }, 410);
    if (call.status === 'ringing' && call.caller_id !== me.id) {
      await admin.from('calls').update({ status: 'active', answered_at: now }).eq('id', call.id);
    }
    return json(await credentials(me, call.id, call.kind));
  }

  if (!configured) return json({ error: 'calls_not_configured' }, 503);
  const { data: conv } = await db.from('conversations').select('id, stores(calls_enabled)').eq('id', body.conversation_id).maybeSingle();
  if (!conv) return json({ error: 'not_found' }, 404);
  if ((conv as { stores?: { calls_enabled?: boolean } }).stores?.calls_enabled === false) return json({ error: 'calls_disabled' }, 403);
  const kind = body.kind === 'video' ? 'video' : 'voice';
  const { data: call, error } = await db.from('calls').insert({ conversation_id: conv.id, caller_id: me.id, kind }).select().single();
  if (error) return json({ error: error.message }, 400);
  await admin.from('calls').update({ room_name: call.id }).eq('id', call.id);
  await admin.from('messages').insert({ conversation_id: conv.id, sender_id: me.id, kind: 'call', call_id: call.id, body: kind });
  return json(await credentials(me, call.id, kind));
});

async function credentials(me: { id: string; user_metadata?: { full_name?: string } }, room: string, kind: string) {
  const enc = new TextEncoder();
  const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const t = Math.floor(Date.now() / 1000);
  const head = b64(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const claims = b64(enc.encode(JSON.stringify({
    iss: env('LIVEKIT_API_KEY'), sub: me.id, name: me.user_metadata?.full_name ?? 'ELENGI', nbf: t - 10, exp: t + 3600,
    video: { room, roomJoin: true, canPublish: true, canSubscribe: true },
  })));
  const key = await crypto.subtle.importKey('raw', enc.encode(env('LIVEKIT_API_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${claims}`)));
  return { url: env('LIVEKIT_URL'), token: `${head}.${claims}.${b64(sig)}`, call_id: room, kind };
}
