// Logos des moyens de paiement, affichés en petit à la place de leur nom.
// Cartes : dessins officiels des marques (paquet « payment-icons », licence MPL-2.0).
// Airtel et Orange : symboles officiels de la marque (paquet « simple-icons », CC0) aux couleurs de la marque.
// Un moyen sans fichier de logo garde une petite étiquette à son nom. Chaque logo garde son nom pour les lecteurs d'écran.
import { Image, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, fs, sz } from './theme';
import { Text } from './text';

const CARD = 191 / 120; // proportions d'une carte bancaire

const FILES: Record<string, { src: ImageSourcePropType; square?: boolean }> = {
  visa: { src: require('../assets/pay/card-visa.png') },
  mastercard: { src: require('../assets/pay/card-mastercard.png') },
  amex: { src: require('../assets/pay/card-amex.png') },
  discover: { src: require('../assets/pay/card-discover.png') },
  diners: { src: require('../assets/pay/card-diners.png') },
  jcb: { src: require('../assets/pay/card-jcb.png') },
  unionpay: { src: require('../assets/pay/card-unionpay.png') },
  airtel_money: { src: require('../assets/pay/airtel.png'), square: true },
  orange_money: { src: require('../assets/pay/orange.png'), square: true },
};

const NAMES: Record<string, string> = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club',
  jcb: 'JCB', unionpay: 'UnionPay', cartes_bancaires: 'Cartes Bancaires', interac: 'Interac',
  mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney',
  mtn_momo: 'MTN MoMo', moov_money: 'Moov Money', wave: 'Wave', multicaixa: 'Multicaixa',
};

// Ce que recouvre un moyen général
const GROUPS: Record<string, string[]> = {
  card: ['visa', 'mastercard'],
  mobile_money: ['mpesa', 'airtel_money', 'orange_money'],
};

export const payName = (id: string) => NAMES[id] ?? (id ? id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ') : '');
export const hasPayLogo = (id: string) => !!FILES[id] || !!GROUPS[id];

// Un logo, de la hauteur h (en points)
export function PayLogo({ id, h = 18 }: { id: string; h?: number }) {
  const height = sz(h);
  const width = Math.round(height * CARD);
  const f = FILES[id];
  const box = { height, borderRadius: Math.max(3, Math.round(height / 6)), borderWidth: 1, borderColor: C.line, backgroundColor: C.white, overflow: 'hidden' as const };
  if (f && !f.square) {
    return <Image source={f.src} style={{ width, height, borderRadius: box.borderRadius }} resizeMode="contain" accessible accessibilityLabel={payName(id)} />;
  }
  if (f) {
    return (
      <View style={[box, { width, alignItems: 'center', justifyContent: 'center' }]} accessible accessibilityLabel={payName(id)}>
        <Image source={f.src} style={{ width: height * 0.78, height: height * 0.78 }} resizeMode="contain" />
      </View>
    );
  }
  return (
    <View style={[box, { minWidth: width, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' }]} accessible accessibilityLabel={payName(id)}>
      <Text style={{ fontSize: fs(Math.max(9.5, h * 0.55)), fontWeight: '800', color: C.ink }} numberOfLines={1}>{payName(id)}</Text>
    </View>
  );
}

// Logos d'un moyen (une carte donne Visa et Mastercard, le mobile money donne ses opérateurs) ;
// le virement bancaire, sans marque, garde son icône et son nom.
export function PayLogos({ ids, h = 18, bankLabel }: { ids: string[]; h?: number; bankLabel?: string }) {
  const list: string[] = [];
  for (const m of ids) for (const x of GROUPS[m] ?? [m]) if (!list.includes(x)) list.push(x);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      {list.map((m) => m === 'bank_transfer' ? (
        <View key={m} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: sz(h), paddingHorizontal: 6, borderRadius: 4, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
          <Ionicons name="business-outline" size={sz(h * 0.7)} color={C.text} />
          {bankLabel ? <Text style={{ fontSize: fs(Math.max(9.5, h * 0.55)), fontWeight: '700', color: C.text }} numberOfLines={1}>{bankLabel}</Text> : null}
        </View>
      ) : <PayLogo key={m} id={m} h={h} />)}
    </View>
  );
}
