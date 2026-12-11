import { ActivityIndicator, Pressable, StyleSheet, View, type TextInputProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, fs, lh, themed } from './theme';
import { Text, TextInput } from './text';

export function Button({ title, onPress, kind = 'primary', busy, disabled, icon, style }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean; icon?: any; style?: ViewStyle;
}) {
  const ghost = kind !== 'primary';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, ghost && s.btnGhost, kind === 'danger' && { borderColor: C.dangerBg }, (pressed || disabled) && { opacity: 0.7 }, style]}>
      {busy ? <ActivityIndicator color={ghost ? C.deep : C.white} /> : (
        <>
          {icon && <Ionicons name={icon} size={18} color={ghost ? (kind === 'danger' ? C.danger : C.deep) : C.white} />}
          <Text style={[s.btnText, ghost && { color: kind === 'danger' ? C.danger : C.deep }]}>{title}</Text>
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
  const bg = tone === 'good' ? C.goodBg : tone === 'wait' ? C.waitBg : C.soft;
  const fg = tone === 'good' ? C.good : tone === 'wait' ? C.wait : C.muted;
  return <Text style={[s.pill, { backgroundColor: bg, color: fg }]}>{text}</Text>;
}

// Carte produit de la vitrine (définie avec les autres éléments de la vitrine)
export { ProductCard } from './shop';

export const s = themed(() => StyleSheet.create({
  btn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brand, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 18, borderWidth: 1, borderColor: C.brand },
  btnGhost: { backgroundColor: C.card, borderColor: C.line },
  btnText: { color: C.white, fontWeight: '700', fontSize: fs(15) },
  label: { fontWeight: '600', color: C.text, fontSize: fs(14) },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: fs(16), color: C.ink, backgroundColor: C.card },
  empty: { color: C.muted, textAlign: 'center', padding: 32, fontSize: fs(15) },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, fontSize: fs(12.5), fontWeight: '700', overflow: 'hidden' },
  card: { backgroundColor: C.card, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  cardTitle: { fontSize: fs(14), color: C.ink, fontWeight: '600', lineHeight: lh(18) },
  cardPrice: { fontSize: fs(15), color: C.brand, fontWeight: '800' },
  small: { fontSize: fs(12.5), color: C.muted },
  h1: { fontSize: fs(22), fontWeight: '800', color: C.ink },
  h2: { fontSize: fs(17), fontWeight: '700', color: C.ink, marginBottom: 8 },
  section: { backgroundColor: C.card, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: C.line, gap: 10 },
}));
