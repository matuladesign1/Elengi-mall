import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { useApp, unitLabel } from './lib/app';
import { publicUrl } from './lib/media';

export function Button({ title, onPress, kind = 'primary', busy, disabled, icon, style }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean; icon?: any; style?: ViewStyle;
}) {
  const ghost = kind !== 'primary';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, ghost && s.btnGhost, kind === 'danger' && { borderColor: '#EBC2C6' }, (pressed || disabled) && { opacity: 0.7 }, style]}>
      {busy ? <ActivityIndicator color={ghost ? C.deep : C.white} /> : (
        <>
          {icon && <Ionicons name={icon} size={18} color={ghost ? (kind === 'danger' ? '#A3101C' : C.deep) : C.white} />}
          <Text style={[s.btnText, ghost && { color: kind === 'danger' ? '#A3101C' : C.deep }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }]} {...props} />
    </View>
  );
}

export const Empty = ({ text }: { text: string }) => <Text style={s.empty}>{text}</Text>;
export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator color={C.brand} /></View>;

export function Pill({ text, tone = 'wait' }: { text: string; tone?: 'good' | 'wait' | 'neutral' }) {
  const bg = tone === 'good' ? C.goodBg : tone === 'wait' ? C.waitBg : '#ECEDEF';
  const fg = tone === 'good' ? C.good : tone === 'wait' ? C.wait : '#4A4F57';
  return <Text style={[s.pill, { backgroundColor: bg, color: fg }]}>{text}</Text>;
}

export function ProductCard({ p, width }: { p: any; width: number }) {
  const { price, t, lang } = useApp();
  const img = [...(p.product_media ?? [])].sort((a: any, b: any) => a.sort - b.sort)[0];
  return (
    <Pressable onPress={() => router.push(`/product/${p.id}`)} style={[s.card, { width }]} accessibilityRole="button" accessibilityLabel={p.title}>
      <Image source={publicUrl('product-media', img?.path)} style={{ width: '100%', aspectRatio: 1, backgroundColor: C.paper }} contentFit="cover" transition={150} />
      <View style={{ padding: 10, gap: 4 }}>
        <Text numberOfLines={2} style={s.cardTitle}>{p.title}</Text>
        <Text style={s.cardPrice} numberOfLines={1}>{p.price_min == null ? '—' : price(p.price_min, p.currency)}</Text>
        <Text style={s.small}>{t('moq', p.moq, unitLabel(p.unit, lang))}</Text>
        {p.stores?.name && <Text style={s.small} numberOfLines={1}>{p.stores.name}{p.stores.status === 'verified' ? ' ✓' : ''}</Text>}
      </View>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  btn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brand, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 18, borderWidth: 1, borderColor: C.brand },
  btnGhost: { backgroundColor: C.white, borderColor: '#D9C4CB' },
  btnText: { color: C.white, fontWeight: '700', fontSize: 15 },
  label: { fontWeight: '600', color: C.text, fontSize: 14 },
  input: { borderWidth: 1, borderColor: '#D5CCD0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: C.ink, backgroundColor: C.white },
  empty: { color: C.muted, textAlign: 'center', padding: 32, fontSize: 15 },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, fontSize: 12.5, fontWeight: '700', overflow: 'hidden' },
  card: { backgroundColor: C.white, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  cardTitle: { fontSize: 14, color: C.ink, fontWeight: '600', lineHeight: 18 },
  cardPrice: { fontSize: 15, color: C.brand, fontWeight: '800' },
  small: { fontSize: 12.5, color: C.muted },
  h1: { fontSize: 22, fontWeight: '800', color: C.ink },
  h2: { fontSize: 17, fontWeight: '700', color: C.ink, marginBottom: 8 },
  section: { backgroundColor: C.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: C.line, gap: 10 },
});
