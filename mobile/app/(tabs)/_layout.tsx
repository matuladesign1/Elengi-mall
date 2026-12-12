// Barre d'onglets de la version 5.0, dans l'esprit d'iOS : une capsule claire et arrondie, une pastille
// blanche qui glisse avec un ressort sous l'onglet choisi, l'icône qui rebondit, un léger retour haptique.
// Les pastilles rouges comptent messages, articles du panier, commandes et demandes d'aide.
import { Tabs } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/lib/app';
import { Badge, tap } from '@/components';
import { C, float, fs } from '@/theme';
import { Text } from '@/text';

const TABS: Record<string, { icon: string; label: string }> = {
  index: { icon: 'home', label: 'home' },
  categories: { icon: 'grid', label: 'categories' },
  messages: { icon: 'chatbubble-ellipses', label: 'messages' },
  cart: { icon: 'cart', label: 'cart' },
  account: { icon: 'person', label: 'my_elengi' },
};
const PAD = 5;

function TabItem({ focused, icon, label, badge, onPress }: { focused: boolean; icon: string; label: string; badge: number; onPress: () => void }) {
  const s = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => { Animated.spring(s, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 12 }).start(); }, [focused]);
  const scale = Animated.multiply(s.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }), press);
  const lift = s.interpolate({ inputRange: [0, 1], outputRange: [0, -1] });
  const color = focused ? C.brand : '#5E5458';
  const to = (n: number) => Animated.spring(press, { toValue: n, useNativeDriver: true, speed: 60, bounciness: 6 }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => to(0.88)} onPressOut={() => to(1)}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 }}
      accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}>
      <Animated.View style={{ transform: [{ scale }, { translateY: lift }] }}>
        <Ionicons name={(focused ? icon : `${icon}-outline`) as any} size={23} color={color} />
        <Badge n={badge} />
      </Animated.View>
      <Text style={{ fontSize: fs(10.5), color, fontWeight: focused ? '800' : '600', letterSpacing: 0.1 }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

// Expo Router 58 donne à la barre { state, emitter, navigateToTab } (plus d'objet navigation) :
// appeler navigation.emit fermait l'application au premier appui sur un onglet.
function TabBar({ state, emitter, navigateToTab, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, counts } = useApp();
  const [w, setW] = useState(0);
  const n = state.routes.length;
  const slot = w > 0 ? (w - PAD * 2) / n : 0;
  const x = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (!slot) return;
    const target = state.index * slot;
    if (first.current) { x.setValue(target); first.current = false; return; }
    Animated.spring(x, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 9 }).start();
  }, [state.index, slot]);
  const badges: Record<string, number> = { messages: counts.messages, cart: counts.cart, account: counts.orders + counts.support };
  return (
    <View style={{ backgroundColor: C.white, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8), paddingHorizontal: 12 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[{ flexDirection: 'row', height: 60, borderRadius: 30, backgroundColor: '#F5F1F3', borderWidth: 1, borderColor: 'rgba(42,10,20,0.06)', padding: PAD }, float, { elevation: 4, shadowOpacity: 0.08 }]}>
        {slot > 0 && (
          <Animated.View pointerEvents="none"
            style={[{ position: 'absolute', top: PAD, left: PAD, bottom: PAD, width: slot, borderRadius: 25, backgroundColor: C.white, transform: [{ translateX: x }] },
              { elevation: 2, shadowColor: '#2A0A14', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }]} />
        )}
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
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props: any) => <TabBar {...props} />} screenOptions={{ headerShown: false, animation: 'shift' }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="categories" />
      <Tabs.Screen name="messages" />
      <Tabs.Screen name="cart" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
