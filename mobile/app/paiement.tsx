// Retour d'un paiement terminé hors de l'application (lien elengimall://paiement depuis le navigateur) :
// le serveur vérifie le paiement ou la carte chez le prestataire, puis l'écran utile s'ouvre.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { callFunction, supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { sx } from '@/components';
import { C } from '@/theme';
import { Text } from '@/text';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PaymentReturn() {
  const p = useLocalSearchParams<{ etat?: string; attempt?: string; session_id?: string }>();
  const { t, ready, userId } = useApp();
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    (async () => {
      if (!userId) { router.replace('/login'); return; }
      const session = typeof p.session_id === 'string' && /^cs_[A-Za-z0-9_]{8,200}$/.test(p.session_id) ? p.session_id : null;
      const attempt = typeof p.attempt === 'string' && UUID.test(p.attempt) ? p.attempt : null;
      if (session) {
        await callFunction('payments', { action: 'card_sync', session_id: session });
        router.replace('/payment-methods');
        return;
      }
      if (attempt) {
        if (p.etat !== 'annule') await callFunction('payments', { action: 'check', attempt_id: attempt });
        const { data } = await supabase.from('payment_attempts').select('order_ids').eq('id', attempt).maybeSingle();
        const ids: string[] = data?.order_ids ?? [];
        if (ids.length) { router.replace({ pathname: '/pay', params: { ids: ids.join(',') } }); return; }
      }
      router.replace('/orders');
    })();
  }, [ready, userId]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: C.white, padding: 24 }}>
      <ActivityIndicator color={C.brand} size="large" />
      <Text style={[sx.body, { textAlign: 'center' }]}>{t('pay_checking')}</Text>
    </View>
  );
}
