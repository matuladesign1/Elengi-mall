// Espace vendeur · Boost et Elengi Ads : textes, aperçu de l'annonce, budget, audience, paiement et graphiques.
// Chiffres et prix viennent de la base (boost_start, boost_estimate, boost_center, ad_campaign_stats) ; rien n'est simulé.
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, PanResponder, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, unitLabel, useApp } from '@/lib/app';
import { Avatar, Chips, PressScale, tap } from '@/components';
import { Sheet } from '@/shop';
import { Button, Field } from '@/ui';
import { MethodRow, usePayConfig, verifyAttempt } from '@/payments';
import { PayLogo, PayLogos } from '@/paylogo';
import { openSecurePage } from '@/securepay';
import { ctaKey } from '@/ads';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { textMuted, useL, useMoney } from '@/seller/kit';

export type Audience = { type: 'auto' | 'warm' | 'custom'; countries?: string[]; cities?: string[]; categories?: string[] };
type Tone = 'good' | 'wait' | 'neutral' | 'bad' | 'info';

// ---------- Objectifs ----------
export const GOALS = [
  { key: 'auto', icon: 'sparkles-outline', fr: 'Automatique', en: 'Automatic', subFr: 'Elengi Mall montre l’annonce aux personnes les plus susceptibles d’agir.', subEn: 'Elengi Mall shows the ad to the people most likely to act.' },
  { key: 'visits', icon: 'eye-outline', fr: 'Plus de visites', en: 'More visits', subFr: 'Faire ouvrir la fiche par le plus de monde possible.', subEn: 'Get as many people as possible to open the page.' },
  { key: 'messages', icon: 'chatbubble-ellipses-outline', fr: 'Plus de messages', en: 'More messages', subFr: 'Bouton « Écrire au vendeur », montré d’abord à ceux qui discutent avec les boutiques.', subEn: '“Message seller” button, shown first to people who chat with stores.' },
  { key: 'orders', icon: 'bag-handle-outline', fr: 'Plus de commandes', en: 'More orders', subFr: 'Bouton « Commander », montré d’abord à ceux qui ont déjà acheté.', subEn: '“Order now” button, shown first to people who have bought before.' },
  { key: 'awareness', icon: 'megaphone-outline', fr: 'Se faire connaître', en: 'Get known', subFr: 'Être vu par le plus de personnes différentes. Payé aux affichages, pas aux visites.', subEn: 'Be seen by as many different people as possible. Paid per views, not per visits.' },
] as const;
export const goalOf = (k?: string | null) => GOALS.find((g) => g.key === k) ?? GOALS[0];

