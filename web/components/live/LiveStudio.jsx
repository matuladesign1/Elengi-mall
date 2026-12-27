'use client';
// Elengi Live Studio (navigateur) : la boutique diffuse depuis n'importe quel téléphone, tablette ou ordinateur.
// Source « navigateur » : toute caméra que le navigateur voit (caméra avant/arrière, webcam, carte d'acquisition d'un
// appareil photo professionnel, caméra virtuelle d'OBS). Source « encodeur » : adresse RTMP ou WHIP pour OBS, vMix,
// un encodeur matériel ou un appareil photo qui diffuse lui-même. Produits, commentaires, modération et chiffres en direct.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { EFFECTS, FILTERS, QUALITIES, listDevices, startLive } from '@/lib/live-session';

let client;
const sbc = () => (client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY));
const img = (b, p) => (p ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${b}/${p}` : null);
const usd = (v) => `${(Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $US`;
const money = (v, c) => `${(Number(v) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${c === 'USD' ? '$US' : c ?? ''}`;
const clock = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const isMobile = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

async function token(stream, body) {
  const { data, error } = await sbc().functions.invoke('live-token', { body: { stream_id: stream, ...body } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); msg = j?.detail || j?.error || msg; } catch { /* réponse sans corps */ }
    throw new Error(msg === 'live_not_configured' ? 'La vidéo en direct n’est pas encore configurée sur Elengi Mall.' : msg);
  }
  return data;
}

export default function LiveStudio({ streamId, storeProducts }) {
  const video = useRef(null);
  const live = useRef(null);
  const [v, setV] = useState(null);          // live_host_view
  const [st, setSt] = useState(null);        // état de la séance vidéo
  const [devices, setDevices] = useState({ video: [], audio: [] });
  const [pick, setPick] = useState({ video: '', audio: '', quality: isMobile() ? 'medium' : 'high' });
  const [msgs, setMsgs] = useState([]);
  const [stats, setStats] = useState({});
  const [mode, setMode] = useState('browser');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState(null);
  const [say, setSay] = useState('');
  const [add, setAdd] = useState('');
  const [now, setNow] = useState(Date.now());
  const preview = useRef(null);

  const load = useCallback(async () => {
    const { data, error } = await sbc().rpc('live_host_view', { p_stream: streamId });
    if (error) { setErr(error.message); return; }
    setV(data);
    if (data?.source === 'encoder') setMode('encoder');
    if (data?.recent) setMsgs(data.recent);
    if (['ended', 'cancelled', 'banned'].includes(data?.status)) {
      const { data: r } = await sbc().rpc('live_report', { p_stream: streamId });
      setReport(r);
    }
  }, [streamId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // Commentaires, cadeaux, abonnés et produits en temps réel
  useEffect(() => {
    const ch = sbc().channel(`studio-${streamId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${streamId}` }, (p) => {
        if (p.new.kind === 'like' || p.new.kind === 'join') return;
        setMsgs((m) => [...m.slice(-199), p.new]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_messages', filter: `stream_id=eq.${streamId}` }, (p) => {
        if (p.new.hidden) setMsgs((m) => m.filter((x) => x.id !== p.new.id));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_products', filter: `stream_id=eq.${streamId}` }, () => load())
      .subscribe();
    return () => { sbc().removeChannel(ch); };
  }, [streamId, load]);

  // Présence du studio et chiffres (toutes les 20 s) ; sans signal pendant 3 min, le live est clos par le serveur
  useEffect(() => {
    if (!['live', 'paused'].includes(v?.status)) return undefined;
    const ping = () => sbc().rpc('live_host_ping', { p_stream: streamId }).then(({ data }) => { if (data) setStats(data); });
    ping();
    const t = setInterval(ping, 20000);
    return () => clearInterval(t);
  }, [v?.status, streamId]);

  useEffect(() => () => { live.current?.close(); preview.current?.getTracks().forEach((t) => t.stop()); }, []);

  async function testCamera() {
    setErr(''); setBusy('test');
    try {
      const list = await listDevices(true);
      setDevices(list);
      preview.current?.getTracks().forEach((t) => t.stop());
      const q = QUALITIES[pick.quality].preset.resolution;
      preview.current = await navigator.mediaDevices.getUserMedia({
        video: pick.video ? { deviceId: { exact: pick.video }, width: q.width, height: q.height } : { facingMode: 'user', width: q.width, height: q.height },
        audio: pick.audio ? { deviceId: { exact: pick.audio } } : true,
      });
      if (video.current) { video.current.srcObject = preview.current; video.current.muted = true; await video.current.play().catch(() => undefined); }
      setSt({ phase: 'preview', hasVideo: true });
    } catch (e) {
      setErr(e?.name === 'NotAllowedError' ? 'Autorisez la caméra et le micro dans votre navigateur (icône à gauche de l’adresse).' : `Caméra indisponible : ${e?.message ?? e}`);
    }
    setBusy('');
  }

  async function goLiveBrowser() {
    setErr(''); setBusy('go');
    try {
      const creds = await token(streamId, { role: 'host' });
      preview.current?.getTracks().forEach((t) => t.stop());
      if (video.current) video.current.srcObject = null;
      live.current = startLive(creds, {
        role: 'host', video: video.current, initial: { videoDevice: pick.video || null, audioDevice: pick.audio || null, quality: pick.quality },
        onChange: (s) => { setSt(s); if (s.devices?.video?.length) setDevices(s.devices); },
        onEnd: (k) => { if (k === 'error') setErr('La vidéo s’est coupée. Vérifiez votre connexion puis relancez.'); },
      });
      const { error } = await sbc().rpc('live_go', { p_stream: streamId });
      if (error) throw error;
      await load();
    } catch (e) { setErr(e?.message ?? String(e)); }
    setBusy('');
  }

  async function goLiveEncoder() {
    setErr(''); setBusy('go');
    const { error } = await sbc().rpc('live_go', { p_stream: streamId });
    if (error) setErr(error.message);
    await load();
    // aperçu du flux reçu de l'encodeur
    try {
      const creds = await token(streamId, { role: 'host' });
      live.current?.close();
      live.current = startLive(creds, { role: 'viewer', video: video.current, onChange: setSt });
    } catch { /* l'aperçu n'est pas indispensable */ }
    setBusy('');
  }

  async function makeIngress(input) {
    setErr(''); setBusy('ingress');
    try { await token(streamId, { action: 'ingress', input }); await load(); } catch (e) { setErr(`Accès encodeur impossible : ${e.message}`); }
    setBusy('');
  }

  async function end() {
    if (!window.confirm('Terminer le live pour tous les spectateurs ?')) return;
    setBusy('end');
    live.current?.close(); live.current = null;
    const { data, error } = await sbc().rpc('live_end', { p_stream: streamId });
    if (error) setErr(error.message); else setReport(data);
    if (v?.ingress) token(streamId, { action: 'ingress_delete' }).catch(() => undefined);
    await load();
    setBusy('');
  }

  async function pause(on) {
    await live.current?.pause(on);
    const { error } = on ? await sbc().rpc('live_pause', { p_stream: streamId }) : await sbc().rpc('live_go', { p_stream: streamId });
    if (error) setErr(error.message);
    load();
  }

  async function act(name, args) {
    setErr('');
    const { error } = await sbc().rpc(name, args);
    if (error) setErr(error.message);
  }
  const setOrder = (ids) => act('live_products_set', { p_stream: streamId, p_products: ids }).then(load);
  const ids = (v?.products ?? []).map((p) => p.id);
  const move = (i, d) => { const a = [...ids]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setOrder(a); };

  async function send(e) {
    e.preventDefault();
    if (!say.trim()) return;
    const { error } = await sbc().rpc('live_comment', { p_stream: streamId, p_body: say });
    if (error) setErr(error.message); else setSay('');
  }

  if (!v) return <p className="g-note">{err || 'Chargement du studio…'}</p>;
  const isLive = ['live', 'paused'].includes(v.status);
  const ended = ['ended', 'cancelled', 'banned'].includes(v.status);
  const since = v.started_at ? Math.max(0, Math.floor((now - Date.parse(v.started_at)) / 1000)) : 0;
  const share = `${typeof window !== 'undefined' ? window.location.origin : ''}/live/${streamId}`;

  if (ended) {
    const r = report ?? {};
    return (
      <section className="g-card">
        <div className="g-card-head"><div><h2>Rapport du live</h2><span className="g-sub">{v.title} · {v.status === 'banned' ? 'arrêté par Elengi Mall' : v.status === 'cancelled' ? 'annulé' : 'terminé'}</span></div></div>
        <div className="lv-kpis">
          {[['Durée', r.duration_s != null ? clock(r.duration_s) : '—'], ['Spectateurs uniques', r.unique_viewers ?? 0], ['Vues', r.views ?? 0], ['Pic simultané', r.peak_viewers ?? 0],
            ['Likes', r.likes ?? 0], ['Commentaires', r.comments ?? 0], ['Nouveaux abonnés', r.new_followers ?? 0], ['Cadeaux', `${r.gifts_count ?? 0} · ${r.gifts_coins ?? 0} E`],
            ['Revenus nets (cadeaux)', usd(r.gifts_net_usd)], ['Commandes', r.orders ?? 0],
            ...Object.entries(r.orders_amount ?? {}).map(([c, a]) => [`Ventes ${c}`, money(a, c)])].map(([k, x]) => (
            <div key={k}><b>{x}</b><span>{k}</span></div>
          ))}
        </div>
        <div className="lv-two">
          <div><h3 className="h3">Produits les plus consultés</h3>
            {(r.top_clicked ?? []).length ? <ol>{r.top_clicked.map((p) => <li key={p.id}>{p.title} · {p.clicks} clic(s), {p.carts} au panier</li>)}</ol> : <p className="g-note">Aucun clic sur un produit.</p>}</div>
          <div><h3 className="h3">Produits les plus vendus</h3>
            {(r.top_sold ?? []).length ? <ol>{r.top_sold.map((p) => <li key={p.id}>{p.title} · {p.qty}</li>)}</ol> : <p className="g-note">Aucune commande attribuée à ce live (achat dans les 24 h après un ajout au panier pendant le live).</p>}</div>
        </div>
        <p className="m-actions"><a className="btn" href="/vendeur/live">Retour au studio</a> <a className="m-btn" href="/vendeur/live/revenus">Mes revenus Elengi Live</a></p>
      </section>
    );
  }

  return (
    <div className="lv-studio">
      {err ? <p className="w-warn" role="alert">{err}</p> : null}
      <div className="lv-main">
        <section className="lv-stage">
          <video ref={video} autoPlay playsInline muted className={st?.front !== false && !st?.videoDevice && mode === 'browser' && isMobile() ? 'mirror' : ''} />
          <div className="lv-top">
            {isLive ? <span className="lv-badge">{v.status === 'paused' ? 'EN PAUSE' : 'EN DIRECT'} · {clock(since)}</span> : <span className="lv-badge off">PRÉPARATION</span>}
            {isLive ? <span className="lv-badge dark">👁 {stats.viewers_now ?? v.viewers_now ?? 0}</span> : null}
            {st?.weak ? <span className="lv-badge dark">Connexion faible</span> : null}
            {st?.lost ? <span className="lv-badge dark">Reconnexion…</span> : null}
          </div>
          {!st?.hasVideo ? <p className="lv-empty">{mode === 'encoder' ? (isLive ? 'En attente du flux de votre encodeur…' : 'Créez un accès encodeur, lancez la diffusion dans votre logiciel, puis passez en direct.') : 'Testez votre caméra pour voir l’aperçu.'}</p> : null}
        </section>

        <section className="g-card lv-controls">
          {!isLive ? (
            <>
              <div className="lv-tabs" role="tablist">
                <button type="button" className={mode === 'browser' ? 'on' : ''} onClick={() => setMode('browser')}>Caméra ou appareil photo</button>
                <button type="button" className={mode === 'encoder' ? 'on' : ''} onClick={() => setMode('encoder')}>Logiciel ou encodeur (OBS, RTMP, WHIP)</button>
              </div>
              {mode === 'browser' ? (
                <>
                  <p className="g-note">Toute caméra reliée à cet appareil est proposée : caméra du téléphone ou de la tablette, webcam USB, ou appareil photo professionnel branché par une carte d’acquisition HDMI/USB (il apparaît comme une caméra).</p>
                  <div className="lv-two">
                    <label className="lv-field">Caméra
                      <select value={pick.video} onChange={(e) => setPick({ ...pick, video: e.target.value })}>
                        <option value="">{isMobile() ? 'Caméra avant' : 'Caméra par défaut'}</option>
                        {devices.video.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                    </label>
                    <label className="lv-field">Micro
                      <select value={pick.audio} onChange={(e) => setPick({ ...pick, audio: e.target.value })}>
                        <option value="">Micro par défaut</option>
                        {devices.audio.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                    </label>
                    <label className="lv-field">Qualité
                      <select value={pick.quality} onChange={(e) => setPick({ ...pick, quality: e.target.value })}>
                        {Object.entries(QUALITIES).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="m-actions">
                    <button type="button" className="m-btn" onClick={testCamera} disabled={!!busy}>{busy === 'test' ? 'Ouverture…' : st?.phase === 'preview' ? 'Appliquer le choix' : 'Tester la caméra et le micro'}</button>
                    <button type="button" className="btn lv-go" onClick={goLiveBrowser} disabled={!!busy}>{busy === 'go' ? 'Connexion…' : 'Passer en direct'}</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="g-note">Pour un appareil photo professionnel, une régie ou plusieurs caméras : diffusez depuis OBS, vMix, un encodeur matériel ou directement depuis l’appareil s’il sait envoyer en RTMP. WHIP convient aux logiciels récents (latence plus faible).</p>
                  {v.ingress ? (
                    <div className="lv-ingress">
                      <label className="lv-field">Serveur ({v.ingress.input === 'whip' ? 'WHIP' : 'RTMP'})<input readOnly value={v.ingress.url} onFocus={(e) => e.target.select()} /></label>
                      {v.ingress.stream_key ? <label className="lv-field">Clé de stream (ne la partagez pas)<input readOnly value={v.ingress.stream_key} onFocus={(e) => e.target.select()} /></label> : null}
                      <p className="g-note">Dans OBS : Paramètres › Stream › Service « Personnalisé », collez le serveur{v.ingress.stream_key ? ' et la clé' : ''}, puis « Démarrer le streaming ». Revenez ici et passez en direct.</p>
                    </div>
                  ) : null}
                  <div className="m-actions">
                    <button type="button" className="m-btn" onClick={() => makeIngress('rtmp')} disabled={!!busy}>{v.ingress?.input === 'rtmp' ? 'Nouvelle clé RTMP' : 'Créer un accès RTMP'}</button>
                    <button type="button" className="m-btn" onClick={() => makeIngress('whip')} disabled={!!busy}>{v.ingress?.input === 'whip' ? 'Nouvelle adresse WHIP' : 'Créer un accès WHIP'}</button>
                    <button type="button" className="btn lv-go" onClick={goLiveEncoder} disabled={!!busy || !v.ingress}>{busy === 'go' ? 'Connexion…' : 'Passer en direct'}</button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="lv-keys">
                {mode === 'browser' && live.current ? (
                  <>
                    <button type="button" className={st?.mic ? '' : 'off'} onClick={() => live.current.mic(!st?.mic)}>{st?.mic ? '🎙 Micro' : '🔇 Micro coupé'}</button>
                    <button type="button" className={st?.cam ? '' : 'off'} onClick={() => live.current.cam(!st?.cam)}>{st?.cam ? '📷 Caméra' : '🚫 Caméra coupée'}</button>
                    {isMobile() ? <button type="button" onClick={() => live.current.flip()}>🔄 Avant / arrière</button> : null}
                    <select aria-label="Caméra" value={st?.videoDevice ?? ''} onChange={(e) => live.current.device('video', e.target.value)}>
                      <option value="">Caméra…</option>{devices.video.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                    </select>
                    <select aria-label="Qualité" value={st?.quality ?? 'high'} onChange={(e) => live.current.quality(e.target.value)}>
                      {Object.entries(QUALITIES).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}
                    </select>
                    <select aria-label="Filtre" value={st?.filter ?? 'none'} onChange={(e) => live.current.filter(e.target.value)}>
                      {Object.entries(FILTERS).map(([k, f]) => <option key={k} value={k}>{k === 'none' ? 'Sans filtre' : `Filtre : ${f.label}`}</option>)}
                    </select>
                    <select aria-label="Effet" value={st?.effect ?? 'none'} onChange={(e) => live.current.effect(e.target.value)}>
                      {Object.entries(EFFECTS).map(([k, f]) => <option key={k} value={k}>{k === 'none' ? 'Sans effet' : `Effet : ${f.label}`}</option>)}
                    </select>
                  </>
                ) : mode === 'browser' ? <button type="button" onClick={goLiveBrowser}>Reconnecter la caméra</button> : null}
                <button type="button" onClick={() => pause(v.status !== 'paused')}>{v.status === 'paused' ? '▶ Reprendre' : '⏸ Pause'}</button>
                <button type="button" className="danger" onClick={end} disabled={busy === 'end'}>Terminer le live</button>
              </div>
              <div className="lv-kpis small">
                {[['Spectateurs', stats.viewers_now ?? 0], ['Likes', stats.likes ?? v.likes ?? 0], ['Commentaires', stats.comments ?? 0], ['Abonnés gagnés', stats.new_followers ?? 0],
                  ['Cadeaux', `${stats.gifts_coins ?? 0} E`], ['Gains nets', usd(stats.gifts_net_usd)], ['Commandes', stats.orders ?? 0]].map(([k, x]) => <div key={k}><b>{x}</b><span>{k}</span></div>)}
              </div>
              <p className="g-note">Lien à partager : <a href={share} target="_blank" rel="noreferrer">{share}</a></p>
            </>
          )}
        </section>
      </div>

      <aside className="lv-side">
        <section className="g-card">
          <div className="g-card-head"><div><h2>Produits du live</h2><span className="g-sub">Épinglez un produit : il s’affiche sur l’écran des clients avec « Acheter »</span></div></div>
          <ul className="lv-prods">
            {(v.products ?? []).map((p, i) => (
              <li key={p.id} className={p.pinned ? 'pinned' : ''}>
                {p.image ? <img src={img('product-media', p.image)} alt="" /> : <span className="lv-noimg" />}
                <div><b>{p.title}</b>
                  <small>{money(p.price_min, p.currency)}{p.promo_pct ? ` · -${Math.round(p.promo_pct)} %` : ''}{p.stock != null ? ` · stock ${p.stock}` : ''}{p.featured ? ' · produit principal' : ''}</small></div>
                <span className="lv-pact">
                  <button type="button" title="Monter" onClick={() => move(i, -1)}>↑</button>
                  <button type="button" title="Descendre" onClick={() => move(i, 1)}>↓</button>
                  <button type="button" onClick={() => act('live_product_action', { p_stream: streamId, p_product: p.id, p_action: p.pinned ? 'unpin' : 'pin' }).then(load)}>{p.pinned ? 'Désépingler' : 'Épingler'}</button>
                  <button type="button" onClick={() => act('live_product_action', { p_stream: streamId, p_product: p.id, p_action: p.featured ? 'unfeature' : 'feature' }).then(load)}>{p.featured ? 'Normal' : 'Principal'}</button>
                  <button type="button" title="Retirer" onClick={() => setOrder(ids.filter((x) => x !== p.id))}>✕</button>
                </span>
              </li>
            ))}
          </ul>
          <div className="lv-add">
            <select value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Ajouter un produit">
              <option value="">Ajouter un produit…</option>
              {storeProducts.filter((p) => !ids.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <button type="button" className="m-btn" disabled={!add} onClick={() => { setOrder([...ids, add]); setAdd(''); }}>Ajouter</button>
          </div>
        </section>

        <section className="g-card lv-chat">
          <div className="g-card-head"><div><h2>Commentaires</h2></div>
            <span className="lv-mod">
              <select aria-label="Mode lent" value={String(v.moderation?.slow_s ?? 0)} onChange={(e) => act('live_moderate', { p_stream: streamId, p_action: 'slow', p_reason: e.target.value }).then(load)}>
                {[0, 5, 10, 30, 60].map((n) => <option key={n} value={n}>{n ? `Lent ${n} s` : 'Débit normal'}</option>)}
              </select>
              <label><input type="checkbox" checked={Boolean(v.moderation?.followers_only)} onChange={(e) => act('live_moderate', { p_stream: streamId, p_action: 'followers_only', p_reason: String(e.target.checked) }).then(load)} /> Abonnés seulement</label>
            </span></div>
          <ol className="lv-msgs">
            {msgs.filter((m) => m.kind !== 'join' && m.kind !== 'like').slice(-120).map((m) => (
              <li key={m.id} className={m.kind}>
                {m.kind === 'comment' ? <><b>{m.author}</b> {m.body}
                  {!m.data?.host && m.user_id ? <span className="lv-mact">
                    <button type="button" onClick={() => act('live_moderate', { p_stream: streamId, p_action: 'hide', p_message: m.id })}>Masquer</button>
                    <button type="button" onClick={() => window.confirm(`Bloquer ${m.author} dans vos lives ?`) && act('live_moderate', { p_stream: streamId, p_action: 'block', p_user: m.user_id, p_reason: 'studio' })}>Bloquer</button>
                  </span> : null}</>
                  : m.kind === 'gift' ? <><b>{m.author}</b> a envoyé {m.data?.image_path?.startsWith('/gifts/') ? <img src={m.data.image_path} alt="" width={22} height={22} style={{ verticalAlign: 'middle', objectFit: 'contain' }} /> : m.data?.icon} {m.data?.name?.fr ?? ''} × {m.data?.qty} ({m.data?.coins} E)</>
                  : m.kind === 'follow' ? <><b>{m.author}</b> suit maintenant votre boutique</>
                  : m.kind === 'product' ? <>Produit à l’écran : {m.body}</>
                  : <i>{({ started: 'Le live a commencé', paused: 'Live en pause', resumed: 'Le live reprend', ended: 'Live terminé' })[m.body] ?? m.body}</i>}
              </li>
            ))}
          </ol>
          {isLive ? (
            <form className="lv-say" onSubmit={send}>
              <input value={say} onChange={(e) => setSay(e.target.value)} maxLength={200} placeholder="Répondre aux clients…" />
              <button className="m-btn" type="submit">Envoyer</button>
            </form>
          ) : null}
          {(v.blocked_users ?? []).length ? (
            <details><summary>Personnes bloquées ({v.blocked_users.length})</summary>
              <ul>{v.blocked_users.map((b) => <li key={b.user_id}>{b.name ?? 'Client'} <button type="button" className="linkish" onClick={() => act('live_moderate', { p_stream: streamId, p_action: 'unblock', p_user: b.user_id }).then(load)}>Débloquer</button></li>)}</ul>
            </details>
          ) : null}
        </section>
      </aside>
    </div>
  );
}
