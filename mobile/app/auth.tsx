// Retour de la connexion Google ou Facebook : enregistre la session puis ouvre le bon espace
// (espace vendeur pour un vendeur, accueil sinon).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { handleAuthUrl } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Button } from '@/ui';
import { C, fs } from '@/theme';
import { Text } from '@/text';
import { ownsStore, setMode } from '@/seller/kit';

export default function AuthReturn() {
  const { t } = useApp();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let done = false;
    const go = async (uid: string) => {
      if (done) return; done = true;
      supabase.rpc('record_sign_in', { p_device: Platform.OS === 'web' ? 'Navigateur' : 'Téléphone' }).then(() => undefined);
      if (await ownsStore(uid)) { setMode('seller'); router.replace('/seller'); } else router.replace('/');
    };
    // L'application déjà ouverte reçoit l'adresse par l'écouteur global ; on attend alors la session
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { if (session) go(session.user.id); });
    (async () => {
      const url = Platform.OS === 'web' ? (globalThis as any).location?.href : await Linking.getInitialURL();
      const r = await handleAuthUrl(url);
      if (Platform.OS === 'web') (globalThis as any).history?.replaceState(null, '', '/auth');
      if (typeof r === 'string') { setErr(r); return; }
      const { data } = await supabase.auth.getSession();
      if (data.session) go(data.session.user.id);
    })();
    const timer = setTimeout(() => { if (!done) setErr(t('error')); }, 15000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(timer); };
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      {err ? (
        <>
          <Ionicons name="alert-circle-outline" size={48} color={C.danger} />
          <Text style={{ fontSize: fs(16), color: C.ink, textAlign: 'center' }}>{err}</Text>
          <Button title={t('sign_in')} onPress={() => router.replace('/login')} />
        </>
      ) : <ActivityIndicator color={C.brand} size="large" />}
    </View>
  );
}
