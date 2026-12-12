// Après l'inscription : « Vérifiez votre boîte mail ». Enveloppe animée, adresse rappelée, ouverture de la
// messagerie, nouvel envoi de l'e-mail (avec délai d'attente), connexion une fois l'adresse confirmée.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, Platform, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { FadeIn, PressScale, toast } from '@/components';
import { Button } from '@/ui';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { useL } from '@/seller/kit';

const WAIT = 60;

export default function VerifyEmail() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const L = useL();
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(WAIT);
  const [busy, setBusy] = useState(false);
  const float = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 8, bounciness: 12 }).start();
    Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ])).start();
  }, []);
  useEffect(() => { if (left <= 0) return; const h = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(h); }, [left]);

  async function resend() {
    if (!email) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email: String(email) });
    setBusy(false);
    if (error) return toast(/rate|seconds/i.test(error.message) ? L('Patientez un peu avant de redemander l’e-mail.', 'Please wait a little before asking again.') : error.message, 'error');
    toast(L('Nouvel e-mail envoyé.', 'New email sent.')); setLeft(WAIT);
  }
  const domain = String(email).split('@')[1]?.toLowerCase() ?? '';
  const inbox = domain.includes('gmail') ? 'https://mail.google.com' : /outlook|hotmail|live|msn/.test(domain) ? 'https://outlook.live.com' : domain.includes('yahoo') ? 'https://mail.yahoo.com' : /icloud|me\.com|mac\.com/.test(domain) ? 'https://www.icloud.com/mail' : null;
  function openMail() {
    if (Platform.OS === 'ios') Linking.openURL('message://').catch(() => inbox && Linking.openURL(inbox));
    else if (Platform.OS === 'android') Linking.openURL('mailto:').catch(() => inbox && Linking.openURL(inbox));
    else if (inbox) Linking.openURL(inbox);
  }

  const y = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.white }} contentContainerStyle={{ flexGrow: 1 }}>
      <LinearGradient colors={['#FFE3EB', '#FFFFFF']} style={{ paddingTop: insets.top + 24, paddingBottom: 30, alignItems: 'center', gap: 18 }}>
        <Image source={require('../assets/splash-icon.png')} style={{ width: 46, height: 46 }} />
        <Animated.View style={{ transform: [{ scale: pop }, { translateY: y }] }}>
          <View style={[{ width: 120, height: 120, borderRadius: 60, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }, shadow, { shadowOpacity: 0.16 }]}>
            <Ionicons name="mail-unread" size={58} color={C.brand} />
            <View style={{ position: 'absolute', right: 8, top: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: C.good, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.white }}>
              <Ionicons name="checkmark" size={16} color={C.white} />
            </View>
          </View>
        </Animated.View>
      </LinearGradient>
      <View style={{ paddingHorizontal: 24, gap: 14, flex: 1 }}>
        <FadeIn><Text style={{ fontSize: fs(25), fontWeight: '900', color: C.ink, textAlign: 'center' }}>{L('Vérifiez votre boîte mail', 'Check your inbox')}</Text></FadeIn>
        <FadeIn delay={80}>
          <Text style={{ fontSize: fs(15.5), color: C.text, textAlign: 'center', lineHeight: lh(22) }}>
            {L('Votre compte Elengi Mall est créé. Nous avons envoyé un e-mail de confirmation à', 'Your Elengi Mall account is created. We sent a confirmation email to')}
          </Text>
          {email ? <Text style={{ fontSize: fs(16), color: C.brand, textAlign: 'center', fontWeight: '900', marginTop: 4 }}>{String(email)}</Text> : null}
        </FadeIn>
        <FadeIn delay={140} style={{ backgroundColor: C.paper, borderRadius: R.lg, padding: 14, gap: 12 }}>
          {[
            ['mail-open-outline', L('Ouvrez l’e-mail « Confirmez votre compte Elengi Mall », avec notre logo.', 'Open the email “Confirm your Elengi Mall account”, with our logo.')],
            ['finger-print-outline', L('Touchez le bouton « Confirmer mon adresse ».', 'Tap the “Confirm my address” button.')],
            ['log-in-outline', L('Revenez ici et connectez-vous avec votre e-mail et votre mot de passe.', 'Come back and sign in with your email and password.')],
          ].map(([icon, text], i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon as any} size={18} color={C.brand} /></View>
              <Text style={{ flex: 1, fontSize: fs(14), color: C.text, lineHeight: lh(19) }}>{text}</Text>
            </View>
          ))}
        </FadeIn>
        <FadeIn delay={200} style={{ gap: 10 }}>
          <Button title={L('Ouvrir ma messagerie', 'Open my email app')} icon="mail-outline" onPress={openMail} />
          <Button kind="ghost" title={L('J’ai confirmé, me connecter', 'I confirmed, sign in')} icon="log-in-outline" onPress={() => router.replace({ pathname: '/login', params: { email: String(email) } })} />
          <PressScale onPress={resend} disabled={left > 0 || busy || !email} style={{ padding: 10 }}>
            <Text style={{ textAlign: 'center', color: left > 0 ? C.muted : C.brand, fontWeight: '700' }}>
              {left > 0 ? L(`Renvoyer l’e-mail dans ${left} s`, `Resend email in ${left} s`) : L('Je n’ai rien reçu : renvoyer l’e-mail', 'Nothing arrived: resend the email')}
            </Text>
          </PressScale>
          <Text style={{ fontSize: fs(12.5), color: C.muted, textAlign: 'center', lineHeight: lh(18) }}>{L('Regardez aussi dans les courriers indésirables (spam). L’e-mail vient d’Elengi Mall.', 'Also check your spam folder. The email comes from Elengi Mall.')}</Text>
          <PressScale onPress={() => router.replace('/')} style={{ padding: 8, marginBottom: insets.bottom + 10 }}>
            <Text style={{ textAlign: 'center', color: C.muted }}>{L('Continuer sans me connecter', 'Continue without signing in')}</Text>
          </PressScale>
        </FadeIn>
      </View>
    </ScrollView>
  );
}
