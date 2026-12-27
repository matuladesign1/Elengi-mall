// Cartes Elengi Live : vignette d'un live (couverture, LIVE, spectateurs, boutique, produits) et bandeau « En direct »
// de l'accueil. Tout vient de live_explore : le bandeau n'apparaît que s'il y a vraiment des vendeurs en direct.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase, callFunction } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { dateLabel, useApp } from '@/lib/app';
import { PressScale } from '@/components';
import { C, R, fs, sz } from '@/theme';
import { Text } from '@/text';
import { LiveBadge } from '@/feed-card';
import { compactCount } from '@/shop';

export const liveCover = (l: any) => publicUrl('live-media', l?.cover_path) ?? publicUrl('product-media', l?.products?.[0]?.image);

// Jeton LiveKit pour regarder (sans compte possible) ou présenter (équipe de la boutique)
export async function liveToken(streamId: string, role: 'host' | 'viewer', extra: object = {}) {
  return callFunction<any>('live-token', { stream_id: streamId, role, ...extra });
}

export function LiveTile({ l, width }: { l: any; width: number }) {
  const { t, lang } = useApp();
  const live = ['live', 'paused'].includes(l.status);
  const img = liveCover(l);
  return (
    <PressScale onPress={() => router.push(`/live/${l.id}`)} scale={0.97} label={l.title}
      style={{ width, borderRadius: R.md, overflow: 'hidden', backgroundColor: '#1b1719' }}>
      <View style={{ width, aspectRatio: 3 / 4 }}>
        {img ? <Image source={img} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="radio-outline" size={34} color="#ffffff88" /></View>}
        <View style={{ position: 'absolute', left: 6, top: 6, right: 6, flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
          {live ? <LiveBadge viewers={l.viewers_now} /> : l.status === 'scheduled' ? (
            <Text style={{ fontSize: fs(10.5), fontWeight: '800', color: C.white, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{t('lv_starts', dateLabel(l.scheduled_at, lang, true))}</Text>
          ) : null}
          {l.sponsored ? <Text style={{ fontSize: fs(10.5), color: C.white, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' }}>{t('lv_sponsored')}</Text> : null}
        </View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 8, backgroundColor: 'rgba(0,0,0,0.42)', gap: 2 }}>
          <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(13) }} numberOfLines={2}>{l.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {l.store?.verified ? <Ionicons name="shield-checkmark" size={11} color="#9EC1FF" /> : null}
            <Text style={{ color: '#ffffffdd', fontSize: fs(11.5), flexShrink: 1 }} numberOfLines={1}>{l.store?.name}</Text>
          </View>
          {Number(l.product_count) > 0 ? <Text style={{ color: '#ffffffbb', fontSize: fs(11) }}>{t('lv_products_n', l.product_count)}</Text> : null}
        </View>
      </View>
    </PressScale>
  );
}

// Bandeau de l'accueil : seulement s'il y a des lives en cours
export function LiveStrip() {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.rpc('live_explore', { p_section: 'live', p_limit: 10 }).then(({ data }) => { if (alive) setRows(Array.isArray(data) ? data : []); });
    load();
    const h = setInterval(load, 60000);
    return () => { alive = false; clearInterval(h); };
  }, []);
  if (!rows.length) return null;
  return (
    <View style={{ backgroundColor: C.white, marginHorizontal: 8, marginTop: 8, borderRadius: R.md, paddingVertical: 10, gap: 8 }}>
      <Pressable onPress={() => router.push('/live')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 }}>
        <LiveBadge />
        <Text style={{ flex: 1, fontSize: fs(16), fontWeight: '800', color: C.ink }}>{t('lv_title')}</Text>
        <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{t('lv_viewers', compactCount(rows.reduce((a, l) => a + (Number(l.viewers_now) || 0), 0), lang))}</Text>
        <Ionicons name="chevron-forward" size={sz(17)} color={C.text} />
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 10 }}>
        {rows.map((l) => <LiveTile key={l.id} l={l} width={sz(124)} />)}
      </ScrollView>
    </View>
  );
}
