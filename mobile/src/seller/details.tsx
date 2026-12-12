// Fiche produit du vendeur : caractéristiques de la catégorie, couleurs / tailles / autres options,
// et indicateur « fiche complète ». Utilisé par l'éditeur de produit de l'espace vendeur.
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressScale } from '@/components';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';
import { Panel, textMuted } from '@/seller/kit';
import { colorHex, combos, comboName, type Attr, type Template } from '@/seller/specs';

type LFn = (fr: string, en: string) => string;
const web = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;

function SmallInput(props: any) {
  return <TextInput placeholderTextColor={C.faint} {...props} style={[{ borderWidth: 1, borderColor: '#D5CCD0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: fs(15), color: C.ink, backgroundColor: C.white }, web, props.style]} />;
}
function Chip({ label, on, onPress, swatch }: { label: string; on: boolean; onPress: () => void; swatch?: string | null }) {
  return (
    <PressScale onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1.2, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}>
      {swatch ? (swatch === 'multi'
        ? <View style={{ width: 14, height: 14, borderRadius: 7, overflow: 'hidden', flexDirection: 'row' }}>{['#D01C1F', '#F5D000', '#2E8B3D', '#1E5BD8'].map((c) => <View key={c} style={{ flex: 1, backgroundColor: c }} />)}</View>
        : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: swatch, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' }} />) : null}
      <Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600', fontSize: fs(13.5) }}>{label}</Text>
      {on ? <Ionicons name="checkmark" size={14} color={C.brand} /> : null}
    </PressScale>
  );
}
const Req = () => <Text style={{ color: C.brand }}> *</Text>;

// Caractéristiques : champs propres à la catégorie, puis lignes libres
export function SpecsPanel({ tpl, values, setValues, custom, setCustom, L, en }: {
  tpl: Template; values: Record<string, string>; setValues: (v: Record<string, string>) => void; custom: Attr[]; setCustom: (a: Attr[]) => void; L: LFn; en: boolean;
}) {
  const [row, setRow] = useState<Attr>({ k: '', v: '' });
  const [other, setOther] = useState<Record<string, boolean>>({});
  const put = (k: string, v: string) => setValues({ ...values, [k]: v });
  return (
    <Panel title={L('Caractéristiques', 'Specifications')}>
      <Text style={textMuted}>{L('Plus la fiche est précise, plus l’acheteur commande en confiance. Les champs marqués * sont obligatoires.', 'The more precise the sheet, the more confidently buyers order. Fields marked * are required.')}</Text>
      {tpl.specs.map((s) => {
        const v = values[s.k] ?? '';
        const isOther = other[s.k] || (!!v && !!s.options && !s.options.includes(v));
        return (
          <View key={s.k} style={{ gap: 6 }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14) }}>{en ? s.en : s.k}{s.required ? <Req /> : null}</Text>
            {s.options ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                {s.options.map((o) => <Chip key={o} label={o} on={v === o} onPress={() => { setOther({ ...other, [s.k]: false }); put(s.k, v === o ? '' : o); }} />)}
                <Chip label={L('Autre…', 'Other…')} on={isOther} onPress={() => { setOther({ ...other, [s.k]: !isOther }); if (isOther) put(s.k, ''); }} />
              </View>
            ) : null}
            {!s.options || isOther ? <SmallInput value={s.options && !isOther ? '' : v} onChangeText={(t: string) => put(s.k, t)} placeholder={s.hint ?? (en ? s.en : s.k)} maxLength={120} /> : null}
          </View>
        );
      })}
      <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14) }}>{L('Autres caractéristiques', 'Other specifications')}</Text>
        {custom.map((a, i) => (
          <View key={`${a.k}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.paper, borderRadius: R.sm, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: C.muted, fontSize: fs(13.5), width: '38%' }} numberOfLines={2}>{a.k}</Text>
            <Text style={{ flex: 1, color: C.ink, fontWeight: '700', fontSize: fs(13.5) }} numberOfLines={2}>{a.v}</Text>
            <PressScale onPress={() => setCustom(custom.filter((_, j) => j !== i))} label={L('Supprimer', 'Delete')}><Ionicons name="close-circle" size={20} color={C.faint} /></PressScale>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <SmallInput style={{ flex: 1 }} value={row.k} onChangeText={(t: string) => setRow({ ...row, k: t })} placeholder={L('Nom (ex. : Doublure)', 'Name (e.g. Lining)')} maxLength={60} />
          <SmallInput style={{ flex: 1 }} value={row.v} onChangeText={(t: string) => setRow({ ...row, v: t })} placeholder={L('Valeur', 'Value')} maxLength={120} />
          <PressScale onPress={() => { if (row.k.trim() && row.v.trim()) { setCustom([...custom, { k: row.k.trim(), v: row.v.trim() }]); setRow({ k: '', v: '' }); } }}
            style={{ width: 44, borderRadius: 10, backgroundColor: row.k.trim() && row.v.trim() ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }} label={L('Ajouter', 'Add')}>
            <Ionicons name="add" size={22} color={C.white} />
          </PressScale>
        </View>
      </View>
    </Panel>
  );
}

// Options que l'acheteur choisit : couleurs, tailles, pointures, capacités…
export function OptionsPanel({ tpl, axes, setAxes, L, en, stock }: {
  tpl: Template; axes: Record<string, string[]>; setAxes: (a: Record<string, string[]>) => void; L: LFn; en: boolean; stock: string;
}) {
  const [extra, setExtra] = useState<Record<string, string>>({});
  const toggle = (k: string, v: string) => { const cur = axes[k] ?? []; setAxes({ ...axes, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }); };
  const list = combos(tpl.axes.map((a) => ({ key: a.key, values: axes[a.key] ?? [] })));
  return (
    <Panel title={tpl.axes.some((a) => a.colors) ? L('Couleurs, tailles et options', 'Colours, sizes and options') : L('Options proposées', 'Options offered')}>
      <Text style={textMuted}>{L('Cochez tout ce qui est disponible : l’acheteur choisira avant d’acheter.', 'Tick everything available: the buyer picks before buying.')}</Text>
      {tpl.axes.map((a) => {
        const chosen = axes[a.key] ?? [];
        const all = [...a.presets, ...chosen.filter((c) => !a.presets.includes(c))];
        return (
          <View key={a.key} style={{ gap: 8 }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14) }}>{en ? a.en : a.key}{a.required ? <Req /> : null}
              {chosen.length ? <Text style={{ color: C.muted, fontWeight: '500' }}>  ·  {chosen.length} {L('choisi(s)', 'selected')}</Text> : null}</Text>
            {all.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                {all.map((v) => <Chip key={v} label={v} on={chosen.includes(v)} onPress={() => toggle(a.key, v)} swatch={a.colors ? colorHex(v) ?? (chosen.includes(v) ? C.faint : null) : null} />)}
              </View>
            ) : null}
            {a.custom ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SmallInput style={{ flex: 1 }} value={extra[a.key] ?? ''} onChangeText={(t: string) => setExtra({ ...extra, [a.key]: t })}
                  placeholder={a.colors ? L('Autre couleur (ex. : Fuchsia)', 'Other colour (e.g. Fuchsia)') : L(`Ajouter (ex. : ${a.presets[0] ?? 'Grand modèle'})`, `Add (e.g. ${a.presets[0] ?? 'Large'})`)} maxLength={40}
                  onSubmitEditing={() => { const t = (extra[a.key] ?? '').trim(); if (t && !chosen.includes(t)) { setAxes({ ...axes, [a.key]: [...chosen, t] }); } setExtra({ ...extra, [a.key]: '' }); }} />
                <PressScale onPress={() => { const t = (extra[a.key] ?? '').trim(); if (t && !chosen.includes(t)) setAxes({ ...axes, [a.key]: [...chosen, t] }); setExtra({ ...extra, [a.key]: '' }); }}
                  style={{ width: 44, borderRadius: 10, backgroundColor: (extra[a.key] ?? '').trim() ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }} label={L('Ajouter', 'Add')}>
                  <Ionicons name="add" size={22} color={C.white} />
                </PressScale>
              </View>
            ) : null}
          </View>
        );
      })}
      {list.length ? (
        <View style={{ backgroundColor: C.paper, borderRadius: R.sm, padding: 10, gap: 4 }}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(13.5) }}>{L(`${list.length} déclinaison(s) proposée(s)`, `${list.length} variant(s) offered`)}</Text>
          <Text style={{ color: C.muted, fontSize: fs(12.5) }} numberOfLines={3}>{list.slice(0, 12).map(comboName).join(', ')}{list.length > 12 ? '…' : ''}</Text>
          <Text style={{ color: C.faint, fontSize: fs(12) }}>{L(`Stock de chaque déclinaison : ${stock || 0} (le stock du produit).`, `Stock per variant: ${stock || 0} (product stock).`)}</Text>
        </View>
      ) : null}
    </Panel>
  );
}

export type Check = { ok: boolean; label: string };
// Pourcentage de fiche remplie et éléments manquants
export function Completeness({ checks, L }: { checks: Check[]; L: LFn }) {
  const done = checks.filter((c) => c.ok).length;
  const pct = checks.length ? Math.round((done / checks.length) * 100) : 0;
  const missing = checks.filter((c) => !c.ok);
  const color = pct === 100 ? C.good : pct >= 60 ? C.star : C.brand;
  return (
    <View style={{ marginHorizontal: 14, marginTop: 12, backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 10, borderWidth: 1, borderColor: '#F0E9EC' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }}>{pct === 100 ? L('Fiche complète', 'Product sheet complete') : L('Fiche à compléter', 'Product sheet to complete')}</Text>
        <Text style={{ fontWeight: '900', color, fontSize: fs(16) }}>{pct} %</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.paper, overflow: 'hidden' }}><View style={{ width: `${pct}%`, height: 8, borderRadius: 4, backgroundColor: color }} /></View>
      {missing.length ? (
        <View style={{ gap: 4 }}>
          {missing.slice(0, 6).map((m) => (
            <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="ellipse-outline" size={12} color={C.brand} /><Text style={{ color: C.text, fontSize: fs(13) }}>{m.label}</Text>
            </View>
          ))}
          {missing.length > 6 ? <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{L(`et ${missing.length - 6} autre(s)`, `and ${missing.length - 6} more`)}</Text> : null}
        </View>
      ) : <Text style={{ color: C.good, fontSize: fs(13) }}>{L('Tout est rempli : vous pouvez envoyer le produit en vérification.', 'All filled: you can send the product for review.')}</Text>}
    </View>
  );
}
