// Protection des commandes Elengi Mall : textes publiés par l'équipe (réglages de la plateforme)
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { pick, useApp } from '@/lib/app';
import { sx } from '@/components';
import { C, R, fs, lh } from '@/theme';
import { Text } from '@/text';
import { PayLogos } from '@/paylogo';

const ITEMS = [['secure_payment', 'shield-checkmark-outline'], ['refund_policy', 'cash-outline'], ['support', 'headset-outline'], ['data_privacy', 'lock-closed-outline']] as const;

export default function Protection() {
  const { t, lang, settings } = useApp();
  const p = settings?.order_protection ?? {};
  const methods: string[] = Array.isArray(settings?.accepted_payment_methods) ? settings.accepted_payment_methods : [];
  const email = typeof settings?.support_email === 'string' ? settings.support_email : null;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: C.goodBg, borderRadius: R.lg, padding: 18, gap: 8, alignItems: 'center' }}>
        <Ionicons name="shield-checkmark" size={46} color={C.good} />
        <Text style={[sx.h1, { textAlign: 'center' }]}>{t('protection_title')}</Text>
        <Text style={[sx.body, { textAlign: 'center' }]}>{t('protection_sub')}</Text>
      </View>
      {ITEMS.map(([k, icon]) => p[k] ? (
        <View key={k} style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, flexDirection: 'row', gap: 12 }}>
          <Ionicons name={icon} size={28} color={C.good} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{pick(p[k].title, lang)}</Text>
            <Text style={{ color: C.text, fontSize: fs(14.5), lineHeight: lh(20) }}>{pick(p[k].body, lang)}</Text>
          </View>
        </View>
      ) : null)}
      {methods.length > 0 && (
        <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>{t('payments_accepted')}</Text>
          <PayLogos ids={methods} h={20} bankLabel={t('pm_bank_transfer')} />
        </View>
      )}
      {email ? <Text style={sx.small}>{t('support_contact', email)}</Text> : null}
    </ScrollView>
  );
}
