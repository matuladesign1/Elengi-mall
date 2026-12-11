// Mode IA : l'acheteur décrit son besoin, l'IA cherche dans le vrai catalogue (produits publiés de boutiques vérifiées)
// et ne recommande que ces produits. Sans IA configurée, la recherche classique répond à sa place, et l'écran le dit.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { callFunction, supabase } from './lib/supabase';
import { publicUrl } from './lib/media';
import { unitLabel, useApp } from './lib/app';
import { FadeIn, PressScale, TypingDots, tap } from './components';
import { CARD_SELECT, firstImage, flag } from './shop';
import { RfqSheet, type RfqPrefill } from './rfq';
import { C, G, R, fs, lh } from './theme';
import { Text, TextInput } from './text';

type Turn = {
  role: 'user' | 'assistant'; text: string; products?: any[]; picks?: string[]; fallback?: boolean;
  summary?: string | null; category?: any; queries?: string[]; empty?: boolean;
};

function AiProduct({ p, n, picked }: { p: any; n: number; picked: boolean }) {
  const { range, lang, t } = useApp();
  return (
    <PressScale onPress={() => router.push(`/product/${p.id}`)} label={p.title}
      style={{ width: 150, backgroundColor: C.white, borderRadius: R.md, overflow: 'hidden', borderWidth: picked ? 1.5 : 1, borderColor: picked ? C.ai : C.line }}>
      <Image source={publicUrl('product-media', firstImage(p))} style={{ width: 150, height: 150, backgroundColor: C.paper }} contentFit="cover" transition={150} />
      <View style={{ position: 'absolute', top: 6, left: 6, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: picked ? C.ai : 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
        <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(12.5) }}>{n}</Text>
      </View>
      <View style={{ padding: 8, gap: 2 }}>
        <Text numberOfLines={2} style={{ fontSize: fs(13), color: C.ink, minHeight: 34 }}>{p.title}</Text>
        <Text style={{ fontSize: fs(15), fontWeight: '800', color: C.ink }} numberOfLines={1}>{range(p.price_min, p.price_max, p.currency)}</Text>
        <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{t('min_short', `${p.moq} ${unitLabel(p.unit, lang, p.moq)}`)}</Text>
        {p.stores?.country_code ? <Text style={{ fontSize: fs(12), color: C.muted }} numberOfLines={1}>{flag(p.stores.country_code)} {p.stores.name}</Text> : null}
      </View>
    </PressScale>
  );
}

// Le texte de l'IA cite les produits par [n] : on les met en valeur
function AnswerText({ text }: { text: string }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <Text style={{ fontSize: fs(15.5), color: C.text, lineHeight: lh(22) }}>
      {parts.map((x, i) => (/^\[\d+\]$/.test(x)
        ? <Text key={i} style={{ color: C.ai, fontWeight: '800' }}>{x}</Text>
        : <Text key={i}>{x}</Text>))}
    </Text>
  );
}

