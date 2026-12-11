// Barre d'onglets : l'icône choisie grossit en rebondissant, les pastilles comptent messages et articles du panier
import { Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/lib/app';
import { Badge, tap } from '@/components';
import { C, fs } from '@/theme';
import { Text } from '@/text';

const TABS: Record<string, { icon: string; label: string }> = {
  index: { icon: 'home', label: 'home' },
  categories: { icon: 'grid', label: 'categories' },
  messages: { icon: 'chatbubble-ellipses', label: 'messages' },
  cart: { icon: 'cart', label: 'cart' },
  account: { icon: 'person', label: 'my_elengi' },
};

function TabItem({ focused, icon, label, badge, onPress }: { focused: boolean; icon: string; label: string; badge: number; onPress: () => void }) {
  const s = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => { Animated.spring(s, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 22, bounciness: 14 }).start(); }, [focused]);
  const scale = s.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  const color = focused ? C.brand : C.text;
  return (
    <Pressable onPress={onPress} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: 6 }}
      accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={(focused ? icon : `${icon}-outline`) as any} size={24} color={color} />
        <Badge n={badge} />
      </Animated.View>
      <Text style={{ fontSize: fs(11.5), color, fontWeight: focused ? '800' : '500' }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

// Expo Router 58 donne à la barre { state, emitter, navigateToTab } (plus d'objet navigation) :
// appeler navigation.emit fermait l'application au premier appui sur un onglet.
function TabBar({ state, emitter, navigateToTab, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, counts } = useApp();
  const badges: Record<string, number> = { messages: counts.messages, cart: counts.cart, account: counts.orders + counts.support };
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, height: 56 + insets.bottom, paddingBottom: insets.bottom }}>
      {state.routes.map((route: any, index: number) => {
        const focused = state.index === index;
        const meta = TABS[route.name] ?? { icon: 'ellipse', label: route.name };
        const onPress = () => {
          const bus = emitter ?? navigation;
          const ev = bus?.emit?.({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (focused || ev?.defaultPrevented) return;
          tap();
          if (typeof navigateToTab === 'function') navigateToTab(route.key);
          else navigation?.navigate?.(route.name, route.params);
        };
        return <TabItem key={route.key} focused={focused} icon={meta.icon} label={t(meta.label)} badge={badges[route.name] ?? 0} onPress={onPress} />;
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props: any) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="categories" />
      <Tabs.Screen name="messages" />
      <Tabs.Screen name="cart" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
