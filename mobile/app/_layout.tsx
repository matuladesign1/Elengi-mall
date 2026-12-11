import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { getLocales } from 'expo-localization';
import { useEffect, useRef, useState } from 'react';
import { Appearance, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from '@/lib/app';
import { supabase } from '@/lib/supabase';
import { installErrorHandler, reportError, setCurrentScreen } from '@/lib/errors';
import { PushNotifications, setPushPath } from '@/lib/push';
import { ToastHost, toast } from '@/components';
import { C, barStyle, fs, lh, setDark } from '@/theme';
import { AppearanceContext, loadThemeMode, saveThemeMode, type ThemeMode } from '@/lib/appearance';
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

// Écran affiché à la place d'une page qui a rencontré une erreur, au lieu de fermer l'application
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { reportError(error, true, 'affichage'); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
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

// Écran courant, joint aux erreurs enregistrées (et gardé pour y revenir après un changement de mode)
let lastPath = '/';
let reopenPath: string | null = null;
function ScreenTracker() {
  const path = usePathname();
  useEffect(() => {
    if (reopenPath) {
      const p = reopenPath; reopenPath = null;
      if (p !== '/' && p !== path) setTimeout(() => { try { router.push(p as any); } catch { /* écran introuvable */ } }, 0);
    }
  }, []);
  useEffect(() => { lastPath = path ?? '/'; setCurrentScreen(path ?? ''); setPushPath(path ?? ''); }, [path]);
  return null;
}

// Appels entrants : les règles d'accès ne transmettent que les appels de mes conversations
function IncomingCalls() {
  const { userId } = useApp();
  useEffect(() => {
    if (!userId) return;
    const ch = supabase.channel('incoming-calls')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls' }, (p: any) => {
        if (p.new.caller_id !== userId && p.new.status === 'ringing') router.push(`/call/${p.new.id}?incoming=1&kind=${p.new.kind}`);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId]);
  return null;
}

function RootStack() {
  const { t } = useApp();
  const title = (key: string) => ({ title: t(key) });
  const bare = { headerShown: false };
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: C.card }, headerTintColor: C.ink, headerShadowVisible: false,
      headerTitleStyle: { fontWeight: '800', fontSize: fs(17) }, contentStyle: { backgroundColor: C.paper }, headerBackButtonDisplayMode: 'minimal',
      animation: 'slide_from_right',
    }}>
      <Stack.Screen name="(tabs)" options={bare} />
      <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Elengi Mall' }} />
      <Stack.Screen name="call/[id]" options={{ ...bare, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="photo-search" options={{ ...bare, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="scan" options={{ ...bare, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="product/[id]" options={bare} />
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

export default function RootLayout() {
  const [mode, setModeState] = useState<ThemeMode | null>(null);
  const [system, setSystem] = useState(Appearance.getColorScheme());
  const shown = useRef<boolean | null>(null);
  useEffect(() => {
    loadThemeMode().then(setModeState);
    const sub = Appearance.addChangeListener(({ colorScheme }) => setSystem(colorScheme));
    return () => sub.remove();
  }, []);
  if (!mode) return <View style={{ flex: 1, backgroundColor: Appearance.getColorScheme() === 'dark' ? '#121012' : '#F6F4F5' }} />;
  const dark = mode === 'dark' || (mode === 'auto' && system === 'dark');
  // Les couleurs changent avant le dessin ; au changement de mode l'application se redessine
  // entièrement puis revient sur l'écran où l'on était.
  if (shown.current !== dark) {
    if (shown.current !== null) reopenPath = lastPath;
    setDark(dark);
    shown.current = dark;
  }
  const setMode = (m: ThemeMode) => { saveThemeMode(m); setModeState(m); };
  return (
    <AppearanceContext.Provider value={{ mode, setMode, dark }}>
      <AppProvider>
        <View key={dark ? 'sombre' : 'clair'} style={{ flex: 1, backgroundColor: C.paper }}>
          <StatusBar style={barStyle()} />
          <ScreenTracker />
          <IncomingCalls />
          <PushNotifications />
          <RootStack />
          <ToastHost />
        </View>
      </AppProvider>
    </AppearanceContext.Provider>
  );
}
