'use client';
import { useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { startLive } from '@/lib/live-session';

const img = (b, p) => (p ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${b}/${p}` : null);
const money = (v, c) => `${(Number(v) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${c === 'USD' ? '$US' : c ?? ''}`;
const APP = 'https://elengi-mall-app.vercel.app';

export default function LiveWatch({ live }) {
  const video = useRef(null);
  const [st, setSt] = useState({ phase: 'idle' });
  const [msgs, setMsgs] = useState((live.recent ?? []).filter((m) => m.kind === 'comment' || m.kind === 'gift'));
  const [viewers, setViewers] = useState(live.viewers_now ?? 0);
  const [status, setStatus] = useState(live.status);
  const [err, setErr] = useState('');

  useEffect(() => {
    const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    let session = null;
    const device = (() => { try { let d = localStorage.getItem('elengi-device'); if (!d) { d = crypto.randomUUID(); localStorage.setItem('elengi-device', d); } return d; } catch { return null; } })();
    if (['live', 'paused'].includes(live.status)) {
      db.functions.invoke('live-token', { body: { stream_id: live.id, role: 'viewer' } }).then(({ data, error }) => {
        if (error || !data?.token) { setErr('La vidéo n’est pas disponible pour le moment.'); return; }
        session = startLive(data, { role: 'viewer', video: video.current, onChange: setSt });
      });
    }
    const beat = () => db.rpc('live_heartbeat', { p_stream: live.id, p_device: device }).then(({ data }) => { if (data) { setViewers(data.viewers_now); setStatus(data.status); } });
    beat();
    const t = setInterval(beat, 20000);
    const ch = db.channel(`watch-${live.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${live.id}` }, (p) => {
        if (p.new.kind === 'comment' || p.new.kind === 'gift') setMsgs((m) => [...m.slice(-80), p.new]);
        if (p.new.kind === 'system' && p.new.body === 'ended') setStatus('ended');
      }).subscribe();
    return () => { clearInterval(t); db.removeChannel(ch); session?.close(); };
  }, [live.id, live.status]);

  return (
    <main className="lw">
      <section className="lw-stage">
        <video ref={video} autoPlay playsInline controls={false} />
        <header className="lw-top">
          {live.store?.logo_path ? <img src={img('store-assets', live.store.logo_path)} alt="" /> : null}
          <div><b>{live.store?.name}{live.store?.verified ? ' ✓' : ''}</b><small>{live.store?.followers_count ?? 0} abonnés</small></div>
          <span className={`lw-badge ${status === 'live' ? '' : 'off'}`}>{status === 'live' ? 'EN DIRECT' : status === 'paused' ? 'EN PAUSE' : status === 'scheduled' ? 'BIENTÔT' : 'TERMINÉ'}</span>
          {['live', 'paused'].includes(status) ? <span className="lw-badge dark">👁 {viewers}</span> : null}
        </header>
        {!st.hasVideo ? <p className="lw-empty">{err || (status === 'ended' ? 'Ce live est terminé.' : status === 'scheduled' ? `Ce live commence le ${new Date(live.scheduled_at).toLocaleString('fr-FR')}.` : 'Connexion à la vidéo…')}</p> : null}
        <ol className="lw-msgs">{msgs.slice(-12).map((m) => <li key={m.id}><b>{m.author}</b> {m.kind === 'gift' ? <>a envoyé {m.data?.image_path?.startsWith('/gifts/') ? <img src={m.data.image_path} alt={m.data?.name?.fr ?? ''} width={22} height={22} style={{ verticalAlign: 'middle', objectFit: 'contain' }} /> : (m.data?.icon ?? '')} × {m.data?.qty ?? 1}</> : m.body}</li>)}</ol>
      </section>
      <aside className="lw-side">
        <h1>{live.title}</h1>
        {live.description ? <p>{live.description}</p> : null}
        <a className="btn" href={`${APP}/live/${live.id}`}>Ouvrir dans l’application pour commenter, offrir un cadeau et acheter</a>
        <h2>Produits présentés</h2>
        <ul className="lw-prods">{(live.products ?? []).map((p) => (
          <li key={p.id}><a href={`/p/${p.id}`}>
            {p.image ? <img src={img('product-media', p.image)} alt="" /> : null}
            <span><b>{p.title}</b><small>{money(p.price_min, p.currency)}{p.old_price_min ? <s> {money(p.old_price_min, p.currency)}</s> : null}{p.pinned ? ' · à l’écran' : ''}</small></span>
          </a></li>
        ))}</ul>
      </aside>
    </main>
  );
}