// ---------- États ----------
export const DELIVERY: Record<string, { fr: string; en: string; tone: Tone; helpFr?: string; helpEn?: string }> = {
  running: { fr: 'En cours', en: 'Active', tone: 'good' },
  starting: { fr: 'Démarrage', en: 'Starting', tone: 'info', helpFr: 'L’annonce vient d’être lancée : les premiers résultats arrivent dans les prochaines heures.', helpEn: 'The ad has just started: first results arrive in the next hours.' },
  day_done: { fr: 'Budget du jour atteint', en: 'Daily budget reached', tone: 'info', helpFr: 'Le budget d’aujourd’hui est dépensé. La diffusion reprend demain.', helpEn: 'Today’s budget is spent. It resumes tomorrow.' },
  limited: { fr: 'Diffusion limitée', en: 'Limited delivery', tone: 'wait', helpFr: 'Personne dans cette audience n’a vu l’annonce depuis 24 heures. Élargissez l’audience : arrêtez ce boost, le reste revient à votre crédit, puis relancez-le.', helpEn: 'Nobody in this audience has seen the ad for 24 hours. Widen the audience: stop this boost, the rest returns to your credit, then start again.' },
  product_off: { fr: 'Produit hors ligne', en: 'Product offline', tone: 'bad', helpFr: 'Le produit n’est plus publié : l’annonce n’est plus montrée et rien n’est dépensé.', helpEn: 'The product is no longer live: the ad is not shown and nothing is spent.' },
  closed: { fr: 'Boost fermé', en: 'Boost closed', tone: 'wait', helpFr: 'Le Boost est momentanément fermé par l’équipe. Rien n’est dépensé.', helpEn: 'Boost is temporarily closed by the team. Nothing is spent.' },
  scheduled: { fr: 'Programmée', en: 'Scheduled', tone: 'info' },
  pending: { fr: 'En vérification', en: 'In review', tone: 'wait', helpFr: 'L’équipe vérifie l’annonce. La durée payée commence quand elle est acceptée.', helpEn: 'The team is reviewing the ad. The paid duration starts once it is approved.' },
  paused: { fr: 'En pause', en: 'Paused', tone: 'neutral' },
  draft: { fr: 'À payer', en: 'To pay', tone: 'wait' },
  rejected: { fr: 'Refusée', en: 'Rejected', tone: 'bad' },
  ended: { fr: 'Terminée', en: 'Ended', tone: 'neutral' },
};
const TONES: Record<Tone, [string, string]> = { good: [C.goodBg, C.good], wait: [C.waitBg, C.wait], neutral: ['#ECEDEF', '#4A4F57'], bad: ['#FDE3E6', C.danger], info: [C.blueBg, C.blue] };
export function DeliveryPill({ value }: { value: string }) {
  const L = useL();
  const m = DELIVERY[value];
  const [bg, fg] = TONES[m?.tone ?? 'neutral'];
  return <Text style={{ alignSelf: 'flex-start', backgroundColor: bg, color: fg, fontSize: fs(12), fontWeight: '800', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3, overflow: 'hidden' }}>{m ? L(m.fr, m.en) : value}</Text>;
}
export const isLive = (s: string) => ['active', 'paused', 'pending'].includes(s);

export function useCount() {
  const { lang } = useApp();
  return useCallback((v: any) => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(Math.round(Number(v) || 0)), [lang]);
}

// Le résultat qui compte pour l'objectif choisi, et ce qu'il a coûté
export function mainResult(c: any, L: (fr: string, en: string) => string) {
  const n = (v: any) => Number(v) || 0;
  const pickOne = c.goal === 'messages' ? { v: n(c.messages), one: L('message', 'message'), many: L('messages', 'messages') }
    : c.goal === 'orders' ? { v: n(c.orders), one: L('commande', 'order'), many: L('commandes', 'orders') }
      : c.goal === 'awareness' ? { v: n(c.reach), one: L('personne atteinte', 'person reached'), many: L('personnes atteintes', 'people reached') }
        : { v: n(c.clicks), one: L('visite', 'visit'), many: L('visites', 'visits') };
  return { value: pickOne.v, label: pickOne.v > 1 ? pickOne.many : pickOne.one, many: pickOne.many, one: pickOne.one, cost: pickOne.v > 0 ? n(c.spent) / pickOne.v : null };
}

export const endText = (iso: string, L: (fr: string, en: string) => string, lang: string) => {
  const h = (Date.parse(iso) - Date.now()) / 3.6e6;
  if (h <= 0) return L('terminée', 'ended');
  if (h < 24) return L(`se termine dans ${Math.max(1, Math.round(h))} h`, `ends in ${Math.max(1, Math.round(h))} h`);
  const d = Math.round(h / 24);
  return L(`encore ${d} jour${d > 1 ? 's' : ''}`, `${d} day${d > 1 ? 's' : ''} left`);
};
export const dayLabel = (d: string | Date, lang: string, year = false) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'Africa/Kinshasa' });

// ---------- Bouton Booster ----------
export function BoostButton({ onPress, label, small, light }: { onPress: () => void; label?: string; small?: boolean; light?: boolean }) {
  const L = useL();
  return (
    <PressScale onPress={onPress} haptic label={label ?? L('Booster', 'Boost')}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: light ? C.blush : C.brand, borderRadius: R.pill, paddingHorizontal: small ? 13 : 18, paddingVertical: small ? 7 : 11 }}>
      <Ionicons name="trending-up" size={small ? 15 : 18} color={light ? C.brand : C.white} />
      <Text style={{ color: light ? C.brand : C.white, fontWeight: '800', fontSize: fs(small ? 13 : 15) }}>{label ?? L('Booster', 'Boost')}</Text>
    </PressScale>
  );
}

