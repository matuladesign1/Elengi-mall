// Espace vendeur : pile d'écrans propre au vendeur (onglets, fiche produit, appels, clients, ouverture de boutique)
import { Stack } from 'expo-router';
import { C, fs } from '@/theme';
import { useL } from '@/seller/kit';

export default function SellerLayout() {
  const L = useL();
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: C.white }, headerTintColor: C.ink, headerShadowVisible: false,
      headerTitleStyle: { fontWeight: '800', fontSize: fs(17) }, contentStyle: { backgroundColor: C.paper },
      headerBackButtonDisplayMode: 'minimal', animation: 'ios_from_right', gestureEnabled: true,
    }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="product/[id]" options={{ title: L('Fiche produit', 'Product') }} />
      <Stack.Screen name="ads/index" options={{ title: L('Centre publicitaire', 'Ad center') }} />
      <Stack.Screen name="ads/[id]" options={{ title: L('Résultats', 'Results') }} />
      <Stack.Screen name="boost" options={{ title: L('Booster', 'Boost'), animation: 'slide_from_bottom' }} />
      <Stack.Screen name="import" options={{ title: L('Importer des produits', 'Import products') }} />
      <Stack.Screen name="trash" options={{ title: L('Produits supprimés', 'Deleted products') }} />
      <Stack.Screen name="calls" options={{ title: L('Appels', 'Calls') }} />
      <Stack.Screen name="payment-link" options={{ title: L('Lien de paiement', 'Payment link') }} />
      <Stack.Screen name="clients" options={{ title: L('Clients', 'Customers') }} />
      <Stack.Screen name="revenus" options={{ title: L('Mes revenus', 'My earnings') }} />
      <Stack.Screen name="abonnement" options={{ title: L('Mon abonnement', 'My plan') }} />
      <Stack.Screen name="live/index" options={{ title: 'Elengi Live Studio' }} />
      <Stack.Screen name="live/new" options={{ title: L('Préparer un live', 'Prepare a live') }} />
      <Stack.Screen name="live/[id]" options={{ title: 'Elengi Live Studio' }} />
      <Stack.Screen name="live/revenus" options={{ title: L('Mes revenus Elengi Live', 'My Elengi Live earnings') }} />
      <Stack.Screen name="apply" options={{ headerShown: false, animation: 'slide_from_bottom' }} />
      <Stack.Screen name="open" options={{ title: L('Ouvrir ma boutique', 'Open my store'), presentation: 'modal', animation: 'slide_from_bottom' }} />
    </Stack>
  );
}
