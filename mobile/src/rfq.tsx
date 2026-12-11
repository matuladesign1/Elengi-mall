// Demande de devis envoyée à plusieurs fournisseurs vérifiés d'une catégorie (jusqu'à 10) : chacun reçoit la demande
// dans une discussion et peut répondre par un devis.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { supabase } from './lib/supabase';
import { UNITS, pick, unitLabel, useApp } from './lib/app';
import { PrimaryButton, sx, toast } from './components';
import { Sheet } from './shop';
import { C, R, fs } from './theme';
import { Text, TextInput } from './text';

export type RfqPrefill = { title?: string; category?: { id: string; name: any; parent_id?: string | null } | null; quantity?: number };

function Pill({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}>
      <Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600', fontSize: fs(13.5) }}>{label}</Text>
    </Pressable>
  );
}

export function RfqSheet({ visible, onClose, prefill }: { visible: boolean; onClose: () => void; prefill?: RfqPrefill }) {
  const { t, lang, profile, requireAuth } = useApp();
  const [roots, setRoots] = useState<any[]>([]);
  const [subs, setSubs] = useState<any[]>([]);
  const [root, setRoot] = useState<string | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('piece');
  const [city, setCity] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle(prefill?.title ?? ''); setQty(prefill?.quantity ? String(prefill.quantity) : ''); setNote('');
    setCity(profile?.city ?? '');
    const c = prefill?.category;
    setRoot(c ? (c.parent_id ?? c.id) : null); setCat(c ? c.id : null);
    supabase.from('categories').select('id, name').is('parent_id', null).eq('is_active', true).order('sort').then(({ data }) => setRoots(data ?? []));
  }, [visible]);
  useEffect(() => {
    if (!root) { setSubs([]); return; }
    supabase.from('categories').select('id, name').eq('parent_id', root).eq('is_active', true).order('sort').then(({ data }) => setSubs(data ?? []));
  }, [root]);

  async function send() {
    if (!requireAuth()) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('create_multi_rfq', {
      p_category: cat ?? root, p_title: title.trim(), p_quantity: Number(qty), p_unit: unit, p_destination: city.trim(), p_note: note.trim() || null, p_max: 8,
    });
    setBusy(false);
    if (error) { toast(error.message, 'error'); return; }
    if (!data) { toast(t('rfq_no_supplier'), 'info'); return; }
    onClose();
    toast(t('rfq_sent_n', data));
    router.push('/messages');
  }

  const ok = title.trim().length >= 3 && Number(qty) > 0 && city.trim().length > 1;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('rfq_multi_title')}
      footer={<PrimaryButton title={t('send_request')} icon="paper-plane-outline" busy={busy} disabled={!ok} onPress={send} />}>
      <Text style={sx.small}>{t('rfq_multi_sub')}</Text>
      <Text style={sx.label}>{t('what_need')}</Text>
      <TextInput value={title} onChangeText={setTitle} placeholder={t('what_need_ph')} placeholderTextColor={C.muted} maxLength={160} style={sx.input} />
      <Text style={sx.label}>{t('category')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Pill on={!root} label={t('all_categories')} onPress={() => { setRoot(null); setCat(null); }} />
        {roots.map((c) => <Pill key={c.id} on={root === c.id} label={pick(c.name, lang)} onPress={() => { setRoot(c.id); setCat(null); }} />)}
      </ScrollView>
      {subs.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {subs.map((c) => <Pill key={c.id} on={cat === c.id} label={pick(c.name, lang)} onPress={() => setCat(cat === c.id ? null : c.id)} />)}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={sx.label}>{t('quantity')}</Text>
          <TextInput value={qty} onChangeText={(v) => setQty(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="100" placeholderTextColor={C.muted} style={sx.input} />
        </View>
        <View style={{ flex: 1.3, gap: 6 }}>
          <Text style={sx.label}>{t('unit')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center', minHeight: 46 }}>
            {Object.keys(UNITS).map((u) => <Pill key={u} on={unit === u} label={unitLabel(u, lang, 2)} onPress={() => setUnit(u)} />)}
          </ScrollView>
        </View>
      </View>
      <Text style={sx.label}>{t('destination')}</Text>
      <TextInput value={city} onChangeText={setCity} placeholder="Kinshasa, Lubumbashi, Goma…" placeholderTextColor={C.muted} style={sx.input} />
      <Text style={sx.label}>{t('note')}</Text>
      <TextInput value={note} onChangeText={setNote} multiline maxLength={1800} placeholder={t('rfq_note_ph')} placeholderTextColor={C.muted}
        style={[sx.input, { minHeight: 84, textAlignVertical: 'top' }]} />
      <Text style={sx.small}>{t('safety')}</Text>
    </Sheet>
  );
}
