// Sur la fiche vue par les acheteurs : barre visible seulement par le vendeur du produit (booster, résultats, modifier).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { textMuted, useL, useMyStore } from '@/seller/kit';
import { BoostButton } from '@/seller/boost';

export function OwnerBar({ product, storeId, views, published = true }: { product: string; storeId: string; views?: number | null; published?: boolean }) {
  const L = useL();
  const { store } = useMyStore();
  const mine = !!store && store.id === storeId;
  const [boost, setBoost] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!mine) return;
    supabase.from('ad_campaigns').select('id').eq('product_id', product).eq('is_boost', true).in('status', ['active', 'paused', 'pending']).limit(1).maybeSingle().then(({ data }) => setBoost(data?.id ?? null));
  }, [mine, product]));
  if (!mine) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line, paddingHorizontal: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14) }}>{L('Votre produit', 'Your product')}</Text>
        <Text style={textMuted} numberOfLines={1}>{boost ? L('Publicité en cours', 'Ad running') : L(`${views ?? 0} vue${(views ?? 0) > 1 ? 's' : ''}`, `${views ?? 0} view${(views ?? 0) > 1 ? 's' : ''}`)}</Text>
      </View>
      <Pressable onPress={() => router.push(`/seller/product/${product}`)} hitSlop={8} accessibilityRole="button"><Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(14) }}>{L('Modifier', 'Edit')}</Text></Pressable>
      {published ? (boost ? <BoostButton small light label={L('Résultats', 'Results')} onPress={() => router.push(`/seller/ads/${boost}`)} /> : <BoostButton small onPress={() => router.push(`/seller/boost?product=${product}`)} />) : null}
    </View>
  );
}
