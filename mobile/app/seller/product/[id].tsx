// Espace vendeur · Fiche produit : création et modification (titre, catégorie, photos, prix par quantité,
// stock, délais), puis envoi en vérification. Une fiche publiée qui change repasse en vérification.
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { unitLabel, useApp } from '@/lib/app';
import { publicUrl, uid, uploadFile } from '@/lib/media';
import { FadeIn, PressScale, toast } from '@/components';
import { Button, Field, Loading } from '@/ui';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';
import { PRODUCT, Panel, StatusPill, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { Completeness, OptionsPanel, SpecsPanel, type Check } from '@/seller/details';
import { BoostButton } from '@/seller/boost';
import { CURRENCIES, CategorySheet, SkuTag, UNIT_CODES, askDelete } from '@/seller/products';
import { axesFromVariants, combos, comboName, templateFor, type Attr } from '@/seller/specs';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export default function ProductEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { lang } = useApp();
  const L = useL();
  const money = useMoney();
  const nav = useNavigation();
  const { store } = useMyStore();
  const [p, setP] = useState<any>(null);
  const [f, setF] = useState<Record<string, string>>({ title: '', description: '', unit: 'piece', moq: '1', stock: '0', currency: 'USD', seller_ref: '', lead_min_days: '', lead_max_days: '', weight_kg: '', shipping_terms: '', return_policy: '', category_id: '' });
  const [media, setMedia] = useState<any[]>([]);
  const [tiers, setTiers] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [catOpen, setCatOpen] = useState(false);
  const [tier, setTier] = useState({ min_qty: '', unit_price: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [axes, setAxes] = useState<Record<string, string[]>>({});
  const [variants, setVariants] = useState<any[]>([]);

  const load = useCallback(async () => {
    if (isNew) { setP({ status: 'draft' }); return; }
    const { data } = await supabase.from('products').select('*, product_media(id, path, kind, sort), price_tiers(id, min_qty, unit_price, seller_unit_price), product_variants(id, name, options, stock, created_at)').eq('id', id).maybeSingle();
    if (!data) { toast(L('Produit introuvable.', 'Product not found.'), 'error'); router.back(); return; }
    setP(data);
    setF({
      title: data.title ?? '', description: data.description ?? '', unit: data.unit ?? 'piece', moq: String(data.moq ?? 1), stock: String(data.stock ?? 0),
      currency: data.currency ?? 'USD', seller_ref: data.seller_ref ?? '', lead_min_days: data.lead_min_days?.toString() ?? '', lead_max_days: data.lead_max_days?.toString() ?? '',
      weight_kg: data.weight_kg?.toString() ?? '', shipping_terms: data.shipping_terms ?? '', return_policy: data.return_policy ?? '', category_id: data.category_id ?? '',
    });
    setMedia([...(data.product_media ?? [])].sort((a: any, b: any) => a.sort - b.sort));
    setTiers([...(data.price_tiers ?? [])].sort((a: any, b: any) => a.min_qty - b.min_qty));
    const attrs: Attr[] = Array.isArray(data.attributes) ? data.attributes.filter((a: any) => a && typeof a.k === 'string') : [];
    setVals(Object.fromEntries(attrs.map((a) => [a.k, String(a.v ?? '')])));
    const vs = (data.product_variants ?? []).sort((a: any, b: any) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
    setVariants(vs);
    setAxes(Object.fromEntries(axesFromVariants(vs).map((a) => [a.key, a.values])));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    supabase.from('categories').select('id, name, slug, parent_id, sort').eq('is_active', true).order('sort').then(({ data }) => setCats(data ?? []));
  }, []);
  useEffect(() => { nav.setOptions({ title: isNew ? L('Nouveau produit', 'New product') : L('Modifier le produit', 'Edit product') }); }, [isNew]);

  const catName = (c: any) => (c?.name?.[lang] ?? c?.name?.fr ?? c?.name?.en ?? '');
  const cat = cats.find((c) => c.id === f.category_id);
  const parent = cat?.parent_id ? cats.find((c) => c.id === cat.parent_id) : null;
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const en = lang === 'en';
  const tpl = templateFor(cat?.slug, parent?.slug);
  const specKeys = new Set(tpl.specs.map((x) => x.k));
  const specVals = Object.fromEntries(Object.entries(vals).filter(([k]) => specKeys.has(k)));
  const custom: Attr[] = Object.entries(vals).filter(([k, v]) => !specKeys.has(k) && v).map(([k, v]) => ({ k, v }));
  const setSpecVals = (v: Record<string, string>) => setVals({ ...Object.fromEntries(custom.map((a) => [a.k, a.v])), ...v });
  const setCustom = (list: Attr[]) => setVals({ ...specVals, ...Object.fromEntries(list.map((a) => [a.k, a.v])) });
  const attributes = (): Attr[] => [...tpl.specs.filter((x) => (vals[x.k] ?? '').trim()).map((x) => ({ k: x.k, v: vals[x.k].trim() })), ...custom.map((a) => ({ k: a.k, v: a.v.trim() }))];
  const desired = combos(tpl.axes.map((a) => ({ key: a.key, values: axes[a.key] ?? [] })));
  const checks: Check[] = [
    { ok: f.title.trim().length >= 10, label: L('Un titre précis (10 caractères ou plus)', 'A precise title (10+ characters)') },
    { ok: !!f.category_id, label: L('La catégorie', 'The category') },
    { ok: f.description.trim().length >= 40, label: L('Une description détaillée (40 caractères ou plus)', 'A detailed description (40+ characters)') },
    { ok: isNew ? false : media.some((m) => m.kind !== 'video'), label: L('Au moins une photo', 'At least one photo') },
    { ok: isNew ? false : media.filter((m) => m.kind !== 'video').length >= 3, label: L('Trois photos ou plus (face, dos, détail)', 'Three photos or more (front, back, detail)') },
    { ok: isNew ? false : tiers.length > 0, label: L('Un prix', 'A price') },
    ...tpl.specs.filter((x) => x.required).map((x) => ({ ok: !!(vals[x.k] ?? '').trim(), label: en ? x.en : x.k })),
    ...tpl.axes.filter((a) => a.required).map((a) => ({ ok: (axes[a.key] ?? []).length > 0, label: L(`${a.key} disponibles`, `Available ${a.en.toLowerCase()}`) })),
  ];
  const requiredMissing = [...tpl.specs.filter((x) => x.required && !(vals[x.k] ?? '').trim()).map((x) => (en ? x.en : x.k)),
    ...tpl.axes.filter((a) => a.required && !(axes[a.key] ?? []).length).map((a) => (en ? a.en : a.key))];

  // Déclinaisons : une par combinaison d'options ; les anciennes sans options (console web) restent telles quelles
  async function syncVariants(pid: string) {
    const stock = Math.max(0, Math.floor(num(f.stock) ?? 0));
    const structured = variants.filter((v) => v.options && Object.keys(v.options).length);
    const want = new Set(desired.map(comboName));
    const gone = structured.filter((v) => !want.has(v.name)).map((v) => v.id);
    if (gone.length) await supabase.from('product_variants').delete().in('id', gone);
    const have = new Set(structured.map((v) => v.name));
    const add = desired.filter((o) => !have.has(comboName(o))).map((o) => ({ product_id: pid, name: comboName(o), options: o, stock }));
    if (add.length) await supabase.from('product_variants').insert(add);
    if (structured.some((v) => v.stock !== stock)) await supabase.from('product_variants').update({ stock }).eq('product_id', pid).neq('options', '{}');
  }

  async function save(silent = false) {
    if (f.title.trim().length < 3) { toast(L('Le titre doit faire au moins 3 caractères.', 'The title needs at least 3 characters.'), 'error'); return null; }
    if (!f.category_id) { toast(L('Choisissez une catégorie.', 'Choose a category.'), 'error'); return null; }
    if (!store) return null;
    setBusy('save');
    const row: any = {
      title: f.title.trim(), category_id: f.category_id, description: f.description.trim() || null, unit: f.unit, moq: num(f.moq) ?? 1, stock: num(f.stock) ?? 0,
      currency: f.currency, seller_ref: f.seller_ref.trim() || null, lead_min_days: num(f.lead_min_days), lead_max_days: num(f.lead_max_days), weight_kg: num(f.weight_kg),
      shipping_terms: f.shipping_terms.trim() || null, return_policy: f.return_policy.trim() || null, attributes: attributes(),
    };
    if (isNew) {
      const { data, error } = await supabase.from('products').insert({ ...row, store_id: store.id }).select('id').single();
      setBusy(null);
      if (error) { toast(error.message, 'error'); return null; }
      await syncVariants(data.id);
      toast(L('Produit créé en brouillon. Ajoutez des photos et un prix.', 'Product saved as draft. Add photos and a price.'));
      router.replace(`/seller/product/${data.id}`);
      return data.id as string;
    }
    const { data, error } = await supabase.from('products').update(row).eq('id', id).select('status').maybeSingle();
    setBusy(null);
    if (error || !data) { toast(error?.message ?? L('Modification refusée.', 'Change refused.'), 'error'); return null; }
    await syncVariants(id);
    if (!silent) toast(data.status === 'pending_review' ? L('Enregistré : la fiche repasse en vérification.', 'Saved: the product goes back to review.') : L('Fiche enregistrée.', 'Saved.'));
    load();
    return id;
  }

  async function addPhotos() {
    if (isNew || !store) { toast(L('Enregistrez d’abord le produit.', 'Save the product first.'), 'info'); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75, allowsMultipleSelection: true, selectionLimit: 8 });
    if (res.canceled) return;
    setBusy('photo');
    try {
      for (const a of res.assets) {
        const path = `${store.id}/${id}/${uid()}.jpg`;
        await uploadFile('product-media', path, a.uri, a.mimeType ?? 'image/jpeg');
        await supabase.from('product_media').insert({ product_id: id, path, kind: 'image', sort: Math.floor(Date.now() / 1000) % 1000000 });
      }
      toast(res.assets.length > 1 ? L(`${res.assets.length} photos ajoutées.`, `${res.assets.length} photos added.`) : L('Photo ajoutée.', 'Photo added.'));
    } catch (e: any) { toast(e?.message ?? L('Envoi impossible.', 'Upload failed.'), 'error'); }
    setBusy(null); load();
  }
  function removePhoto(m: any) {
    Alert.alert(L('Supprimer cette photo ?', 'Delete this photo?'), '', [{ text: L('Non', 'No'), style: 'cancel' }, {
      text: L('Supprimer', 'Delete'), style: 'destructive', onPress: async () => {
        await supabase.from('product_media').delete().eq('id', m.id);
        await supabase.storage.from('product-media').remove([m.path]);
        load();
      },
    }]);
  }
  async function addTier() {
    const min_qty = Number(tier.min_qty), unit_price = num(tier.unit_price);
    if (!min_qty || min_qty < 1 || unit_price == null || unit_price < 0) { toast(L('Indiquez une quantité et un prix valides.', 'Enter a valid quantity and price.'), 'error'); return; }
    setBusy('tier');
    const { error } = await supabase.from('price_tiers').insert({ product_id: id, min_qty, unit_price });
    setBusy(null);
    if (error) return toast(error.message, 'error');
    setTier({ min_qty: '', unit_price: '' }); load();
  }
  async function delTier(t: any) { await supabase.from('price_tiers').delete().eq('id', t.id); load(); }
  async function setStatus(status: string) {
    if (status === 'pending_review') {
      if (!media.some((m) => m.kind !== 'video') || !tiers.length) { toast(L('Ajoutez au moins une photo et un prix avant d’envoyer le produit.', 'Add at least one photo and a price first.'), 'error'); return; }
      if (requiredMissing.length) { toast(L(`Complétez la fiche : ${requiredMissing.join(', ')}.`, `Complete the sheet: ${requiredMissing.join(', ')}.`), 'error'); return; }
      if (f.description.trim().length < 40) { toast(L('Décrivez le produit en détail (40 caractères ou plus).', 'Describe the product in detail (40+ characters).'), 'error'); return; }
      if (!(await save(true))) return;
    }
    setBusy('status');
    const { error } = await supabase.from('products').update({ status }).eq('id', id);
    setBusy(null);
    if (error) return toast(error.message, 'error');
    toast(status === 'pending_review' ? L('Produit envoyé en vérification. Il sera en ligne après validation.', 'Sent for review. It goes live once approved.')
      : status === 'archived' ? L('Produit archivé : il n’est plus visible.', 'Archived: no longer visible.') : L('Produit remis en brouillon.', 'Back to draft.'));
    load();
  }

  if (!p) return <Loading />;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!isNew && (
          <FadeIn style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 14, marginTop: 12 }}>
            <StatusPill map={PRODUCT} value={p.status} />
            {p.status === 'published' ? <Text style={[textMuted, { flex: 1 }]}>{L(`${p.view_count ?? 0} vues · ${p.sold_count ?? 0} vendus`, `${p.view_count ?? 0} views · ${p.sold_count ?? 0} sold`)}</Text> : null}
            {p.status === 'published' ? <BoostButton small onPress={() => router.push(`/seller/boost?product=${id}`)} /> : null}
          </FadeIn>
        )}
        {p.status === 'rejected' && p.status_note ? (
          <View style={{ marginHorizontal: 14, marginTop: 10, backgroundColor: '#FDE3E6', borderRadius: R.md, padding: 12 }}>
            <Text style={{ color: C.danger, fontWeight: '800' }}>{L('Message de l’équipe', 'Message from the team')}</Text>
            <Text style={{ color: C.danger }}>{p.status_note}</Text>
          </View>
        ) : null}

        {isNew ? (
          <PressScale onPress={() => router.replace('/seller/import')} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 14, marginTop: 12, backgroundColor: C.blush, borderRadius: R.lg, padding: 14 }}>
            <Ionicons name="cloud-upload-outline" size={24} color={C.brand} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{L('Beaucoup de produits à ajouter ?', 'Many products to add?')}</Text><Text style={textMuted}>{L('Importez-les d’un coup avec un fichier .CSV', 'Import them all at once with a .CSV file')}</Text></View>
            <Ionicons name="chevron-forward" size={18} color={C.brand} />
          </PressScale>
        ) : null}
        <Completeness checks={checks} L={L} />

        <Panel title={L('Photos', 'Photos')}>
          {isNew ? <Text style={textMuted}>{L('Enregistrez le produit pour ajouter ses photos.', 'Save the product to add photos.')}</Text> : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {media.filter((m) => m.kind !== 'video').map((m, i) => (
                <PressScale key={m.id} onLongPress={() => removePhoto(m)} onPress={() => removePhoto(m)}>
                  <Image source={publicUrl('product-media', m.path)} style={{ width: 96, height: 96, borderRadius: 14, backgroundColor: C.paper }} contentFit="cover" transition={150} />
                  {i === 0 ? <Text style={{ position: 'absolute', left: 6, bottom: 6, backgroundColor: 'rgba(0,0,0,0.6)', color: C.white, fontSize: fs(11), fontWeight: '800', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' }}>{L('Principale', 'Main')}</Text> : null}
                  <View style={{ position: 'absolute', top: 5, right: 5, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, padding: 3 }}><Ionicons name="trash-outline" size={14} color={C.white} /></View>
                </PressScale>
              ))}
              <PressScale onPress={addPhotos} disabled={busy === 'photo'} style={{ width: 96, height: 96, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.rose, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: C.mist }}>
                {busy === 'photo' ? <ActivityIndicator color={C.brand} /> : <><Ionicons name="camera-outline" size={26} color={C.brand} /><Text style={{ color: C.brand, fontWeight: '800', fontSize: fs(12) }}>{L('Ajouter', 'Add')}</Text></>}
              </PressScale>
            </ScrollView>
          )}
        </Panel>

        <Panel title={L('Informations', 'Details')}>
          <Field label={L('Titre du produit', 'Product title')} value={f.title} onChangeText={set('title')} placeholder={L('Ex. : Ciment Portland 50 kg', 'e.g. Portland cement 50 kg')} maxLength={160} />
          <View style={{ gap: 6 }}>
            <Text style={{ fontWeight: '600', color: C.text, fontSize: fs(14) }}>{L('Catégorie', 'Category')}</Text>
            <PressScale onPress={() => setCatOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#D5CCD0', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: C.white }}>
              <Text style={{ flex: 1, color: cat ? C.ink : C.muted, fontSize: fs(16) }} numberOfLines={1}>{cat ? `${parent ? `${catName(parent)} › ` : ''}${catName(cat)}` : L('Choisir une catégorie', 'Choose a category')}</Text>
              <Ionicons name="chevron-down" size={18} color={C.muted} />
            </PressScale>
          </View>
          <Field label={L('Description', 'Description')} value={f.description} onChangeText={set('description')} multiline placeholder={L('Matière, dimensions, usage, conditionnement…', 'Material, size, use, packaging…')} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label={L('Stock', 'Stock')} value={f.stock} onChangeText={set('stock')} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label={L('Commande min.', 'Min. order')} value={f.moq} onChangeText={set('moq')} keyboardType="number-pad" /></View>
          </View>
          <Text style={{ fontWeight: '600', color: C.text, fontSize: fs(14) }}>{L('Unité', 'Unit')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {UNIT_CODES.map((u) => { const on = f.unit === u; return <PressScale key={u} onPress={() => set('unit')(u)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}><Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600' }}>{unitLabel(u, lang)}</Text></PressScale>; })}
          </View>
          <View style={{ backgroundColor: C.paper, borderRadius: R.md, padding: 12, gap: 4 }}>
            <Text style={{ fontWeight: '600', color: C.text, fontSize: fs(14) }}>{L('SKU Elengi Mall', 'Elengi Mall SKU')}</Text>
            {p.sku ? <SkuTag sku={p.sku} /> : null}
            <Text style={textMuted}>{p.sku ? L('Donné automatiquement et définitif : il suit le produit sur chaque commande.', 'Given automatically and permanent: it follows the product on every order.') : L('Il est donné automatiquement (EMS-…) quand vous créez le produit.', 'It is given automatically (EMS-…) when you create the product.')}</Text>
          </View>
          <Field label={L('Votre référence (facultatif)', 'Your reference (optional)')} value={f.seller_ref} onChangeText={set('seller_ref')} autoCapitalize="characters" maxLength={80} placeholder={L('Ex. : code de votre magasin', 'E.g. your shop code')} />
        </Panel>

        {f.category_id ? (
          <>
            <SpecsPanel tpl={tpl} values={specVals} setValues={setSpecVals} custom={custom} setCustom={setCustom} L={L} en={en} />
            <OptionsPanel tpl={tpl} axes={axes} setAxes={setAxes} L={L} en={en} stock={f.stock} />
          </>
        ) : (
          <Panel title={L('Caractéristiques', 'Specifications')}><Text style={textMuted}>{L('Choisissez d’abord la catégorie : les caractéristiques, couleurs et tailles à remplir s’affichent ensuite.', 'Choose the category first: the specifications, colours and sizes to fill in will then appear.')}</Text></Panel>
        )}

        <Panel title={L('Prix par quantité', 'Price by quantity')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {CURRENCIES.map((c) => { const on = f.currency === c; return <PressScale key={c} onPress={() => set('currency')(c)} style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}><Text style={{ color: on ? C.brand : C.text, fontWeight: '800' }}>{c}</Text></PressScale>; })}
          </View>
          {isNew ? <Text style={textMuted}>{L('Enregistrez le produit pour ajouter ses prix.', 'Save the product to add prices.')}</Text> : (
            <>
              <Text style={textMuted}>{L('Écrivez le prix que vous voulez recevoir. Elengi Mall y ajoute sa commission pour le client.', 'Enter the price you want to receive. Elengi Mall adds its commission for the buyer.')}</Text>
              {tiers.length === 0 ? <Text style={textMuted}>{L('Aucun prix : ajoutez au moins un palier (ex. : à partir de 1 pièce).', 'No price yet: add at least one tier (e.g. from 1 piece).')}</Text>
                : tiers.map((t) => (
                  <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.paper, borderRadius: R.md, padding: 10 }}>
                    <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }}>{L(`À partir de ${t.min_qty} ${unitLabel(f.unit, lang, t.min_qty)}`, `From ${t.min_qty} ${unitLabel(f.unit, lang, t.min_qty)}`)}</Text>
                    <View style={{ alignItems: 'flex-end', marginRight: 10 }}>
                      <Text style={{ fontWeight: '900', color: C.brand }}>{money(t.seller_unit_price ?? t.unit_price, f.currency)}</Text>
                      {t.seller_unit_price != null && Number(t.seller_unit_price) !== Number(t.unit_price) ? <Text style={{ fontSize: fs(11.5), color: C.muted }}>{L('client : ', 'buyer: ')}{money(t.unit_price, f.currency)}</Text> : null}
                    </View>
                    <PressScale onPress={() => delTier(t)} label={L('Supprimer', 'Delete')}><Ionicons name="close-circle" size={22} color={C.faint} /></PressScale>
                  </View>
                ))}
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}><Field label={L('À partir de (qté)', 'From (qty)')} value={tier.min_qty} onChangeText={(v) => setTier({ ...tier, min_qty: v })} keyboardType="number-pad" /></View>
                <View style={{ flex: 1 }}><Field label={L(`Prix unitaire (${f.currency})`, `Unit price (${f.currency})`)} value={tier.unit_price} onChangeText={(v) => setTier({ ...tier, unit_price: v })} keyboardType="decimal-pad" /></View>
                <Button title="+" busy={busy === 'tier'} onPress={addTier} style={{ paddingHorizontal: 16 }} />
              </View>
            </>
          )}
        </Panel>

        <Panel title={L('Livraison et retours', 'Shipping and returns')}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label={L('Délai min. (jours)', 'Min. days')} value={f.lead_min_days} onChangeText={set('lead_min_days')} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label={L('Délai max. (jours)', 'Max. days')} value={f.lead_max_days} onChangeText={set('lead_max_days')} keyboardType="number-pad" /></View>
          </View>
          <Field label={L('Poids (kg)', 'Weight (kg)')} value={f.weight_kg} onChangeText={set('weight_kg')} keyboardType="decimal-pad" />
          <Field label={L('Conditions de livraison', 'Shipping terms')} value={f.shipping_terms} onChangeText={set('shipping_terms')} multiline />
          <Field label={L('Politique de retour', 'Return policy')} value={f.return_policy} onChangeText={set('return_policy')} multiline />
        </Panel>

        <View style={{ marginHorizontal: 14, marginTop: 16, gap: 10 }}>
          <Button title={isNew ? L('Créer le produit', 'Create product') : L('Enregistrer', 'Save')} icon="checkmark" busy={busy === 'save'} onPress={() => save()} />
          {!isNew && ['draft', 'rejected'].includes(p.status) && <Button kind="ghost" title={L('Envoyer en vérification', 'Send for review')} icon="paper-plane-outline" busy={busy === 'status'} onPress={() => setStatus('pending_review')} />}
          {!isNew && p.status === 'archived' && <Button kind="ghost" title={L('Remettre en brouillon', 'Back to draft')} icon="refresh" busy={busy === 'status'} onPress={() => setStatus('draft')} />}
          {!isNew && ['published', 'pending_review', 'draft', 'rejected'].includes(p.status) && <Button kind="ghost" title={L('Archiver', 'Archive')} icon="archive-outline" onPress={() => Alert.alert(L('Archiver ce produit ?', 'Archive this product?'), L('Il ne sera plus visible par les acheteurs. Vous pourrez le remettre en brouillon.', 'Buyers will no longer see it. You can put it back to draft.'), [{ text: L('Non', 'No'), style: 'cancel' }, { text: L('Archiver', 'Archive'), style: 'destructive', onPress: () => setStatus('archived') }])} />}
          {!isNew && <Button kind="danger" title={L('Supprimer', 'Delete')} icon="trash-outline" onPress={() => askDelete([{ id: String(id), title: p.title, status: p.status }], L, () => (router.canGoBack() ? router.back() : router.replace('/seller/products')))} />}
        </View>
      </ScrollView>

      <CategorySheet visible={catOpen} onClose={() => setCatOpen(false)} cats={cats} value={f.category_id} onPick={(c) => set('category_id')(c)} L={L} />
    </KeyboardAvoidingView>
  );
}
