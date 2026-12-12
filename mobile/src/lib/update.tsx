// Nouvelle version de l'application : vérifiée à l'ouverture puis au retour dans l'application (au plus
// toutes les 3 heures). Quand une version plus récente est publiée, un bandeau apparaît en bas de l'écran
// et une notification est affichée une seule fois par version ; les deux ouvrent le téléchargement.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BUILD, useApp } from './app';
import { C, fs } from '@/theme';
import { Text } from '@/text';

export const APK_URL = 'https://github.com/matuladesign1/Elengi-mall/releases/latest/download/elengi-mall.apk';
export const RELEASES = 'https://api.github.com/repos/matuladesign1/Elengi-mall/releases/latest';
const EVERY = 3 * 3600_000;

export async function latestBuild(): Promise<number> {
  const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) return 0;
  const j = await r.json();
  return Number(String(j.tag_name ?? '').split('-').pop()) || 0;
}

export const openDownload = () => Linking.openURL(APK_URL).catch(() => undefined);

export function UpdateWatcher() {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const [latest, setLatest] = useState(0);
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (Platform.OS !== 'android' || BUILD <= 0) return;
    const check = async () => {
      if (Date.now() - last.current < EVERY) return;
      last.current = Date.now();
      try {
        const n = await latestBuild();
        if (n <= BUILD) return;
        setLatest(n);
        if ((await AsyncStorage.getItem('update_notified')) === String(n)) return;
        await AsyncStorage.setItem('update_notified', String(n));
        await Notifications.scheduleNotificationAsync({
          content: {
            title: tRef.current('update_notif_title'), body: tRef.current('update_notif_body', n),
            data: { kind: 'app_update', version: n }, sound: 'default', color: '#D5053F',
          },
          trigger: { channelId: 'general' } as any,
        }).catch(() => undefined);
      } catch { /* hors ligne : nouvel essai plus tard */ last.current = 0; }
    };
    const first = setTimeout(check, 4000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { clearTimeout(first); sub.remove(); };
  }, []);

  if (!latest || hidden) return null;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 70, zIndex: 50 }}>
      <Pressable onPress={openDownload} accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.deep, borderRadius: 16, padding: 14,
          shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
        <Ionicons name="cloud-download-outline" size={26} color={C.white} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(15) }}>{t('update_banner', latest)}</Text>
          <Text style={{ color: '#FFD6E0', fontSize: fs(13) }}>{t('update_banner_sub')}</Text>
        </View>
        <View style={{ backgroundColor: C.white, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}>
          <Text style={{ color: C.deep, fontWeight: '800', fontSize: fs(13) }}>{t('update_now')}</Text>
        </View>
        <Pressable onPress={() => setHidden(true)} hitSlop={10} accessibilityLabel={t('later')}>
          <Ionicons name="close" size={20} color="#FFD6E0" />
        </Pressable>
      </Pressable>
    </View>
  );
}