// ---------- Aperçu : l'annonce telle qu'elle sera montrée ----------
export function AdPreview({ store, product, goal, kind }: { store: any; product?: any; goal: string; kind: 'feed' | 'search' }) {
  const { t, lang, range } = useApp();
  const img = product?.image ? publicUrl('product-media', product.image) : undefined;
  const Mention = <Text style={{ fontSize: fs(11.5), color: C.muted }}>{t('sponsored')}</Text>;
  const Cta = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: C.blush, borderRadius: 8, paddingVertical: 8 }}>
      {goal === 'messages' ? <Ionicons name="chatbubble-ellipses-outline" size={14} color={C.brand} /> : null}
      <Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(13.5) }}>{t(ctaKey(goal, !product))}</Text>
    </View>
  );
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <Avatar uri={store?.logo_path ? publicUrl('store-assets', store.logo_path) : undefined} name={store?.name} size={34} square />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14) }} numberOfLines={1}>{store?.name}</Text>
        {Mention}
      </View>
    </View>
  );
  if (!product) {
    return (
      <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 12, gap: 10, backgroundColor: C.white }}>
        {head}
        <Text style={textMuted}>{[store?.city, Number(store?.rating_count) > 0 ? `★ ${Number(store.rating).toFixed(1)}` : null, Number(store?.followers) > 0 ? `${store.followers} ${lang === 'en' ? 'followers' : 'abonnés'}` : null].filter(Boolean).join(' · ')}</Text>
        {Cta}
      </View>
    );
  }
  const price = product.price_min == null ? '' : range(product.price_min, product.price_max, product.currency);
  if (kind === 'search') {
    return (
      <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 10, flexDirection: 'row', gap: 10, backgroundColor: C.white }}>
        <Image source={img} style={{ width: 104, height: 104, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: C.ink, fontSize: fs(13.5), lineHeight: lh(18) }} numberOfLines={2}>{product.title}</Text>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{price}</Text>
          <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{store?.name} · {t('sponsored')}</Text>
          <View style={{ marginTop: 'auto' }}>{Cta}</View>
        </View>
      </View>
    );
  }
  return (
    <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.white }}>
      <View style={{ padding: 10 }}>{head}</View>
      <Image source={img} style={{ width: '100%', aspectRatio: 1.35, backgroundColor: C.paper }} contentFit="cover" />
      <View style={{ padding: 10, gap: 6 }}>
        <Text style={{ color: C.ink, fontSize: fs(14.5), lineHeight: lh(19), fontWeight: '700' }} numberOfLines={2}>{product.title}</Text>
        <Text style={{ color: C.brand, fontWeight: '900', fontSize: fs(16) }}>{price} <Text style={{ color: C.muted, fontWeight: '500', fontSize: fs(12.5) }}>· {t('min_short', `${product.moq ?? 1} ${unitLabel(product.unit, lang, product.moq ?? 1)}`)}</Text></Text>
        {Cta}
      </View>
    </View>
  );
}

// ---------- Budget par jour : curseur ----------
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 750, 1000];
export const budgetSteps = (min: number, max: number) => [...new Set([min, ...STEPS.filter((s) => s > min && s < max), max])];
export function BudgetSlider({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) {
  const steps = useMemo(() => budgetSteps(min, max), [min, max]);
  const near = (v: number) => steps.reduce((b, s, i) => (Math.abs(s - v) < Math.abs(steps[b] - v) ? i : b), 0);
  const i = near(value);
  const box = useRef<any>(null);
  const live = useRef({ x: 0, w: 1, steps, value, onChange });
  live.current = { ...live.current, steps, value, onChange };
  const move = (px: number) => {
    const { x, w, steps: st, value: v, onChange: cb } = live.current;
    const k = Math.round(Math.min(1, Math.max(0, (px - x) / Math.max(1, w))) * (st.length - 1));
    if (st[k] !== v) { tap(); cb(st[k]); }
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { const px = e.nativeEvent.pageX; box.current?.measureInWindow?.((x: number, _y: number, w: number) => { live.current.x = x; live.current.w = w; move(px); }); },
    onPanResponderMove: (_e, g) => move(g.moveX),
  })).current;
  const pct = steps.length > 1 ? (i / (steps.length - 1)) * 100 : 0;
  const step = (d: number) => onChange(steps[Math.min(steps.length - 1, Math.max(0, i + d))]);
  const Btn = ({ d, icon }: { d: number; icon: any }) => (
    <Pressable onPress={() => { tap(); step(d); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={d > 0 ? '+' : '−'}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={20} color={C.ink} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Btn d={-1} icon="remove" />
      <View ref={box} collapsable={false} {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={{ flex: 1, height: 40, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: '#EFE3E7' }}>
          <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: C.brand }} />
        </View>
        <View pointerEvents="none" style={[{ position: 'absolute', left: `${pct}%`, marginLeft: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: C.white, borderWidth: 3, borderColor: C.brand }, shadow]} />
      </View>
      <Btn d={1} icon="add" />
    </View>
  );
}

