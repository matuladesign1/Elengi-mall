// Réglages : compte, préférences (pays de livraison, langue, devise, notifications, économiseur de données),
// aide et informations légales, version de l'application et mise à jour, déconnexion et suppression du compte.
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase, WEB_URL } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { LANGS } from '@/lib/i18n';
import { Group, PrimaryButton, Row, sx, toast } from '@/components';
import { Sheet, flag } from '@/shop';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { unregisterPushDevice } from '@/lib/push';
import { useAppearance, type ThemeMode } from '@/lib/appearance';

const APK_URL = 'https://github.com/matuladesign1/Elengi-mall/releases/latest/download/elengi-mall.apk';
const RELEASES = 'https://api.github.com/repos/matuladesign1/Elengi-mall/releases/latest';

function Picker({ visible, title, items, value, onPick, onClose }: { visible: boolean; title: string; items: { code: string; label: string; left?: string }[]; value: string; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {items.map((i) => (
        <Pressable key={i.code} onPress={() => { onPick(i.code); onClose(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }} accessibilityRole="radio" accessibilityState={{ selected: value === i.code }}>
          {i.left ? <Text style={{ fontSize: fs(22) }}>{i.left}</Text> : null}
          <Text style={{ flex: 1, fontSize: fs(16), color: C.ink }}>{i.label}</Text>
          {value === i.code && <Ionicons name="checkmark" size={22} color={C.brand} />}
        </Pressable>
      ))}
    </Sheet>
  );
}

export default function Settings() {
  const { t, lang, setLang, currency, setCurrency, country, setCountry, countries, countryName, userId, session, dataSaver, setDataSaver, build } = useApp();
  const [sheet, setSheet] = useState<null | 'country' | 'lang' | 'currency' | 'theme'>(null);
  const { mode, setMode } = useAppearance();
  const themeLabel = t(mode === 'dark' ? 'theme_dark' : mode === 'light' ? 'theme_light' : 'theme_auto');
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const version = Constants.expoConfig?.version ?? '1.0.0';

  useEffect(() => {
    supabase.from('currencies').select('code').eq('enabled', true).order('code').then(({ data }) => setCurrencies((data ?? []).map((c: any) => c.code)));
  }, []);

  async function checkUpdate() {
    if (Platform.OS !== 'android') return Alert.alert('Elengi Mall', t('update_store'));
    setChecking(true);
    try {
      const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
      const j = await r.json();
      const latest = Number(String(j.tag_name ?? '').split('-').pop()) || 0;
      if (latest > build && build > 0) {
        Alert.alert(t('update_available'), t('update_available_sub', latest), [
          { text: t('later'), style: 'cancel' },
          { text: t('download'), onPress: () => Linking.openURL(APK_URL) },
        ]);
      } else if (build === 0) {
        Alert.alert('Elengi Mall', t('update_unknown'), [{ text: t('later'), style: 'cancel' }, { text: t('download'), onPress: () => Linking.openURL(APK_URL) }]);
      } else toast(t('up_to_date'));
    } catch { toast(t('error'), 'error'); }
    setChecking(false);
  }
  async function clearCache() {
    await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => undefined);
    toast(t('cache_cleared'));
  }
  function deleteAccount() {
    Alert.alert(t('delete_account'), t('delete_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete_account'), style: 'destructive', onPress: async () => {
        setBusy(true);
        const { error } = await callFunction('delete-account', { confirm: 'DELETE' });
        setBusy(false);
        if (error) { Alert.alert('Elengi Mall', t('error')); return; }
        await supabase.auth.signOut();
        router.replace('/');
      } },
    ]);
  }
  async function signOut(switchAccount = false) {
    await unregisterPushDevice();
    await supabase.auth.signOut();
    router.replace('/');
    if (switchAccount) setTimeout(() => router.push('/login'), 250);
  }

  const langLabel = LANGS.find((l) => l.code === lang)?.label ?? lang;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {userId && (
        <Group title={t('account')}>
          <Row icon="person-circle-outline" label={t('my_profile')} value={session?.user.email ?? ''} onPress={() => router.push('/profile')} />
          <Row icon="location-outline" label={t('addresses')} onPress={() => router.push('/addresses')} />
          <Row icon="shield-checkmark-outline" label={t('account_security')} onPress={() => router.push('/settings/security')} last />
        </Group>
      )}
      <Group title={t('preferences')}>
        <Row icon="earth-outline" label={t('ship_to_country')} value={`${flag(country)} ${countryName(country)}`} onPress={() => setSheet('country')} />
        <Row icon="language-outline" label={t('language')} value={langLabel} onPress={() => setSheet('lang')} />
        <Row icon="cash-outline" label={t('currency')} value={currency} onPress={() => setSheet('currency')} />
        <Row icon="contrast-outline" label={t('appearance')} value={themeLabel} onPress={() => setSheet('theme')} />
        {userId && <Row icon="notifications-outline" label={t('notification_settings')} onPress={() => router.push('/settings/notifications')} />}
        <Row icon="cellular-outline" label={t('data_saver')} sub={t('data_saver_sub')} last
          right={<Switch value={dataSaver} onValueChange={setDataSaver} trackColor={{ true: C.rose }} thumbColor={dataSaver ? C.brand : undefined} />} />
      </Group>
      <Group title={t('help_legal')}>
        <Row icon="headset-outline" label={t('support')} onPress={() => (userId ? router.push('/support') : router.push('/login'))} />
        <Row icon="chatbox-ellipses-outline" label={t('app_feedback')} onPress={() => (userId ? router.push('/feedback') : router.push('/login'))} />
        <Row icon="shield-outline" label={t('protection_title')} onPress={() => router.push('/protection')} />
        <Row icon="lock-closed-outline" label={t('privacy_policy')} onPress={() => Linking.openURL(`${WEB_URL}/confidentialite`)} />
        <Row icon="document-text-outline" label={t('terms')} onPress={() => Linking.openURL(`${WEB_URL}/conditions`)} />
        <Row icon="trash-bin-outline" label={t('account_deletion_info')} onPress={() => Linking.openURL(`${WEB_URL}/suppression-compte`)} last />
      </Group>
      <Group title={t('application')}>
        <Row icon="information-circle-outline" label={t('version')} value={`${version}${build ? ` (${build})` : ''}`} />
        <Row icon="cloud-download-outline" label={checking ? t('checking') : t('check_update')} onPress={checking ? undefined : checkUpdate} />
        <Row icon="trash-outline" label={t('clear_cache')} onPress={clearCache} last />
      </Group>
      {userId ? (
        <View style={{ padding: 16, gap: 10 }}>
          <PrimaryButton title={t('switch_account')} tone="outline" onPress={() => signOut(true)} />
          <PrimaryButton title={t('sign_out')} tone="dark" onPress={() => signOut()} />
          <Pressable onPress={deleteAccount} disabled={busy} style={{ padding: 10, alignItems: 'center' }}>
            <Text style={{ color: C.danger, fontWeight: '700' }}>{busy ? '…' : t('delete_account')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ padding: 16 }}><PrimaryButton title={t('sign_in_up')} onPress={() => router.push('/login')} /></View>
      )}
      <Text style={[sx.small, { textAlign: 'center' }]}>Elengi Mall · {version}</Text>

      <Picker visible={sheet === 'country'} title={t('ship_to_country')} value={country} onPick={setCountry} onClose={() => setSheet(null)}
        items={countries.filter((c) => c.enabled).map((c) => ({ code: c.code, label: pick(c.name, lang), left: flag(c.code) }))} />
      <Picker visible={sheet === 'lang'} title={t('language')} value={lang} onPick={(v) => setLang(v as any)} onClose={() => setSheet(null)}
        items={LANGS.map((l) => ({ code: l.code, label: l.label }))} />
      <Picker visible={sheet === 'theme'} title={t('appearance')} value={mode} onPick={(v) => setMode(v as ThemeMode)} onClose={() => setSheet(null)}
        items={[{ code: 'auto', label: t('theme_auto'), left: '◐' }, { code: 'light', label: t('theme_light'), left: '☀︎' }, { code: 'dark', label: t('theme_dark'), left: '☾' }]} />
      <Picker visible={sheet === 'currency'} title={t('currency')} value={currency} onPick={setCurrency} onClose={() => setSheet(null)}
        items={currencies.map((c) => ({ code: c, label: c }))} />
    </ScrollView>
  );
}
