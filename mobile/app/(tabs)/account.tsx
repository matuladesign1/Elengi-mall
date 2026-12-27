// Mon Elengi : profil, favoris, historique, coupons, commandes par étape, suivi du dernier colis, paiements,
// services du compte et produits inspirés des visites. Chaque chiffre vient de la base (account_summary).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { chatTime, useApp } from '@/lib/app';
import { usePaged, gridCols, gridW, LIST_PERF } from '@/lib/hooks';
import { Avatar, Badge, Card, GridSkeleton, PressScale, TopTabs } from '@/components';
import { CARD_SELECT, MoreFooter, ProductCard } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';
import { ownsStore, setMode } from '@/seller/kit';

const GAP = 8;

function Stat({ n, label, onPress, image }: { n: number | string; label: string; onPress: () => void; image?: string | null }) {
  return (
    <PressScale onPress={onPress} haptic style={{ flex: 1, alignItems: 'center', gap: 3 }} label={label}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {image ? <Image source={publicUrl('product-media', image)} style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: C.paper }} /> : null}
        <Text style={{ fontSize: fs(18), fontWeight: '800', color: C.ink }}>{n}</Text>
      </View>
      <Text style={{ fontSize: fs(12.5), color: C.text }} numberOfLines={1}>{label}</Text>
    </PressScale>
  );
}

function Tile({ icon, label, onPress, n = 0, color = C.ink }: { icon: any; label: string; onPress: () => void; n?: number; color?: string }) {
  return (
    <PressScale onPress={onPress} haptic style={{ width: '25%', alignItems: 'center', gap: 6, paddingVertical: 8 }} label={label}>
      <View>
        <Ionicons name={icon} size={26} color={color} />
        <Badge n={n} />
      </View>
      <Text style={{ fontSize: fs(12), color: C.text, textAlign: 'center' }} numberOfLines={2}>{label}</Text>
    </PressScale>
  );
}

