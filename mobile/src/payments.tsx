// Paiement en ligne : état des prestataires, cartes enregistrées et vérification d'un paiement auprès du serveur.
// Le serveur lit le paiement chez Stripe ou CinetPay avant de marquer une commande payée : rien n'est décidé ici.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { C, R, fs, lh, sz } from '@/theme';
import { Text } from '@/text';

export type PayConfig = { card: boolean; mobile: boolean; return_url: string };
export type SavedCard = { id: string; brand: string; last4: string; exp_month: number; exp_year: number; funding: string | null; is_default: boolean };

// Moyens réellement ouverts (clés en place et moyen activé par Elengi Mall) ; null si le serveur ne répond pas
let cachedConfig: { at: number; value: PayConfig | null } | null = null;
export function usePayConfig(userId?: string) {
  const [cfg, setCfg] = useState<PayConfig | null | undefined>(cachedConfig && Date.now() - cachedConfig.at < 120_000 ? cachedConfig.value : undefined);
  useEffect(() => {
    if (!userId) { setCfg(null); return; }
    let alive = true;
    callFunction<PayConfig>('payments', { action: 'config' }).then(({ data }) => {
      const value = data && typeof data.card === 'boolean' ? data : null;
      cachedConfig = { at: Date.now(), value };
      if (alive) setCfg(value);
    });
    return () => { alive = false; };
  }, [userId]);
  return cfg;
}

// Cartes de la personne connectée (lecture limitée à ses propres cartes par la base) ; null tant que non lues
export function useSavedCards(userId?: string, enabled = true) {
  const key = `${userId ?? ''}:${enabled}`;
  const [state, setState] = useState<{ key: string; cards: SavedCard[] } | null>(null);
  const load = useCallback(async () => {
    if (!userId || !enabled) { setState({ key, cards: [] }); return; }
    const { data } = await supabase.from('payment_cards').select('id, brand, last4, exp_month, exp_year, funding, is_default')
      .order('is_default', { ascending: false }).order('created_at', { ascending: false });
    setState({ key, cards: (data as SavedCard[]) ?? [] });
  }, [key]);
  useEffect(() => { load(); }, [load]);
  return { cards: state?.key === key ? state.cards : null, reload: load };
}

// Montant exact d'un paiement (jamais arrondi à l'unité, contrairement aux prix affichés dans le catalogue)
export function payAmount(v: number, cur: string, lang: string) {
  try {
    return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { style: 'currency', currency: cur, minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }).format(v);
  } catch { return `${v} ${cur}`; }
}

const BRANDS: Record<string, string> = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club',
  jcb: 'JCB', unionpay: 'UnionPay', cartes_bancaires: 'Cartes Bancaires', interac: 'Interac',
};
export const brandLabel = (b: string) => BRANDS[b] ?? (b ? b.charAt(0).toUpperCase() + b.slice(1) : '');
export const cardExpired = (c: SavedCard) => {
  const now = new Date();
  return c.exp_year < now.getFullYear() || (c.exp_year === now.getFullYear() && c.exp_month < now.getMonth() + 1);
};
export const cardExpiry = (c: SavedCard) => `${String(c.exp_month).padStart(2, '0')}/${c.exp_year}`;

// Limites du mobile money (CinetPay) : rappelées ici pour griser l'option ; le serveur les vérifie de toute façon
export function mobileOk(cur: string, total: number) {
  if (cur === 'USD') return total >= 1 && total <= 3000 && Number.isInteger(total);
  if (cur === 'CDF') return total >= 100 && total <= 2_000_000 && Number.isInteger(total) && total % 5 === 0;
  return false;
}

export type CheckStatus = 'succeeded' | 'attention' | 'failed' | 'expired' | 'cancelled' | 'pending';
// Interroge le serveur jusqu'à une réponse définitive (ou la fin du délai)
export async function verifyAttempt(attemptId: string, tries = 12, every = 2500): Promise<{ status: CheckStatus; error?: string }> {
  for (let i = 0; i < tries; i++) {
    const { data, error } = await callFunction('payments', { action: 'check', attempt_id: attemptId });
    const st = data?.status;
    if (st === 'succeeded' || st === 'attention' || st === 'failed' || st === 'expired' || st === 'cancelled') return { status: st, error: data?.error };
    if (error && error !== 'not_configured' && i >= 2) return { status: 'pending', error };
    await new Promise((r) => setTimeout(r, every));
  }
  return { status: 'pending' };
}

// Ligne de choix (carte, nouvelle carte, mobile money, virement)
export function MethodRow({ icon, logo, title, sub, subNode, selected, onPress, disabled, right, badge, label }: {
  icon?: any; logo?: ReactNode; title: string; sub?: string; subNode?: ReactNode; selected: boolean; onPress: () => void; disabled?: boolean; right?: ReactNode; badge?: string; label?: string;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected, disabled }} accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: R.md, borderWidth: selected ? 2 : 1,
        borderColor: selected ? C.brand : C.line, backgroundColor: selected ? C.mist : C.white, opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}>
      {logo ?? (
        <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: selected ? C.blush : C.paper, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={sz(21)} color={selected ? C.brand : C.text} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{title}</Text>
          {badge ? <Text style={{ fontSize: fs(11.5), fontWeight: '800', color: C.good, backgroundColor: C.goodBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: 'hidden' }}>{badge}</Text> : null}
        </View>
        {sub ? <Text style={{ color: C.muted, fontSize: fs(13) }}>{sub}</Text> : null}
        {subNode ?? null}
      </View>
      {right ?? <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={sz(22)} color={selected ? C.brand : C.faint} />}
    </Pressable>
  );
}

// Rappel de sécurité affiché sous les moyens de paiement
export function SecureNote({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: C.goodBg, borderRadius: R.sm, padding: 10 }}>
      <Ionicons name="lock-closed" size={sz(16)} color={C.good} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1, color: C.good, fontSize: fs(13), lineHeight: lh(18) }}>{text}</Text>
    </View>
  );
}

export function useCardsText() {
  const { t } = useApp();
  return (c: SavedCard) => `${brandLabel(c.brand)} ${t('card_ending', c.last4)}`;
}
