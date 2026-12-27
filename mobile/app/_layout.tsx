import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { getLocales } from 'expo-localization';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, AppState, Easing, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from '@/lib/app';
import { checkSession, supabase } from '@/lib/supabase';
import { installErrorHandler, reportError, setCurrentScreen } from '@/lib/errors';
import { PushNotifications, setPushPath, shownCalls } from '@/lib/push';
import { UpdateWatcher } from '@/lib/update';
import { handleAuthUrl } from '@/lib/oauth';
import { MODE_KEY, ownsStore } from '@/seller/kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { ToastHost, toast } from '@/components';
import { C, fs, lh } from '@/theme';
import { Text } from '@/text';

// Textes du filet de sécurité, sans dépendre du reste de l'application (qui peut être en cause)
const deviceLang = (getLocales()[0]?.languageCode ?? 'fr').toLowerCase();
const SAFE: Record<string, [string, string, string, string]> = {
  fr: ['Un problème est survenu sur cet écran', 'L’erreur a été transmise à l’équipe Elengi Mall. Vous pouvez réessayer ou revenir à l’accueil.', 'Réessayer', 'Accueil'],
  en: ['Something went wrong on this screen', 'The error was sent to the Elengi Mall team. You can try again or go back home.', 'Try again', 'Home'],
  ln: ['Likambo moko esalemi na lokasa oyo', 'Libunga etindami epai ya ekipi ya Elengi Mall. Okoki komeka lisusu to kozonga na ebandeli.', 'Meka lisusu', 'Ebandeli'],
  sw: ['Hitilafu imetokea kwenye ukurasa huu', 'Hitilafu imetumwa kwa timu ya Elengi Mall. Unaweza kujaribu tena au kurudi mwanzo.', 'Jaribu tena', 'Mwanzo'],
};
const safe = SAFE[deviceLang] ?? SAFE.fr;
const FAILED: Record<string, string> = {
  fr: 'Cette action n’a pas abouti. Réessayez.', en: 'That action didn’t work. Please try again.',
  ln: 'Likambo yango esalemi te. Meka lisusu.', sw: 'Kitendo hicho hakikufaulu. Jaribu tena.',
};
installErrorHandler(() => toast(FAILED[deviceLang] ?? FAILED.fr, 'error'));

// Version web : les fenêtres de confirmation du téléphone deviennent celles du navigateur
if (Platform.OS === 'web') {
  (Alert as any).alert = (title?: string, message?: string, buttons?: { text?: string; style?: string; onPress?: () => void }[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const w = globalThis as any;
    if (!buttons || buttons.length <= 1) { w.alert?.(text); buttons?.[0]?.onPress?.(); return; }
    const cancel = buttons.find((b) => b.style === 'cancel');
    const others = buttons.filter((b) => b !== cancel);
    if (others.length === 1) { if (w.confirm?.(text)) others[0].onPress?.(); else cancel?.onPress?.(); return; }
    const pick = Number(w.prompt?.(`${text}\n\n${others.map((b, i) => `${i + 1}. ${b.text}`).join('\n')}`, '1')) - 1;
    if (others[pick]) others[pick].onPress?.(); else cancel?.onPress?.();
  };
}

// Écran affiché à la place d'une page qui a rencontré une erreur, au lieu de fermer l'application
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { reportError(error, true, 'affichage'); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="refresh" size={34} color={C.brand} />
      </View>
      <Text style={{ fontSize: fs(19), fontWeight: '800', color: C.ink, textAlign: 'center' }}>{safe[0]}</Text>
      <Text style={{ fontSize: fs(15), color: C.text, textAlign: 'center', lineHeight: lh(21) }}>{safe[1]}</Text>
      <Pressable onPress={() => { retry(); }} accessibilityRole="button"
        style={{ backgroundColor: C.brand, borderRadius: 24, paddingHorizontal: 28, paddingVertical: 13, marginTop: 6 }}>
        <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(16) }}>{safe[2]}</Text>
      </Pressable>
      <Pressable onPress={() => { try { router.replace('/'); } catch { retry(); } }} accessibilityRole="button" hitSlop={10}>
        <Text style={{ color: C.deep, fontWeight: '700', fontSize: fs(15) }}>{safe[3]}</Text>
      </Pressable>
    </View>
  );
}

// Écran courant, joint aux erreurs enregistrées
function ScreenTracker() {
  const path = usePathname();
  useEffect(() => { setCurrentScreen(path ?? ''); setPushPath(path ?? ''); }, [path]);
  return null;
}

// Appels entrants : les règles d'accès ne transmettent que les appels de mes conversations
// Un même appel n'ouvre l'écran qu'une fois ; à l'ouverture et au retour dans l'application, un appel
// qui sonne encore (moins de 45 s) est aussi présenté, au cas où le temps réel ou la notification l'a manqué.
function openIncoming(c: { id: string; kind: string }) {
  if (shownCalls.has(c.id)) return;
  shownCalls.add(c.id);
  router.push(`/call/${c.id}?incoming=1&kind=${c.kind}` as any);
}
function IncomingCalls() {
  const { userId } = useApp();
  useEffect(() => {
    if (!userId) return;
    const look = async () => {
      const since = new Date(Date.now() - 45_000).toISOString();
      const { data } = await supabase.from('calls').select('id, kind, caller_id').eq('status', 'ringing').neq('caller_id', userId)
        .gte('started_at', since).order('started_at', { ascending: false }).limit(1);
      if (data?.[0]) openIncoming(data[0]);
    };
    look();
    const ch = supabase.channel('incoming-calls')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls' }, (p: any) => {
        if (p.new.caller_id !== userId && p.new.status === 'ringing') openIncoming(p.new);
      })
      .subscribe();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    return () => { supabase.removeChannel(ch); sub.remove(); };
  }, [userId]);
  return null;
}

