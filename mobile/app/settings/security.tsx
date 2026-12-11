// Sécurité du compte : adresse e-mail (changement confirmé par e-mail), mot de passe, moyens de connexion,
// déconnexion de tous les appareils.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { SignedOut, Card, PrimaryButton, sx, toast } from '@/components';
import { C, fs } from '@/theme';
import { Text, TextInput } from '@/text';
import { unregisterPushDevice } from '@/lib/push';

export default function Security() {
  const { t, userId, session } = useApp();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [identities, setIdentities] = useState<any[]>([]);
  useEffect(() => {
    supabase.auth.getUserIdentities().then(({ data }: any) => setIdentities(data?.identities ?? []));
  }, []);

  async function changeEmail() {
    setBusy('email');
    const { error } = await supabase.auth.updateUser({ email: email.trim() });
    setBusy(null);
    if (error) return toast(error.message, 'error');
    setEmail('');
    Alert.alert('Elengi Mall', t('email_change_sent'));
  }
  async function changePassword() {
    if (pw !== pw2) return toast(t('passwords_differ'), 'error');
    setBusy('pw');
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(null);
    if (error) return toast(/reauth/i.test(error.message) ? t('reauth_needed') : error.message, 'error');
    setPw(''); setPw2('');
    toast(t('password_changed'));
  }
  async function signOutEverywhere() {
    Alert.alert(t('sign_out_all'), t('sign_out_all_sub'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('sign_out_all'), style: 'destructive', onPress: async () => { await unregisterPushDevice(); await supabase.auth.signOut({ scope: 'global' }); router.replace('/'); } },
    ]);
  }

  const confirmed = !!session?.user.email_confirmed_at;
  if (!userId) return <SignedOut icon="shield-checkmark-outline" />;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Card title={t('email')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: fs(16), color: C.ink, flex: 1 }}>{session?.user.email}</Text>
          <Ionicons name={confirmed ? 'checkmark-circle' : 'alert-circle'} size={18} color={confirmed ? C.good : C.wait} />
          <Text style={{ color: confirmed ? C.good : C.wait, fontSize: fs(13) }}>{confirmed ? t('verified_email') : t('unverified_email')}</Text>
        </View>
        <TextInput value={email} onChangeText={setEmail} placeholder={t('new_email')} placeholderTextColor={C.muted} autoCapitalize="none" keyboardType="email-address" style={sx.input} />
        <PrimaryButton title={t('change_email')} tone="outline" busy={busy === 'email'} disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} onPress={changeEmail} />
      </Card>
      <Card title={t('password_title')}>
        <TextInput value={pw} onChangeText={setPw} placeholder={t('new_password')} placeholderTextColor={C.muted} secureTextEntry autoComplete="new-password" style={sx.input} />
        <TextInput value={pw2} onChangeText={setPw2} placeholder={t('confirm_password')} placeholderTextColor={C.muted} secureTextEntry autoComplete="new-password" style={sx.input} />
        <PrimaryButton title={t('change_password')} tone="outline" busy={busy === 'pw'} disabled={pw.length < 8 || !pw2} onPress={changePassword} />
      </Card>
      <Card title={t('sign_in_methods')}>
        {(identities.length ? identities : [{ provider: 'email' }]).map((i: any) => (
          <View key={i.provider + (i.id ?? '')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name={i.provider === 'email' ? 'mail-outline' : i.provider === 'phone' ? 'call-outline' : 'logo-google'} size={20} color={C.ink} />
            <Text style={{ flex: 1, color: C.ink, fontSize: fs(15) }}>{i.provider === 'email' ? t('email_password') : i.provider}</Text>
            <Text style={{ color: C.good, fontSize: fs(13), fontWeight: '700' }}>{t('connected')}</Text>
          </View>
        ))}
      </Card>
      <View style={{ padding: 16 }}>
        <PrimaryButton title={t('sign_out_all')} tone="outline" icon="log-out-outline" onPress={signOutEverywhere} />
      </View>
    </ScrollView>
  );
}
