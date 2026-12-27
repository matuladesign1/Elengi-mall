// Textes, stickers et photos que la boutique pose sur l'écran de son live. Tous les spectateurs les voient au même
// endroit (positions en proportion de l'écran). La boutique les déplace du doigt dans son studio.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { supabase, WEB_URL } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { fs } from '@/theme';
import { Text } from '@/text';

export type Overlay = {
  id: string; kind: 'text' | 'sticker' | 'image'; body?: string | null; style: string; color: string; image_path?: string | null;
  x: number; y: number; scale: number; rotation: number; z: number; visible: boolean;
};

// Stickers dessinés pour Elengi Mall (fichiers du site)
export const STICKERS = ['promo', 'moins50', 'nouveau', 'livraison', 'stock', 'meilleur_prix', 'offre_jour', 'top_vente', 'abonne', 'merci'];
export const TEXT_STYLES = ['bold', 'neon', 'banner', 'outline', 'price', 'tag', 'bubble'] as const;
export const TEXT_COLORS = ['#FFFFFF', '#FFD34D', '#FF3B6B', '#FF6A00', '#22C55E', '#4DD2FF', '#B04BFF', '#111111'];

export const stickerUrl = (path?: string | null) =>
  !path ? null : path.startsWith('/stickers/') ? `${WEB_URL}${path}` : publicUrl('live-media', path) ?? null;

