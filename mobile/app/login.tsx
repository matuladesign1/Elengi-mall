// Connexion et création de compte : Google, Facebook ou e-mail. Après l'inscription, page « Vérifiez votre
// boîte mail ». Un vendeur arrive directement dans son espace vendeur.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { signInWith, type Provider } from '@/lib/oauth';
import { FadeIn, PressScale, tap, toast } from '@/components';
import { Button } from '@/ui';
import { C, R, fs, lh } from '@/theme';
import { Text, TextInput } from '@/text';
import { deviceName } from '@/lib/push';
import { ownsStore, setMode, useL } from '@/seller/kit';

function Input({ icon, right, ...p }: any) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: focus ? C.brand : '#E2D9DD', borderRadius: R.md, paddingHorizontal: 12, height: 52, backgroundColor: focus ? C.white : '#FBF9FA' }}>
      <Ionicons name={icon} size={20} color={focus ? C.brand : C.muted} />
      <TextInput placeholderTextColor={C.faint} style={{ flex: 1, fontSize: fs(16), color: C.ink, paddingVertical: 0 }} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} {...p} />
      {right}
    </View>
  );
}

function Social({ provider, onPress, busy }: { provider: Provider; onPress: () => void; busy: boolean }) {
  const L = useL();
  const g = provider === 'google';
  return (
    <PressScale onPress={onPress} disabled={busy} haptic
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 50, borderRadius: R.pill, borderWidth: 1.5, borderColor: g ? '#DADCE0' : '#1877F2', backgroundColor: g ? C.white : '#1877F2' }}>
      <Ionicons name={g ? 'logo-google' : 'logo-facebook'} size={20} color={g ? '#EA4335' : C.white} />
      <Text style={{ fontWeight: '800', fontSize: fs(15.5), color: g ? '#1F1F1F' : C.white }}>{g ? L('Continuer avec Google', 'Continue with Google') : L('Continuer avec Facebook', 'Continue with Facebook')}</Text>
    </PressScale>
  );
}

