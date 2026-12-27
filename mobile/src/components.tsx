// Éléments d'interface partagés : pressions animées, en-têtes en dégradé, barre de recherche, onglets à soulignement
// glissant, puces, cases à cocher, compteurs, lignes de réglages, squelettes de chargement, pastilles, avatar, messages éphémères.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { C, G, R, float, shadow, fs, lh } from './theme';
import { useApp } from './lib/app';
import { Text, TextInput } from './text';

const APressable = Animated.createAnimatedComponent(Pressable);
export const tap = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined); };

// Bouton qui s'enfonce légèrement sous le doigt
export function PressScale({ children, onPress, onLongPress, style, scale = 0.96, disabled, label, role = 'button', hitSlop, haptic }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; scale?: number;
  disabled?: boolean; label?: string; role?: any; hitSlop?: number; haptic?: boolean;
}) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (n: number) => Animated.spring(v, { toValue: n, useNativeDriver: true, speed: 50, bounciness: 7 }).start();
  return (
    <APressable onPress={() => { if (haptic) tap(); onPress?.(); }} onLongPress={onLongPress} disabled={disabled}
      onPressIn={() => to(scale)} onPressOut={() => to(1)} accessibilityRole={role} accessibilityLabel={label} hitSlop={hitSlop}
      style={[style, { transform: [{ scale: v }] }, disabled && { opacity: 0.5 }]}>
      {children}
    </APressable>
  );
}

export function GradientHeader({ children, style, colors = G.header }: { children: ReactNode; style?: StyleProp<ViewStyle>; colors?: readonly [string, string] }) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient colors={colors as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ paddingTop: insets.top + 6 }, style]}>
      {children}
    </LinearGradient>
  );
}

// Texte d'aide qui change en glissant (recherches les plus fréquentes)
function RotatingHint({ items, color }: { items: string[]; color: string }) {
  const [i, setI] = useState(0);
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (items.length < 2) return;
    const h = setInterval(() => {
      Animated.timing(a, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setI((n) => (n + 1) % items.length);
        Animated.timing(a, { toValue: 1, duration: 260, useNativeDriver: true }).start();
      });
    }, 3600);
    return () => clearInterval(h);
  }, [items.length]);
  return (
    <Animated.Text numberOfLines={1} style={{ flex: 1, color, fontSize: fs(15), opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      {items[i % Math.max(items.length, 1)] ?? ''}
    </Animated.Text>
  );
}

export function SearchBar({ placeholder, hints, onPress, value, onChangeText, onSubmit, onCamera, onMic, listening, autoFocus, button, buttonLabel, style }: {
  placeholder: string; hints?: string[]; onPress?: () => void; value?: string; onChangeText?: (v: string) => void; onSubmit?: () => void;
  onCamera?: () => void; onMic?: () => void; listening?: boolean; autoFocus?: boolean; button?: boolean; buttonLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const { t } = useApp();
  const readOnly = !!onPress;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', height: 44, backgroundColor: C.white, borderRadius: R.pill, paddingLeft: 12, paddingRight: button ? 4 : 10, gap: 8, borderWidth: 1.5, borderColor: C.brand }, style]}>
      {onCamera ? (
        <Pressable onPress={onCamera} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('photo_search')}>
          <Ionicons name="camera-outline" size={22} color={C.text} />
        </Pressable>
      ) : <Ionicons name="search" size={19} color={C.muted} />}
      {readOnly ? (
        <Pressable onPress={onPress} style={{ flex: 1, height: '100%', justifyContent: 'center' }} accessibilityRole="search">
          {hints && hints.length ? <RotatingHint items={hints} color={C.muted} /> : <Text numberOfLines={1} style={{ color: C.muted, fontSize: fs(15) }}>{placeholder}</Text>}
        </Pressable>
      ) : (
        <TextInput value={value} onChangeText={onChangeText} onSubmitEditing={onSubmit} returnKeyType="search" autoFocus={autoFocus}
          placeholder={listening ? '…' : placeholder} placeholderTextColor={listening ? C.brand : C.muted}
          style={{ flex: 1, fontSize: fs(16), color: C.ink, paddingVertical: 0 }} />
      )}
      {onMic && (
        <Pressable onPress={onMic} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('voice_search')}>
          <Ionicons name={listening ? 'stop-circle' : 'mic-outline'} size={22} color={listening ? C.brand : C.text} />
        </Pressable>
      )}
      {button && (
        <PressScale onPress={onPress ?? onSubmit} label={buttonLabel}>
          <LinearGradient colors={G.button as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 36, borderRadius: R.pill, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
            <Ionicons name="search" size={17} color={C.white} />
            {buttonLabel ? <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(14.5) }}>{buttonLabel}</Text> : null}
          </LinearGradient>
        </PressScale>
      )}
    </View>
  );
}

