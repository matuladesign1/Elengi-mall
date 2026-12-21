// Salle d'appel sur téléphone : la page d'appel sécurisée d'Elengi Mall transporte le son et la vidéo, avec les
// identifiants injectés (jamais dans l'adresse). Les noms et les boutons sont dessinés par l'application (call-view.tsx),
// qui donne ses ordres à la page et reçoit l'état de l'appel. La version web est dans call-room.web.tsx.
import { useImperativeHandle, useRef, type RefObject } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { WEB_URL } from '@/lib/supabase';
import type { START } from './call-session'; // le type seulement : LiveKit tourne dans la page, pas dans l'application Android

export type CallCreds = { url: string; token: string; call_id: string; kind: string };
export type CallState = Omit<typeof START, 'speaker'> & { speaker: boolean | null };
export type CallHandle = { act: (what: string, arg?: boolean) => void };
export type CallRoomProps = { creds: CallCreds; lang: string; handle: RefObject<CallHandle | null>; onState: (s: CallState) => void; onEnd: (kind: 'ended' | 'error') => void };

// L'enregistrement arrive en base64 : écrit dans un fichier, puis proposé au partage (Fichiers, WhatsApp, e-mail…)
async function saveRecording(m: { name: string; mime: string; data: string }) {
  const raw = atob(m.data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  const file = new File(Paths.cache, m.name);
  if (!file.exists) file.create();
  file.write(bytes);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: m.mime });
}

export function CallRoom({ creds, lang, handle, onState, onEnd }: CallRoomProps) {
  const web = useRef<any>(null);
  const hello = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  useImperativeHandle(handle, () => ({
    act: (what, arg) => web.current?.injectJavaScript(`window.ELENGI_DO&&window.ELENGI_DO(${JSON.stringify(what)},${JSON.stringify(arg ?? null)});true;`),
  }), []);
  return (
    <View style={{ flex: 1, backgroundColor: '#1A0009' }}>
      <WebView ref={web} source={{ uri: `${WEB_URL}/appel` }} style={{ flex: 1, backgroundColor: '#1A0009' }}
        injectedJavaScriptBeforeContentLoaded={`window.ELENGI_CALL=${JSON.stringify({ ...creds, lang, ui: 2 })};true;`} javaScriptEnabled originWhitelist={['https://*']}
        mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback mediaCapturePermissionGrantType="grant"
        // Page pas encore à la version 5.4 : elle garde ses propres boutons et l'application retire les siens
        onLoadEnd={() => setTimeout(() => { if (!hello.current) onState({ phase: 'legacy' } as CallState); }, 2500)}
        onError={() => onEnd('error')}
        onMessage={(e: any) => {
          let m: any = {};
          try { m = JSON.parse(e.nativeEvent.data || '{}'); } catch { /* message inconnu */ }
          if (m.type === 'hello') hello.current = true;
          if (m.type === 'state') onState(m.state);
          if (m.type === 'recording') saving.current = saveRecording(m).catch(() => undefined);
          if (m.type === 'ended' || m.type === 'error') saving.current.then(() => onEnd(m.type));
        }} />
    </View>
  );
}