// ---------- Ligne de choix (objectif, audience) ----------
export function Choice({ selected, title, sub, icon, onPress, right, badge }: { selected: boolean; title: string; sub?: string; icon?: any; onPress: () => void; right?: ReactNode; badge?: string }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="radio" accessibilityState={{ selected }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: R.md, borderWidth: selected ? 2 : 1, borderColor: selected ? C.brand : C.line, backgroundColor: selected ? C.mist : C.white, opacity: pressed ? 0.85 : 1 })}>
      {icon ? <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: selected ? C.blush : C.paper, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color={selected ? C.brand : C.text} /></View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{title}</Text>
          {badge ? <Text style={{ fontSize: fs(11), fontWeight: '800', color: C.good, backgroundColor: C.goodBg, borderRadius: R.pill, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden' }}>{badge}</Text> : null}
        </View>
        {sub ? <Text style={textMuted}>{sub}</Text> : null}
      </View>
      {right}
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={21} color={selected ? C.brand : C.faint} />
    </Pressable>
  );
}

// ---------- Audience personnalisée ----------
export function audienceText(a: Audience | null | undefined, d: any, L: (fr: string, en: string) => string, lang: any) {
  if (!a || a.type === 'auto') return L('Choisie par Elengi Mall', 'Chosen by Elengi Mall');
  if (a.type === 'warm') return L('Ceux qui connaissent votre boutique', 'People who know your store');
  const names = [
    ...(a.countries ?? []).map((c) => pick((d?.countries ?? []).find((x: any) => x.code === c)?.name, lang) || c), ...(a.cities ?? []),
    ...(a.categories ?? []).map((c) => pick((d?.categories ?? []).find((x: any) => x.id === c)?.name, lang)).filter(Boolean)];
  return names.length > 4 ? `${names.slice(0, 4).join(', ')} +${names.length - 4}` : names.join(', ') || L('Personnalisée', 'Custom');
}

export function AudienceSheet({ visible, onClose, value, onChange, data }: { visible: boolean; onClose: () => void; value: Audience; onChange: (a: Audience) => void; data: any }) {
  const L = useL();
  const { lang } = useApp();
  const [a, setA] = useState<Audience>(value);
  const [city, setCity] = useState('');
  useEffect(() => { if (visible) { setA({ type: 'custom', countries: value.countries ?? [], cities: value.cities ?? [], categories: value.categories ?? [] }); setCity(''); } }, [visible]);
  const flip = (k: 'countries' | 'cities' | 'categories', v: string) => setA((x) => { const l = x[k] ?? []; return { ...x, [k]: l.includes(v) ? l.filter((y) => y !== v) : [...l, v] }; });
  const Tag = ({ on, text, onPress }: { on: boolean; text: string; onPress: () => void }) => (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white, paddingHorizontal: 12, paddingVertical: 8 }}>
      {on ? <Ionicons name="checkmark" size={14} color={C.brand} /> : null}
      <Text style={{ color: on ? C.brand : C.text, fontWeight: '700', fontSize: fs(13.5) }}>{text}</Text>
    </Pressable>
  );
  const block = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  const cities: string[] = [...new Set([...(data?.cities ?? []).map((x: any) => x.city as string), ...(a.cities ?? [])])];
  const cityN = (n: string) => (data?.cities ?? []).find((x: any) => x.city.toLowerCase() === n.toLowerCase())?.n;
  const empty = !(a.countries?.length || a.cities?.length || a.categories?.length);
  const add = () => { const v = city.trim(); if (v && !(a.cities ?? []).some((x) => x.toLowerCase() === v.toLowerCase())) setA((x) => ({ ...x, cities: [...(x.cities ?? []), v] })); setCity(''); };
  return (
    <Sheet visible={visible} onClose={onClose} title={L('Audience personnalisée', 'Custom audience')}
      footer={<Button title={L('Utiliser cette audience', 'Use this audience')} disabled={empty} onPress={() => { onChange(a); onClose(); }} />}>
      <Text style={textMuted}>{L('L’annonce est montrée à ceux qui remplissent tous les critères choisis. Le nombre indique les visiteurs actifs sur 28 jours.', 'The ad is shown to people who match every chosen criterion. The number is active visitors over 28 days.')}</Text>
      <Text style={{ fontWeight: '800', color: C.ink }}>{L('Pays', 'Countries')}</Text>
      <View style={block}>{(data?.countries ?? []).map((x: any) => <Tag key={x.code} on={!!a.countries?.includes(x.code)} text={`${pick(x.name, lang)}${x.n ? ` · ${x.n}` : ''}`} onPress={() => flip('countries', x.code)} />)}</View>
      <Text style={{ fontWeight: '800', color: C.ink }}>{L('Villes', 'Cities')}</Text>
      {cities.length ? <View style={block}>{cities.map((n) => <Tag key={n} on={!!a.cities?.includes(n)} text={`${n}${cityN(n) ? ` · ${cityN(n)}` : ''}`} onPress={() => flip('cities', n)} />)}</View> : null}
      <Field label={L('Ajouter une ville', 'Add a city')} value={city} onChangeText={setCity} onSubmitEditing={add} onBlur={add} returnKeyType="done" placeholder={L('Ex. : Lubumbashi', 'E.g. Lubumbashi')} />
      <Text style={{ fontWeight: '800', color: C.ink }}>{L('Intéressés par', 'Interested in')}</Text>
      <View style={block}>{(data?.categories ?? []).map((x: any) => <Tag key={x.id} on={!!a.categories?.includes(x.id)} text={pick(x.name, lang)} onPress={() => flip('categories', x.id)} />)}</View>
    </Sheet>
  );
}

