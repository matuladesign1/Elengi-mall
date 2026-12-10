// Éléments de la discussion : heure locale de l'interlocuteur, lecteur vocal, photo, carte produit et carte de bienvenue
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { publicUrl, signedUrl } from './lib/media';
import { unitLabel, useApp } from './lib/app';
import { firstImage } from './shop';
import { C, R, fs } from './theme';
import { Text } from './text';

// Fuseau horaire par défaut d'un pays (quand la boutique n'a pas précisé le sien)
const TZ: Record<string, string> = {
  CD: 'Africa/Kinshasa', CG: 'Africa/Brazzaville', AO: 'Africa/Luanda', RW: 'Africa/Kigali', BI: 'Africa/Bujumbura', UG: 'Africa/Kampala',
  KE: 'Africa/Nairobi', TZ: 'Africa/Dar_es_Salaam', ZM: 'Africa/Lusaka', CM: 'Africa/Douala', GA: 'Africa/Libreville', CF: 'Africa/Bangui',
  SS: 'Africa/Juba', TD: 'Africa/Ndjamena', ZA: 'Africa/Johannesburg', NG: 'Africa/Lagos', GH: 'Africa/Accra', ET: 'Africa/Addis_Ababa',
  EG: 'Africa/Cairo', MA: 'Africa/Casablanca', CN: 'Asia/Shanghai', TR: 'Europe/Istanbul', AE: 'Asia/Dubai', IN: 'Asia/Kolkata',
  FR: 'Europe/Paris', BE: 'Europe/Brussels', DE: 'Europe/Berlin', IT: 'Europe/Rome', ES: 'Europe/Madrid', PT: 'Europe/Lisbon',
  GB: 'Europe/London', US: 'America/New_York', CA: 'America/Toronto', BR: 'America/Sao_Paulo', JP: 'Asia/Tokyo', KR: 'Asia/Seoul',
  VN: 'Asia/Ho_Chi_Minh', TH: 'Asia/Bangkok', MY: 'Asia/Kuala_Lumpur', PK: 'Asia/Karachi',
};
export function localTime(tz: string | null | undefined, country: string | null | undefined, lang: string) {
  const zone = tz || (country ? TZ[country] : undefined);
  if (!zone) return null;
  try { return new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: zone }); } catch { return null; }
}
export const responseLabel = (m: number | null | undefined) => {
  if (m == null) return null;
  const b: [number, string][] = [[60, '≤ 1 h'], [180, '≤ 3 h'], [360, '≤ 6 h'], [720, '≤ 12 h'], [1440, '≤ 24 h']];
  return b.find(([max]) => m <= max)?.[1] ?? '> 24 h';
};

export function Voice({ path, mine, duration }: { path: string; mine: boolean; duration?: number | null }) {
  const { t } = useApp();
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => { signedUrl('chat-media', path).then(setUrl); }, [path]);
  const player = useAudioPlayer(url ? { uri: url } : null);
  const st = useAudioPlayerStatus(player);
  const color = mine ? C.white : C.deep;
  const total = Math.round(st.duration || Number(duration) || 0);
  const progress = total ? Math.min(1, st.currentTime / total) : 0;
  return (
    <Pressable onPress={() => { if (st.playing) player.pause(); else { if (st.didJustFinish || st.currentTime >= st.duration) player.seekTo(0); player.play(); } }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 170 }} accessibilityLabel={t('play')}>
      <Ionicons name={st.playing ? 'pause-circle' : 'play-circle'} size={34} color={color} />
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,0.35)' : C.line }}>
        <View style={{ width: `${progress * 100}%`, height: 3, borderRadius: 2, backgroundColor: color }} />
      </View>
      <Text style={{ color, fontSize: fs(12.5) }}>{Math.round(st.currentTime)}″/{total}″</Text>
    </Pressable>
  );
}

export function Photo({ path, lazy, label }: { path: string; lazy?: boolean; label: string }) {
  const { t } = useApp();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState<string | undefined>();
  const [show, setShow] = useState(!lazy);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (show) signedUrl('chat-media', path).then(setUrl); }, [path, show]);
  if (!show) {
    return (
      <Pressable onPress={() => setShow(true)} style={{ width: 200, height: 120, borderRadius: 10, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <Ionicons name="image-outline" size={28} color={C.muted} />
        <Text style={{ color: C.muted, fontSize: fs(13) }}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel={t('photo')}>
        <Image source={url} style={{ width: 210, height: 210, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" transition={150} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <Image source={url} style={{ width, height }} contentFit="contain" />
          <Pressable onPress={() => setOpen(false)} hitSlop={12} style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color={C.white} />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

export function ProductBubble({ p, mine }: { p: any; mine: boolean }) {
  const { range, lang, t } = useApp();
  if (!p) return <Text style={{ color: mine ? C.white : C.muted }}>{t('unavailable')}</Text>;
  return (
    <Pressable onPress={() => router.push(`/product/${p.id}`)} style={{ flexDirection: 'row', gap: 10, width: 240, backgroundColor: C.white, borderRadius: 10, padding: 8 }}>
      <Image source={publicUrl('product-media', firstImage(p))} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ color: C.ink, fontSize: fs(13.5) }}>{p.title}</Text>
        <Text style={{ color: C.ink, fontWeight: '800' }}>{range(p.price_min, p.price_max, p.currency)}</Text>
        <Text style={{ color: C.muted, fontSize: fs(12) }}>{t('min_short', `${p.moq} ${unitLabel(p.unit, lang, p.moq)}`)}</Text>
      </View>
    </Pressable>
  );
}

// Carte du haut de la discussion : sécurité des paiements et produit discuté
export function WelcomeCard({ storeName, product, onSendProduct, onQuote, seller }: { storeName: string; product: any; onSendProduct: () => void; onQuote: () => void; seller: boolean }) {
  const { t, range, lang } = useApp();
  return (
    <View style={{ gap: 10, marginBottom: 10 }}>
      <View style={{ backgroundColor: C.goodBg, borderRadius: R.md, padding: 12, flexDirection: 'row', gap: 10 }}>
        <Ionicons name="shield-checkmark" size={22} color={C.good} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '800', color: C.good }}>{t('chat_safe_title')}</Text>
          <Text style={{ color: C.text, fontSize: fs(13) }}>{seller ? t('chat_safe_seller') : t('chat_safe_buyer', storeName)}</Text>
        </View>
      </View>
      {product && (
        <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 10, gap: 10 }}>
          <Pressable onPress={() => router.push(`/product/${product.id}`)} style={{ flexDirection: 'row', gap: 10 }}>
            <Image source={publicUrl('product-media', product.image ?? firstImage(product))} style={{ width: 70, height: 70, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={2} style={{ color: C.ink, fontSize: fs(14) }}>{product.title}</Text>
              <Text style={{ color: C.ink, fontWeight: '800', fontSize: fs(15.5) }}>{range(product.price_min, product.price_max, product.currency)}</Text>
              <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t('min_short', `${product.moq} ${unitLabel(product.unit, lang, product.moq)}`)}</Text>
            </View>
          </Pressable>
          {!seller && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={onSendProduct} style={{ flex: 1, borderRadius: R.pill, borderWidth: 1, borderColor: C.ink, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>{t('send_product')}</Text>
              </Pressable>
              <Pressable onPress={onQuote} style={{ flex: 1, borderRadius: R.pill, backgroundColor: C.brand, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ fontWeight: '700', color: C.white }}>{t('request_quote')}</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
