// Texte de l'application : taille courante réelle (13 environ) et agrandissement limité
// par le réglage de police du téléphone, pour garder la mise en page sur tous les téléphones.
import { createContext, useContext } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from 'react-native';
import { C, fs, isDark, MAX_FONT_SCALE, themed } from './theme';

const Inside = createContext(false);
const base = themed(() => StyleSheet.create({ text: { fontSize: fs(14), color: C.text }, input: { fontSize: fs(15), color: C.text } }));

export function Text(props: TextProps & { ref?: any }) {
  const inside = useContext(Inside);
  // Un texte dans un autre texte garde la taille de son parent
  const el = <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} style={inside ? props.style : [base.text, props.style]} />;
  return inside ? el : <Inside.Provider value>{el}</Inside.Provider>;
}

export function TextInput(props: TextInputProps & { ref?: any }) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} placeholderTextColor={C.faint} keyboardAppearance={isDark() ? 'dark' : 'light'} selectionColor={C.brand} {...props} style={[base.input, props.style]} />;
}
