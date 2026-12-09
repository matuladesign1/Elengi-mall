import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppProvider, useApp } from '@/lib/app';
import { supabase } from '@/lib/supabase';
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

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="light" />
      <IncomingCalls />
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.brand }, headerTintColor: C.white, headerTitleStyle: { fontWeight: '700' }, contentStyle: { backgroundColor: C.paper } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Elengi Mall' }} />
        <Stack.Screen name="call/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="product/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="store/[id]" options={{ headerShown: false }} />
      </Stack>
    </AppProvider>
  );
}
