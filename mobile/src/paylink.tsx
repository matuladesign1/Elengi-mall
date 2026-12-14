// Lien de paiement envoyé par le vendeur dans la discussion : carte « Commande » (statut, total, expédition convenue,
// livraison) et lecture de l'état réel auprès du serveur. Le client ne voit jamais le prix du vendeur ni la commission.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

// État affiché : celui de la commande du client si elle existe, sinon celui du lien
export function linkState(l: any): string {
  if (!l) return 'pending';
  const o = l.my_order;
  if (o && o.status !== 'cancelled') return o.status === 'pending_payment' ? 'pending' : ['paid', 'preparing', 'shipped', 'delivered', 'completed'].includes(o.status) ? 'paid' : o.status;
  if (l.status === 'paid') return 'paid';
  if (l.status === 'cancelled') return 'cancelled';
  if (l.status === 'expired') return 'expired';
  return l.is_seller ? 'client' : 'choose';
}
export const STATE_KEY: Record<string, string> = {
  pending: 'pl_st_pending', paid: 'pl_st_paid', cancelled: 'pl_st_cancelled', expired: 'pl_st_expired', choose: 'pl_st_choose', client: 'pl_st_client',
};
export const stateColor = (s: string) => (s === 'paid' ? C.good : s === 'cancelled' || s === 'expired' ? C.muted : C.wait);

export function shipLine(l: any, t: (k: string, ...a: (string | number)[]) => string) {
  if (l?.ship_days == null) return null;
  return Number(l.ship_days) === 0 ? t('pl_ship_now') : t('pl_ship_days', l.ship_days);
}
export function deliveryLine(l: any, t: (k: string, ...a: (string | number)[]) => string) {
  const o = l?.my_order;
  if (o && o.status !== 'cancelled') {
    if (o.pickup_office) return t('pl_pickup_at', [o.pickup_office.name, o.pickup_office.commune ?? o.pickup_office.city].filter(Boolean).join(', '));
    const a = o.shipping_address ?? {};
    return [a.street, a.commune, a.city].filter(Boolean).join(', ') || t('pl_method_seller');
  }
  return t('pl_to_choose');
}

export function usePayLink(id: string | null | undefined) {
  const [l, setL] = useState<any>(undefined);
  const load = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.rpc('payment_link_card', { p_link: id });
    setL(data ?? null);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return { link: l, reload: load };
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: C.muted, fontSize: fs(13) }}>{label}</Text>
      <Text style={{ color: C.ink, fontSize: fs(15), fontWeight: strong ? '800' : '500' }} numberOfLines={2}>{value}</Text>
    </View>
  );
}

export function PayLinkCard({ linkId }: { linkId: string }) {
  const { t, money } = useApp();
  const { link } = usePayLink(linkId);
  if (link === undefined) return <View style={{ width: 260, padding: 16 }}><ActivityIndicator color={C.brand} /></View>;
  if (link === null) return <Text style={{ color: C.muted, width: 240 }}>{t('unavailable')}</Text>;
  const st = linkState(link);
  const items: any[] = link.items ?? [];
  const first = items[0];
  const total = link.my_order && link.my_order.status !== 'cancelled' ? link.my_order.total : link.subtotal;
  const open = () => router.push(`/paylink/${link.token}`);
  const ship = shipLine(link, t);
  return (
    <Pressable onPress={open} style={{ width: 268, backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink }}>{t('pl_order')}</Text>
        <Ionicons name="chevron-forward" size={18} color={C.ink} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Image source={first?.image ? publicUrl('product-media', first.image) : undefined} style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.ink, fontSize: fs(14) }} numberOfLines={2}>{first?.description}{items.length > 1 ? ` + ${items.length - 1}` : ''}</Text>
          <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t('pl_items_n', items.reduce((a, i) => a + Number(i.quantity || 0), 0))}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: C.paper, borderRadius: 10, padding: 12, gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: C.muted, fontSize: fs(13) }}>{t('pl_status')}</Text>
          <Text style={{ color: stateColor(st), fontSize: fs(15), fontWeight: '800' }}>{t(STATE_KEY[st] ?? 'pl_st_pending')}</Text>
        </View>
        <Line label={t('pl_total')} value={money(total, link.currency)} strong />
        {ship ? <Line label={t('pl_ship_agreed')} value={ship} /> : null}
        <Line label={t('pl_deliver')} value={deliveryLine(link, t)} />
      </View>
      {!link.is_seller && ['choose', 'pending'].includes(st) && link.for_me ? (
        <Pressable onPress={open} style={{ height: 44, borderRadius: R.pill, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(15.5) }}>{t('pl_pay_btn')}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={open} style={{ height: 40, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.ink, fontWeight: '800', fontSize: fs(14.5) }}>{t('pl_view')}</Text>
        </Pressable>
      )}
    </Pressable>
  );
}
