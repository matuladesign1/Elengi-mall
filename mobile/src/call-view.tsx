// Habillage des écrans d'appel : fond framboise, grand nom, boutons ronds translucides, comme l'écran d'appel d'un
// iPhone. Uniquement l'affichage ; le déroulé de l'appel est dans app/call/[id].tsx.
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { C, fs, sz } from '@/theme';
import { Text } from '@/text';
import { tap } from '@/components';

const DARK = '#1A0009';
const GLASS = ['rgba(255,255,255,0.24)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0.05)'] as const;
const LINE = 'rgba(255,255,255,0.26)';
export const HANG = '#E5352F';
export const ANSWER = '#1E9E5A';

export const callClock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};

export const CallBackdrop = () => <Image source={require('../assets/call-bg.jpg')} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="cover" accessibilityElementsHidden />;

// Pendant un appel vidéo : deux voiles sombres pour lire le nom et les boutons par-dessus l'image
export const VideoShade = () => (
  <LinearGradient pointerEvents="none" colors={['rgba(12,2,6,0.62)', 'rgba(12,2,6,0)', 'rgba(12,2,6,0)', 'rgba(8,1,4,0.8)']} locations={[0, 0.26, 0.64, 1]} style={StyleSheet.absoluteFill} />
);

export function Pill({ children, icon, app, tone = 'glass', onPress }: { children: ReactNode; icon?: any; app?: boolean; tone?: 'glass' | 'rec'; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={{ alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingRight: 14, paddingLeft: app || icon ? 7 : 14, borderRadius: 999, borderWidth: 1,
        backgroundColor: tone === 'rec' ? 'rgba(229,53,47,0.34)' : 'rgba(255,255,255,0.12)', borderColor: tone === 'rec' ? 'rgba(255,140,135,0.5)' : 'rgba(255,255,255,0.18)' }}>
      {app && <Image source={require('../assets/icon.png')} style={{ width: 22, height: 22, borderRadius: 6 }} />}
      {icon && <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }}><Ionicons name={icon} size={14} color={C.white} /></View>}
      <Text style={{ flexShrink: 1, color: C.white, fontSize: fs(15), fontWeight: '600' }} numberOfLines={1}>{children}</Text>
    </Pressable>
  );
}

// Nom, boutique ou pays, état de l'appel. « small » : pendant la vidéo
export function CallHead({ name, sub, verified, status, hint, small }: { name: string; sub?: string; verified?: boolean; status: string; hint?: string; small?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: small ? 2 : 6 }}>
      <Text style={{ color: C.white, fontSize: sz(small ? 22 : 36), fontWeight: '600', letterSpacing: small ? -0.2 : -0.7, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header">{name}</Text>
      {sub && !small ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
          <Text style={{ flexShrink: 1, color: 'rgba(255,255,255,0.78)', fontSize: fs(18) }} numberOfLines={1}>{sub}</Text>
          {verified && <Ionicons name="checkmark-circle" size={18} color="#6FA1FF" />}
        </View>
      ) : null}
      <Text style={{ marginTop: small ? 0 : 4, color: C.white, fontSize: fs(18), fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' }} accessibilityLiveRegion="polite">{status}</Text>
      {hint ? <Text style={{ color: '#FFD6E0', fontSize: fs(15), textAlign: 'center' }}>{hint}</Text> : null}
    </View>
  );
}

// Taille des boutons : cinq de front pendant la vidéo, trois sinon ; plus petits sur un téléphone court
function useKey(small?: boolean, bare?: boolean) {
  const { width, height } = useWindowDimensions();
  const size = bare ? Math.min(sz(58), (width - 40) / 5 - 8) : sz(small ? 58 : height < 620 ? 56 : height < 720 ? 62 : 76);
  return { size, width: bare ? size + 6 : Math.min(size + 44, (width - 40) / 3) };
}

// Bouton rond. « on » : actif (blanc) ; « fill » : raccrocher, répondre
export function CallKey({ icon, label, on, fill, disabled, onPress, small, turn, hideLabel }: {
  icon: any; label: string; on?: boolean; fill?: string; disabled?: boolean; onPress: () => void; small?: boolean; turn?: boolean; hideLabel?: boolean;
}) {
  const { size, width } = useKey(small, hideLabel);
  const fg = on ? DARK : C.white;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} hitSlop={4} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: !!on }}
      style={({ pressed }: any) => ({ width, alignItems: 'center', gap: 7, opacity: disabled ? 0.38 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: fill ? 0 : 1, borderColor: on ? C.white : LINE, backgroundColor: fill ?? (on ? C.white : 'transparent') }}>
        {!fill && !on && <LinearGradient colors={GLASS} locations={[0, 0.52, 1]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
        <Ionicons name={icon} size={size * (fill ? 0.44 : 0.37)} color={fg} style={turn ? { transform: [{ rotate: '135deg' }] } : undefined} />
      </View>
      {!hideLabel && <Text style={{ color: 'rgba(255,255,255,0.94)', fontSize: fs(14), fontWeight: '500', textAlign: 'center' }} numberOfLines={2}>{label}</Text>}
    </Pressable>
  );
}
export const KeyRow = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start' }}>{children}</View>;

// Initiales de l'appelant, avec deux ondes tant que le téléphone sonne
export function Ringing({ name }: { name: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'E';
  const size = sz(112);
  const wave = (from: number) => {
    const p = Animated.modulo(Animated.add(a, from), 1);
    return { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }), transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }] };
  };
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }} accessibilityElementsHidden>
      {[0, 0.5].map((d) => <Animated.View key={d} style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)' }, wave(d)]} />)}
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' }}>
        <LinearGradient colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0.06)']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
        <Text style={{ color: C.white, fontSize: sz(40), fontWeight: '600' }}>{initials}</Text>
      </View>
    </View>
  );
}

// Demande d'enregistrement de l'autre personne : rien n'est enregistré sans « Autoriser »
export function AskCard({ text, yes, no, onAnswer }: { text: string; yes: string; no: string; onAnswer: (ok: boolean) => void }) {
  const button = (label: string, ok: boolean) => (
    <Pressable onPress={() => onAnswer(ok)} accessibilityRole="button" style={{ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: ok ? '#1A7F49' : C.paper }}>
      <Text style={{ color: ok ? C.white : C.ink, fontSize: fs(16), fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: C.white, borderRadius: 22, padding: 16, gap: 14 }} accessibilityLiveRegion="assertive">
      <Text style={{ color: C.ink, fontSize: fs(17), fontWeight: '600', textAlign: 'center' }}>{text}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>{button(no, false)}{button(yes, true)}</View>
    </View>
  );
}

export const CallNote = ({ text }: { text: string }) => (
  <View style={{ alignSelf: 'center', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: 'rgba(12,2,6,0.78)' }} accessibilityLiveRegion="assertive">
    <Text style={{ color: C.white, fontSize: fs(15), fontWeight: '600', textAlign: 'center' }}>{text}</Text>
  </View>
);