// ---------- Paiement du crédit publicitaire ----------
export type PayState = { kind: 'checking' | 'pending' | 'bad' | 'bank' | 'attention'; text?: string; attempt?: string; invoice?: any } | null;
const BANK: [string, string, string][] = [['beneficiary', 'Bénéficiaire', 'Beneficiary'], ['bank', 'Banque', 'Bank'], ['account', 'Compte', 'Account'], ['iban', 'IBAN', 'IBAN'], ['swift', 'SWIFT/BIC', 'SWIFT/BIC'], ['branch', 'Agence', 'Branch'], ['currency', 'Devise', 'Currency']];

export function useAdPay(storeId: string | undefined, onPaid: () => void) {
  const L = useL();
  const { lang } = useApp();
  const [state, setState] = useState<PayState>(null);
  const [busy, setBusy] = useState(false);
  const verify = async (attempt: string, mobile: boolean) => {
    setState({ kind: 'checking' });
    const v = await verifyAttempt(attempt, mobile ? 24 : 12, 2500);
    if (v.status === 'succeeded') { setState(null); onPaid(); return; }
    if (v.status === 'attention') setState({ kind: 'attention', text: L('Paiement reçu, mais le montant est à vérifier par l’équipe. Votre boost partira après cette vérification.', 'Payment received, but the team must check the amount. Your boost will start after that.') });
    else if (v.status === 'pending') setState({ kind: 'pending', attempt, text: L('Le paiement est encore en cours chez l’opérateur. Le boost partira tout seul dès sa confirmation.', 'The payment is still being processed. The boost will start by itself once confirmed.') });
    else setState({ kind: 'bad', text: v.error ?? L('Le paiement n’a pas abouti. Rien n’a été prélevé ; vous pouvez réessayer.', 'The payment did not go through. You can try again.') });
  };
  const pay = async ({ amount, campaign, channel, phone }: { amount: number; campaign?: string | null; channel: 'mobile' | 'card' | 'bank'; phone?: string }) => {
    if (!storeId || busy) return;
    setBusy(true); setState(null);
    try {
      const { data: top, error } = await supabase.rpc('ads_topup_request', { p_store: storeId, p_amount: amount, p_currency: 'USD', p_campaign: campaign ?? null });
      if (error || !top) { setState({ kind: 'bad', text: error?.message ?? L('Recharge impossible.', 'Top-up failed.') }); return; }
      if (channel === 'bank') {
        const { data: inv } = await supabase.rpc('ad_topup_invoice', { p_topup: top.id });
        setState({ kind: 'bank', invoice: inv ?? top });
        return;
      }
      const r = await callFunction('payments', { action: 'pay_purpose', purpose: 'ads_topup', id: top.id, channel, phone: phone || undefined, return_to: 'publicite', lang });
      if (r.error || !r.data?.url) { setState({ kind: 'bad', text: r.error === 'not_configured' ? L('Ce moyen de paiement n’est pas disponible pour le moment.', 'This payment method is not available right now.') : (r.error ?? L('Le paiement n’a pas pu démarrer.', 'The payment could not start.')) }); return; }
      const res = await openSecurePage(r.data.url, `${WEB_URL}/vendeur/publicite`);
      if (res.etat === 'annule') { setState({ kind: 'bad', text: L('Paiement annulé. Votre boost est gardé : vous pouvez reprendre quand vous voulez.', 'Payment cancelled. Your boost is saved: you can resume anytime.') }); return; }
      if (r.data.attempt_id) await verify(r.data.attempt_id, channel === 'mobile');
    } finally { setBusy(false); }
  };
  return { state, busy, pay, clear: () => setState(null), recheck: () => state?.attempt && verify(state.attempt, true) };
}

