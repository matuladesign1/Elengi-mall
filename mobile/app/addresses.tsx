// Adresses de livraison : ajout, modification, adresse par défaut, suppression
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { SignedOut, Checkbox, EmptyState, ListSkeleton, PrimaryButton, sx, toast } from '@/components';
import { Sheet, flag } from '@/shop';
import { AddressFields } from '@/checkout';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';

export default function Addresses() {
  const { t, userId, country, countryName } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    supabase.from('addresses').select('*').eq('user_id', userId).order('is_default', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data }) => setRows(data ?? []));
  }, [userId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function save() {
    const v = edit;
    if (!v.full_name?.trim() || !v.phone?.trim() || !v.city?.trim()) return toast(t('address_required'), 'error');
    setBusy(true);
    const row = { full_name: v.full_name.trim(), phone: v.phone.trim(), city: v.city.trim(), commune: v.commune?.trim() || null, street: v.street?.trim() || null,
      details: v.details?.trim() || null, country_code: v.country_code ?? country, label: v.label ?? null, is_default: !!v.is_default };
    if (row.is_default) await supabase.from('addresses').update({ is_default: false }).eq('user_id', userId);
    const { error } = v.id ? await supabase.from('addresses').update(row).eq('id', v.id) : await supabase.from('addresses').insert({ ...row, user_id: userId, is_default: row.is_default || !rows?.length });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    setEdit(null); load(); toast(t('saved'));
  }
  function remove(a: any) {
    Alert.alert(t('delete'), t('delete_address_q'), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: async () => {
      await supabase.from('addresses').delete().eq('id', a.id); load();
    } }]);
  }
  async function makeDefault(a: any) {
    await supabase.from('addresses').update({ is_default: false }).eq('user_id', userId);
    await supabase.from('addresses').update({ is_default: true }).eq('id', a.id); load();
  }

  if (!userId) return <SignedOut icon="location-outline" />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={rows ?? []} keyExtractor={(a) => a.id} contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 100 }}
        ListEmptyComponent={rows === null ? <ListSkeleton n={3} /> : <EmptyState icon="location-outline" title={t('no_addresses')} text={t('no_addresses_sub')} />}
        renderItem={({ item: a }) => (
          <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5), flex: 1 }}>{a.full_name} · {a.phone}</Text>
              {a.is_default && <Text style={{ fontSize: fs(11.5), color: C.brand, backgroundColor: C.blush, borderRadius: 4, paddingHorizontal: 6, overflow: 'hidden', fontWeight: '700' }}>{t('default')}</Text>}
            </View>
            <Text style={{ color: C.text }}>{[a.street, a.commune, a.city].filter(Boolean).join(', ')}</Text>
            <Text style={sx.small}>{flag(a.country_code)} {countryName(a.country_code)}{a.details ? ` · ${a.details}` : ''}</Text>
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 4 }}>
              {!a.is_default && <Pressable onPress={() => makeDefault(a)}><Text style={{ color: C.ink, fontWeight: '700' }}>{t('set_default')}</Text></Pressable>}
              <Pressable onPress={() => setEdit({ ...a })}><Text style={{ color: C.ink, fontWeight: '700' }}>{t('edit')}</Text></Pressable>
              <Pressable onPress={() => remove(a)}><Text style={{ color: C.danger, fontWeight: '700' }}>{t('delete')}</Text></Pressable>
            </View>
          </View>
        )} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
        <PrimaryButton title={t('new_address')} icon="add" onPress={() => setEdit({ country_code: country, is_default: !rows?.length })} />
      </View>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('edit_address') : t('new_address')} footer={<PrimaryButton title={t('save')} busy={busy} onPress={save} />}>
        {edit && (
          <>
            <AddressFields v={edit} set={(k, v) => setEdit((e: any) => ({ ...e, [k]: v }))} />
            <Text style={sx.small}>{flag(edit.country_code)} {countryName(edit.country_code)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Checkbox value={!!edit.is_default} onChange={(v) => setEdit((e: any) => ({ ...e, is_default: v }))} />
              <Text style={{ color: C.text }}>{t('set_default')}</Text>
            </View>
          </>
        )}
      </Sheet>
    </View>
  );
}