// Onglets dont le soulignement glisse vers l'onglet choisi
export function TopTabs({ items, value, onChange, tone = 'dark', style, size = 16, scroll }: {
  items: { key: string; label: string; icon?: any }[]; value: string; onChange: (k: string) => void; tone?: 'dark' | 'light';
  style?: StyleProp<ViewStyle>; size?: number; scroll?: boolean;
}) {
  const [box, setBox] = useState<Record<string, { x: number; w: number }>>({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const b = box[value];
    if (!b) return;
    Animated.parallel([
      Animated.spring(x, { toValue: b.x + b.w * 0.2, useNativeDriver: false, speed: 18, bounciness: 6 }),
      Animated.spring(w, { toValue: b.w * 0.6, useNativeDriver: false, speed: 18, bounciness: 6 }),
    ]).start();
  }, [value, box]);
  const fg = tone === 'light' ? C.white : C.ink, dim = tone === 'light' ? 'rgba(255,255,255,0.78)' : C.muted;
  const row = (
    <View style={[{ flexDirection: 'row' }, !scroll && { justifyContent: 'space-between' }]}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => { if (!on) tap(); onChange(it.key); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onLayout={(e) => { const { x: lx, width } = e.nativeEvent.layout; setBox((bx) => (bx[it.key]?.x === lx && bx[it.key]?.w === width ? bx : { ...bx, [it.key]: { x: lx, w: width } })); }}
            style={{ paddingHorizontal: scroll ? 14 : 6, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 4, flexGrow: scroll ? 0 : 1, justifyContent: 'center' }}>
            {it.icon && <Ionicons name={it.icon} size={size - 1} color={on ? fg : dim} />}
            <Text style={{ fontSize: fs(on ? size + 1 : size), fontWeight: on ? '800' : '600', color: on ? fg : dim }} numberOfLines={1}>{it.label}</Text>
          </Pressable>
        );
      })}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 2, height: 3, borderRadius: 2, backgroundColor: fg, left: x, width: w }} />
    </View>
  );
  return scroll
    ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={style}>{row}</ScrollView>
    : <View style={style}>{row}</View>;
}

export function Chips({ items, value, onChange, style, soft }: {
  items: { key: string; label: string; icon?: any; iconColor?: string }[]; value: string; onChange: (k: string) => void; style?: StyleProp<ViewStyle>; soft?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={style} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <PressScale key={it.key} onPress={() => { if (!on) tap(); onChange(it.key); }} role="tab" label={it.label}
            style={soft
              ? { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 15, paddingVertical: 8, borderRadius: R.pill, backgroundColor: on ? C.white : '#F2F2F3', borderWidth: 1.4, borderColor: on ? C.ink : '#F2F2F3' }
              : { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderRadius: R.pill, backgroundColor: on ? C.blush : C.white, borderWidth: 1, borderColor: on ? C.brand : C.line }}>
            {it.icon && <Ionicons name={it.icon} size={15} color={it.iconColor ?? (on && !soft ? C.brand : C.text)} />}
            <Text style={{ color: soft ? C.ink : on ? C.brand : C.text, fontWeight: on ? '800' : '600', fontSize: fs(14) }}>{it.label}</Text>
          </PressScale>
        );
      })}
    </ScrollView>
  );
}

