// Cadeaux Elengi Live en images (sans fond) : image du site (/gifts/…) ou envoyée depuis la console (live-media/gifts/…).
// Sans image, l'emoji du cadeau reste affiché. Au repos, l'image respire et tourne doucement comme un objet en 3D.
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { pick, useApp } from '@/lib/app';
import { Avatar } from '@/components';
import { C, fs } from '@/theme';
import { WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { Text } from '@/text';

export function giftImageUrl(path?: string | null) {
  if (!path) return null;
  if (path.startsWith('/gifts/')) return `${WEB_URL}${path}`;
  return publicUrl('live-media', path);
}

export function GiftArt({ image, icon, size, alive = false }: { image?: string | null; icon?: string | null; size: number; alive?: boolean }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!alive) { a.setValue(0); return; }
    const l = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    l.start();
    return () => l.stop();
  }, [alive]);
  const uri = giftImageUrl(image);
  const style: any = alive ? { transform: [
    { perspective: 600 },
    { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.08] }) },
    { rotateY: a.interpolate({ inputRange: [0, 1], outputRange: ['-16deg', '16deg'] }) },
    { scale: a.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.07, 1] }) },
  ] } : null;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
        {uri ? <Image source={uri} style={{ width: size, height: size }} contentFit="contain" transition={120} cachePolicy="memory-disk" />
          : <Text style={{ fontSize: size * 0.72 }}>{icon}</Text>}
      </Animated.View>
    </View>
  );
}

// Charge les images des cadeaux à l'avance, pour que l'animation d'envoi parte sans attendre
export function prefetchGifts(gifts: any[]) {
  const urls = gifts.map((g) => giftImageUrl(g?.image_path)).filter(Boolean) as string[];
  if (urls.length) Image.prefetch(urls).catch(() => undefined);
}

