// Ouvrir sa boutique depuis l'application : nom, activité, ville, présentation.
// La boutique est créée en brouillon ; le rôle vendeur est ajouté par la base.
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { FadeIn, PressScale, toast } from '@/components';
import { Button, Field } from '@/ui';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';
import { setMode, textMuted, useL } from '@/seller/kit';

const TYPES: Record<string, [string, string]> = {
  retailer: ['Détaillant', 'Retailer'], wholesaler: ['Grossiste', 'Wholesaler'], manufacturer: ['Fabricant', 'Manufacturer'], distributor: ['Distributeur', 'Distributor'],
  importer: ['Importateur', 'Importer'], artisan: ['Artisan', 'Artisan'], company: ['Entreprise', 'Company'],
};
const slugify = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export default function OpenStore() {
  const { userId } = useApp();
  const L = useL();
  const [f, setF] = useState({ name: '', city: '', description: '', seller_type: 'retailer' });
  const [busy, setBusy] = useState(false);
  async function create() {
    if (!userId) return router.push('/login');
    if (f.name.trim().length < 2) return toast(L('Indiquez le nom de votre entreprise.', 'Enter your business name.'), 'error');
    if (f.city.trim().length < 2) return toast(L('Indiquez votre ville.', 'Enter your city.'), 'error');
    setBusy(true);
    const { error } = await supabase.from('stores').insert({
      owner_id: userId, name: f.name.trim(), slug: `${slugify(f.name) || 'boutique'}-${Math.random().toString(36).slice(2, 6)}`,
      city: f.city.trim(), seller_type: f.seller_type, description: f.description.trim() || null, country_code: 'CD',
    });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    toast(L('Boutique créée ! Ajoutez vos produits et vos documents de vérification.', 'Store created! Add your products and verification documents.'));
    setMode('seller');
    router.replace('/seller');
  }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1, backgroundColor: C.white }} contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <FadeIn style={{ alignItems: 'center', gap: 8 }}>
          <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="storefront" size={36} color={C.brand} /></View>
          <Text style={{ fontSize: fs(21), fontWeight: '900', color: C.ink, textAlign: 'center' }}>{L('Vendez sur Elengi Mall', 'Sell on Elengi Mall')}</Text>
          <Text style={[textMuted, { textAlign: 'center' }]}>{L('Particuliers et entreprises de RD Congo, devis, messagerie traduite, appels et paiement sécurisé.', 'Reach people and businesses in DR Congo with quotes, translated chat, calls and secure payment.')}</Text>
        </FadeIn>
        <Field label={L('Nom de l’entreprise', 'Business name')} value={f.name} onChangeText={(v) => setF({ ...f, name: v })} maxLength={120} />
        <Field label={L('Ville', 'City')} value={f.city} onChangeText={(v) => setF({ ...f, city: v })} placeholder="Kinshasa, Lubumbashi…" />
        <Text style={{ fontWeight: '600', color: C.text, fontSize: fs(14) }}>{L('Type d’activité', 'Business type')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.entries(TYPES).map(([k, v]) => { const on = f.seller_type === k; return <PressScale key={k} onPress={() => setF({ ...f, seller_type: k })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}><Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600' }}>{L(v[0], v[1])}</Text></PressScale>; })}
        </View>
        <Field label={L('Présentation (facultatif)', 'About (optional)')} value={f.description} onChangeText={(v) => setF({ ...f, description: v })} multiline placeholder={L('Ce que vous vendez, vos délais habituels…', 'What you sell, usual lead times…')} />
        <Button title={L('Créer ma boutique', 'Create my store')} icon="storefront-outline" busy={busy} onPress={create} />
        <Text style={[textMuted, { textAlign: 'center' }]}>{L('L’équipe Elengi Mall vérifie la boutique avant que vos produits soient visibles.', 'Elengi Mall checks your store before your products go live.')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