export function Checkbox({ value, onChange, size = 22, label }: { value: boolean; onChange: (v: boolean) => void; size?: number; label?: string }) {
  const s = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => { Animated.spring(s, { toValue: value ? 1 : 0, useNativeDriver: true, speed: 40, bounciness: 10 }).start(); }, [value]);
  return (
    <Pressable onPress={() => { tap(); onChange(!value); }} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: value }} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: value ? 0 : 1.5, borderColor: '#B9AEB3', alignItems: 'center', justifyContent: 'center', backgroundColor: C.white }}>
      <Animated.View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', transform: [{ scale: s }], opacity: s }}>
        <Ionicons name="checkmark" size={size * 0.68} color={C.white} />
      </Animated.View>
    </Pressable>
  );
}

// Quantité : boutons − / + et saisie libre, jamais sous le minimum
export function Stepper({ value, min = 1, max = 10_000_000, onChange, small }: { value: number; min?: number; max?: number; onChange: (v: number) => void; small?: boolean }) {
  const { t } = useApp();
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const set = (n: number) => { const v = Math.max(min, Math.min(max, Math.floor(n) || min)); setTxt(String(v)); if (v !== value) { tap(); onChange(v); } };
  const h = small ? 30 : 36;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: R.sm, height: h, backgroundColor: C.white }}>
      <Pressable onPress={() => set(value - 1)} disabled={value <= min} style={{ width: h, height: '100%', alignItems: 'center', justifyContent: 'center', opacity: value <= min ? 0.35 : 1 }} accessibilityLabel={t('decrease')}>
        <Ionicons name="remove" size={18} color={C.ink} />
      </Pressable>
      <TextInput value={txt} onChangeText={(v) => setTxt(v.replace(/[^0-9]/g, ''))} onEndEditing={() => set(Number(txt))} keyboardType="number-pad"
        style={{ width: Math.max(44, 18 + txt.length * fs(10)), textAlign: 'center', fontWeight: '700', fontSize: fs(15), color: C.ink, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.line, height: '100%', paddingVertical: 0 }} />
      <Pressable onPress={() => set(value + 1)} style={{ width: h, height: '100%', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={t('increase')}>
        <Ionicons name="add" size={18} color={C.ink} />
      </Pressable>
    </View>
  );
}

export function Row({ icon, label, sub, value, onPress, danger, right, last, iconColor }: {
  icon?: any; label: string; sub?: string; value?: string; onPress?: () => void; danger?: boolean; right?: ReactNode; last?: boolean; iconColor?: string;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: pressed ? C.paper : C.white }, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line }]}>
      {icon && <Ionicons name={icon} size={22} color={danger ? C.danger : iconColor ?? C.text} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: fs(15.5), color: danger ? C.danger : C.ink }}>{label}</Text>
        {sub ? <Text style={{ fontSize: fs(13), color: C.muted }}>{sub}</Text> : null}
      </View>
      {value ? <Text style={{ fontSize: fs(14.5), color: C.muted, maxWidth: '45%' }} numberOfLines={1}>{value}</Text> : null}
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={C.faint} /> : null)}
    </Pressable>
  );
}

export function Group({ children, title, style }: { children: ReactNode; title?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 10 }, style]}>
      {title ? <Text style={{ fontSize: fs(13), color: C.muted, fontWeight: '700', paddingHorizontal: 16, paddingBottom: 6 }}>{title}</Text> : null}
      <View style={{ backgroundColor: C.white, borderRadius: R.md, marginHorizontal: 12, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

export function Card({ children, title, action, onAction, style }: { children: ReactNode; title?: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 12, marginHorizontal: 12, marginTop: 10 }, style]}>
      {title ? (
        <Pressable onPress={onAction} disabled={!onAction} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink, flexShrink: 1 }}>{title}</Text>
          {onAction ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {action ? <Text style={{ color: C.muted, fontSize: fs(14) }}>{action}</Text> : null}
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </View>
          ) : null}
        </Pressable>
      ) : null}
      {children}
    </View>
  );
}

