import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppProvider, useApp } from '@/lib/app';
import { supabase } from '@/lib/supabase';
import { ToastHost } from '@/components';
import { C } from '@/theme';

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
      headerStyle: { backgroundColor: C.white }, headerTintColor: C.ink, headerShadowVisible: false,
      headerTitleStyle: { fontWeight: '800', fontSize: 17 }, contentStyle: { backgroundColor: C.paper }, headerBackButtonDisplayMode: 'minimal',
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
      <Stack.Screen name="rfqs" options={title('my_rfqs')} />
      <Stack.Screen name="feedback" options={title('app_feedback')} />
      <Stack.Screen name="protection" options={title('protection_title')} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="dark" />
      <IncomingCalls />
      <RootStack />
      <ToastHost />
    </AppProvider>
  );
}