// Éléments visibles d'un live, tenus à jour en temps réel
export function useOverlays(streamId?: string | null) {
  const [items, setItems] = useState<Overlay[]>([]);
  useEffect(() => {
    if (!streamId) return;
    let alive = true;
    supabase.from('live_overlays').select('*').eq('stream_id', streamId).eq('visible', true).order('z')
      .then(({ data }) => { if (alive) setItems((data ?? []).map(norm)); });
    const ch = supabase.channel(`overlays-${streamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_overlays', filter: `stream_id=eq.${streamId}` }, (p: any) => {
        const o = p.new && p.new.id ? norm(p.new) : null;
        if (!o) return;
        setItems((l) => {
          const rest = l.filter((x) => x.id !== o.id);
          return o.visible ? [...rest, o].sort((a, b) => a.z - b.z) : rest;
        });
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [streamId]);
  return { items, setItems };
}
const norm = (o: any): Overlay => ({ ...o, x: Number(o.x), y: Number(o.y), scale: Number(o.scale) || 1, rotation: Number(o.rotation) || 0, z: Number(o.z) || 0 });

// Couche posée par-dessus la vidéo. editable : la boutique déplace chaque élément du doigt.
export function OverlayLayer({ items, editable, selected, onSelect, onMove }: {
  items: Overlay[]; editable?: boolean; selected?: string | null; onSelect?: (id: string) => void; onMove?: (id: string, x: number, y: number) => void;
}) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <View pointerEvents={editable ? 'box-none' : 'none'} style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w ? items.map((o) => <OverlayItem key={o.id} o={o} box={box} editable={editable} on={selected === o.id} onSelect={onSelect} onMove={onMove} />) : null}
    </View>
  );
}

function OverlayItem({ o, box, editable, on, onSelect, onMove }: { o: Overlay; box: { w: number; h: number }; editable?: boolean; on?: boolean; onSelect?: (id: string) => void; onMove?: (id: string, x: number, y: number) => void }) {
  const pos = useRef(new Animated.ValueXY({ x: o.x * box.w, y: o.y * box.h })).current;
  const enter = useRef(new Animated.Value(0)).current;
  const live = useRef(new Animated.Value(0)).current;
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => { Animated.spring(enter, { toValue: 1, useNativeDriver: false, speed: 10, bounciness: 12 }).start(); }, []);
  useEffect(() => { Animated.timing(pos, { toValue: { x: o.x * box.w, y: o.y * box.h }, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(); }, [o.x, o.y, box.w, box.h]);
  useEffect(() => {
    // Les stickers et le texte néon bougent doucement, pour attirer l'œil sans gêner
    if (o.kind === 'text' && o.style !== 'neon') return;
    const l = Animated.loop(Animated.sequence([
      Animated.timing(live, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(live, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]));
    l.start();
    return () => l.stop();
  }, [o.kind, o.style]);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !!editable,
    onMoveShouldSetPanResponder: (_, g) => !!editable && (Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3),
    onPanResponderGrant: () => { onSelect?.(o.id); pos.extractOffset(); },
    onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
    onPanResponderRelease: () => {
      pos.flattenOffset();
      const v = (pos as any).__getValue?.() ?? { x: 0, y: 0 };
      const x = Math.min(0.98, Math.max(0.02, v.x / box.w)); const y = Math.min(0.98, Math.max(0.02, v.y / box.h));
      onMove?.(o.id, x, y);
    },
  })).current;
  const pulse = live.interpolate({ inputRange: [0, 1], outputRange: [1, o.kind === 'text' ? 1 : 1.06] });
  const glow = live.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });
  return (
    <Animated.View {...(editable ? pan.panHandlers : {})}
      onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (Math.abs(width - size.w) > 1 || Math.abs(height - size.h) > 1) setSize({ w: width, h: height }); }}
      style={{ position: 'absolute', left: pos.x, top: pos.y, marginLeft: -size.w / 2, marginTop: -size.h / 2, zIndex: o.z,
        transform: [{ scale: Animated.multiply(Animated.multiply(enter, pulse), o.scale) as any }, { rotate: `${o.rotation}deg` }],
        opacity: o.style === 'neon' ? glow : 1, borderWidth: on ? 1.5 : 0, borderColor: '#ffffffcc', borderStyle: 'dashed', borderRadius: 8, padding: on ? 2 : 0 }}>
      {o.kind === 'text' ? <OverlayText o={o} /> : (
        <Image source={stickerUrl(o.image_path) ?? undefined} style={{ width: o.kind === 'image' ? 120 : 130, height: o.kind === 'image' ? 120 : 90, borderRadius: o.kind === 'image' ? 14 : 0 }} contentFit={o.kind === 'image' ? 'cover' : 'contain'} />
      )}
    </Animated.View>
  );
}

export function OverlayText({ o }: { o: Pick<Overlay, 'body' | 'style' | 'color'> }) {
  const c = o.color || '#FFFFFF';
  const dark = c === '#111111';
  const base = { fontWeight: '900' as const, fontSize: fs(20), color: c, textAlign: 'center' as const, maxWidth: 260 };
  switch (o.style) {
    case 'neon':
      return <Text style={[base, { textShadowColor: c, textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } }]}>{o.body}</Text>;
    case 'banner':
      return <View style={{ backgroundColor: c, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 }}><Text style={[base, { color: dark || c === '#FFFFFF' || c === '#FFD34D' ? '#111' : '#fff', fontSize: fs(18) }]}>{o.body}</Text></View>;
    case 'outline':
      return <Text style={[base, { fontSize: fs(24), textShadowColor: dark ? '#fff' : '#000', textShadowRadius: 3, textShadowOffset: { width: 2, height: 2 } }]}>{o.body}</Text>;
    case 'price':
      return (
        <View style={{ backgroundColor: '#111111dd', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 2, borderColor: c, transform: [{ rotate: '-4deg' }] }}>
          <Text style={[base, { fontSize: fs(26), fontStyle: 'italic', color: dark ? '#FFD34D' : c }]}>{o.body}</Text>
        </View>
      );
    case 'tag':
      return <View style={{ backgroundColor: c, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 }}><Text style={[base, { fontSize: fs(15), color: c === '#FFFFFF' || c === '#FFD34D' ? '#111' : '#fff' }]}>{o.body}</Text></View>;
    case 'bubble':
      return (
        <View style={{ alignItems: 'center' }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 }}><Text style={[base, { color: dark || c === '#FFFFFF' ? '#111' : c, fontSize: fs(17) }]}>{o.body}</Text></View>
          <View style={{ width: 0, height: 0, borderLeftWidth: 8, borderRightWidth: 8, borderTopWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#fff', marginTop: -1 }} />
        </View>
      );
    default:
      return <Text style={[base, { textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } }]}>{o.body}</Text>;
  }
}