// Squelette de chargement qui « respire »
export function Skeleton({ w, h, r = 8, style }: { w?: number | string; h: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.5, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return <Animated.View style={[{ width: w as any, height: h, borderRadius: r, backgroundColor: '#ECE6E9', opacity: a }, style]} />;
}

export function GridSkeleton({ width, n = 6 }: { width: number; n?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8 }}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={{ width, backgroundColor: C.white, borderRadius: R.md, overflow: 'hidden', paddingBottom: 10, gap: 8 }}>
          <Skeleton w="100%" h={width} r={0} />
          <Skeleton w="85%" h={12} style={{ marginHorizontal: 8 }} />
          <Skeleton w="55%" h={16} style={{ marginHorizontal: 8 }} />
          <Skeleton w="40%" h={11} style={{ marginHorizontal: 8 }} />
        </View>
      ))}
    </View>
  );
}

export function ListSkeleton({ n = 6 }: { n?: number }) {
  return (
    <View style={{ gap: 1 }}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: C.white, alignItems: 'center' }}>
          <Skeleton w={50} h={50} r={25} />
          <View style={{ flex: 1, gap: 8 }}><Skeleton w="60%" h={13} /><Skeleton w="85%" h={11} /></View>
        </View>
      ))}
    </View>
  );
}

// Pastille rouge qui rebondit quand le nombre change
export function Badge({ n, style, dot }: { n: number; style?: StyleProp<ViewStyle>; dot?: boolean }) {
  const s = useRef(new Animated.Value(n > 0 ? 1 : 0)).current;
  useEffect(() => {
    if (n > 0) { s.setValue(0.4); Animated.spring(s, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 14 }).start(); }
    else s.setValue(0);
  }, [n]);
  if (n <= 0) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -4, right: -10, minWidth: dot ? 9 : 18, height: dot ? 9 : 18, borderRadius: 9, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: dot ? 0 : 4, borderWidth: 1.5, borderColor: C.white, transform: [{ scale: s }] }, style]}>
      {!dot && <Text style={{ color: C.white, fontSize: fs(10.5), fontWeight: '800' }}>{n > 99 ? '99+' : n}</Text>}
    </Animated.View>
  );
}

export function Avatar({ uri, name, size = 46, online, verified, square }: { uri?: string; name?: string | null; size?: number; online?: boolean; verified?: boolean; square?: boolean }) {
  const initials = (name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'E';
  const r = square ? 10 : size / 2;
  return (
    <View style={{ width: size, height: size }}>
      {uri ? <Image source={uri} style={{ width: size, height: size, borderRadius: r, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line }} contentFit="cover" transition={120} />
        : (
          <View style={{ width: size, height: size, borderRadius: r, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.deep, fontWeight: '800', fontSize: size * 0.36 }}>{initials}</Text>
          </View>
        )}
      {online && <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.26, height: size * 0.26, borderRadius: size, backgroundColor: C.online, borderWidth: 2, borderColor: C.white }} />}
      {verified && (
        <View style={{ position: 'absolute', right: -2, bottom: -2, backgroundColor: C.white, borderRadius: 10 }}>
          <Ionicons name="shield-checkmark" size={size * 0.34} color={C.blue} />
        </View>
      )}
    </View>
  );
}

export function EmptyState({ icon = 'cube-outline', title, text, action, onAction }: { icon?: any; title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 10 }}>
      <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={40} color={C.brand} />
      </View>
      <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink, textAlign: 'center' }}>{title}</Text>
      {text ? <Text style={{ fontSize: fs(14.5), color: C.muted, textAlign: 'center', lineHeight: lh(20) }}>{text}</Text> : null}
      {action && onAction ? (
        <PressScale onPress={onAction} style={{ marginTop: 6, backgroundColor: C.brand, borderRadius: R.pill, paddingHorizontal: 22, paddingVertical: 11 }}>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(15) }}>{action}</Text>
        </PressScale>
      ) : null}
    </View>
  );
}

/** Écran affiché à la place d'une page personnelle quand personne n'est connecté. */
export function SignedOut({ icon = 'person-circle-outline' }: { icon?: any }) {
  const { t } = useApp();
  return (
    <View style={{ flex: 1, backgroundColor: C.paper, justifyContent: 'center' }}>
      <EmptyState icon={icon} title={t('sign_in_needed')} text={t('sign_in_needed_sub')} action={t('sign_in_up')} onAction={() => router.push('/login')} />
    </View>
  );
}

