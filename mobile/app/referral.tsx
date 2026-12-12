// Parrainez et gagnez : code personnel, lien à partager, amis inscrits avec le code.
// Les chiffres viennent de la base (my_referral) ; un nouveau compte peut aussi saisir un code reçu.
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Share, TextInput, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { Avatar, FadeIn, PressScale, SignedOut, Skeleton, toast } from '@/components';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { useL } from '@/seller/kit';

const APP_URL = 'https://elengi-mall-app.vercel.app';
type Data = { code: string; count: number; recent: { name: string; created_at: string; is_seller: boolean }[]; referred_by: boolean };

export default function Referral() {
  const { userId } = useApp();
  const L = useL();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Data | null>(null);
  const [claim, setClaim] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { if (userId) supabase.rpc('my_referral').then(({ data }) => setD(data as Data)); }, [userId]);
  useFocusEffect(load);

  const link = d ? `${APP_URL}/login?ref=${d.code}` : '';
  const share = () => d && Share.share({
    message: L(`Rejoignez-moi sur Elengi Mall, la place de marché de la RD Congo. Inscrivez-vous avec mon code ${d.code} : ${link}`, `Join me on Elengi Mall, DR Congo's marketplace. Sign up with my code ${d.code}: ${link}`),
    url: link,
  }).catch(() => undefined);
  const copy = async (v: string) => { await Clipboard.setStringAsync(v); toast(L('Copié', 'Copied')); };
  async function doClaim() {
    if (claim.length < 6) return;
    setBusy(true);
    const { data } = await supabase.rpc('claim_referral', { p_code: claim });
    setBusy(false);
    const msg: Record<string, [string, string]> = {
      ok: ['Code enregistré, merci !', 'Code saved, thank you!'], invalid: ['Ce code n’existe pas.', 'This code does not exist.'],
      self: ['C’est votre propre code.', 'That is your own code.'], already: ['Un code est déjà lié à votre compte.', 'A code is already linked to your account.'],
      too_late: ['Le code se saisit dans les 30 jours après l’inscription.', 'Codes must be entered within 30 days of sign-up.'],
    };
    const m = msg[data as string] ?? ['Réessayez.', 'Try again.'];
    toast(L(m[0], m[1]), data === 'ok' ? 'ok' : 'error');
    if (data === 'ok') { setClaim(''); load(); }
  }

  if (!userId) return <SignedOut icon="gift-outline" />;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <LinearGradient colors={['#FF8A3D', '#E8175A', '#A10230']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 56, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -40, top: 20, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.08)' }} />
        <PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} label={L('Retour', 'Back')} hitSlop={10} style={{ width: 36, height: 36, justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={26} color={C.white} />
        </PressScale>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(26), lineHeight: lh(32) }}>{L('Parrainez et gagnez', 'Refer and earn')}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.92)', fontSize: fs(14), lineHeight: lh(21) }}>{L('Invitez vos amis, votre famille et les commerçants que vous connaissez à rejoindre Elengi Mall.', 'Invite friends, family and the traders you know to join Elengi Mall.')}</Text>
          </View>
          <View style={{ width: 84, height: 84, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] }}>
            <Ionicons name="gift" size={46} color={C.white} />
          </View>
        </View>
      </LinearGradient>

      <View style={{ marginTop: -36, paddingHorizontal: 14, gap: 14 }}>
        <FadeIn style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 18, gap: 14, ...shadow }}>
          <Text style={{ color: C.muted, fontSize: fs(13), textAlign: 'center' }}>{L('Votre code de parrainage', 'Your referral code')}</Text>
          {d ? (
            <PressScale onPress={() => copy(d.code)} scale={0.98} label={L('Copier le code', 'Copy code')} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.brand, backgroundColor: C.mist, borderRadius: R.md, paddingHorizontal: 18, paddingVertical: 10 }}>
              <Text style={{ fontSize: fs(26), fontWeight: '900', color: C.brand, letterSpacing: 3 }}>{d.code}</Text>
              <Ionicons name="copy-outline" size={20} color={C.brand} />
            </PressScale>
          ) : <Skeleton h={54} w={220} style={{ alignSelf: 'center' }} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PressScale onPress={share} disabled={!d} style={{ flex: 1, flexDirection: 'row', gap: 8, backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="share-social" size={18} color={C.white} /><Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15) }}>{L('Partager', 'Share')}</Text>
            </PressScale>
            <PressScale onPress={() => d && copy(link)} disabled={!d} style={{ flex: 1, flexDirection: 'row', gap: 8, borderWidth: 1.2, borderColor: C.line, borderRadius: R.pill, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="link" size={18} color={C.ink} /><Text style={{ color: C.ink, fontWeight: '800', fontSize: fs(15) }}>{L('Copier le lien', 'Copy link')}</Text>
            </PressScale>
          </View>
        </FadeIn>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 4 }}>
            <Ionicons name="people" size={20} color={C.brand} />
            <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink }}>{d?.count ?? '–'}</Text>
            <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{L('Amis inscrits', 'Friends joined')}</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 4 }}>
            <Ionicons name="storefront" size={20} color={C.good} />
            <Text style={{ fontSize: fs(24), fontWeight: '900', color: C.ink }}>{d ? d.recent.filter((r) => r.is_seller).length : '–'}</Text>
            <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{L('Devenus vendeurs', 'Became sellers')}</Text>
          </View>
        </View>

        <View style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 12 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(16) }}>{L('Comment ça marche', 'How it works')}</Text>
          {[['share-social-outline', L('Partagez votre lien ou votre code', 'Share your link or code')],
            ['person-add-outline', L('Votre ami crée son compte avec votre code', 'Your friend signs up with your code')],
            ['trophy-outline', L('Il apparaît ici et vous êtes prévenu', 'They appear here and you are notified')]].map(([i, t], n) => (
            <View key={t} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={i as any} size={19} color={C.brand} /></View>
              <Text style={{ flex: 1, color: C.text, fontSize: fs(14) }}><Text style={{ fontWeight: '900' }}>{n + 1}. </Text>{t}</Text>
            </View>
          ))}
        </View>

        <View style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 10 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(16) }}>{L('Vos filleuls', 'Your referrals')}</Text>
          {!d ? <Skeleton h={40} /> : d.recent.length === 0 ? (
            <Text style={{ color: C.muted, fontSize: fs(13.5) }}>{L('Personne pour l’instant. Partagez votre code pour commencer.', 'Nobody yet. Share your code to get started.')}</Text>
          ) : d.recent.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar name={r.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text>
                <Text style={{ color: C.muted, fontSize: fs(12) }}>{new Date(r.created_at).toLocaleDateString()}</Text>
              </View>
              {r.is_seller ? <View style={{ backgroundColor: C.goodBg, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ color: C.good, fontSize: fs(11.5), fontWeight: '800' }}>{L('Vendeur', 'Seller')}</Text></View> : null}
            </View>
          ))}
        </View>

        {d && !d.referred_by && (
          <View style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 10 }}>
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(15) }}>{L('Quelqu’un vous a invité ?', 'Were you invited?')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={claim} onChangeText={(v) => setClaim(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))} placeholder={L('Code reçu', 'Code received')} placeholderTextColor={C.faint} autoCapitalize="characters"
                style={{ flex: 1, borderWidth: 1.2, borderColor: C.line, borderRadius: R.sm, paddingHorizontal: 12, fontSize: fs(15), color: C.ink, minHeight: 46, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null) }} />
              <PressScale onPress={doClaim} disabled={busy || claim.length < 6} style={{ backgroundColor: claim.length >= 6 ? C.ink : C.line, borderRadius: R.sm, paddingHorizontal: 16, justifyContent: 'center' }}>
                <Text style={{ color: C.white, fontWeight: '800' }}>{L('Valider', 'Apply')}</Text>
              </PressScale>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
