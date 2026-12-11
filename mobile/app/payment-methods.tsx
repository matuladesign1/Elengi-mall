// Moyens de paiement du client : cartes enregistrées chez Stripe (Visa, Mastercard…), ajout, carte par défaut, suppression.
// Le numéro de carte se saisit uniquement sur la page sécurisée de Stripe ; l'application ne garde que la marque,
// les 4 derniers chiffres et la date d'expiration, écrits par le serveur.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Card, ListSkeleton, PrimaryButton, SignedOut, sx, toast } from '@/components';
import { ActionSheet } from '@/shop';
import { brandLabel, cardExpired, cardExpiry, SecureNote, usePayConfig, useSavedCards, type SavedCard } from '@/payments';
import { openSecurePage } from '@/securepay';
import { C, R, fs, sz } from '@/theme';
import { Text } from '@/text';

export default function PaymentMethods() {
  const { t, lang, userId } = useApp();
  const cfg = usePayConfig(userId);
  const { cards, reload } = useSavedCards(userId);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<SavedCard | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  if (!userId) return <SignedOut icon="card-outline" />;
  const label = (c: SavedCard) => `${brandLabel(c.brand)} ${t('card_ending', c.last4)}`;

  const add = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await callFunction('payments', { action: 'card_add', lang });
      if (r.error || !r.data?.url) { toast(r.error === 'not_configured' ? t('cards_unavailable') : (r.error ?? t('error')), 'error'); return; }
      const res = await openSecurePage(r.data.url, r.data.return_url ?? cfg?.return_url ?? '');
      if (res.etat === 'carte' && res.session_id) {
        // La carte est enregistrée par le serveur après lecture chez Stripe (et par le webhook en parallèle)
        let saved = false;
        for (let i = 0; i < 4 && !saved; i++) {
          const s = await callFunction('payments', { action: 'card_sync', session_id: res.session_id });
          saved = s.data?.status === 'saved';
          if (!saved) await new Promise((x) => setTimeout(x, 1500));
        }
        await reload();
        toast(saved ? t('card_added') : t('card_pending'), saved ? 'ok' : 'info');
      }
    } finally { setBusy(false); }
  };

  const makeDefault = async (c: SavedCard) => {
    const r = await callFunction('payments', { action: 'card_default', card_id: c.id });
    if (r.error) toast(r.error, 'error'); else await reload();
  };
  const remove = (c: SavedCard) => {
    Alert.alert(t('card_remove_q', label(c)), t('card_remove_sub'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('card_remove'), style: 'destructive', onPress: async () => {
        const r = await callFunction('payments', { action: 'card_remove', card_id: c.id });
        if (r.error) toast(r.error, 'error'); else { toast(t('card_removed')); await reload(); }
      } },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }} colors={[C.brand]} />}>
      <Card title={t('saved_cards')}>
        {cards === null || cfg === undefined ? <ListSkeleton n={2} /> : cards.length === 0 ? (
          <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
            <Ionicons name="card-outline" size={sz(40)} color={C.faint} />
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(16) }}>{t('no_cards')}</Text>
            <Text style={[sx.body, { textAlign: 'center' }]}>{cfg?.card ? t('no_cards_sub') : t('cards_unavailable')}</Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {cards.map((c) => {
              const expired = cardExpired(c);
              return (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: R.md, borderWidth: 1, borderColor: c.is_default ? C.brand : C.line, backgroundColor: C.white }}>
                  <View style={{ width: 52, height: 36, borderRadius: 7, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(11) }} numberOfLines={1}>{brandLabel(c.brand).slice(0, 10)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('card_ending', c.last4)}</Text>
                      {c.is_default ? <Text style={{ fontSize: fs(11.5), fontWeight: '800', color: C.brand, backgroundColor: C.blush, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: 'hidden' }}>{t('card_default')}</Text> : null}
                    </View>
                    <Text style={{ color: expired ? C.danger : C.muted, fontSize: fs(13) }}>{expired ? t('card_expired') : t('card_expires', cardExpiry(c))}</Text>
                  </View>
                  <Pressable onPress={() => setMenu(c)} hitSlop={12} accessibilityRole="button" accessibilityLabel={label(c)}>
                    <Ionicons name="ellipsis-horizontal" size={sz(22)} color={C.text} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
        {cfg?.card ? (
          <PrimaryButton title={t('add_card')} icon="add" onPress={add} busy={busy} />
        ) : null}
        {busy ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}><ActivityIndicator color={C.brand} /><Text style={sx.small}>{t('card_adding')}</Text></View> : null}
        <Text style={[sx.small, { textAlign: 'center' }]}>{t('add_card_sub')}</Text>
      </Card>
      <View style={{ marginHorizontal: 12, marginTop: 10 }}>
        <SecureNote text={t('cards_security')} />
      </View>
      <Card title={t('payments')} onAction={() => router.push('/payments')}>
        <Text style={sx.body}>{t('payments_note')}</Text>
      </Card>
      <ActionSheet visible={!!menu} title={menu ? label(menu) : ''} onClose={() => setMenu(null)}
        actions={menu ? [
          ...(!menu.is_default && !cardExpired(menu) ? [{ label: t('card_make_default'), icon: 'star-outline', onPress: () => makeDefault(menu) }] : []),
          { label: t('card_remove'), icon: 'trash-outline', danger: true, onPress: () => remove(menu) },
        ] : []} />
    </ScrollView>
  );
}
