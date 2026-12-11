// Scanner un code QR : les liens Elengi Mall (produit, boutique) s'ouvrent dans l'application ;
// tout autre lien est montré avant d'être ouvert.
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/lib/app';
import { EmptyState, PrimaryButton, tap } from '@/components';
import { CL as C, R, fs, barStyle } from '@/theme';
import { Text } from '@/text';

const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';

export default function Scan() {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [perm, requestPerm] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [other, setOther] = useState<string | null>(null);
  const [camError, setCamError] = useState(false);
  const done = useRef(false);
  useEffect(() => { setStatusBarStyle('light'); return () => setStatusBarStyle(barStyle()); }, []);

  function onCode({ data }: { data: string }) {
    if (done.current || !data) return;
    const product = data.match(new RegExp(`/p/${UUID}`, 'i'));
    const store = data.match(new RegExp(`/b/${UUID}`, 'i'));
    if (product || store || data.startsWith('elengimall://')) {
      done.current = true; tap();
      if (product) router.replace(`/product/${product[1]}`);
      else if (store) router.replace(`/store/${store[1]}`);
      else router.replace(data.replace('elengimall://', '/') as any);
      return;
    }
    if (!other) { tap(); setOther(data); }
  }

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: C.white, paddingTop: insets.top + 12 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 12 }}><Ionicons name="close" size={28} color={C.ink} /></Pressable>
        <EmptyState icon="qr-code-outline" title={t('camera_needed')} text={t('scan_camera_sub')} action={t('allow')} onAction={requestPerm} />
      </View>
    );
  }
  const frame = width * 0.68;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={{ flex: 1 }} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onCode}
        onCameraReady={() => setCamError(false)} onMountError={() => setCamError(true)} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={C.white} />
          </Pressable>
          <Pressable onPress={() => setTorch(!torch)} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={21} color={C.white} />
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          {camError ? (
            <View style={{ alignItems: 'center', gap: 10, paddingHorizontal: 34 }}>
              <Ionicons name="camera-outline" size={44} color={C.white} />
              <Text style={{ color: C.white, fontSize: fs(16), fontWeight: '800', textAlign: 'center' }}>{t('camera_unavailable')}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: fs(14), textAlign: 'center' }}>{t('scan_unavailable_sub')}</Text>
            </View>
          ) : (
            <>
              <View style={{ width: frame, height: frame, borderRadius: 18, borderWidth: 3, borderColor: C.white }} />
              <Text style={{ color: C.white, fontSize: fs(15), textAlign: 'center', paddingHorizontal: 30 }}>{t('scan_hint')}</Text>
            </>
          )}
        </View>
        <View style={{ paddingBottom: insets.bottom + 24, alignItems: 'center' }}>
          <Pressable onPress={() => router.replace('/photo-search')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: R.pill, paddingHorizontal: 16, paddingVertical: 10 }}>
            <Ionicons name="camera-outline" size={18} color={C.white} />
            <Text style={{ color: C.white, fontWeight: '700' }}>{t('photo_search')}</Text>
          </Pressable>
        </View>
      </View>
      {other && (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 90, backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 10 }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>{t('scan_other')}</Text>
          <Text style={{ color: C.text }} numberOfLines={3} selectable>{other}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PrimaryButton title={t('cancel')} tone="outline" style={{ flex: 1 }} onPress={() => setOther(null)} />
            {/^https?:\/\//i.test(other) && <PrimaryButton title={t('open_link')} style={{ flex: 1 }} onPress={() => Linking.openURL(other)} />}
          </View>
        </View>
      )}
    </View>
  );
}
