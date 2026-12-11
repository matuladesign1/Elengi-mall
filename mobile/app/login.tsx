import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button, Field, s } from '@/ui';
import { C } from '@/theme';
import { Text } from '@/text';
import { deviceName } from '@/lib/push';

export default function Login() {
  const { t, lang } = useApp();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; err?: string } | null>(null);

  async function submit() {
    setBusy(true); setMsg(null);
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (error) return setMsg({ err: error.message === 'Invalid login credentials' ? t('bad_login') : error.message });
      // Notification « nouvelle connexion » sur tous les téléphones du compte
      supabase.rpc('record_sign_in', { p_device: deviceName() }).then(() => undefined);
      router.back();
    } else {
      const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim(), lang } } });
      setBusy(false);
      setMsg(error ? { err: error.message } : { ok: t('check_email') });
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{mode === 'in' ? t('sign_in') : t('sign_up')}</Text>
        <Text style={{ color: C.muted }}>{t('guest_sub')}</Text>
        {mode === 'up' && <Field label={t('full_name')} value={name} onChangeText={setName} autoComplete="name" />}
        <Field label={t('email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label={t('password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'password' : 'new-password'} />
        {msg?.err && <Text style={{ color: '#A3101C' }}>{msg.err}</Text>}
        {msg?.ok && <Text style={{ color: C.good }}>{msg.ok}</Text>}
        <Button title={mode === 'in' ? t('sign_in') : t('sign_up')} busy={busy} disabled={!email || password.length < 8} onPress={submit} />
        <Pressable onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }} style={{ padding: 8 }}>
          <Text style={{ color: C.deep, textAlign: 'center', fontWeight: '600' }}>{mode === 'in' ? t('no_account') : t('have_account')}</Text>
        </Pressable>
        <Pressable onPress={() => router.back()} style={{ padding: 8 }}><Text style={{ color: C.muted, textAlign: 'center' }}>{t('guest')}</Text></Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
