// Espace vendeur · Boutique : profil et statut, appels, clients, réglages, liens vers l'espace vendeur web
// (devis, reversements, avis, documents), retour à l'espace acheteur.
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { Avatar, FadeIn, Group, PressScale, Row, toast } from '@/components';
import { C, R, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { STORE, setMode, textMuted, useL, useMyStore } from '@/seller/kit';

export default function SellerMore() {
  const L = useL();
  const insets = useSafeAreaInsets();
  const { store, reload } = useMyStore();
  const [calls, setCalls] = useState<boolean | null>(null);
  const callsOn = calls ?? store?.calls_enabled ?? true;
  const web = (path: string) => Linking.openURL(`${WEB_URL}${path}`);

  async function toggleCalls(v: boolean) {
    if (!store) return;
    setCalls(v);
    const { error } = await supabase.from('stores').update({ calls_enabled: v }).eq('id', store.id);
    if (error) { setCalls(!v); toast(error.message, 'error'); return; }
    toast(v ? L('Les clients peuvent vous appeler.', 'Buyers can call you.') : L('Appels désactivés.', 'Calls turned off.'));
    reload();
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 30 }}>
      <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink, paddingHorizontal: 16 }}>{L('Ma boutique', 'My store')}</Text>
      {store ? (
        <FadeIn style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderRadius: R.lg, padding: 14, marginHorizontal: 12, marginTop: 10 }, shadow]}>
          <Avatar uri={store.logo_path ? publicUrl('store-assets', store.logo_path) : undefined} name={store.name} size={56} square verified={store.status === 'verified'} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontWeight: '900', fontSize: fs(17), color: C.ink }} numberOfLines={1}>{store.name}</Text>
            <Text style={{ color: store.status === 'verified' ? C.good : C.wait, fontWeight: '700', fontSize: fs(13) }}>{STORE[store.status] ? L(STORE[store.status].fr, STORE[store.status].en) : store.status}</Text>
            {Number(store.rating_count) > 0 ? <Text style={textMuted}>★ {Number(store.rating).toFixed(1)} · {store.rating_count} {L('avis', 'reviews')} · {store.followers_count ?? 0} {L('abonnés', 'followers')}</Text> : null}
          </View>
          <PressScale onPress={() => router.push(`/store/${store.id}`)} style={{ backgroundColor: C.blush, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(13) }}>{L('Voir', 'View')}</Text>
          </PressScale>
        </FadeIn>
      ) : null}

      <Group title={L('Relation client', 'Customers')}>
        <Row icon="call-outline" label={L('Appels', 'Calls')} sub={L('Appels reçus, manqués et passés', 'Received, missed and made calls')} onPress={() => router.push('/seller/calls')} />
        <Row icon="people-outline" label={L('Clients', 'Customers')} sub={L('Acheteurs et conversations', 'Buyers and chats')} onPress={() => router.push('/seller/clients')} />
        <Row icon="mic-outline" label={L('Recevoir des appels', 'Receive calls')} sub={L('Les acheteurs peuvent vous appeler depuis la messagerie', 'Buyers can call you from chat')} right={<Switch value={callsOn} onValueChange={toggleCalls} trackColor={{ true: C.brand, false: C.line }} thumbColor={C.white} />} last />
      </Group>

      <Group title="Elengi Live">
        <Row icon="radio-outline" iconColor={C.brand} label={L('Elengi Live Studio', 'Elengi Live Studio')} sub={L('Présenter vos produits en direct, statistiques', 'Show your products live, statistics')} onPress={() => router.push('/seller/live')} />
        <Row icon="add-circle-outline" label={L('Préparer un live', 'Prepare a live')} onPress={() => router.push('/seller/live/new')} />
        <Row icon="gift-outline" label={L('Mes revenus Elengi Live', 'My Elengi Live earnings')} sub={L('Cadeaux reçus, gains disponibles, retraits', 'Gifts received, available earnings, withdrawals')} onPress={() => router.push('/seller/live/revenus')} last />
      </Group>
      <Group title={L('Publicité', 'Advertising')}>
        <Row icon="trending-up" iconColor={C.brand} label={L('Booster un produit', 'Boost a product')} sub={L('Le montrer à plus de clients, sur l’accueil et la recherche', 'Show it to more buyers, on home and search')} onPress={() => router.push('/seller/boost')} />
        <Row icon="megaphone-outline" label={L('Centre publicitaire', 'Ad center')} sub={L('Résultats, crédit, publicités en cours', 'Results, credit, running ads')} onPress={() => router.push('/seller/ads')} last />
      </Group>

      <Group title={L('Ventes et argent', 'Sales and money')}>
        <Row icon="cash-outline" label={L('Mes revenus', 'My earnings')} sub={L('Disponible, en attente, commissions, historique', 'Available, pending, commissions, history')} onPress={() => router.push('/seller/revenus')} />
        <Row icon="ribbon-outline" label={L('Mon abonnement', 'My plan')} sub={L('Free, Premium, Business · factures', 'Free, Premium, Business · invoices')} onPress={() => router.push('/seller/abonnement')} />
        <Row icon="document-text-outline" label={L('Demandes de devis', 'Quote requests')} onPress={() => web('/vendeur/demandes')} />
        <Row icon="wallet-outline" label={L('Reversements et retraits', 'Payouts and withdrawals')} onPress={() => web('/vendeur/reversements')} />
        <Row icon="pricetags-outline" label={L('Coupons', 'Coupons')} onPress={() => web('/vendeur/coupons')} />
        <Row icon="star-outline" label={L('Avis des clients', 'Customer reviews')} onPress={() => web('/vendeur/avis')} last />
      </Group>

      <Group title={L('Boutique', 'Store')}>
        <Row icon="create-outline" label={L('Profil et vérification', 'Profile and verification')} sub={L('Informations légales, documents, logo', 'Legal details, documents, logo')} onPress={() => web('/vendeur/boutique')} />
        <Row icon="images-outline" label={L('Vitrine', 'Showcase')} onPress={() => web('/vendeur/vitrine')} />
        <Row icon="sparkles-outline" label={L('Assistant IA', 'AI assistant')} onPress={() => web('/vendeur/assistant')} />
        <Row icon="ribbon-outline" label={L('Certifications', 'Certifications')} onPress={() => web('/vendeur/certifications')} last />
      </Group>

      <Group>
        <Row icon="swap-horizontal" label={L('Passer à l’espace acheteur', 'Switch to buyer space')} onPress={() => { setMode('buyer'); router.replace('/'); }} iconColor={C.brand} />
        <Row icon="desktop-outline" label={L('Espace vendeur sur ordinateur', 'Seller space on computer')} value="elengi-mall-admin" onPress={() => web('/vendeur')} last />
      </Group>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 }}>
        <Ionicons name="lock-closed-outline" size={14} color={C.faint} />
        <Text style={[textMuted, { fontSize: fs(12) }]}>{L('Paiements protégés par le séquestre Elengi Mall', 'Payments protected by Elengi Mall escrow')}</Text>
      </View>
    </ScrollView>
  );
}
