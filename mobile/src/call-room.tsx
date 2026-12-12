// Salle d'appel sur téléphone : l'écran d'appel sécurisé d'Elengi Mall, avec les identifiants injectés
// dans la page (ils ne passent jamais par l'adresse). La version web est dans call-room.web.tsx.
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { WEB_URL } from '@/lib/supabase';

export type CallCreds = { url: string; token: string; call_id: string; kind: string };

export function CallRoom({ creds, lang, onEnd }: { creds: CallCreds; lang: string; onEnd: () => void }) {
  const inject = `window.ELENGI_CALL=${JSON.stringify({ ...creds, lang })};true;`;
  return (
    <View style={{ flex: 1, backgroundColor: '#1A0009' }}>
      <WebView source={{ uri: `${WEB_URL}/appel` }} style={{ flex: 1, backgroundColor: '#1A0009' }}
        injectedJavaScriptBeforeContentLoaded={inject} javaScriptEnabled originWhitelist={['https://*']}
        mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback mediaCapturePermissionGrantType="grant"
        onMessage={(e) => {
          let msg: any = {};
          try { msg = JSON.parse(e.nativeEvent.data || '{}'); } catch { /* message inconnu */ }
          if (msg.type === 'ended' || msg.type === 'error') onEnd();
        }} />
    </View>
  );
}
