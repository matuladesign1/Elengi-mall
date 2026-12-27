// Image d'un live dans la version web : la page /live/scene d'Elengi Mall dans un cadre, identifiants envoyés par message
// (jamais dans l'adresse) à la seule origine d'Elengi Mall. Mêmes ordres et même état que sur Android (stage.tsx).
import { useEffect, useImperativeHandle, useRef } from 'react';
import { WEB_URL } from '@/lib/supabase';
import type { LiveStageProps } from './stage';

export type { LiveCreds, LiveHandle, LiveState, LiveStageProps } from './stage';

const ORIGIN = (() => { try { return new URL(WEB_URL).origin; } catch { return 'https://elengi-mall-admin.vercel.app'; } })();

export function LiveStage({ creds, role, initial, handle, onState, onEnd }: LiveStageProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const cb = useRef({ onState, onEnd });
  cb.current = { onState, onEnd };
  const send = (msg: object) => frame.current?.contentWindow?.postMessage(msg, ORIGIN);
  useImperativeHandle(handle, () => ({ act: (what, arg) => send({ type: 'elengi-live-do', what, arg: arg ?? null }) }), []);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== frame.current?.contentWindow) return;
      const m = (e.data as any)?.elengiLive;
      if (!m) return;
      if (m.type === 'ready') send({ type: 'elengi-live-init', creds, role, initial: initial ?? {} });
      if (m.type === 'state') cb.current.onState?.(m.state);
      if (m.type === 'ended' || m.type === 'error') cb.current.onEnd?.(m.type);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [creds.token]);
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0d0d10' }}>
      <iframe ref={frame} src={`${ORIGIN}/live/scene`} title="Elengi Live" allow="camera; microphone; autoplay; fullscreen"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
    </div>
  );
}
