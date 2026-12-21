// Espace vendeur · Produits : catalogue par statut, recherche (titre, SKU, référence), booster, supprimer dans tous les états,
// sélection de plusieurs produits, ajout un par un ou par fichier .CSV, export.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { useApp } from '@/lib/app';
import { useDebounced } from '@/lib/hooks';
import { Checkbox, Chips, EmptyState, FadeIn, ListSkeleton, PressScale, SearchBar, tap, toast } from '@/components';
import { ActionSheet, Sheet } from '@/shop';
import { Button } from '@/ui';
import { C, R, float, fs, shadow } from '@/theme';
import { Text } from '@/text';
import { PRODUCT, StatusPill, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { BoostButton } from '@/seller/boost';
import { SkuTag, askDelete, exportProducts, sendForReview } from '@/seller/products';

const PAGE = 40;

export default function SellerProducts() {
  const L = useL();
  const money = useMoney();
  const { lang } = useApp();
  const insets = useSafeAreaInsets();
  const { store } = useMyStore();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const query = useDebounced(q, 350);
  const [rows, setRows] = useState<any[] | null>(null);
  const [end, setEnd] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [live, setLive] = useState<Record<string, string>>({}); // produit → boost en cours
  const [menu, setMenu] = useState<any>(null);
  const [add, setAdd] = useState(false);
  const [sel, setSel] = useState<Record<string, any> | null>(null);
  const [skipped, setSkipped] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);

  const page = useCallback(async (from: number) => {
    if (!store) return null;
    let r = supabase.from('products').select('*, product_media(path, sort, kind)').eq('store_id', store.id).order('updated_at', { ascending: false }).range(from, from + PAGE - 1);
    if (filter !== 'all') r = r.eq('status', filter); else r = r.neq('status', 'archived');
    const k = query.trim().replace(/[,()%*"\\]/g, ' ').trim();
    if (k) r = r.or(`title.ilike."%${k}%",sku.ilike."${k}%",seller_ref.ilike."%${k}%"`);
    const { data, error } = await r;
    if (error) { toast(error.message, 'error'); return []; }
    return data ?? [];
  }, [store?.id, filter, query]);
  const load = useCallback(async () => {
    const t = ++turn.current;
    const data = await page(0);
    if (!data || t !== turn.current) return;
    setRows(data); setEnd(data.length < PAGE);
    if (store) supabase.from('ad_campaigns').select('id, product_id').eq('store_id', store.id).eq('is_boost', true).in('status', ['active', 'paused', 'pending']).then(({ data: b }) => setLive(Object.fromEntries((b ?? []).map((x: any) => [x.product_id, x.id]))));
  }, [page, store?.id]);
  useEffect(() => { setRows(null); }, [filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const more = async () => {
    if (end || !rows?.length || busy) return;
    setBusy(true);
    const data = await page(rows.length);
    setBusy(false);
    if (!data) return;
    setRows((x) => { const have = new Set((x ?? []).map((p) => p.id)); return [...(x ?? []), ...data.filter((p: any) => !have.has(p.id))]; });
    if (data.length < PAGE) setEnd(true);
  };

  const picked = sel ? Object.values(sel) : [];
  const toggle = (p: any) => setSel((s) => { const n = { ...(s ?? {}) }; if (n[p.id]) delete n[p.id]; else n[p.id] = p; return n; });
  async function send(list: any[]) {
    const r = await sendForReview(list.map((p) => p.id), L);
    if (r) { setSel(null); load(); if (r.skipped.length) setSkipped(r.skipped); }
  }
  async function archive(p: any, status: string) {
    const { error } = await supabase.from('products').update({ status }).eq('id', p.id);
    if (error) { toast(error.message, 'error'); return; }
    toast(status === 'archived' ? L('Produit archivé : il n’est plus visible.', 'Archived: no longer visible.') : L('Produit remis en brouillon.', 'Back to draft.')); load();
  }
  const actions = (p: any) => [
    ...(p.status === 'published' ? [live[p.id] ? { label: L('Résultats du boost', 'Boost results'), icon: 'stats-chart-outline', onPress: () => router.push(`/seller/ads/${live[p.id]}`) } : { label: L('Booster ce produit', 'Boost this product'), icon: 'trending-up', onPress: () => router.push(`/seller/boost?product=${p.id}`) }] : []),
    { label: L('Modifier la fiche', 'Edit product'), icon: 'create-outline', onPress: () => router.push(`/seller/product/${p.id}`) },
    ...(p.status === 'published' ? [{ label: L('Voir comme un client', 'View as a buyer'), icon: 'eye-outline', onPress: () => router.push(`/product/${p.id}`) }] : []),
    ...(['draft', 'rejected'].includes(p.status) ? [{ label: L('Envoyer en vérification', 'Send for review'), icon: 'paper-plane-outline', onPress: () => send([p]) }] : []),
    p.status === 'archived' ? { label: L('Remettre en brouillon', 'Back to draft'), icon: 'refresh', onPress: () => archive(p, 'draft') } : { label: L('Archiver (cacher sans supprimer)', 'Archive (hide without deleting)'), icon: 'archive-outline', onPress: () => archive(p, 'archived') },
    { label: L('Supprimer', 'Delete'), icon: 'trash-outline', danger: true, onPress: () => askDelete([p], L, load) },
  ];

  const item = ({ item: p, index }: any) => {
    const img = [...(p.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0];
    const price = p.price_min == null ? L('Prix à définir', 'No price yet') : p.price_min === p.price_max ? money(p.price_min, p.currency) : `${money(p.price_min, p.currency)} – ${money(p.price_max, p.currency)}`;
    const on = !!sel?.[p.id];
    return (
      <FadeIn delay={Math.min(index, 8) * 30}>
        <PressScale onPress={() => (sel ? toggle(p) : router.push(`/seller/product/${p.id}`))} onLongPress={() => { tap(); if (!sel) setSel({ [p.id]: p }); else toggle(p); }} scale={0.98} label={p.title}
          style={[{ backgroundColor: C.white, borderRadius: R.lg, marginHorizontal: 14, marginTop: 10, borderWidth: on ? 2 : 1, borderColor: on ? C.brand : '#F0E9EC' }, shadow]}>
          <View style={{ flexDirection: 'row', gap: 12, padding: 10 }}>
            {sel ? <View style={{ justifyContent: 'center' }}><Checkbox value={on} onChange={() => toggle(p)} label={undefined} /></View> : null}
            {img ? <Image source={publicUrl('product-media', img.path)} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: C.paper }} contentFit="cover" transition={150} />
              : <View style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={28} color={C.brand} /></View>}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14.5) }} numberOfLines={2}>{p.title}</Text>
              <Text style={{ fontWeight: '900', color: C.brand }}>{price}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <StatusPill map={PRODUCT} value={p.status} />
                <Text style={textMuted}>{L(`Stock ${p.stock ?? 0}`, `Stock ${p.stock ?? 0}`)} · {p.view_count ?? 0} {L('vues', 'views')}</Text>
              </View>
              <SkuTag sku={p.sku} small />
              {p.status === 'rejected' && p.status_note ? <Text style={{ color: C.danger, fontSize: fs(12.5) }} numberOfLines={2}>{p.status_note}</Text> : null}
            </View>
            {!sel ? <Pressable onPress={() => setMenu(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={L('Actions', 'Actions')} style={{ alignSelf: 'flex-start', padding: 2 }}><Ionicons name="ellipsis-horizontal" size={20} color={C.muted} /></Pressable> : null}
          </View>
          {p.status === 'published' && !sel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 12, paddingVertical: 9, gap: 10 }}>
              <Text style={[textMuted, { flex: 1 }]} numberOfLines={1}>{live[p.id] ? L('Publicité en cours', 'Ad running') : L('Montrez-le à plus de clients', 'Show it to more buyers')}</Text>
              {live[p.id] ? <BoostButton small light label={L('Voir les résultats', 'See results')} onPress={() => router.push(`/seller/ads/${live[p.id]}`)} /> : <BoostButton small onPress={() => router.push(`/seller/boost?product=${p.id}`)} />}
            </View>
          ) : null}
        </PressScale>
      </FadeIn>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, minHeight: 42 }}>
        <Text style={{ flex: 1, fontSize: fs(24), fontWeight: '900', color: C.ink }}>{sel ? L(`${picked.length} choisi${picked.length > 1 ? 's' : ''}`, `${picked.length} selected`) : L('Produits', 'Products')}</Text>
        {rows?.length ? <Pressable onPress={() => { tap(); setSel(sel ? null : {}); }} hitSlop={10} accessibilityRole="button"><Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(15) }}>{sel ? L('Annuler', 'Cancel') : L('Choisir', 'Select')}</Text></Pressable> : null}
      </View>
      <SearchBar placeholder={L('Titre, SKU ou référence', 'Title, SKU or reference')} value={q} onChangeText={setQ} style={{ marginHorizontal: 14, marginTop: 8 }} />
      <Chips value={filter} onChange={setFilter} items={[
        { key: 'all', label: L('Tous', 'All') }, { key: 'published', label: L('En ligne', 'Live') }, { key: 'pending_review', label: L('En vérification', 'In review') },
        { key: 'draft', label: L('Brouillons', 'Drafts') }, { key: 'rejected', label: L('Refusés', 'Rejected') }, { key: 'archived', label: L('Archivés', 'Archived') },
      ]} />
      {rows === null ? <ListSkeleton n={5} /> : (
        <FlatList data={rows} extraData={[sel, live]} keyExtractor={(p) => p.id} renderItem={item} contentContainerStyle={{ paddingBottom: 130 }} onEndReached={more} onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={C.brand} />}
          ListFooterComponent={busy ? <ActivityIndicator color={C.brand} style={{ margin: 18 }} /> : null}
          ListEmptyComponent={query.trim() || filter !== 'all' ? <EmptyState icon="cube-outline" title={L('Aucun produit ici', 'No products here')} />
            : <EmptyState icon="cube-outline" title={L('Ajoutez vos premiers produits', 'Add your first products')} text={L('Un par un avec leurs photos, ou tous d’un coup avec un fichier .CSV préparé dans Excel. L’équipe les vérifie avant la mise en ligne.', 'One by one with photos, or all at once with a .CSV file made in Excel. The team checks them before they go live.')} action={L('Ajouter', 'Add')} onAction={() => setAdd(true)} />} />
      )}

      {sel ? (
        <View style={[{ position: 'absolute', left: 14, right: 14, bottom: 14, flexDirection: 'row', gap: 10, backgroundColor: C.white, borderRadius: R.xl, padding: 10 }, float]}>
          <Button kind="ghost" icon="paper-plane-outline" title={L('Vérification', 'Review')} disabled={!picked.some((p: any) => ['draft', 'rejected'].includes(p.status))} onPress={() => send(picked.filter((p: any) => ['draft', 'rejected'].includes(p.status)))} style={{ flex: 1 }} />
          <Button kind="danger" icon="trash-outline" title={L('Supprimer', 'Delete')} disabled={!picked.length} onPress={() => askDelete(picked as any, L, () => { setSel(null); load(); })} style={{ flex: 1 }} />
        </View>
      ) : (
        <PressScale onPress={() => setAdd(true)} haptic label={L('Ajouter des produits', 'Add products')}
          style={[{ position: 'absolute', right: 18, bottom: 18, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.brand, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 13 }, float]}>
          <Ionicons name="add" size={22} color={C.white} />
          <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15) }}>{L('Ajouter', 'Add')}</Text>
        </PressScale>
      )}

      <ActionSheet visible={add} onClose={() => setAdd(false)} title={L('Ajouter des produits', 'Add products')} actions={[
        { label: L('Un produit, avec ses photos', 'One product, with photos'), icon: 'add-circle-outline', onPress: () => router.push('/seller/product/new') },
        { label: L('Importer un fichier .CSV', 'Import a .CSV file'), icon: 'cloud-upload-outline', onPress: () => router.push('/seller/import') },
        { label: L('Exporter mes produits en .CSV', 'Export my products as .CSV'), icon: 'download-outline', onPress: () => { if (store) exportProducts(store.id, lang, L); } },
        { label: L('Produits supprimés', 'Deleted products'), icon: 'trash-bin-outline', onPress: () => router.push('/seller/trash') },
      ]} />
      <ActionSheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.title ? String(menu.title).slice(0, 60) : ''} actions={menu ? actions(menu) as any : []} />
      <Sheet visible={!!skipped} onClose={() => setSkipped(null)} title={L('Fiches à compléter', 'Products to complete')}>
        {(skipped ?? []).map((x) => (
          <PressScale key={x.id} onPress={() => { setSkipped(null); router.push(`/seller/product/${x.id}`); }} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{x.title}</Text><Text style={textMuted}>{L('Il manque : ', 'Missing: ')}{x.missing.join(', ')}</Text></View>
            <Ionicons name="chevron-forward" size={17} color={C.faint} />
          </PressScale>
        ))}
      </Sheet>
    </View>
  );
}