export function PrimaryButton({ title, onPress, busy, disabled, icon, style, tone = 'brand' }: {
  title: string; onPress?: () => void; busy?: boolean; disabled?: boolean; icon?: any; style?: StyleProp<ViewStyle>; tone?: 'brand' | 'dark' | 'outline';
}) {
  const bg = tone === 'brand' ? C.brand : tone === 'dark' ? C.ink : C.white;
  const fg = tone === 'outline' ? C.ink : C.white;
  return (
    <PressScale onPress={onPress} disabled={disabled || busy} haptic
      style={[{ height: 48, borderRadius: R.pill, backgroundColor: bg, borderWidth: tone === 'outline' ? 1.5 : 0, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 18 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Ionicons name={icon} size={19} color={fg} />}
          <Text style={{ color: fg, fontWeight: '800', fontSize: fs(16) }} numberOfLines={1}>{title}</Text>
        </>
      )}
    </PressScale>
  );
}

// Trois points qui sautillent (l'assistant écrit)
export function TypingDots({ color = C.muted }: { color?: string }) {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    const anims = dots.map((d, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 140),
      Animated.timing(d, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.timing(d, { toValue: 0, duration: 280, useNativeDriver: true }),
      Animated.delay((2 - i) * 140 + 200),
    ])));
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []);
  return (
    <View style={{ flexDirection: 'row', gap: 4, paddingVertical: 4 }}>
      {dots.map((d, i) => (
        <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, transform: [{ translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }} />
      ))}
    </View>
  );
}

// Messages éphémères en haut de l'écran (« Ajouté au panier », « Copié »…)
type ToastMsg = { id: number; text: string; kind: 'ok' | 'error' | 'info' };
const listeners = new Set<(m: ToastMsg) => void>();
let toastId = 0;
export function toast(text: string, kind: ToastMsg['kind'] = 'ok') { const m = { id: ++toastId, text, kind }; listeners.forEach((l) => l(m)); }
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const y = useRef(new Animated.Value(-120)).current;
  useEffect(() => {
    let hide: any;
    const on = (m: ToastMsg) => {
      setMsg(m); clearTimeout(hide);
      if (Platform.OS !== 'web') Haptics.notificationAsync(m.kind === 'error' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      Animated.spring(y, { toValue: 0, useNativeDriver: true, speed: 16, bounciness: 8 }).start();
      hide = setTimeout(() => Animated.timing(y, { toValue: -120, duration: 220, useNativeDriver: true }).start(), 2300);
    };
    listeners.add(on);
    return () => { listeners.delete(on); clearTimeout(hide); };
  }, []);
  if (!msg) return null;
  const icon = msg.kind === 'ok' ? 'checkmark-circle' : msg.kind === 'error' ? 'alert-circle' : 'information-circle';
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, zIndex: 999, transform: [{ translateY: y }] }}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(24,16,20,0.94)', borderRadius: R.xl, paddingHorizontal: 16, paddingVertical: 12 }, float]}>
        <Ionicons name={icon} size={22} color={msg.kind === 'error' ? '#FF8FA6' : msg.kind === 'ok' ? '#7EE2A8' : C.white} />
        <Text style={{ color: C.white, fontSize: fs(15), fontWeight: '600', flex: 1 }}>{msg.text}</Text>
      </View>
    </Animated.View>
  );
}

// Apparition douce d'un bloc (résultats de l'IA, nouvelles réponses)
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, []);
  return <Animated.View style={[style, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{children}</Animated.View>;
}

export const sx = StyleSheet.create({
  h1: { fontSize: fs(22), fontWeight: '800', color: C.ink },
  h2: { fontSize: fs(17), fontWeight: '800', color: C.ink },
  body: { fontSize: fs(15), color: C.text, lineHeight: lh(21) },
  small: { fontSize: fs(12.5), color: C.muted },
  input: { borderWidth: 1, borderColor: '#D5CCD0', borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 11, fontSize: fs(16), color: C.ink, backgroundColor: C.white },
  label: { fontWeight: '700', color: C.text, fontSize: fs(14) },
});
