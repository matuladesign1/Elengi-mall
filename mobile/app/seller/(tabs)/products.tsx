// Espace vendeur · Produits : catalogue de la boutique par statut, recherche, ajout d'un produit.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useDebounced } from '@/lib/hooks';
import { Chips, EmptyState, FadeIn, ListSkeleton, PressScale, SearchBar } from '@/components';
import { C, R, float, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { PRODUCT, StatusPill, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';

export default function SellerProducts() {
  const L = useL();
  const money = useMoney();
  const insets = useSafeAreaInsets();
  const { store } = useMyStore();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const query = useDebounced(q, 350);
  const [rows, setRows] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    let r = supabase.from('products').select('id, title, status, status_note, price_min, price_max, currency, stock, moq, unit, sold_count, view_count, updated_at, product_media(path, sort, kind)')
      .eq('store_id', store.id).order('updated_at', { ascending: false }).limit(200);
    if (filter !== 'all') r = r.eq('status', filter);
    if (query.trim()) r = r.ilike('title', `%${query.trim()}%`);
    const { data } = await r;
    setRows(data ?? []);
  }, [store?.id, filter, query]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const item = ({ item: p, index }: any) => {
    const img = [...(p.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0];
    const price = p.price_min == null ? L('Prix à définir', 'No price yet') : p.price_min === p.price_max ? money(p.price_min, p.currency) : `${money(p.price_min, p.currency)} – ${money(p.price_max, p.currency)}`;
    return (
      <FadeIn delay={Math.min(index, 10) * 35}>
        <PressScale onPress={() => router.push(`/seller/product/${p.id}`)} scale={0.98}
          style={[{ flexDirection: 'row', gap: 12, backgroundColor: C.white, borderRadius: R.lg, padding: 10, marginHorizontal: 14, marginTop: 10, borderWidth: 1, borderColor: '#F0E9EC' }, shadow]}>
          {img ? <Image source={publicUrl('product-media', img.path)} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: C.paper }} contentFit="cover" transition={150} />
            : <View style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={28} color={C.brand} /></View>}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14.5) }} numberOfLines={2}>{p.title}</Text>
            <Text style={{ fontWeight: '900', color: C.brand }}>{price}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <StatusPill map={PRODUCT} value={p.status} />
              <Text style={textMuted}>{L(`Stock ${p.stock ?? 0}`, `Stock ${p.stock ?? 0}`)} · {L(`${p.sold_count ?? 0} vendus`, `${p.sold_count ?? 0} sold`)} · {p.view_count ?? 0} {L('vues', 'views')}</Text>
            </View>
            {p.status === 'rejected' && p.status_note ? <Text style={{ color: C.danger, fontSize: fs(12.5) }} numberOfLines={2}>{p.status_note}</Text> : null}
          </View>
        </PressScale>
      </FadeIn>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
      <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink, paddingHorizontal: 16, paddingTop: 8 }}>{L('Produits', 'Products')}</Text>
      <SearchBar placeholder={L('Rechercher dans mes produits', 'Search my products')} value={q} onChangeText={setQ} style={{ marginHorizontal: 14, marginTop: 8 }} />
      <Chips value={filter} onChange={setFilter} items={[
        { key: 'all', label: L('Tous', 'All') }, { key: 'published', label: L('En ligne', 'Live') }, { key: 'pending_review', label: L('En vérification', 'In review') },
        { key: 'draft', label: L('Brouillons', 'Drafts') }, { key: 'rejected', label: L('Refusés', 'Rejected') }, { key: 'archived', label: L('Archivés', 'Archived') },
      ]} />
      {rows === null ? <ListSkeleton n={5} /> : (
        <FlatList data={rows} keyExtractor={(p) => p.id} renderItem={item} contentContainerStyle={{ paddingBottom: 110 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListEmptyComponent={<EmptyState icon="cube-outline" title={L('Aucun produit ici', 'No products here')} text={L('Ajoutez votre premier produit : photos, prix par quantité et description. L’équipe le vérifie avant sa mise en ligne.', 'Add your first product: photos, prices by quantity and a description. The team checks it before it goes live.')} action={L('Ajouter un produit', 'Add a product')} onAction={() => router.push('/seller/product/new')} />} />
      )}
      <PressScale onPress={() => router.push('/seller/product/new')} label={L('Ajouter un produit', 'Add a product')}
        style={[{ position: 'absolute', right: 18, bottom: 18, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.brand, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 13 }, float]}>
        <Ionicons name="add" size={22} color={C.white} />
        <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15) }}>{L('Ajouter', 'Add')}</Text>
      </PressScale>
    </View>
  );
}