// Animation d'un cadeau reçu (bandeau, et grand cadeau au centre pour les cadeaux premium)
export function GiftBurst({ g, onDone }: { g: any; onDone: () => void }) {
  const { t, lang } = useApp();
  const { width, height } = useWindowDimensions();
  const a = useRef(new Animated.Value(0)).current;      // bandeau et entrée du cadeau
  const spin = useRef(new Animated.Value(0)).current;   // tour en 3D
  const rays = useRef(new Animated.Value(0)).current;   // rayons de lumière
  const sparks = useRef(new Animated.Value(0)).current; // éclats
  const d = g?.data ?? {};
  const premium = d.category === 'premium' || ['rocket', 'crown', 'fullscreen', 'rain'].includes(d.animation);
  const stage = premium || !!d.image_path;
  const hold = premium ? 2800 : 1700;
  useEffect(() => {
    [a, spin, rays, sparks].forEach((v) => v.setValue(0));
    const r = Animated.loop(Animated.timing(rays, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    r.start();
    Animated.parallel([
      Animated.sequence([
        Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 10, bounciness: 11 }),
        Animated.delay(hold),
        Animated.timing(a, { toValue: 2, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.timing(spin, { toValue: 1, duration: 1300, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
      Animated.sequence([Animated.delay(240), Animated.timing(sparks, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true })]),
    ]).start(() => { r.stop(); onDone(); });
    return () => r.stop();
  }, [g?.id]);
  if (!g) return null;
  const name = pick(d.name, lang) || '';
  const show = a.interpolate({ inputRange: [0, 0.6, 1, 1.6, 2], outputRange: [0, 1, 1, 0.6, 0] });
  const size = Math.min(width * (premium ? 0.72 : 0.48), 340);
  const fly = d.animation === 'rocket'
    ? a.interpolate({ inputRange: [0, 1, 2], outputRange: [height * 0.5, 0, -height * 0.7] })
    : a.interpolate({ inputRange: [0, 1, 2], outputRange: [60, 0, -40] });
  const qty = Number(d.qty) || 1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {premium ? <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,4,18,0.55)', opacity: show }]} /> : null}
      {stage ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: height * 0.2, alignItems: 'center' }}>
          {/* Halo et rayons qui tournent derrière le cadeau */}
          <Animated.View style={{ position: 'absolute', width: size * 1.7, height: size * 1.7, top: -size * 0.35, alignItems: 'center', justifyContent: 'center', opacity: show,
            transform: [{ rotate: rays.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i} style={{ position: 'absolute', width: size * 0.16, height: size * 1.7, transform: [{ rotate: `${i * 30}deg` }], overflow: 'hidden', borderRadius: size }}>
                <LinearGradient colors={['rgba(255,214,102,0)', premium ? 'rgba(255,214,102,0.55)' : 'rgba(255,214,102,0.3)', 'rgba(255,214,102,0)']} style={{ flex: 1 }} />
              </View>
            ))}
            <View style={{ position: 'absolute', width: size * 0.95, height: size * 0.95, borderRadius: size, backgroundColor: premium ? 'rgba(255,120,190,0.28)' : 'rgba(255,170,90,0.22)' }} />
          </Animated.View>
          {/* Éclats qui partent en cercle */}
          {[...Array(12)].map((_, i) => {
            const ang = (i / 12) * Math.PI * 2; const dist = size * (0.55 + (i % 3) * 0.12);
            return (
              <Animated.View key={i} style={{ position: 'absolute', top: size * 0.45, opacity: sparks.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                transform: [{ translateX: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(ang) * dist] }) },
                  { translateY: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(ang) * dist] }) },
                  { scale: sparks.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.3, 1.1, 0.6] }) }] }}>
                <Ionicons name={i % 3 === 0 ? 'star' : i % 3 === 1 ? 'sparkles' : 'heart'} size={14 + (i % 3) * 4} color={['#FFD34D', '#FF6AB0', '#FFFFFF'][i % 3]} />
              </Animated.View>
            );
          })}
          {/* Le cadeau : arrive en tournant sur lui-même, puis respire */}
          <Animated.View style={{ opacity: show, transform: [
            { perspective: 800 }, { translateY: fly },
            { rotateY: spin.interpolate({ inputRange: [0, 1], outputRange: ['-540deg', '0deg'] }) },
            { scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.2, 1, 1.25] }) },
          ] }}>
            <GiftArt image={d.image_path} icon={d.icon} size={size} alive />
          </Animated.View>
          {/* Pluie de petits cadeaux pour les cadeaux premium */}
          {d.animation === 'rain' || d.animation === 'fullscreen' ? [...Array(10)].map((_, i) => (
            <Animated.View key={`r${i}`} style={{ position: 'absolute', top: -height * 0.2, left: (i / 10) * width + 6, opacity: show,
              transform: [{ translateY: a.interpolate({ inputRange: [0, 1, 2], outputRange: [-80, height * (0.35 + (i % 4) * 0.12), height * 0.9] }) },
                { rotate: a.interpolate({ inputRange: [0, 2], outputRange: ['0deg', `${(i % 2 ? 1 : -1) * 220}deg`] }) }] }}>
              <GiftArt image={d.image_path} icon={d.icon} size={34 + (i % 3) * 8} />
            </Animated.View>
          )) : null}
          <Animated.View style={{ marginTop: 10, alignItems: 'center', opacity: show, transform: [{ scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.6, 1, 1] }) }] }}>
            <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(20), textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8 } as any} numberOfLines={1}>{name}</Text>
            {qty > 1 ? <Text style={{ color: '#FFD34D', fontWeight: '900', fontSize: fs(30), fontStyle: 'italic', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8 } as any}>× {qty}</Text> : null}
          </Animated.View>
        </View>
      ) : null}
      {/* Bandeau : qui a envoyé quoi */}
      <Animated.View style={{ position: 'absolute', top: height * 0.14, left: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, overflow: 'hidden',
        opacity: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }), transform: [{ translateX: a.interpolate({ inputRange: [0, 1, 2], outputRange: [-260, 0, -60] }) }] }}>
        <LinearGradient colors={premium ? ['#FF2D95', '#7A2BFF'] : ['#FF5A36', '#D5053F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        <Avatar uri={publicUrl('avatars', g.avatar_path)} name={g.author} size={32} />
        <View style={{ maxWidth: width * 0.42 }}>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }} numberOfLines={1}>{g.author}</Text>
          <Text style={{ color: '#ffffffdd', fontSize: fs(12) }} numberOfLines={1}>{t('lv_sent', name, qty)}</Text>
        </View>
        <GiftArt image={d.image_path} icon={d.icon} size={40} alive />
        {qty > 1 ? <Text style={{ color: '#FFD34D', fontWeight: '900', fontSize: fs(17), fontStyle: 'italic' }}>×{qty}</Text> : null}
      </Animated.View>
    </View>
  );
}
