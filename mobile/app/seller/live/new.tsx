// Espace vendeur · préparer (ou modifier) un live : titre, description, couverture, catégorie, visibilité, maintenant ou
// programmé, produits présentés, source vidéo (ce téléphone ou un logiciel / appareil photo professionnel), modération
// (mode lent, abonnés seulement, mots refusés). Enregistré par live_save : la base vérifie les droits et les dates.
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl, uid, uploadFile } from '@/lib/media';
import { dateLabel, pick, useApp } from '@/lib/app';
import { Checkbox, Chips, toast } from '@/components';
import { Button } from '@/ui';
import { Panel, textMuted, useL, useMyStore } from '@/seller/kit';
import { C, R, fs } from '@/theme';
import { Text, TextInput } from '@/text';

const input = { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: fs(15), color: C.ink, backgroundColor: C.white } as const;

// « 2027-01-05 19:30 » (heure de l'appareil) → date ; null si illisible
function parseWhen(s: string) {
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}
const pad = (n: number) => String(n).padStart(2, '0');
const fmtWhen = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function PrepareLive() {
  const L = useL();
  const { lang, range } = useApp();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { store } = useMyStore();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [visibility, setVisibility] = useState('public');
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const [source, setSource] = useState<'app' | 'encoder'>('app');
  const [picked, setPicked] = useState<string[]>([]);
  const [slow, setSlow] = useState(0);
  const [followersOnly, setFollowersOnly] = useState(false);
  const [words, setWords] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!store) return;
    supabase.from('products').select('id, title, price_min, price_max, currency, status, product_media(path, sort, kind)').eq('store_id', store.id).eq('status', 'published').is('deleted_at', null).order('created_at', { ascending: false }).limit(300)
      .then(({ data }) => setProducts(data ?? []));
    supabase.from('categories').select('id, name, parent_id').eq('is_active', true).is('parent_id', null).order('sort').then(({ data }) => setCats(data ?? []));
    if (id) {
      supabase.rpc('live_host_view', { p_stream: id }).then(({ data }) => {
        if (!data) return;
        setTitle(data.title ?? ''); setDesc(data.description ?? ''); setCover(data.cover_path ?? null); setCategory(data.category_id ?? null);
        setVisibility(data.visibility ?? 'public'); setSource(data.source === 'encoder' ? 'encoder' : 'app');
        if (data.scheduled_at) { setWhen('later'); setAt(fmtWhen(new Date(data.scheduled_at))); }
        setPicked((data.products ?? []).map((p: any) => p.id));
        setSlow(Number(data.moderation?.slow_s) || 0); setFollowersOnly(!!data.moderation?.followers_only); setWords((data.moderation?.banned_words ?? []).join(', '));
      });
    }
  }, [store?.id, id]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? products.filter((p) => p.title.toLowerCase().includes(s)) : products;
    return [...list.filter((p) => picked.includes(p.id)), ...list.filter((p) => !picked.includes(p.id))].slice(0, 60);
  }, [products, picked, q]);
  const presets = useMemo(() => {
    const now = new Date();
    const inHour = new Date(now.getTime() + 3600_000); inHour.setMinutes(0, 0, 0); inHour.setHours(inHour.getHours() + 1);
    const tonight = new Date(now); tonight.setHours(19, 0, 0, 0); if (tonight <= now) tonight.setDate(tonight.getDate() + 1);
    const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(10, 0, 0, 0);
    return [inHour, tonight, tomorrow];
  }, []);

  async function pickCover() {
    if (!store) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [3, 4] });
    if (res.canceled) return;
    setBusy('cover');
    try {
      const a = res.assets[0];
      const path = `${store.id}/covers/${uid()}.jpg`;
      await uploadFile('live-media', path, a.uri, a.mimeType ?? 'image/jpeg');
      setCover(path);
    } catch (e: any) { toast(e?.message ?? L('Envoi impossible.', 'Upload failed.'), 'error'); }
    setBusy(null);
  }

  async function save(goLive: boolean) {
    if (!store) return;
    if (title.trim().length < 3) { toast(L('Donnez un titre à votre live.', 'Give your live a title.'), 'error'); return; }
    let scheduled: string | null = null;
    if (when === 'later') {
      const d = parseWhen(at);
      if (!d) { toast(L('Date au format AAAA-MM-JJ HH:MM.', 'Date as YYYY-MM-DD HH:MM.'), 'error'); return; }
      scheduled = d.toISOString();
    }
    setBusy('save');
    const { data, error } = await supabase.rpc('live_save', {
      p_store: store.id, p_title: title.trim(), p_description: desc.trim() || null, p_cover: cover, p_category: category, p_visibility: visibility,
      p_scheduled_at: scheduled, p_products: picked, p_source: source, p_sponsored: false, p_id: id ?? null,
      p_moderation: { slow_s: slow, followers_only: followersOnly, banned_words: words.split(',').map((w) => w.trim()).filter(Boolean) },
    });
    setBusy(null);
    if (error || !data?.id) { toast(error?.message ?? L('Enregistrement impossible.', 'Could not save.'), 'error'); return; }
    toast(scheduled ? L('Live programmé : vos abonnés sont prévenus.', 'Live scheduled: your followers are notified.') : L('Live enregistré.', 'Live saved.'));
    router.replace({ pathname: '/seller/live/[id]', params: { id: data.id, ...(goLive ? { start: '1' } : {}) } });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? L('Modifier le live', 'Edit the live') : L('Préparer un live', 'Prepare a live') }} />
      <Panel title={L('Présentation', 'Details')}>
        <TextInput value={title} onChangeText={setTitle} placeholder={L('Titre (ex. Arrivage de pagnes wax)', 'Title (e.g. New wax fabrics)')} placeholderTextColor={C.muted} maxLength={120} style={input} />
        <TextInput value={desc} onChangeText={setDesc} placeholder={L('Description (facultatif)', 'Description (optional)')} placeholderTextColor={C.muted} multiline maxLength={1000} style={[input, { minHeight: 80, textAlignVertical: 'top', paddingTop: 10 }]} />
        <Pressable onPress={pickCover} disabled={busy === 'cover'} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessibilityRole="button">
          {cover ? <Image source={publicUrl('live-media', cover)} style={{ width: 72, height: 96, borderRadius: 10 }} contentFit="cover" />
            : <View style={{ width: 72, height: 96, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={26} color={C.muted} /></View>}
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{busy === 'cover' ? L('Envoi…', 'Uploading…') : cover ? L('Changer la couverture', 'Change the cover') : L('Ajouter une couverture', 'Add a cover')}</Text>
            <Text style={textMuted}>{L('Sans couverture, la photo du premier produit est utilisée.', 'Without a cover, the first product photo is used.')}</Text>
          </View>
        </Pressable>
        <Text style={{ fontWeight: '700', color: C.ink }}>{L('Catégorie', 'Category')}</Text>
        <Chips items={[{ key: '', label: L('Aucune', 'None') }, ...cats.map((c) => ({ key: c.id, label: pick(c.name, lang) }))]} value={category ?? ''} onChange={(k) => setCategory(k || null)} style={{ marginHorizontal: -14 }} />
        <Text style={{ fontWeight: '700', color: C.ink }}>{L('Qui peut regarder ?', 'Who can watch?')}</Text>
        <Chips items={[{ key: 'public', label: L('Tout le monde', 'Everyone') }, { key: 'followers', label: L('Mes abonnés', 'My followers') }]} value={visibility} onChange={setVisibility} style={{ marginHorizontal: -14 }} />
      </Panel>

      <Panel title={L('Quand ?', 'When?')}>
        <Chips items={[{ key: 'now', label: L('Maintenant', 'Now') }, { key: 'later', label: L('Programmer', 'Schedule') }]} value={when} onChange={(k) => setWhen(k as any)} style={{ marginHorizontal: -14 }} />
        {when === 'later' ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {presets.map((d) => (
                <Pressable key={d.toISOString()} onPress={() => setAt(fmtWhen(d))} style={{ borderWidth: 1.5, borderColor: at === fmtWhen(d) ? C.brand : C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}>
                  <Text style={{ color: C.ink, fontWeight: '700', fontSize: fs(13) }}>{dateLabel(d.toISOString(), lang, true)}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput value={at} onChangeText={setAt} placeholder="AAAA-MM-JJ HH:MM" placeholderTextColor={C.muted} style={input} />
            <Text style={textMuted}>{L('Vos abonnés reçoivent une notification dès l’enregistrement, puis au début du live.', 'Your followers are notified when you save, then when the live starts.')}</Text>
          </>
        ) : null}
      </Panel>

      <Panel title={L('Caméra', 'Camera')}>
        <Pressable onPress={() => setSource('app')} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name={source === 'app' ? 'radio-button-on' : 'radio-button-off'} size={22} color={source === 'app' ? C.brand : C.muted} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{L('Ce téléphone ou cette tablette', 'This phone or tablet')}</Text><Text style={textMuted}>{L('Caméra avant ou arrière, micro de l’appareil.', 'Front or back camera, device microphone.')}</Text></View>
        </Pressable>
        <Pressable onPress={() => setSource('encoder')} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name={source === 'encoder' ? 'radio-button-on' : 'radio-button-off'} size={22} color={source === 'encoder' ? C.brand : C.muted} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{L('Ordinateur, logiciel ou appareil photo professionnel', 'Computer, software or professional camera')}</Text><Text style={textMuted}>{L('OBS, vMix, encodeur ou appareil photo relié à un ordinateur : le studio vous donne l’adresse RTMP ou WHIP et la clé.', 'OBS, vMix, an encoder or a camera connected to a computer: the studio gives you the RTMP or WHIP address and key.')}</Text></View>
        </Pressable>
        <Text style={textMuted}>{L('Vous pouvez aussi passer en direct depuis le navigateur d’un ordinateur : Espace vendeur › Elengi Live Studio sur le site Elengi Mall.', 'You can also go live from a computer browser: Seller space › Elengi Live Studio on the Elengi Mall website.')}</Text>
      </Panel>

      <Panel title={L(`Produits présentés (${picked.length})`, `Products shown (${picked.length})`)}>
        <TextInput value={q} onChangeText={setQ} placeholder={L('Rechercher dans mes produits', 'Search my products')} placeholderTextColor={C.muted} style={input} />
        {!products.length ? <Text style={textMuted}>{L('Aucun produit en ligne : publiez d’abord un produit.', 'No published product yet: publish a product first.')}</Text> : null}
        {shown.map((p) => {
          const on = picked.includes(p.id);
          const img = [...(p.product_media ?? [])].filter((m: any) => m.kind !== 'video').sort((a: any, b: any) => a.sort - b.sort)[0]?.path;
          return (
            <Pressable key={p.id} onPress={() => setPicked((x) => (on ? x.filter((y) => y !== p.id) : x.length >= 50 ? x : [...x, p.id]))} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Checkbox value={on} onChange={() => setPicked((x) => (on ? x.filter((y) => y !== p.id) : x.length >= 50 ? x : [...x, p.id]))} />
              <Image source={publicUrl('product-media', img)} style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: C.paper }} contentFit="cover" />
              <View style={{ flex: 1 }}><Text style={{ color: C.ink, fontWeight: '600' }} numberOfLines={1}>{p.title}</Text><Text style={textMuted}>{range(p.price_min, p.price_max, p.currency)}</Text></View>
            </Pressable>
          );
        })}
      </Panel>

      <Panel title={L('Modération', 'Moderation')}>
        <Text style={{ fontWeight: '700', color: C.ink }}>{L('Mode lent', 'Slow mode')}</Text>
        <Chips items={[0, 5, 10, 30, 60].map((n) => ({ key: String(n), label: n ? `${n} s` : L('Désactivé', 'Off') }))} value={String(slow)} onChange={(k) => setSlow(Number(k))} style={{ marginHorizontal: -14 }} />
        <Pressable onPress={() => setFollowersOnly(!followersOnly)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Checkbox value={followersOnly} onChange={setFollowersOnly} />
          <Text style={{ flex: 1, color: C.ink }}>{L('Commentaires réservés à mes abonnés', 'Comments only from my followers')}</Text>
        </Pressable>
        <TextInput value={words} onChangeText={setWords} placeholder={L('Mots refusés, séparés par des virgules', 'Blocked words, separated by commas')} placeholderTextColor={C.muted} style={input} />
        <Text style={textMuted}>{L('Les numéros de téléphone, e-mails et liens sont masqués automatiquement dans les commentaires.', 'Phone numbers, e-mails and links are hidden automatically in comments.')}</Text>
      </Panel>

      <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 14, marginTop: 16 }}>
        <Button kind="ghost" title={L('Enregistrer', 'Save')} busy={busy === 'save'} onPress={() => save(false)} style={{ flex: 1 }} />
        {when === 'now' ? <Button title={L('Aller au studio', 'Go to the studio')} icon="radio-outline" busy={busy === 'save'} onPress={() => save(true)} style={{ flex: 1.3 }} /> : null}
      </View>
      <View style={{ height: 8, borderRadius: R.sm }} />
    </ScrollView>
  );
}
