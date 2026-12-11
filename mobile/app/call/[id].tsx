// Appel vocal ou vidéo : l'application obtient des identifiants LiveKit auprès du serveur,
// puis ouvre l'écran d'appel sécurisé d'Elengi Mall en les y injectant (ils ne passent jamais par l'adresse).
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule } from 'expo-audio';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { callFunction, WEB_URL } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button } from '@/ui';
import { CL as C, fs } from '@/theme';
import { Text } from '@/text';

export default function Call() {
  const { id, kind = 'voice', incoming } = useLocalSearchParams<{ id: string; kind?: string; incoming?: string }>();
  const { t, lang } = useApp();
  const [creds, setCreds] = useState<{ url: string; token: string; call_id: string; kind: string } | null>(null);
  const [state, setState] = useState<'ask' | 'loading' | 'error' | 'unavailable'>(incoming ? 'ask' : 'loading');

  async function start(body: object) {
    setState('loading');
    const mic = await AudioModule.requestRecordingPermissionsAsync();
    if (kind === 'video') await ImagePicker.requestCameraPermissionsAsync();
    if (!mic.granted) { setState('error'); return; }
    const { data, error } = await callFunction('call-token', body);
    if (error) { setState(error === 'not_configured' ? 'unavailable' : 'error'); return; }
    setCreds(data);
  }
  useEffect(() => { if (!incoming) start({ conversation_id: id, kind }); }, []);
  const end = async () => {
    const callId = creds?.call_id ?? (incoming ? id : null);
    if (callId) await callFunction('call-token', { call_id: callId, action: 'end' });
    router.back();
  };

  if (creds) {
    const inject = `window.ELENGI_CALL=${JSON.stringify({ ...creds, lang })};true;`;
    return (
      <WebView source={{ uri: `${WEB_URL}/appel` }} style={{ flex: 1, backgroundColor: '#1A0009' }}
        injectedJavaScriptBeforeContentLoaded={inject} javaScriptEnabled originWhitelist={['https://*']}
        mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback mediaCapturePermissionGrantType="grant"
        onMessage={(e) => { const msg = JSON.parse(e.nativeEvent.data || '{}'); if (msg.type === 'ended' || msg.type === 'error') end(); }} />
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.deep, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 18 }}>
      <Text style={{ color: C.white, fontSize: fs(22), fontWeight: '800', textAlign: 'center' }}>
        {incoming ? t('incoming_call') : t(kind === 'video' ? 'call_video' : 'call_voice')}
      </Text>
      {state === 'loading' && <ActivityIndicator color={C.white} size="large" />}
      {state === 'unavailable' && <Text style={{ color: C.white, textAlign: 'center' }}>{t('service_soon')}</Text>}
      {state === 'error' && <Text style={{ color: C.white, textAlign: 'center' }}>{t('error')}</Text>}
      {state === 'ask' ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button kind="danger" title={t('decline')} onPress={async () => { await callFunction('call-token', { call_id: id, action: 'decline' }); router.back(); }} />
          <Button title={t('accept')} onPress={() => start({ call_id: id })} />
        </View>
      ) : (
        <Button kind="ghost" title={t('cancel')} onPress={end} />
      )}
    </View>
  );
}