export function PayNotice({ pay }: { pay: ReturnType<typeof useAdPay> }) {
  const L = useL();
  const money = useMoney();
  const s = pay.state;
  if (!s) return null;
  if (s.kind === 'bank') {
    const to = s.invoice?.pay_to && typeof s.invoice.pay_to === 'object' ? s.invoice.pay_to : null;
    return (
      <View style={{ backgroundColor: C.blueBg, borderRadius: R.md, padding: 14, gap: 6 }}>
        <Text style={{ fontWeight: '900', color: C.ink }}>{L('Virement à faire', 'Bank transfer to make')} · {money(s.invoice?.amount, s.invoice?.currency)}</Text>
        <Text style={{ color: C.text, fontSize: fs(14), lineHeight: lh(19) }}>{L(`Indiquez ${s.invoice?.number} en motif. Le boost part dès que l’équipe a constaté le paiement.`, `Use ${s.invoice?.number} as the reference. The boost starts once the team has received the payment.`)}</Text>
        {to ? BANK.filter(([k]) => to[k]).map(([k, f, e]) => <Text key={k} selectable style={{ color: C.ink, fontSize: fs(14) }}>{L(f, e)} : <Text style={{ fontWeight: '800' }}>{String(to[k])}</Text></Text>) : null}
        <Pressable onPress={() => Linking.openURL(`${WEB_URL}/vendeur/publicite/recharge/${s.invoice?.id}`)} hitSlop={8}><Text style={{ color: C.blue, fontWeight: '800' }}>{L('Voir la facture', 'See the invoice')}</Text></Pressable>
      </View>
    );
  }
  const tone = s.kind === 'bad' ? ['#FDE3E6', C.danger] : s.kind === 'checking' ? [C.paper, C.text] : [C.waitBg, C.wait];
  return (
    <View style={{ backgroundColor: tone[0], borderRadius: R.md, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {s.kind === 'checking' ? <ActivityIndicator color={C.brand} /> : <Ionicons name={s.kind === 'bad' ? 'alert-circle' : 'time'} size={20} color={tone[1]} />}
        <Text style={{ flex: 1, color: tone[1], fontSize: fs(14), lineHeight: lh(19), fontWeight: '600' }}>{s.kind === 'checking' ? L('Vérification du paiement…', 'Checking the payment…') : s.text}</Text>
      </View>
      {s.kind === 'pending' ? <Button title={L('Vérifier à nouveau', 'Check again')} kind="ghost" onPress={pay.recheck} /> : null}
    </View>
  );
}

// Choix du moyen de paiement (Mobile Money, carte, virement) pour un montant
export function PaySheet({ visible, onClose, amount, min, onPay, reason }: { visible: boolean; onClose: () => void; amount: number; min: number; onPay: (p: { amount: number; channel: 'mobile' | 'card' | 'bank'; phone?: string }) => void; reason?: string }) {
  const L = useL();
  const money = useMoney();
  const { userId, t } = useApp();
  const cfg = usePayConfig(userId);
  const [channel, setChannel] = useState<'mobile' | 'card' | 'bank'>('mobile');
  const [phone, setPhone] = useState('');
  const [free, setFree] = useState('');
  useEffect(() => { if (visible) setFree(amount > 0 ? '' : String(Math.max(min, 10))); }, [visible]);
  useEffect(() => { if (cfg !== undefined) setChannel(cfg?.mobile ? 'mobile' : cfg?.card ? 'card' : 'bank'); }, [cfg?.mobile, cfg?.card]);
  const due = amount > 0 ? Math.max(amount, min) : Math.round((Number(free.replace(',', '.')) || 0) * 100) / 100;
  return (
    <Sheet visible={visible} onClose={onClose} title={amount > 0 ? L('Payer le boost', 'Pay for the boost') : L('Recharger le crédit', 'Top up credit')}
      footer={<Button title={`${channel === 'bank' ? L('Créer la facture', 'Create invoice') : L('Payer', 'Pay')} · ${money(due)}`} disabled={!(due >= min)} onPress={() => { onClose(); setTimeout(() => onPay({ amount: due, channel, phone: phone.trim() || undefined }), 260); }} />}>
      {amount > 0 ? (
        <Text style={textMuted}>{reason ?? ''}{amount < min ? ` ${L(`La plus petite recharge est de ${money(min)} : la différence reste sur votre crédit.`, `The smallest top-up is ${money(min)}: the difference stays on your credit.`)}` : ''}</Text>
      ) : (
        <>
          <Text style={textMuted}>{L('Le crédit sert à payer vos publicités. Il ne se perd pas : ce qui n’est pas dépensé reste pour la suivante.', 'Credit pays for your ads. It never expires: what is not spent stays for the next one.')}</Text>
          <Chips value={free} onChange={setFree} items={[5, 10, 20, 50, 100].filter((v) => v >= min).map((v) => ({ key: String(v), label: money(v) }))} style={{ marginHorizontal: -12 }} />
          <Field label={L('Montant en USD', 'Amount in USD')} value={free} onChangeText={setFree} keyboardType="decimal-pad" />
        </>
      )}
      {cfg === undefined ? <ActivityIndicator color={C.brand} /> : null}
      {cfg?.mobile ? <MethodRow icon="phone-portrait-outline" title={t('pm_mobile_money')} subNode={<PayLogos ids={['mobile_money']} h={16} />} label={t('pm_mobile_money')} selected={channel === 'mobile'} onPress={() => setChannel('mobile')} /> : null}
      {cfg?.mobile && channel === 'mobile' ? <Field label={L('Numéro Mobile Money (facultatif)', 'Mobile Money number (optional)')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+243 …" /> : null}
      {cfg?.card ? <MethodRow icon="card-outline" title={L('Carte bancaire', 'Bank card')} subNode={<PayLogos ids={['visa', 'mastercard', 'amex']} h={16} />} label={L('Carte bancaire', 'Bank card')} selected={channel === 'card'} onPress={() => setChannel('card')} /> : null}
      <MethodRow logo={<PayLogo id="bank_transfer" h={26} />} title={t('pm_bank_transfer')} sub={L('Facture à régler ; le crédit est ajouté à la réception', 'Invoice to pay; credit is added on receipt')} selected={channel === 'bank'} onPress={() => setChannel('bank')} />
    </Sheet>
  );
}

// ---------- Graphique par jour : toucher une barre affiche son chiffre ----------
export function DayChart({ days, metric, format, height = 120 }: { days: any[]; metric: string; format: (v: number) => string; height?: number }) {
  const { lang } = useApp();
  const [sel, setSel] = useState<number | null>(null);
  const vals = days.map((d) => Number(d[metric]) || 0);
  const max = Math.max(...vals, 0);
  const best = vals.indexOf(max);
  const at = sel != null && sel < days.length ? sel : max > 0 ? best : days.length - 1;
  const dayOf = (d: any) => d?.day ?? d?.d;
  if (!days.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: fs(13.5), color: C.text }}><Text style={{ fontWeight: '800', color: C.ink }}>{format(vals[at] ?? 0)}</Text>{dayOf(days[at]) ? ` · ${dayLabel(`${dayOf(days[at])}T12:00:00Z`, lang)}` : ''}</Text>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: days.length > 40 ? 1 : 2, borderBottomWidth: 1, borderBottomColor: C.line }}>
        {vals.map((v, i) => (
          <Pressable key={i} onPress={() => { tap(); setSel(i); }} accessibilityLabel={`${dayOf(days[i])} ${format(v)}`} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', maxWidth: 34 }}>
            <View style={{ height: max > 0 && v > 0 ? `${Math.max(3, (v / max) * 100)}%` : 2, backgroundColor: v > 0 ? C.brand : '#EFE3E7', opacity: v > 0 && i !== at ? 0.45 : 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: fs(11), color: C.muted }}>{dayLabel(`${dayOf(days[0])}T12:00:00Z`, lang)}</Text>
        {days.length > 1 ? <Text style={{ fontSize: fs(11), color: C.muted }}>{dayLabel(`${dayOf(days[days.length - 1])}T12:00:00Z`, lang)}</Text> : null}
      </View>
    </View>
  );
}

// Répartition (endroits, villes) : barres horizontales
export function SplitBars({ rows, format }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ color: C.ink, fontSize: fs(14), flex: 1 }} numberOfLines={1}>{r.label}</Text>
            <Text style={{ color: C.ink, fontSize: fs(14), fontWeight: '800' }}>{format(r.value)}{r.sub ? <Text style={{ color: C.muted, fontWeight: '500' }}> · {r.sub}</Text> : null}</Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: C.paper, overflow: 'hidden' }}><View style={{ width: `${(r.value / max) * 100}%`, height: 6, backgroundColor: C.brand, borderRadius: 3 }} /></View>
        </View>
      ))}
    </View>
  );
}