// Retour de Google ou Facebook quand l'application est déjà ouverte : la session arrive par l'adresse
function AuthLinks() {
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => { handleAuthUrl(url); });
    return () => sub.remove();
  }, []);
  return null;
}

// Session fermée sur un autre appareil : renouvelée, sinon le téléphone se déconnecte proprement
// (sans cela, la recherche par photo et les autres services répondaient « non autorisé »)
function SessionCheck() {
  const { ready, t } = useApp();
  useEffect(() => {
    if (!ready) return;
    const run = () => checkSession().then((r) => { if (r === 'expired') toast(t('session_expired_sub'), 'info'); });
    run();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') run(); });
    return () => sub.remove();
  }, [ready]);
  return null;
}

// Un vendeur qui utilisait l'espace vendeur le retrouve à l'ouverture de l'application
function SellerResume() {
  const { ready, userId } = useApp();
  const path = usePathname();
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (!userId || (path && path !== '/')) return;
    AsyncStorage.getItem(MODE_KEY).then(async (m) => { if (m === 'seller' && (await ownsStore(userId))) router.replace('/seller'); });
  }, [ready, userId]);
  return null;
}

function RootStack() {
  const { t } = useApp();
  const title = (key: string) => ({ title: t(key) });
  const bare = { headerShown: false };
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: C.white }, headerTintColor: C.ink, headerShadowVisible: false,
      headerTitleStyle: { fontWeight: '800', fontSize: fs(17) }, contentStyle: { backgroundColor: C.paper }, headerBackButtonDisplayMode: 'minimal',
      // Version 5.0 : glissement à la façon d'iOS (la page précédente recule un peu) et retour par glissement du doigt
      animation: 'ios_from_right', gestureEnabled: true, fullScreenGestureEnabled: true,
    }}>
      <Stack.Screen name="(tabs)" options={bare} />
      <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Elengi Mall', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="seller" options={{ ...bare, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="auth" options={{ ...bare, animation: 'fade' }} />
      <Stack.Screen name="verify-email" options={{ ...bare, animation: 'fade_from_bottom', gestureEnabled: false }} />
      <Stack.Screen name="call/[id]" options={{ ...bare, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="referral" options={bare} />
      <Stack.Screen name="photo-search" options={{ ...bare, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="scan" options={{ ...bare, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="product/[id]" options={bare} />
      <Stack.Screen name="live/index" options={bare} />
      <Stack.Screen name="live/[id]" options={{ ...bare, animation: 'fade', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="coins" options={title('co_title')} />
      <Stack.Screen name="store/[id]" options={bare} />
      <Stack.Screen name="chat/[id]" options={bare} />
      <Stack.Screen name="search" options={bare} />
      <Stack.Screen name="settings/index" options={title('settings')} />
      <Stack.Screen name="settings/notifications" options={title('notification_settings')} />
      <Stack.Screen name="settings/security" options={title('account_security')} />
      <Stack.Screen name="profile" options={title('my_profile')} />
      <Stack.Screen name="addresses" options={title('addresses')} />
      <Stack.Screen name="favorites" options={title('favorites')} />
      <Stack.Screen name="history" options={title('history')} />
      <Stack.Screen name="coupons" options={title('my_coupons')} />
      <Stack.Screen name="following" options={title('followed_stores')} />
      <Stack.Screen name="notifications" options={title('notifications')} />
      <Stack.Screen name="support/index" options={title('support')} />
      <Stack.Screen name="support/[id]" options={title('support')} />
      <Stack.Screen name="orders" options={title('my_orders')} />
      <Stack.Screen name="order/[id]" options={title('order_details')} />
      <Stack.Screen name="paylink/[token]" options={title('pl_details')} />
      <Stack.Screen name="pay" options={title('payment')} />
      <Stack.Screen name="payments" options={title('payments')} />
      <Stack.Screen name="payment-methods" options={title('payment_methods')} />
      <Stack.Screen name="secure-pay" options={{ ...bare, presentation: 'fullScreenModal', gestureEnabled: false }} />
      <Stack.Screen name="paiement" options={{ ...bare, animation: 'fade' }} />
      <Stack.Screen name="rfqs" options={title('my_rfqs')} />
      <Stack.Screen name="feedback" options={title('app_feedback')} />
      <Stack.Screen name="protection" options={title('protection_title')} />
    </Stack>
  );
}

// Ouverture de la version 5.0 : le logo grandit en douceur puis l'écran d'accueil apparaît par un fondu
function LaunchIntro() {
  const [done, setDone] = useState(false);
  const a = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 8 }),
      Animated.delay(140),
      Animated.timing(out, { toValue: 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start(() => setDone(true));
  }, []);
  if (done) return null;
  const scale = Animated.multiply(a.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }), out.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: out, zIndex: 1000 }]}>
      <Animated.View style={{ opacity: a, transform: [{ scale }] }}>
        <Image source={require('../assets/splash-icon.png')} style={{ width: 160, height: 160 }} resizeMode="contain" />
      </Animated.View>
    </Animated.View>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="dark" />
      <ScreenTracker />
      <IncomingCalls />
      <PushNotifications />
      <RootStack />
      <AuthLinks />
      <SessionCheck />
      <SellerResume />
      <UpdateWatcher />
      <ToastHost />
      <LaunchIntro />
    </AppProvider>
  );
}