export default function Login() {
  const { lang } = useApp();
  const L = useL();
  const params = useLocalSearchParams<{ email?: string; mode?: string; ref?: string }>();
  const [mode, setModeTab] = useState<'in' | 'up'>(params.mode === 'up' || params.ref ? 'up' : 'in');
  const [ref, setRef] = useState((params.ref ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10));
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(mode === 'in' ? 0 : 1)).current;
  useEffect(() => { Animated.spring(x, { toValue: mode === 'in' ? 0 : 1, useNativeDriver: true, speed: 16, bounciness: 8 }).start(); }, [mode]);

  const switchTo = (m: 'in' | 'up') => { if (m !== mode) { tap(); setModeTab(m); setErr(null); } };
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

  async function afterSignIn() {
    supabase.rpc('record_sign_in', { p_device: deviceName() }).then(() => undefined);
    const { data } = await supabase.auth.getUser();
    if (await ownsStore(data.user?.id)) { setMode('seller'); router.replace('/seller'); return; }
    if (router.canGoBack()) router.back(); else router.replace('/');
  }

  async function submit() {
    setErr(null);
    if (mode === 'up' && name.trim().length < 2) return setErr(L('Indiquez votre nom complet.', 'Enter your full name.'));
    if (!mailOk) return setErr(L('Indiquez une adresse e-mail valide.', 'Enter a valid email address.'));
    if (password.length < 8) return setErr(L('Le mot de passe doit contenir au moins 8 caractères.', 'The password needs at least 8 characters.'));
    setBusy('mail');
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(null);
      if (error) {
        if (/confirm/i.test(error.message)) return setErr(L('Confirmez d’abord votre adresse : ouvrez le lien reçu par e-mail.', 'Confirm your address first: open the link we emailed you.'));
        return setErr(error.message === 'Invalid login credentials' ? L('E-mail ou mot de passe incorrect.', 'Wrong email or password.') : error.message);
      }
      return afterSignIn();
    }
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim(), lang, ...(ref.length >= 6 ? { ref } : {}) } } });
    setBusy(null);
    if (error) {
      if (/rate limit/i.test(error.message)) return setErr(L('Trop d’inscriptions en peu de temps. Réessayez dans quelques minutes.', 'Too many sign-ups in a short time. Try again in a few minutes.'));
      if (/registered|exists/i.test(error.message)) return setErr(L('Un compte existe déjà avec cette adresse : connectez-vous.', 'An account already exists with this email: sign in.'));
      if (/password/i.test(error.message)) return setErr(L('Choisissez un mot de passe plus solide (lettres et chiffres).', 'Choose a stronger password (letters and numbers).'));
      return setErr(error.message);
    }
    if (data.user && (data.user.identities ?? []).length === 0) { setModeTab('in'); return setErr(L('Un compte existe déjà avec cette adresse : connectez-vous.', 'An account already exists with this email: sign in.')); }
    if (data.session) return afterSignIn();
    router.replace({ pathname: '/verify-email', params: { email: email.trim() } });
  }

  async function social(p: Provider) {
    setErr(null); setBusy(p);
    const r = await signInWith(p);
    setBusy(null);
    if (r === 'not_enabled') toast(p === 'google' ? L('La connexion avec Google arrive très bientôt.', 'Google sign-in is coming very soon.') : L('La connexion avec Facebook arrive très bientôt.', 'Facebook sign-in is coming very soon.'), 'info');
    else if (r !== 'opened') setErr(r);
  }

  async function forgot() {
    if (!mailOk) return setErr(L('Écrivez votre adresse e-mail, puis touchez « Mot de passe oublié ».', 'Type your email, then tap “Forgot password”.'));
    setBusy('reset');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${WEB_URL}/bienvenue` });
    setBusy(null);
    if (error) return setErr(/rate/i.test(error.message) ? L('Patientez un peu avant de redemander un lien.', 'Please wait a little before asking again.') : error.message);
    toast(L('Lien envoyé : ouvrez l’e-mail pour choisir un nouveau mot de passe.', 'Link sent: open the email to choose a new password.'));
  }

  const half = w / 2;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.white }}>
      <ScrollView contentContainerStyle={{ padding: 22, gap: 14 }} keyboardShouldPersistTaps="handled">
        <FadeIn style={{ alignItems: 'center', gap: 8, marginTop: 4 }}>
          <Image source={require('../assets/splash-icon.png')} style={{ width: 64, height: 64 }} />
          <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink }}>{mode === 'in' ? L('Bon retour !', 'Welcome back!') : L('Créer votre compte', 'Create your account')}</Text>
          <Text style={{ fontSize: fs(14), color: C.muted, textAlign: 'center', lineHeight: lh(19) }}>
            {mode === 'in' ? L('Connectez-vous pour commander, discuter avec les vendeurs et suivre vos colis.', 'Sign in to order, chat with sellers and track parcels.')
              : L('Gratuit. Achetez en toute sécurité auprès de vendeurs vérifiés, ou ouvrez votre boutique.', 'Free. Buy safely from verified sellers, or open your own store.')}
          </Text>
        </FadeIn>

        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', backgroundColor: C.paper, borderRadius: R.pill, padding: 4, height: 48 }}>
          {w > 0 && <Animated.View style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: half - 4, borderRadius: R.pill, backgroundColor: C.white, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, half - 4] }) }], elevation: 2, shadowColor: '#2A0A14', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }} />}
          {(['in', 'up'] as const).map((m) => (
            <Pressable key={m} onPress={() => switchTo(m)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
              <Text style={{ fontWeight: '800', fontSize: fs(15), color: mode === m ? C.ink : C.muted }}>{m === 'in' ? L('Se connecter', 'Sign in') : L('Créer un compte', 'Create account')}</Text>
            </Pressable>
          ))}
        </View>

        <Social provider="google" busy={!!busy} onPress={() => social('google')} />
        <Social provider="facebook" busy={!!busy} onPress={() => social('facebook')} />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
          <Text style={{ color: C.muted, fontSize: fs(13) }}>{L('ou avec votre e-mail', 'or with your email')}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
        </View>

        {mode === 'up' && <FadeIn><Input icon="person-outline" placeholder={L('Nom complet', 'Full name')} value={name} onChangeText={setName} autoComplete="name" textContentType="name" /></FadeIn>}
        <Input icon="mail-outline" placeholder={L('Adresse e-mail', 'Email address')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
        {mode === 'up' && <FadeIn><Input icon="gift-outline" placeholder={L('Code de parrainage (facultatif)', 'Referral code (optional)')} value={ref} onChangeText={(v: string) => setRef(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} autoCapitalize="characters" autoCorrect={false} /></FadeIn>}
        <Input icon="lock-closed-outline" placeholder={L('Mot de passe (8 caractères minimum)', 'Password (8+ characters)')} value={password} onChangeText={setPassword} secureTextEntry={!show}
          autoComplete={mode === 'in' ? 'password' : 'new-password'} textContentType={mode === 'in' ? 'password' : 'newPassword'} onSubmitEditing={submit} returnKeyType="go"
          right={<Pressable onPress={() => setShow(!show)} hitSlop={10} accessibilityLabel={show ? L('Masquer', 'Hide') : L('Afficher', 'Show')}><Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={C.muted} /></Pressable>} />
        {mode === 'up' && password.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {[0, 1, 2].map((i) => {
              const score = (password.length >= 8 ? 1 : 0) + (/\d/.test(password) && /[a-zA-Z]/.test(password) ? 1 : 0) + (password.length >= 12 || /[^a-zA-Z0-9]/.test(password) ? 1 : 0);
              return <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < score ? (score === 3 ? C.good : score === 2 ? C.star : C.danger) : C.line }} />;
            })}
          </View>
        )}
        {mode === 'in' && (
          <Pressable onPress={forgot} style={{ alignSelf: 'flex-end' }} disabled={busy === 'reset'}>
            <Text style={{ color: C.deep, fontWeight: '700', fontSize: fs(14) }}>{L('Mot de passe oublié ?', 'Forgot password?')}</Text>
          </Pressable>
        )}
        {err && <FadeIn style={{ flexDirection: 'row', gap: 8, backgroundColor: '#FDE8EB', borderRadius: R.md, padding: 12 }}><Ionicons name="alert-circle" size={19} color={C.danger} /><Text style={{ flex: 1, color: C.danger, fontSize: fs(14) }}>{err}</Text></FadeIn>}
        <Button title={mode === 'in' ? L('Se connecter', 'Sign in') : L('Créer mon compte', 'Create my account')} busy={busy === 'mail'} onPress={submit} icon={mode === 'in' ? 'log-in-outline' : 'person-add-outline'} style={{ borderRadius: R.pill, paddingVertical: 15 }} />
        {mode === 'up' && <Text style={{ fontSize: fs(12.5), color: C.muted, textAlign: 'center', lineHeight: lh(18) }}>{L('En créant un compte, vous acceptez les conditions d’utilisation et la politique de confidentialité d’Elengi Mall.', 'By creating an account you accept the Elengi Mall terms of use and privacy policy.')}</Text>}
        <Pressable onPress={() => switchTo(mode === 'in' ? 'up' : 'in')} style={{ padding: 6 }}>
          <Text style={{ textAlign: 'center', color: C.muted, fontSize: fs(14.5) }}>
            {mode === 'in' ? L('Pas encore de compte ? ', 'No account yet? ') : L('Déjà un compte ? ', 'Already have an account? ')}
            <Text style={{ color: C.brand, fontWeight: '800' }}>{mode === 'in' ? L('Créer un compte', 'Create one') : L('Se connecter', 'Sign in')}</Text>
          </Text>
        </Pressable>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ padding: 6 }}><Text style={{ color: C.muted, textAlign: 'center' }}>{L('Continuer sans compte', 'Continue without an account')}</Text></Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
