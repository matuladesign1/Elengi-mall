// Image d'un live sur téléphone : la page sécurisée /live/scene d'Elengi Mall transporte la vidéo (LiveKit), avec les
// identifiants injectés avant le chargement (jamais dans l'adresse). L'application dessine tout le reste par-dessus.
// La version web (navigateur, iPhone) est dans stage.web.tsx.
import { useImperativeHandle, useRef, type RefObject } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { WEB_URL } from '@/lib/supabase';

export type LiveCreds = { url: string; token: string; room?: string; role?: string };
export type LiveState = { phase: string; hasVideo?: boolean; mic?: boolean; cam?: boolean; front?: boolean; paused?: boolean; weak?: boolean; lost?: boolean; quality?: string; videoDevice?: string | null; devices?: any };
export type LiveHandle = { act: (what: string, arg?: any) => void };
export type LiveStageProps = { creds: LiveCreds; role: 'host' | 'viewer'; initial?: object; handle?: RefObject<LiveHandle | null>; onState?: (s: LiveState) => void; onEnd?: (kind: 'ended' | 'error') => void };

export function LiveStage({ creds, role, initial, handle, onState, onEnd }: LiveStageProps) {
  const web = useRef<any>(null);
  useImperativeHandle(handle, () => ({
    act: (what, arg) => web.current?.injectJavaScript(`window.ELENGI_LIVE_DO&&window.ELENGI_LIVE_DO(${JSON.stringify(what)},${JSON.stringify(arg ?? null)});true;`),
  }), []);
  return (
    <View style={{ flex: 1, backgroundColor: '#0d0d10' }}>
      <WebView ref={web} source={{ uri: `${WEB_URL}/live/scene` }} style={{ flex: 1, backgroundColor: '#0d0d10' }}
        injectedJavaScriptBeforeContentLoaded={`window.ELENGI_LIVE=${JSON.stringify({ creds, role, initial: initial ?? {} })};true;`}
        javaScriptEnabled originWhitelist={['https://*']} mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback
        mediaCapturePermissionGrantType="grant" scrollEnabled={false} bounces={false} overScrollMode="never"
        onError={() => onEnd?.('error')}
        onMessage={(e: any) => {
          let m: any = {};
          try { m = JSON.parse(e.nativeEvent.data || '{}'); } catch { /* message inconnu */ }
          if (m.type === 'state') onState?.(m.state);
          if (m.type === 'ended' || m.type === 'error') onEnd?.(m.type);
        }} />
    </View>
  );
}
