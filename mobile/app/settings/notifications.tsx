// Préférences de notification : l'acheteur coupe les groupes qu'il ne veut pas recevoir.
// Les paiements à faire, les confirmations de paiement, les appels entrants et les connexions au compte
// restent toujours envoyés (règle tenue par la base).
// En haut : l'état des notifications sur ce téléphone (barre de notification), avec accès aux réglages.
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Switch } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { askPushPermission } from '@/lib/push';
import { SignedOut, Group, Row, sx, toast } from '@/components';
import { C } from '@/theme';
import { Text } from '@/text';

const GROUPS: [string, string][] = [
  ['messages', 'chatbubbles-outline'], ['orders', 'receipt-outline'], ['quotes', 'document-text-outline'], ['search', 'search-outline'],
  ['reviews', 'star-outline'], ['support', 'headset-outline'], ['other', 'megaphone-outline'],
];

export default function NotificationSettings() {
  const { t, userId } = useApp();
  const [prefs, setPrefs] = useState<Record<string, boolean> | null>(null);
  const [phone, setPhone] = useState<boolean | null>(null);
  const checkPhone = useCallback(() => {
    Notifications.getPermissionsAsync().then((p) => setPhone(p.granted)).catch(() => setPhone(null));
  }, []);
  useFocusEffect(useCallback(() => { checkPhone(); }, [checkPhone]));
  useEffect(() => {
    if (!userId) return;
    supabase.from('user_private').select('notification_prefs').eq('user_id', userId).maybeSingle().then(({ data }) => setPrefs(data?.notification_prefs ?? {}));
  }, [userId]);
  async function set(k: string, v: boolean) {
    const next = { ...(prefs ?? {}), [k]: v };
    setPrefs(next);
    const { error } = await supabase.from('user_private').update({ notification_prefs: next }).eq('user_id', userId);
    if (error) { toast(error.message, 'error'); setPrefs(prefs); }
  }
  async function enablePhone() {
    if (await askPushPermission()) { setPhone(true); return; }
    Linking.openSettings().catch(() => undefined);
  }
  if (!userId) return <SignedOut icon="notifications-outline" />;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
      <Group title={t('push_phone')}>
        <Row icon={phone === false ? 'notifications-off-outline' : 'phone-portrait-outline'} label={t('push_phone_bar')}
          sub={phone === false ? t('push_off_sub') : t('push_on_sub')}
          value={phone === null ? '' : phone ? t('push_on') : t('push_off')}
          onPress={phone ? () => { Linking.openSettings().catch(() => undefined); } : enablePhone} last />
      </Group>
      <Text style={[sx.small, { padding: 16, paddingBottom: 0 }]}>{t('notif_intro')}</Text>
      <Group>
        {GROUPS.map(([k, icon], i) => (
          <Row key={k} icon={icon} label={t(`ng_${k}`)} sub={t(`ng_${k}_sub`)} last={i === GROUPS.length - 1}
            right={<Switch value={prefs ? prefs[k] !== false : true} disabled={!prefs} onValueChange={(v) => set(k, v)} trackColor={{ true: C.rose }} thumbColor={prefs?.[k] !== false ? C.brand : undefined} />} />
        ))}
      </Group>
      <Text style={[sx.small, { padding: 16 }]}>{t('notif_always')}</Text>
    </ScrollView>
  );
}
