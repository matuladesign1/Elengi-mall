// Espace vendeur · Produits supprimés : restaurables pendant 30 jours, avec le même SKU.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Image } from 'expo-image';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { EmptyState, ListSkeleton, PressScale, toast } from '@/components';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { textMuted, useL, useMyStore } from '@/seller/kit';
import { SkuTag } from '@/seller/products';

export default function Trash() {
  const L = useL();
  const { store } = useMyStore();
  const [rows, setRows] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!store) return;
    const { data, error } = await supabase.rpc('deleted_products', { p_store: store.id });
    if (error) toast(error.message, 'error');
    setRows(Array.isArray(data) ? data : []);
  }, [store?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function restore(p: any) {
    setBusy(p.id);
    const { error } = await supabase.rpc('restore_products', { p_ids: [p.id] });
    setBusy(null);
    if (error) { toast(error.message, 'error'); return; }
    toast(L('Produit restauré en brouillon.', 'Product restored as a draft.')); load();
  }
  if (rows === null) return <ListSkeleton n={5} />;
  return (
    <FlatList style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }} data={rows} keyExtractor={(p) => p.id}
      ListHeaderComponent={rows.length ? <Text style={textMuted}>{L('Un produit restauré revient en brouillon avec le même SKU. Renvoyez-le en vérification pour le remettre en ligne.', 'A restored product comes back as a draft with the same SKU. Send it for review to put it back online.')}</Text> : null}
      ListEmptyComponent={<EmptyState icon="trash-bin-outline" title={L('Aucun produit supprimé', 'No deleted products')} text={L('Les produits supprimés restent ici 30 jours.', 'Deleted products stay here for 30 days.')} />}
      renderItem={({ item: p }) => {
        const left = Math.max(0, Math.ceil((Date.parse(p.until) - Date.now()) / 864e5));
        return (
          <View style={[{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.white, borderRadius: R.lg, padding: 10 }, shadow]}>
            <Image source={p.image ? publicUrl('product-media', p.image) : undefined} style={{ width: 62, height: 62, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14.5) }} numberOfLines={1}>{p.title}</Text>
              <SkuTag sku={p.sku} small />
              <Text style={textMuted}>{L(`Encore ${left} jour${left > 1 ? 's' : ''}`, `${left} day${left > 1 ? 's' : ''} left`)}</Text>
            </View>
            <PressScale onPress={() => restore(p)} disabled={busy === p.id} style={{ backgroundColor: C.blush, borderRadius: R.pill, paddingHorizontal: 13, paddingVertical: 8, opacity: busy === p.id ? 0.5 : 1 }}><Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(13) }}>{L('Restaurer', 'Restore')}</Text></PressScale>
          </View>
        );
      }} />
  );
}
