// Logos des moyens de paiement, affichés en petit à la place de leur nom.
// Cartes : dessins officiels des marques (paquet « payment-icons », licence MPL-2.0).
// Airtel et Orange : symboles officiels de la marque (paquet « simple-icons », CC0) aux couleurs de la marque.
// M-Pesa, Afrimoney, MTN MoMo et Virement bancaire : logos envoyés par Elengi Mall.
// Un moyen sans fichier de logo garde une petite étiquette à son nom. Chaque logo garde son nom pour les lecteurs d'écran.
import { Image, View, type ImageSourcePropType } from 'react-native';
import { C, fs, sz } from './theme';
import { Text } from './text';

const CARD = 191 / 120; // proportions d'une carte bancaire

// ratio : largeur / hauteur du dessin ; bg : fond de la pastille quand le logo est pâle sur blanc
const FILES: Record<string, { src: ImageSourcePropType; ratio: number; card?: boolean; bg?: string }> = {
  visa: { src: require('../assets/pay/card-visa.png'), ratio: CARD, card: true },
  mastercard: { src: require('../assets/pay/card-mastercard.png'), ratio: CARD, card: true },
  amex: { src: require('../assets/pay/card-amex.png'), ratio: CARD, card: true },
  discover: { src: require('../assets/pay/card-discover.png'), ratio: CARD, card: true },
  diners: { src: require('../assets/pay/card-diners.png'), ratio: CARD, card: true },
  jcb: { src: require('../assets/pay/card-jcb.png'), ratio: CARD, card: true },
  unionpay: { src: require('../assets/pay/card-unionpay.png'), ratio: CARD, card: true },
  airtel_money: { src: require('../assets/pay/airtel.png'), ratio: 1 },
  orange_money: { src: require('../assets/pay/orange.png'), ratio: 1 },
  // Logos envoyés par Elengi Mall, fond blanc retiré
  mpesa: { src: require('../assets/pay/mpesa.png'), ratio: 169 / 144 },
  afrimoney: { src: require('../assets/pay/afrimoney.png'), ratio: 528 / 144 },
  bank_transfer: { src: require('../assets/pay/bank.png'), ratio: 522 / 144 },
  mtn_momo: { src: require('../assets/pay/momo.png'), ratio: 324 / 144, bg: '#04496B' },
};

const NAMES: Record<string, string> = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club',
  jcb: 'JCB', unionpay: 'UnionPay', cartes_bancaires: 'Cartes Bancaires', interac: 'Interac',
  mpesa: 'M-Pesa', airtel_money: 'Airtel Money', orange_money: 'Orange Money', afrimoney: 'Afrimoney',
  mtn_momo: 'MTN MoMo', bank_transfer: 'Virement bancaire', moov_money: 'Moov Money', wave: 'Wave', multicaixa: 'Multicaixa',
};

// Ce que recouvre un moyen général
const GROUPS: Record<string, string[]> = {
  card: ['visa', 'mastercard'],
  mobile_money: ['mpesa', 'airtel_money', 'orange_money'],
};

export const payName = (id: string) => NAMES[id] ?? (id ? id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ') : '');
export const hasPayLogo = (id: string) => !!FILES[id] || !!GROUPS[id];

// Un logo, de la hauteur h (en points) : pastille blanche (même en mode sombre) aux bords arrondis,
// largeur adaptée au dessin pour que tous les logos paraissent de même taille.
export function PayLogo({ id, h = 18 }: { id: string; h?: number }) {
  const height = sz(h);
  const f = FILES[id];
  const radius = Math.max(3, Math.round(height / 6));
  if (f?.card) {
    return <Image source={f.src} style={{ width: Math.round(height * CARD), height, borderRadius: radius }} resizeMode="contain" accessible accessibilityLabel={payName(id)} />;
  }
  if (f) {
    const inner = Math.round(height * (f.ratio > 2 ? 0.62 : 0.78));
    const width = Math.max(Math.round(height * CARD), Math.min(Math.round(inner * f.ratio) + 8, Math.round(height * 3.4)));
    return (
      <View style={{ width, height, borderRadius: radius, borderWidth: 1, borderColor: f.bg ?? C.line, backgroundColor: f.bg ?? C.white, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
        accessible accessibilityLabel={payName(id)}>
        <Image source={f.src} style={{ width: width - 8, height: inner }} resizeMode="contain" />
      </View>
    );
  }
  return (
    <View style={{ height, minWidth: Math.round(height * CARD), borderRadius: radius, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' }}
      accessible accessibilityLabel={payName(id)}>
      <Text style={{ fontSize: fs(Math.max(9.5, h * 0.55)), fontWeight: '800', color: '#1F1A1C' }} numberOfLines={1}>{payName(id)}</Text>
    </View>
  );
}

// Logos d'un moyen (une carte donne Visa et Mastercard, le mobile money donne ses opérateurs)
export function PayLogos({ ids, h = 18 }: { ids: string[]; h?: number; bankLabel?: string }) {
  const list: string[] = [];
  for (const m of ids) for (const x of GROUPS[m] ?? [m]) if (!list.includes(x)) list.push(x);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      {list.map((m) => <PayLogo key={m} id={m} h={h} />)}
    </View>
  );
}
