// Salle d'appel de la version web (Safari sur iPhone, navigateurs) : LiveKit directement dans la page, micro et caméra
// demandés par le navigateur. Même séance (call-session.js) et mêmes boutons (call-view.tsx) que sur Android.
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { startCall } from './call-session';
import type { CallRoomProps, CallState } from './call-room';

export type { CallCreds, CallHandle, CallState } from './call-room';

async function saveRecording(blob: Blob) {
  const name = `appel-elengi-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${/mp4/.test(blob.type) ? 'm4a' : 'webm'}`;
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as any;
  if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file] }); return; } catch (e: any) { if (e?.name === 'AbortError') return; } }
  Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }).click();
}

export function CallRoom({ creds, handle, onState, onEnd }: CallRoomProps) {
  const stage = useRef<HTMLDivElement | null>(null);
  const local = useRef<HTMLVideoElement | null>(null);
  const call = useRef<any>(null);
  const [view, setView] = useState({ cam: false, front: true });
  const cb = useRef({ onState, onEnd });
  cb.current = { onState, onEnd };
  useImperativeHandle(handle, () => ({ act: (what, arg) => { call.current?.[what]?.(arg); } }), []);
  useEffect(() => {
    call.current = startCall(creds, {
      stage: stage.current, local: local.current,
      onChange: (s: CallState) => { setView((v) => (v.cam === s.cam && v.front === s.front ? v : { cam: s.cam, front: s.front })); cb.current.onState(s); },
      onEnd: (kind: 'ended' | 'error') => cb.current.onEnd(kind),
      onRecording: ({ blob }: { blob: Blob }) => saveRecording(blob),
    });
    return () => call.current?.close();
  }, []);
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#1A0009', overflow: 'hidden' }}>
      <style>{'.call-remote{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}'}</style>
      <div ref={stage} style={{ position: 'absolute', inset: 0 }} />
      <video ref={local} muted playsInline autoPlay hidden={!view.cam}
        style={{ position: 'absolute', top: 'calc(126px + env(safe-area-inset-top))', right: 16, width: 108, height: 156, objectFit: 'cover', borderRadius: 16, border: '1px solid rgba(255,255,255,.4)', transform: view.front ? 'scaleX(-1)' : undefined }} />
    </div>
  );
}
