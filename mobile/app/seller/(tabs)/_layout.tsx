// Onglets de l'espace vendeur : Tableau de bord, Commandes, Produits, Messages, Plus.
// Barre sombre pour distinguer d'un coup d'œil l'espace vendeur de l'espace acheteur ;
// pastille qui glisse avec un ressort, icône qui rebondit, retour haptique.
import { Tabs } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Badge, tap } from '@/components';
import { supabase } from '@/lib/supabase';
import { C, float, fs } from '@/theme';
import { Text } from '@/text';
import { useL, useMyStore } from '@/seller/kit';

const TABS: Record<string, { icon: string; fr: string; en: string }> = {
  index: { icon: 'grid', fr: 'Tableau', en: 'Dashboard' },
  orders: { icon: 'receipt', fr: 'Commandes', en: 'Orders' },
  products: { icon: 'cube', fr: 'Produits', en: 'Products' },
  messages: { icon: 'chatbubbles', fr: 'Messages', en: 'Messages' },
  more: { icon: 'storefront', fr: 'Boutique', en: 'Store' },
};
const PAD = 5;

function Item({ focused, icon, label, badge, onPress }: { focused: boolean; icon: string; label: string; badge: number; onPress: () => void }) {
  const s = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => { Animated.spring(s, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 12 }).start(); }, [focused]);
  const scale = Animated.multiply(s.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }), press);
  const color = focused ? C.ink : 'rgba(255,255,255,0.72)';
  const to = (n: number) => Animated.spring(press, { toValue: n, useNativeDriver: true, speed: 60, bounciness: 6 }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => to(0.88)} onPressOut={() => to(1)} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={(focused ? icon : `${icon}-outline`) as any} size={22} color={color} />
        <Badge n={badge} />
      </Animated.View>
      <Text style={{ fontSize: fs(10.5), color, fontWeight: focused ? '800' : '600' }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function Bar({ state, emitter, navigateToTab, navigation }: any) {
  const insets = useSafeAreaInsets();
  const L = useL();
  const { store } = useMyStore();
  const [badges, setBadges] = useState<Record<string, number>>({});
  const [w, setW] = useState(0);
  const slot = w > 0 ? (w - PAD * 2) / state.routes.length : 0;
  const x = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (!slot) return;
    const target = state.index * slot;
    if (first.current) { x.setValue(target); first.current = false; return; }
    Animated.spring(x, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 9 }).start();
  }, [state.index, slot]);
  // Pastilles : commandes à traiter, messages non lus, produits refusés
  useEffect(() => {
    if (!store) return;
    const load = async () => {
      const [o, c, p] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', store.id).in('status', ['paid', 'preparing']),
        supabase.from('conversations').select('store_unread').eq('store_id', store.id).gt('store_unread', 0).limit(200),
        supabase.from('products').select('id', { count: 'exact', head: true }).eq('store_id', store.id).eq('status', 'rejected'),
      ]);
      setBadges({ orders: o.count ?? 0, messages: (c.data ?? []).reduce((a: number, r: any) => a + (Number(r.store_unread) || 0), 0), products: p.count ?? 0 });
    };
    load();
    const ch = supabase.channel(`seller-bar-${store.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${store.id}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `store_id=eq.${store.id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [store?.id]);
  return (
    <View style={{ backgroundColor: C.paper, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8), paddingHorizontal: 12 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[{ flexDirection: 'row', height: 60, borderRadius: 30, backgroundColor: '#1E1418', padding: PAD }, float]}>
        {slot > 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', top: PAD, left: PAD, bottom: PAD, width: slot, borderRadius: 25, backgroundColor: C.white, transform: [{ translateX: x }] }} />}
        {state.routes.map((route: any, index: number) => {
          const focused = state.index === index;
          const meta = TABS[route.name] ?? { icon: 'ellipse', fr: route.name, en: route.name };
          const onPress = () => {
            const bus = emitter ?? navigation;
            const ev = bus?.emit?.({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (focused || ev?.defaultPrevented) return;
            tap();
            if (typeof navigateToTab === 'function') navigateToTab(route.key); else navigation?.navigate?.(route.name, route.params);
          };
          return <Item key={route.key} focused={focused} icon={meta.icon} label={L(meta.fr, meta.en)} badge={badges[route.name] ?? 0} onPress={onPress} />;
        })}
      </View>
    </View>
  );
}

export default function SellerTabs() {
  return (
    <Tabs tabBar={(props: any) => <Bar {...props} />} screenOptions={{ headerShown: false, animation: 'shift' }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="orders" />
      <Tabs.Screen name="products" />
      <Tabs.Screen name="messages" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
