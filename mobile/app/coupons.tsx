// Mes coupons : disponibles, utilisés, expirés ; ajout par code reçu d'une boutique
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { dateLabel, useApp } from '@/lib/app';
import { SignedOut, EmptyState, ListSkeleton, PrimaryButton, TopTabs, sx, toast } from '@/components';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

export default function Coupons() {
  const { t, lang, money, userId } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [tab, setTab] = useState('available');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { if (userId) supabase.rpc('my_coupons').then(({ data }) => setRows(Array.isArray(data) ? data : [])); }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    setBusy(true);
    const { error } = await supabase.rpc('claim_coupon', { p_code: code.trim().toUpperCase() });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    setCode(''); toast(t('coupon_claimed')); load();
  }
  const list = (rows ?? []).filter((c) => c.state === tab);
  if (!userId) return <SignedOut icon="pricetags-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: C.white, padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} placeholder={t('coupon_code_ph')} placeholderTextColor={C.muted}
            autoCapitalize="characters" maxLength={32} style={[sx.input, { flex: 1 }]} />
          <PrimaryButton title={t('add')} busy={busy} disabled={code.length < 4} onPress={add} style={{ height: 46 }} />
        </View>
        <TopTabs items={[{ key: 'available', label: t('coupon_available') }, { key: 'used', label: t('coupon_used') }, { key: 'expired', label: t('coupon_expired') }]} value={tab} onChange={setTab} size={15} />
      </View>
      <FlatList data={list} keyExtractor={(c) => c.claim_id} contentContainerStyle={{ padding: 12, gap: 10 }}
        ListEmptyComponent={rows === null ? <ListSkeleton n={3} /> : <EmptyState icon="pricetags-outline" title={t('no_coupons')} text={t('no_coupons_sub')} />}
        renderItem={({ item: c }) => {
          const off = c.state !== 'available';
          const cur = c.currency ?? 'USD';
          return (
            <View style={{ flexDirection: 'row', backgroundColor: C.white, borderRadius: R.md, overflow: 'hidden', opacity: off ? 0.6 : 1 }}>
              <View style={{ width: 104, backgroundColor: off ? C.paper : C.brand, alignItems: 'center', justifyContent: 'center', padding: 10, gap: 2 }}>
                <Text style={{ fontSize: fs(22), fontWeight: '800', color: off ? C.muted : C.white }}>{c.discount_type === 'percent' ? `-${Number(c.value)}%` : money(c.value, cur)}</Text>
                <Text style={{ fontSize: fs(11.5), color: off ? C.muted : '#FFE3EA', textAlign: 'center' }}>{Number(c.min_order) > 0 ? t('from_amount', money(c.min_order, cur)) : t('no_minimum')}</Text>
              </View>
              <View style={{ flex: 1, padding: 12, gap: 4 }}>
                <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{c.title || t('coupon')}</Text>
                <Text style={{ color: C.text, fontSize: fs(13.5) }} numberOfLines={1}>{c.store?.name}</Text>
                <Text style={sx.small}>{c.ends_at ? t('valid_until', dateLabel(c.ends_at, lang)) : t('no_expiry')}</Text>
                {c.state === 'used' && c.used_at ? <Text style={sx.small}>{t('used_on', dateLabel(c.used_at, lang))}</Text> : null}
              </View>
              {!off && (
                <Pressable onPress={() => router.push(`/store/${c.store_id}`)} style={{ justifyContent: 'center', paddingHorizontal: 12 }}>
                  <Text style={{ color: C.brand, fontWeight: '800' }}>{t('use')}</Text>
                </Pressable>
              )}
            </View>
          );
        }} />
    </View>
  );
}
