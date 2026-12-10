// Boutiques suivies : accès à la boutique, discussion, ne plus suivre
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, sx, toast } from '@/components';
import { BLUE, flag } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

export default function Following() {
  const { t, userId, countryName } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const load = useCallback(() => {
    supabase.from('store_follows').select('created_at, stores(id, name, logo_path, status, seller_type, country_code, city, rating, rating_count, followers_count)')
      .eq('user_id', userId).order('created_at', { ascending: false }).then(({ data }) => setRows((data ?? []).map((x: any) => x.stores).filter(Boolean)));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function unfollow(s: any) {
    await supabase.from('store_follows').delete().eq('user_id', userId).eq('store_id', s.id);
    setRows((r) => (r ?? []).filter((x) => x.id !== s.id)); toast(t('unfollowed'));
  }
  if (!userId) return <SignedOut icon="storefront-outline" />;
  return (
    <FlatList data={rows ?? []} keyExtractor={(s) => s.id} contentContainerStyle={{ padding: 12, gap: 10 }}
      ListEmptyComponent={rows === null ? <ListSkeleton /> : <EmptyState icon="storefront-outline" title={t('no_following')} text={t('no_following_sub')} />}
      renderItem={({ item: s }) => (
        <Pressable onPress={() => router.push(`/store/${s.id}`)} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Image source={publicUrl('store-assets', s.logo_path) ?? require('../assets/icon.png')} style={{ width: 50, height: 50, borderRadius: 8, borderWidth: 1, borderColor: C.line }} contentFit="contain" />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }} numberOfLines={1}>{s.name}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {s.status === 'verified' && <Ionicons name="shield-checkmark" size={13} color={BLUE} />}
              <Text style={sx.small} numberOfLines={1}>{[t(`st_${s.seller_type}`), countryName(s.country_code)].join(' · ')} {flag(s.country_code)}</Text>
            </View>
            <Text style={sx.small}>{t('followers_n', s.followers_count ?? 0)}{s.rating_count ? ` · ★ ${Number(s.rating).toFixed(1)}` : ''}</Text>
          </View>
          <Pressable onPress={() => unfollow(s)} hitSlop={6} style={{ borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={{ fontWeight: '700', color: C.text, fontSize: fs(13) }}>{t('unfollow')}</Text>
          </Pressable>
        </Pressable>
      )} />
  );
}
