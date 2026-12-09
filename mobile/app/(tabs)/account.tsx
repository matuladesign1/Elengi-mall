import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { callFunction, supabase, WEB_URL } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { LANGS } from '@/lib/i18n';
import { Button, s } from '@/ui';
import { C } from '@/theme';

function Choice({ items, value, onPick }: { items: { code: string; label: string }[]; value: string; onPick: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((i) => (
        <Pressable key={i.code} onPress={() => onPick(i.code)} accessibilityState={{ selected: value === i.code }}
          style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: value === i.code ? C.ink : C.line, backgroundColor: value === i.code ? C.ink : C.white }}>
          <Text style={{ color: value === i.code ? C.white : C.text, fontWeight: '600' }}>{i.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function Account() {
  const { t, lang, setLang, currency, setCurrency, session, profile } = useApp();
  const [currencies, setCurrencies] = useState<{ code: string; label: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from('currencies').select('code').eq('enabled', true).order('code').then(({ data }) => setCurrencies((data ?? []).map((c) => ({ code: c.code, label: c.code })))); }, []);

  function deleteAccount() {
    Alert.alert(t('delete_account'), t('delete_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete_account'), style: 'destructive', onPress: async () => {
        setBusy(true);
        const { error } = await callFunction('delete-account', { confirm: 'DELETE' });
        setBusy(false);
        if (error) { Alert.alert('Elengi Mall', t('error')); return; }
        await supabase.auth.signOut();
      } },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      {session ? (
        <View style={s.section}>
          <Text style={s.h1}>{profile?.full_name || session.user.email}</Text>
          <Text style={{ color: C.muted }}>{session.user.email}</Text>
          <Button kind="ghost" icon="receipt-outline" title={t('my_orders')} onPress={() => router.push('/orders')} />
        </View>
      ) : (
        <View style={s.section}>
          <Text style={s.h2}>{t('guest_title')}</Text>
          <Text style={{ color: C.muted }}>{t('guest_sub')}</Text>
          <Button title={t('sign_in')} onPress={() => router.push('/login')} />
        </View>
      )}
      <View style={s.section}><Text style={s.h2}>{t('language')}</Text><Choice items={LANGS} value={lang} onPick={(v) => setLang(v as any)} /></View>
      {currencies.length > 0 && <View style={s.section}><Text style={s.h2}>{t('currency')}</Text><Choice items={currencies} value={currency} onPick={setCurrency} /></View>}
      <View style={s.section}>
        <Text style={s.h2}>{t('become_seller')}</Text>
        <Text style={{ color: C.muted }}>{t('become_seller_sub')}</Text>
        <Button kind="ghost" icon="storefront-outline" title={t('become_seller')} onPress={() => Linking.openURL(`${WEB_URL}/vendeur`)} />
      </View>
      {session && (
        <View style={{ gap: 10 }}>
          <Button kind="ghost" title={t('sign_out')} onPress={() => supabase.auth.signOut()} />
          <Button kind="danger" title={t('delete_account')} busy={busy} onPress={deleteAccount} />
        </View>
      )}
    </ScrollView>
  );
}