export default function Account() {
  const { t, lang, userId, profile, session, requireAuth, counts, refreshCounts } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [sum, setSum] = useState<any>(null);
  const [source, setSource] = useState('history');
  const cols = gridCols(width);
  const cardW = gridW(width, GAP * 2, GAP);

  const loadSummary = useCallback(() => {
    if (!userId) { setSum(null); return; }
    supabase.rpc('account_summary').then(({ data }) => setSum(data ?? null));
    refreshCounts();
  }, [userId]);
  useFocusEffect(useCallback(() => { setStatusBarStyle('dark'); loadSummary(); }, [loadSummary]));

  const feed = usePaged<any>(async (offset, limit) => {
    if (userId) {
      const { data } = await supabase.rpc('inspired_products', { p_source: source, p_limit: limit, p_offset: offset }).select(CARD_SELECT);
      if (data?.length || offset > 0) return data;
    }
    const { data } = await supabase.rpc('feed_products', { p_sort: 'popular', p_limit: limit, p_offset: offset }).select(CARD_SELECT);
    return data;
  }, [source, userId], 20);

  const go = (path: any) => { if (requireAuth()) router.push(path); };
  // Vendeur : accès direct à l'espace vendeur ; sinon « Devenir vendeur » ouvre la création de boutique
  const [isSeller, setIsSeller] = useState(false);
  useEffect(() => { ownsStore(userId).then(setIsSeller); }, [userId]);
  const openSeller = () => { if (!requireAuth()) return; if (isSeller) { setMode('seller'); router.push('/seller'); } else router.push('/seller/apply'); };
  const EN = lang === 'en';
  const o = sum?.orders ?? {};
  const name = profile?.full_name || session?.user.email?.split('@')[0];
  const tr = sum?.tracking;

  const header = (
    <View>
      <LinearGradient colors={['#FFE3EB', '#F6F4F5'] as any} style={{ paddingTop: insets.top + 6, paddingBottom: 14, paddingHorizontal: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 20 }}>
          <Pressable onPress={() => go('/support')} hitSlop={8} accessibilityLabel={t('support')}>
            <Ionicons name="headset-outline" size={24} color={C.ink} /><Badge n={counts.support} />
          </Pressable>
          <Pressable onPress={() => router.push('/scan')} hitSlop={8} accessibilityLabel={t('scan')}><Ionicons name="scan-outline" size={24} color={C.ink} /></Pressable>
          <Pressable onPress={() => router.push('/settings')} hitSlop={8} accessibilityLabel={t('settings')}><Ionicons name="settings-outline" size={24} color={C.ink} /></Pressable>
        </View>
        {userId ? (
          <Pressable onPress={() => router.push('/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessibilityRole="button">
            <Avatar uri={publicUrl('avatars', profile?.avatar_path)} name={name} size={62} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: fs(20), fontWeight: '800', color: C.ink }} numberOfLines={1}>{name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={{ color: C.text, fontSize: fs(13.5) }}>{profile?.account_type === 'business' ? (profile?.company_name || t('business_account')) : t('edit_profile')}</Text>
                <Ionicons name="chevron-forward" size={15} color={C.text} />
              </View>
            </View>
          </Pressable>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name="E" size={62} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={{ fontSize: fs(18), fontWeight: '800', color: C.ink }}>{t('welcome_elengi')}</Text>
              <PressScale onPress={() => router.push('/login')} style={{ alignSelf: 'flex-start', backgroundColor: C.brand, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 9 }}>
                <Text style={{ color: C.white, fontWeight: '800' }}>{t('sign_in_up')}</Text>
              </PressScale>
            </View>
          </View>
        )}
        <View style={{ flexDirection: 'row' }}>
          <Stat n={sum?.favorites?.count ?? 0} image={sum?.favorites?.image} label={t('favorites')} onPress={() => go('/favorites')} />
          <Stat n={sum?.history?.count ?? 0} image={sum?.history?.image} label={t('history')} onPress={() => go('/history')} />
          <Stat n={sum?.coupons ?? 0} label={t('coupons')} onPress={() => go('/coupons')} />
          <Stat n={sum?.following ?? 0} label={t('following')} onPress={() => go('/following')} />
        </View>
      </LinearGradient>

      <Card title={t('my_orders')} action={t('see_all')} onAction={() => go('/orders')} style={{ marginTop: 0 }}>
        <View style={{ flexDirection: 'row' }}>
          {([['card-outline', 'to_pay', o.pending_payment, 'pending_payment'], ['cube-outline', 'to_ship', o.to_ship, 'to_ship'],
            ['car-outline', 'to_receive', o.to_receive, 'to_receive'], ['star-outline', 'to_review', o.to_review, 'to_review'],
            ['refresh-circle-outline', 'refunds', o.refunds, 'refunds']] as const).map(([icon, key, n, tab]) => (
            <PressScale key={key} onPress={() => go({ pathname: '/orders', params: { tab } })} haptic style={{ flex: 1, alignItems: 'center', gap: 6 }} label={t(key)}>
              <View><Ionicons name={icon} size={25} color={C.ink} /><Badge n={Number(n ?? 0)} /></View>
              <Text style={{ fontSize: fs(11.5), color: C.text, textAlign: 'center' }} numberOfLines={2}>{t(key)}</Text>
            </PressScale>
          ))}
        </View>
        {tr && (
          <Pressable onPress={() => router.push(`/order/${tr.order_id}`)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: C.paper, borderRadius: R.md, padding: 10 }}>
            <Image source={publicUrl('product-media', tr.image)} style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: C.white }} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '800', color: C.good, fontSize: fs(14) }} numberOfLines={1}>{t(`ship_${tr.status}`)}</Text>
              <Text style={{ color: C.text, fontSize: fs(13) }} numberOfLines={1}>{[tr.location, tr.note].filter(Boolean).join(' · ') || tr.number}</Text>
            </View>
            <Text style={{ fontSize: fs(12), color: C.muted }}>{chatTime(tr.at, lang, t('yesterday'))}</Text>
          </Pressable>
        )}
      </Card>

      {/* Parrainez et gagnez, puis la ligne « Commencez à vendre » (présentation des grandes plateformes) */}
      <PressScale onPress={() => go('/referral')} scale={0.98} label={EN ? 'Refer and earn' : 'Parrainez et gagnez'} style={{ marginHorizontal: 12, marginTop: 10, borderRadius: R.md, backgroundColor: C.white, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: fs(17), fontWeight: '900', color: C.ink }}>{EN ? 'Refer and earn' : 'Parrainez et gagnez'}</Text>
            <Text style={{ fontSize: fs(13), color: C.muted }} numberOfLines={2}>{EN ? 'Invite your friends to Elengi Mall with your personal code' : 'Invitez vos amis sur Elengi Mall avec votre code personnel'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
              <Text style={{ fontSize: fs(13.5), color: C.brand, fontWeight: '800' }}>{EN ? 'Invite now' : 'Inviter maintenant'}</Text>
              <Ionicons name="arrow-forward" size={15} color={C.brand} />
            </View>
          </View>
          <LinearGradient colors={['#FFB13D', '#FF6A3D', '#E8175A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 74, height: 74, borderRadius: 22, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }] }}>
            <Ionicons name="gift" size={40} color={C.white} />
          </LinearGradient>
        </View>
      </PressScale>

      <View style={{ marginHorizontal: 12, marginTop: 10, borderRadius: R.md, backgroundColor: C.white, overflow: 'hidden' }}>
        <PressScale onPress={openSeller} scale={0.99} label={isSeller ? (EN ? 'Seller center' : 'Espace vendeur') : (EN ? 'Start selling on Elengi Mall' : 'Commencez à vendre sur Elengi Mall')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 15 }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={isSeller ? 'storefront' : 'storefront-outline'} size={20} color={C.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: fs(15.5), fontWeight: '700', color: C.ink }}>{isSeller ? (EN ? 'Seller center' : 'Espace vendeur') : (EN ? 'Start selling on Elengi Mall' : 'Commencez à vendre sur Elengi Mall')}</Text>
            <Text style={{ fontSize: fs(12.5), color: C.muted }} numberOfLines={1}>{isSeller ? (EN ? 'Orders, products, messages, calls and customers' : 'Commandes, produits, messages, appels et clients') : (EN ? 'Apply to open your store' : 'Envoyez votre candidature pour ouvrir votre boutique')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </PressScale>
        <View style={{ height: 1, backgroundColor: C.line, marginLeft: 62 }} />
        <PressScale onPress={() => go('/referral')} scale={0.99} label={EN ? 'Refer and earn' : 'Parrainez et gagnez'} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 15 }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: '#FFF1E6', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="gift-outline" size={20} color="#E8620A" />
          </View>
          <Text style={{ flex: 1, fontSize: fs(15.5), fontWeight: '700', color: C.ink }}>{EN ? 'Refer and earn' : 'Parrainez et gagnez'}</Text>
          <Ionicons name="chevron-forward" size={18} color={C.faint} />
        </PressScale>
      </View>

      <Card title={t('payment_finance')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Tile icon="wallet-outline" label={t('payments')} onPress={() => go('/payments')} />
          <Tile icon="card-outline" label={t('my_cards')} onPress={() => go('/payment-methods')} />
          <Tile icon="document-text-outline" label={t('invoices')} onPress={() => go({ pathname: '/orders', params: { tab: 'paid' } })} />
          <Tile icon="shield-checkmark-outline" label={t('protection_short')} onPress={() => router.push('/protection')} color={C.good} />
          <Tile icon="pricetags-outline" label={t('coupons')} onPress={() => go('/coupons')} />
        </View>
      </Card>

      <Card title={t('more_services')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Tile icon="radio-outline" label={t('lv_entry')} onPress={() => router.push('/live')} color={C.brand} />
          <Tile icon="logo-bitcoin" label={t('co_title')} onPress={() => go('/coins')} />
          <Tile icon="document-text-outline" label={t('my_rfqs')} onPress={() => go('/rfqs')} n={sum?.rfqs ?? 0} />
          <Tile icon="location-outline" label={t('addresses')} onPress={() => go('/addresses')} />
          <Tile icon="storefront-outline" label={t('followed_stores')} onPress={() => go('/following')} />
          <Tile icon="notifications-outline" label={t('notifications')} onPress={() => go('/notifications')} n={counts.notifications} />
          <Tile icon="headset-outline" label={t('support')} onPress={() => go('/support')} />
          <Tile icon="briefcase-outline" label={isSeller ? (lang === 'en' ? 'Seller center' : 'Espace vendeur') : t('become_seller')} onPress={openSeller} />
          <Tile icon="chatbox-ellipses-outline" label={t('app_feedback')} onPress={() => go('/feedback')} />
          <Tile icon="settings-outline" label={t('settings')} onPress={() => router.push('/settings')} />
        </View>
      </Card>

      <View style={{ backgroundColor: C.paper, paddingTop: 14 }}>
        <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink, paddingHorizontal: 14 }}>{t('inspired_title')}</Text>
        {userId ? (
          <TopTabs items={[{ key: 'history', label: t('history') }, { key: 'favorites', label: t('favorites') }, { key: 'orders', label: t('orders_short') }]}
            value={source} onChange={setSource} scroll size={15} style={{ marginTop: 4, marginBottom: 6 }} />
        ) : <View style={{ height: 8 }} />}
      </View>
    </View>
  );

  return (
    <FlatList style={{ flex: 1, backgroundColor: C.paper }} data={feed.rows ?? []} keyExtractor={(p) => p.id} key={`grid-${cols}`} numColumns={cols} {...LIST_PERF}
      columnWrapperStyle={{ gap: GAP, paddingHorizontal: GAP }} contentContainerStyle={{ gap: GAP, paddingBottom: 18 }}
      onEndReached={feed.more} onEndReachedThreshold={0.7}
      refreshControl={<RefreshControl refreshing={feed.refreshing} onRefresh={() => { loadSummary(); feed.refresh(); }} colors={[C.brand]} />}
      ListHeaderComponent={header}
      ListEmptyComponent={feed.rows === null ? <GridSkeleton width={cardW} n={4} /> : <Text style={{ color: C.muted, textAlign: 'center', padding: 24 }}>{t('inspired_empty')}</Text>}
      ListFooterComponent={feed.rows?.length ? <MoreFooter loading={feed.loading} end={feed.end} text={t('end_list')} /> : null}
      renderItem={({ item }) => <ProductCard p={item} width={cardW} />} />
  );
}