export function AiSourcing({ bottomInset = 0 }: { bottomInset?: number }) {
  const { t, lang, ai, requireAuth, userId } = useApp();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [rfq, setRfq] = useState<RfqPrefill | null>(null);
  const scroll = useRef<any>(null);

  useEffect(() => {
    supabase.rpc('trending_searches', { p_limit: 6 }).then(({ data }) => setIdeas(Array.isArray(data) ? data : []));
  }, []);
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80); }, [turns.length, busy]);

  const cards = async (ids: string[]) => {
    if (!ids.length) return [];
    const { data } = await supabase.from('products').select(CARD_SELECT).in('id', ids);
    const byId = new Map((data ?? []).map((p: any) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter(Boolean);
  };
  const keywordSearch = async (q: string) => {
    const { data } = await supabase.rpc('feed_products', { p_query: q, p_sort: 'relevance', p_limit: 10 }).select(CARD_SELECT);
    return data ?? [];
  };

  async function ask(raw?: string) {
    const q = (raw ?? text).trim();
    if (q.length < 2 || busy) return;
    if (!requireAuth()) return;
    tap();
    setText('');
    const history = turns.slice(-6).map((x) => ({ role: x.role, text: x.text }));
    setTurns((ts) => [...ts, { role: 'user', text: q }]);
    setBusy(true);
    let turn: Turn;
    const fallback = async (note: string) => {
      const products = await keywordSearch(q);
      return { role: 'assistant', text: note, products, fallback: true, empty: !products.length, summary: q } as Turn;
    };
    if (ai && !ai.sourcing) turn = await fallback(t('ai_off_results'));
    else {
      const { data, error } = await callFunction<any>('ai', { action: 'sourcing', query: q, lang, history });
      if (error === 'not_configured') turn = await fallback(t('ai_off_results'));
      else if (error === 'quota_exceeded') turn = { role: 'assistant', text: t('ai_quota') };
      else if (error || !data) turn = await fallback(t('ai_error_results'));
      else {
        const products = await cards(data.products ?? []);
        turn = {
          role: 'assistant', products, picks: data.picks ?? [], summary: data.summary, category: data.category, queries: data.queries,
          text: data.answer ?? (products.length ? t('ai_found') : t('ai_none')), empty: !products.length,
        };
      }
    }
    setTurns((ts) => [...ts, turn]);
    setBusy(false);
  }

  const examples = ideas.length ? ideas : [t('ai_ex_1'), t('ai_ex_2'), t('ai_ex_3')];
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={0}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
        <FadeIn>
          <LinearGradient colors={['#F4EEFF', '#FFF0F4'] as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: R.lg, padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <LinearGradient colors={G.ai as any} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="sparkles" size={21} color={C.white} />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: fs(18), fontWeight: '800', color: C.ink }}>{t('ai_mode')}</Text>
                <Text style={{ fontSize: fs(13.5), color: C.muted }}>{t('ai_mode_sub')}</Text>
              </View>
            </View>
            <View style={{ gap: 6 }}>
              {[['search-outline', 'ai_point_1'], ['shield-checkmark-outline', 'ai_point_2'], ['document-text-outline', 'ai_point_3']].map(([icon, key]) => (
                <View key={key} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Ionicons name={icon as any} size={16} color={C.ai} />
                  <Text style={{ fontSize: fs(13.5), color: C.text, flex: 1 }}>{t(key)}</Text>
                </View>
              ))}
            </View>
            {ai && !ai.sourcing ? <Text style={{ fontSize: fs(12.5), color: C.wait }}>{t('ai_not_active')}</Text> : null}
            {!userId ? <Text style={{ fontSize: fs(12.5), color: C.muted }}>{t('login_needed')}</Text> : null}
          </LinearGradient>
        </FadeIn>
        {turns.length === 0 && (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: fs(13.5), fontWeight: '700', color: C.muted }}>{ideas.length ? t('ai_trending') : t('ai_try')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {examples.map((x) => (
                <PressScale key={x} onPress={() => ask(x)} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: '#DCCFF7', backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text style={{ color: C.text, fontSize: fs(14) }}>{x}</Text>
                </PressScale>
              ))}
            </View>
          </View>
        )}
        {turns.map((m, i) => m.role === 'user' ? (
          <FadeIn key={i} style={{ alignSelf: 'flex-end', maxWidth: '84%' }}>
            <View style={{ backgroundColor: C.brand, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ color: C.white, fontSize: fs(15.5), lineHeight: lh(21) }}>{m.text}</Text>
            </View>
          </FadeIn>
        ) : (
          <FadeIn key={i} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <LinearGradient colors={G.ai as any} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                <Ionicons name={m.fallback ? 'search' : 'sparkles'} size={15} color={C.white} />
              </LinearGradient>
              <View style={{ flex: 1, backgroundColor: C.white, borderRadius: 16, borderTopLeftRadius: 4, padding: 12, gap: 6 }}>
                <Text style={{ fontSize: fs(12), fontWeight: '800', color: m.fallback ? C.muted : C.ai }}>{m.fallback ? t('classic_search') : t('ai_assistant')}</Text>
                <AnswerText text={m.text} />
              </View>
            </View>
            {(m.products ?? []).length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingLeft: 36 }}>
                {m.products!.map((p, n) => <AiProduct key={p.id} p={p} n={n + 1} picked={(m.picks ?? []).includes(p.id)} />)}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 36 }}>
              {(m.queries?.[0] || m.summary) && (m.products ?? []).length > 0 ? (
                <Pressable onPress={() => router.push({ pathname: '/search', params: { q: m.queries?.[0] ?? m.summary ?? '', category: m.category?.id ?? undefined } })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
                  <Ionicons name="grid-outline" size={15} color={C.ink} />
                  <Text style={{ fontSize: fs(13.5), color: C.ink, fontWeight: '600' }}>{t('see_all_results')}</Text>
                </Pressable>
              ) : null}
              {m.text !== t('ai_quota') && (
                <Pressable onPress={() => setRfq({ title: (m.summary ?? turns[i - 1]?.text ?? '').slice(0, 160), category: m.category ?? null })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: R.pill, backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 7 }}>
                  <Ionicons name="document-text-outline" size={15} color={C.white} />
                  <Text style={{ fontSize: fs(13.5), color: C.white, fontWeight: '700' }}>{t('rfq_multi_short')}</Text>
                </Pressable>
              )}
            </View>
          </FadeIn>
        ))}
        {busy && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <LinearGradient colors={G.ai as any} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="sparkles" size={15} color={C.white} />
            </LinearGradient>
            <View style={{ backgroundColor: C.white, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TypingDots color={C.ai} />
              <Text style={{ color: C.muted, fontSize: fs(13) }}>{t('ai_searching')}</Text>
            </View>
          </View>
        )}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8 + bottomInset, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
        <TextInput value={text} onChangeText={setText} onSubmitEditing={() => ask()} placeholder={t('ai_input_ph')} placeholderTextColor={C.muted} multiline maxLength={600}
          style={{ flex: 1, maxHeight: 110, minHeight: 44, borderRadius: 22, backgroundColor: C.paper, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: fs(15.5), color: C.ink }} />
        <PressScale onPress={() => ask()} disabled={busy || text.trim().length < 2} label={t('send')}>
          <LinearGradient colors={G.ai as any} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-up" size={22} color={C.white} />
          </LinearGradient>
        </PressScale>
      </View>
      <RfqSheet visible={!!rfq} onClose={() => setRfq(null)} prefill={rfq ?? undefined} />
    </KeyboardAvoidingView>
  );
}
