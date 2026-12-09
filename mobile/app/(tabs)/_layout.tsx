import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/lib/app';
import { C } from '@/theme';

export default function TabsLayout() {
  const { t } = useApp();
  const icon = (name: any) => ({ color, size }: { color: string; size: number }) => <Ionicons name={name} color={color} size={size} />;
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: C.brand, tabBarInactiveTintColor: C.muted, headerStyle: { backgroundColor: C.brand }, headerTintColor: C.white, headerTitleStyle: { fontWeight: '700' } }}>
      <Tabs.Screen name="index" options={{ title: t('home'), headerShown: false, tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="categories" options={{ title: t('categories'), tabBarIcon: icon('grid-outline') }} />
      <Tabs.Screen name="messages" options={{ title: t('messages'), tabBarIcon: icon('chatbubbles-outline') }} />
      <Tabs.Screen name="cart" options={{ title: t('cart'), tabBarIcon: icon('cart-outline') }} />
      <Tabs.Screen name="account" options={{ title: t('account'), tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}