// Ligne d'une publicité (centre publicitaire)
export function AdRow({ c, last }: { c: any; last?: boolean }) {
  const L = useL();
  const money = useMoney();
  const count = useCount();
  const { lang } = useApp();
  const r = mainResult(c, L);
  const img = c.image ? publicUrl('product-media', c.image) : c.banner ? publicUrl('store-assets', c.banner) : c.store_logo ? publicUrl('store-assets', c.store_logo) : undefined;
  return (
    <PressScale onPress={() => router.push(`/seller/ads/${c.id}`)} scale={0.98} label={c.title}
      style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line, alignItems: 'center' }}>
      <Image source={img} style={{ width: 58, height: 58, borderRadius: 10, backgroundColor: C.paper }} contentFit="cover" transition={150} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14.5) }} numberOfLines={1}>{c.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <DeliveryPill value={c.status === 'active' ? c.delivery : c.status} />
          <Text style={{ fontSize: fs(12.5), color: C.muted }}>{c.status === 'active' ? endText(c.ends_at, L, lang) : dayLabel(c.ended_at ?? c.created_at, lang)}</Text>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(16) }}>{count(r.value)}</Text>
        <Text style={{ fontSize: fs(11.5), color: C.muted }} numberOfLines={1}>{r.label}</Text>
        <Text style={{ fontSize: fs(12), color: C.text, marginTop: 2 }}>{money(c.spent, c.currency)}</Text>
      </View>
    </PressScale>
  );
}
