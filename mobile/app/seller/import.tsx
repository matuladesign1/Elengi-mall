// Espace vendeur · Importer des produits depuis un fichier .CSV : choix du fichier, contrôle, envoi avec ses photos, résultat.
// Le SKU (EMS-…) et le numéro d'import (IMP-…) sont donnés par la base. Les produits arrivent en brouillon.
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase, WEB_URL } from '@/lib/supabase';
import { dateLabel, pick, useApp } from '@/lib/app';
import { pickFile, shareText } from '@/lib/files';
import { Chips, PressScale, toast } from '@/components';
import { Sheet } from '@/shop';
import { Button } from '@/ui';
import { C, R, fs, lh } from '@/theme';
import { Text } from '@/text';
import { Panel, textMuted, useL, useMoney, useMyStore } from '@/seller/kit';
import { CURRENCIES, CategorySheet, SkuTag, exportProducts, sendForReview } from '@/seller/products';
import { COLUMNS, MAX_ROWS, buildRows, decodeBytes, errorsCsv, guessMapping, parseCsv, runImport, templateCsv } from '@/product-import';

type FileData = { name: string; sep: string; header: string[]; rows: { line: number; cells: string[] }[]; cut: number };
type Row = { line: number; title: string; update: boolean; data: any; images: string[]; errors: string[]; warnings: string[] };

const Stat = ({ n, label, color }: { n: number; label: string; color: string }) => (
  <View style={{ flex: 1, backgroundColor: C.paper, borderRadius: R.md, paddingVertical: 10, alignItems: 'center', gap: 2 }}>
    <Text style={{ fontSize: fs(22), fontWeight: '900', color }}>{n}</Text>
    <Text style={{ fontSize: fs(12), color: C.muted, textAlign: 'center' }}>{label}</Text>
  </View>
);
const LinkRow = ({ icon, title, text, onPress, last }: { icon: any; title: string; text?: string; onPress: () => void; last?: boolean }) => (
  <PressScale onPress={onPress} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line }}>
    <Ionicons name={icon} size={22} color={C.brand} />
    <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(15) }}>{title}</Text>{text ? <Text style={textMuted}>{text}</Text> : null}</View>
    <Ionicons name="chevron-forward" size={17} color={C.faint} />
  </PressScale>
);

export default function ImportProducts() {
  const L = useL();
  const money = useMoney();
  const { lang } = useApp();
  const nav = useNavigation();
  const { store } = useMyStore();
  const csvLang = lang === 'en' ? 'en' : 'fr';
  const [cats, setCats] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [file, setFile] = useState<FileData | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [category, setCategory] = useState<string | null>(null);
  const [currency, setCurrency] = useState<string>('USD');
  const [columns, setColumns] = useState(false);
  const [column, setColumn] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [show, setShow] = useState<'all' | 'errors' | 'warnings'>('all');
  const [work, setWork] = useState<{ step: string; done: number; total: number } | null>(null);
  const [result, setResult] = useState<any>(null);
  const [sent, setSent] = useState<{ submitted: number; skipped: any[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);

  useFocusEffect(useCallback(() => {
    supabase.from('categories').select('id, parent_id, name, slug').eq('is_active', true).order('sort').then(({ data }) => setCats(data ?? []));
    if (store) supabase.from('product_imports').select('id, number, created_at, created_count, updated_count, refused_count, file_name').eq('store_id', store.id).order('created_at', { ascending: false }).limit(5).then(({ data }) => setHistory(data ?? []));
  }, [store?.id, result]));

  // L'envoi en cours n'est pas coupé par un retour en arrière involontaire
  useEffect(() => nav.addListener('beforeRemove' as any, (e: any) => {
    if (!work) return;
    e.preventDefault();
    Alert.alert(L('Arrêter l’import ?', 'Stop the import?'), L('Les produits déjà ajoutés restent dans votre boutique.', 'Products already added stay in your store.'), [{ text: L('Continuer', 'Keep going'), style: 'cancel' }, { text: L('Arrêter', 'Stop'), style: 'destructive', onPress: () => { stop.current = true; } }]);
  }), [nav, work, L]);

  const rows: Row[] = useMemo(() => (file ? buildRows(file.rows, map, { sep: file.sep, categories: cats, category, currency, currencies: [...CURRENCIES], lang: csvLang }) as Row[] : []), [file, map, cats, category, currency, csvLang]);
  const bad = rows.filter((r) => r.errors.length), ok = rows.filter((r) => !r.errors.length), weak = ok.filter((r) => r.warnings.length);
  const noCategory = ok.some((r) => !r.update && !r.data.category_id);
  const list = show === 'errors' ? bad : show === 'warnings' ? weak : rows;

  async function choose() {
    let f;
    try { f = await pickFile(); } catch { toast(L('Fichier illisible.', 'Unreadable file.'), 'error'); return; }
    if (!f) return;
    if (f.bytes.length > 8_000_000) { toast(L('Fichier trop lourd (8 Mo au plus).', 'File too large (8 MB at most).'), 'error'); return; }
    try {
      const { sep, rows: all } = parseCsv(decodeBytes(f.bytes));
      if (all.length < 2) { toast(L('Ce fichier ne contient aucun produit.', 'This file contains no products.'), 'error'); return; }
      const m = guessMapping(all[0].cells) as Record<string, number>;
      setFile({ name: f.name, sep, header: all[0].cells, rows: all.slice(1, 1 + MAX_ROWS), cut: Math.max(0, all.length - 1 - MAX_ROWS) });
      setMap(m); setColumns(m.title == null); setShow('all'); setResult(null); setSent(null);
    } catch (e: any) {
      if (e?.message === 'XLSX') Alert.alert(L('Fichier Excel', 'Excel file'), L('Dans Excel, choisissez « Enregistrer sous », puis « CSV UTF-8 (délimité par des virgules) », et importez ce nouveau fichier.', 'In Excel, choose “Save as”, then “CSV UTF-8 (comma delimited)”, and import that new file.'));
      else toast(L('Fichier illisible.', 'Unreadable file.'), 'error');
    }
  }

  async function send(again?: any) {
    if (!store) return;
    stop.current = false; setSent(null);
    const { data: { session } } = await supabase.auth.getSession();
    const r = await runImport({
      rows: again ? again.rest : rows, file: file?.name ?? '', importId: again?.importId ?? null, number: again?.number ?? null,
      onProgress: setWork, stopped: () => stop.current,
      rpc: async (p: any) => { const { data, error } = await supabase.rpc('import_products', { p_store: store.id, ...p }); if (error) throw new Error(error.message); return data; },
      photo: async (id: string, url: string, sort: number) => {
        const res = await fetch(`${WEB_URL}/api/photo-import`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ product_id: id, url, sort }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error ?? L('Photo refusée', 'Photo refused'));
      },
    } as any);
    setWork(null);
    setResult(again ? { ...r, created: again.created + r.created, updated: again.updated + r.updated, products: [...again.products, ...r.products], errors: [...again.errors, ...r.errors], photos: again.photos + r.photos, photoErrors: [...again.photoErrors, ...r.photoErrors] } : r);
  }
  const reset = () => { setFile(null); setResult(null); setSent(null); setMap({}); setCategory(null); };
  const template = () => shareText(`modele-produits-elengi.csv`, templateCsv(csvLang));

  // ---------- Envoi en cours ----------
  if (work) {
    const pct = work.total ? Math.round((work.done / work.total) * 100) : 0;
    return (
      <View style={{ flex: 1, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
        <Text style={{ fontSize: fs(44), fontWeight: '900', color: C.brand, lineHeight: lh(50) }}>{pct} %</Text>
        <Text style={{ fontSize: fs(17), fontWeight: '800', color: C.ink, textAlign: 'center' }}>{work.step === 'photos' ? L('Ajout des photos', 'Adding photos') : L('Ajout des produits', 'Adding products')}</Text>
        <View style={{ alignSelf: 'stretch', height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden' }}><View style={{ width: `${pct}%`, height: 10, borderRadius: 5, backgroundColor: C.brand }} /></View>
        <Text style={textMuted}>{work.done} / {work.total}</Text>
        <Text style={[textMuted, { textAlign: 'center' }]}>{L('Gardez l’application ouverte jusqu’à la fin.', 'Keep the app open until it finishes.')}</Text>
        <Button kind="ghost" title={L('Arrêter', 'Stop')} onPress={() => { stop.current = true; }} />
      </View>
    );
  }

  // ---------- Résultat ----------
  if (result) {
    const n = result.created + result.updated;
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 6, paddingTop: 26, paddingHorizontal: 24 }}>
          <Ionicons name={n ? 'checkmark-circle' : 'alert-circle'} size={58} color={n ? C.good : C.wait} />
          <Text style={{ fontSize: fs(21), fontWeight: '900', color: C.ink, textAlign: 'center' }}>{n ? L(`${n} produit${n > 1 ? 's' : ''} enregistré${n > 1 ? 's' : ''}`, `${n} product${n > 1 ? 's' : ''} saved`) : L('Aucun produit ajouté', 'No product added')}</Text>
          {result.number ? <Text selectable style={{ color: C.muted, fontSize: fs(14), fontWeight: '700' }}>{L('Import n°', 'Import no.')} {result.number}</Text> : null}
        </View>
        <Panel title={L('Résultat', 'Result')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stat n={result.created} label={L('nouveaux', 'new')} color={C.good} />
            <Stat n={result.updated} label={L('mis à jour', 'updated')} color={C.blue} />
            <Stat n={result.errors.length} label={L('refusés', 'refused')} color={result.errors.length ? C.danger : C.ink} />
          </View>
          {result.photos ? <Text style={textMuted}>{L(`${result.photos} photo${result.photos > 1 ? 's' : ''} ajoutée${result.photos > 1 ? 's' : ''}.`, `${result.photos} photo${result.photos > 1 ? 's' : ''} added.`)}</Text> : null}
          {result.rest.length ? (
            <View style={{ backgroundColor: C.waitBg, borderRadius: R.md, padding: 12, gap: 8 }}>
              <Text style={{ color: C.wait, fontWeight: '800' }}>{L(`Il reste ${result.rest.length} ligne${result.rest.length > 1 ? 's' : ''} à envoyer`, `${result.rest.length} line${result.rest.length > 1 ? 's' : ''} left to send`)}</Text>
              {result.failure ? <Text style={{ color: C.text, fontSize: fs(13.5) }}>{result.failure}</Text> : null}
              <Button title={L('Reprendre l’import', 'Resume import')} icon="refresh" onPress={() => send(result)} />
            </View>
          ) : null}
        </Panel>

        {result.created ? (
          <Panel title={L('Mise en ligne', 'Going live')}>
            {sent ? (
              <>
                <Text style={{ color: C.ink, fontWeight: '700' }}>{L(`${sent.submitted} produit${sent.submitted > 1 ? 's' : ''} en vérification.`, `${sent.submitted} product${sent.submitted > 1 ? 's' : ''} in review.`)}</Text>
                {sent.skipped.slice(0, 30).map((x) => (
                  <PressScale key={x.id} onPress={() => router.push(`/seller/product/${x.id}`)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: C.line }}>
                    <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{x.title}</Text><Text style={textMuted}>{L('Il manque : ', 'Missing: ')}{x.missing.join(', ')}</Text></View>
                    <Ionicons name="chevron-forward" size={17} color={C.faint} />
                  </PressScale>
                ))}
                {sent.skipped.length > 30 ? <Text style={textMuted}>{L(`et ${sent.skipped.length - 30} autres dans vos brouillons`, `and ${sent.skipped.length - 30} more in your drafts`)}</Text> : null}
              </>
            ) : (
              <>
                <Text style={textMuted}>{L('Les nouveaux produits sont en brouillon. Envoyez ceux qui sont complets : l’équipe les vérifie avant la mise en ligne.', 'New products are drafts. Send the complete ones: the team checks them before they go live.')}</Text>
                <Button title={L('Envoyer en vérification', 'Send for review')} icon="paper-plane-outline" busy={busy} onPress={async () => { setBusy(true); const ids = result.products.filter((p: any) => p.action === 'created').map((p: any) => p.id); const all = { submitted: 0, skipped: [] as any[] }; for (let i = 0; i < ids.length; i += 100) { const r = await sendForReview(ids.slice(i, i + 100), L); if (r) { all.submitted += r.submitted; all.skipped.push(...r.skipped); } } setSent(all); setBusy(false); }} />
              </>
            )}
          </Panel>
        ) : null}

        {result.errors.length ? (
          <Panel title={L(`Lignes refusées (${result.errors.length})`, `Refused lines (${result.errors.length})`)}>
            {result.errors.slice(0, 40).map((e: any, i: number) => (
              <View key={i} style={{ paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{L('Ligne', 'Line')} {e.line} · {e.title || '—'}</Text><Text style={{ color: C.danger, fontSize: fs(13.5) }}>{e.error}</Text></View>
            ))}
            <Button kind="ghost" title={L('Télécharger la liste', 'Download the list')} icon="download-outline" onPress={() => shareText('lignes-a-corriger.csv', errorsCsv(result.errors, csvLang))} />
          </Panel>
        ) : null}
        {result.photoErrors.length ? (
          <Panel title={L(`Photos à ajouter à la main (${result.photoErrors.length})`, `Photos to add by hand (${result.photoErrors.length})`)}>
            {result.photoErrors.slice(0, 20).map((e: any, i: number) => <View key={i} style={{ paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}><Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{e.title}</Text><Text style={textMuted}>{e.error}</Text></View>)}
          </Panel>
        ) : null}
        {result.products.length ? (
          <Panel title={L('SKU attribués', 'SKUs given')}>
            {result.products.slice(0, 40).map((p: any, i: number) => (
              <PressScale key={p.id} onPress={() => router.push(`/seller/product/${p.id}`)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }} numberOfLines={1}>{p.title}</Text><SkuTag sku={p.sku} small />
              </PressScale>
            ))}
            {result.products.length > 40 ? <Text style={textMuted}>{L(`et ${result.products.length - 40} autres`, `and ${result.products.length - 40} more`)}</Text> : null}
          </Panel>
        ) : null}
        <View style={{ marginHorizontal: 14, marginTop: 16, gap: 10 }}>
          <Button title={L('Voir mes produits', 'See my products')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/seller/products'))} />
          <Button kind="ghost" title={L('Importer un autre fichier', 'Import another file')} onPress={reset} />
        </View>
      </ScrollView>
    );
  }

  // ---------- Choix du fichier ----------
  if (!file) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingBottom: 40 }}>
        <PressScale onPress={choose} haptic scale={0.98} label={L('Choisir un fichier', 'Choose a file')} style={{ margin: 14, marginBottom: 0, backgroundColor: C.white, borderRadius: R.xl, borderWidth: 2, borderStyle: 'dashed', borderColor: C.rose, alignItems: 'center', paddingVertical: 34, paddingHorizontal: 20, gap: 8 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="cloud-upload-outline" size={32} color={C.brand} /></View>
          <Text style={{ fontSize: fs(18), fontWeight: '900', color: C.ink }}>{L('Choisir un fichier .CSV', 'Choose a .CSV file')}</Text>
          <Text style={[textMuted, { textAlign: 'center' }]}>{L(`Jusqu’à ${MAX_ROWS} produits à la fois, depuis Excel, Google Sheets ou une autre boutique.`, `Up to ${MAX_ROWS} products at once, from Excel, Google Sheets or another store.`)}</Text>
        </PressScale>
        <Panel title={L('Pour commencer', 'To get started')}>
          <LinkRow icon="document-text-outline" title={L('Modèle à remplir', 'Template to fill')} text={L('Un exemple avec toutes les colonnes', 'An example with every column')} onPress={template} />
          <LinkRow icon="download-outline" title={L('Exporter mes produits', 'Export my products')} text={L('Changez prix ou stock dans Excel, puis importez le même fichier', 'Change prices or stock in Excel, then import the same file')} onPress={() => { if (store) exportProducts(store.id, lang, L); }} last />
        </Panel>
        <Panel title={L('Comment ça marche', 'How it works')}>
          {[
            [L('Seul le titre est obligatoire', 'Only the title is required'), L('Les autres colonnes peuvent rester vides et être complétées ensuite.', 'Other columns can stay empty and be completed later.')],
            [L('Le SKU est automatique', 'The SKU is automatic'), L('Elengi Mall donne un numéro EMS-… à chaque produit. Votre code devient « votre référence ».', 'Elengi Mall gives each product an EMS-… number. Your code becomes “your reference”.')],
            [L('Les photos par lien', 'Photos by link'), L('Mettez les liens https des photos, séparés par une barre |. Sinon, ajoutez-les après.', 'Put the https links of the photos, separated by a bar |. Otherwise add them afterwards.')],
          ].map(([a, b]) => <View key={a} style={{ gap: 2 }}><Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14.5) }}>{a}</Text><Text style={textMuted}>{b}</Text></View>)}
        </Panel>
        {history.length ? (
          <Panel title={L('Derniers imports', 'Latest imports')}>
            {history.map((h, i) => (
              <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{h.number}</Text><Text style={textMuted} numberOfLines={1}>{dateLabel(h.created_at, lang, true)}{h.file_name ? ` · ${h.file_name}` : ''}</Text></View>
                <Text style={{ color: C.text, fontSize: fs(13), textAlign: 'right' }}>{L(`${h.created_count} ${h.created_count > 1 ? 'nouveaux' : 'nouveau'}`, `${h.created_count} new`)}{h.updated_count ? L(`\n${h.updated_count} mis à jour`, `\n${h.updated_count} updated`) : ''}{h.refused_count ? L(`\n${h.refused_count} refusé${h.refused_count > 1 ? 's' : ''}`, `\n${h.refused_count} refused`) : ''}</Text>
              </View>
            ))}
          </Panel>
        ) : null}
      </ScrollView>
    );
  }

  // ---------- Contrôle ----------
  const cat = cats.find((c) => c.id === category);
  const known = COLUMNS.filter((c: any) => map[c.key] != null);
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }}>
        <Panel title={L('Contrôle du fichier', 'File check')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="document-text" size={24} color={C.brand} />
            <Text style={{ flex: 1, fontWeight: '700', color: C.ink }} numberOfLines={1}>{file.name}</Text>
            <Pressable onPress={choose} hitSlop={8}><Text style={{ color: C.brand, fontWeight: '800' }}>{L('Changer', 'Change')}</Text></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stat n={ok.length - weak.length} label={L('complets', 'complete')} color={C.good} />
            <Stat n={weak.length} label={L('à compléter', 'to complete')} color={weak.length ? C.wait : C.ink} />
            <Stat n={bad.length} label={L('à corriger', 'to fix')} color={bad.length ? C.danger : C.ink} />
          </View>
          {file.cut ? <Text style={{ color: C.wait, fontWeight: '700' }}>{L(`${file.cut} lignes en trop : importez-les ensuite dans un autre fichier.`, `${file.cut} extra lines: import them afterwards in another file.`)}</Text> : null}
        </Panel>

        {noCategory || category ? (
          <Panel title={L('Catégorie des autres lignes', 'Category for other lines')}>
            <Text style={textMuted}>{L('Utilisée quand la catégorie du fichier est vide ou inconnue.', 'Used when the category in the file is empty or unknown.')}</Text>
            <PressScale onPress={() => setCatOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#D5CCD0', borderRadius: 12, padding: 12, backgroundColor: C.white }}>
              <Text style={{ flex: 1, color: cat ? C.ink : C.muted, fontSize: fs(16) }} numberOfLines={1}>{cat ? pick(cat.name, lang) : L('Choisir une catégorie', 'Choose a category')}</Text><Ionicons name="chevron-down" size={18} color={C.muted} />
            </PressScale>
          </Panel>
        ) : null}
        {map.price != null && map.currency == null ? (
          <Panel title={L('Devise des prix', 'Price currency')}>
            <View style={{ flexDirection: 'row', gap: 8 }}>{CURRENCIES.map((c) => { const on = currency === c; return <PressScale key={c} onPress={() => setCurrency(c)} style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}><Text style={{ color: on ? C.brand : C.text, fontWeight: '800' }}>{c}</Text></PressScale>; })}</View>
          </Panel>
        ) : null}

        <Panel title={L(`Colonnes reconnues (${known.length})`, `Columns recognised (${known.length})`)}>
          {map.title == null ? <Text style={{ color: C.danger, fontWeight: '700' }}>{L('Indiquez la colonne qui contient le titre des produits.', 'Choose the column with the product titles.')}</Text> : null}
          {(columns ? COLUMNS : known.slice(0, 4)).map((c: any) => (
            <PressScale key={c.key} onPress={() => setColumn(c.key)} scale={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <Text style={{ flex: 1, color: C.text, fontWeight: '600' }}>{lang === 'en' ? c.en : c.fr}{c.required ? ' *' : ''}</Text>
              <Text style={{ maxWidth: '52%', color: map[c.key] == null ? C.muted : C.ink, fontWeight: map[c.key] == null ? '500' : '800' }} numberOfLines={1}>{map[c.key] == null ? L('Aucune', 'None') : file.header[map[c.key]] || L(`Colonne ${map[c.key] + 1}`, `Column ${map[c.key] + 1}`)}</Text>
              <Ionicons name="chevron-down" size={15} color={C.muted} />
            </PressScale>
          ))}
          <Pressable onPress={() => setColumns(!columns)} hitSlop={8}><Text style={{ color: C.brand, fontWeight: '800' }}>{columns ? L('Réduire', 'Show less') : L('Voir et changer toutes les colonnes', 'See and change all columns')}</Text></Pressable>
        </Panel>

        <Panel title={L('Aperçu', 'Preview')}>
          {bad.length || weak.length ? <Chips value={show} onChange={(v) => setShow(v as any)} style={{ marginHorizontal: -14 }} items={[{ key: 'all', label: L(`Tous (${rows.length})`, `All (${rows.length})`) }, ...(bad.length ? [{ key: 'errors', label: L(`À corriger (${bad.length})`, `To fix (${bad.length})`) }] : []), ...(weak.length ? [{ key: 'warnings', label: L(`À compléter (${weak.length})`, `To complete (${weak.length})`) }] : [])]} /> : null}
          {list.slice(0, 60).map((r, i) => (
            <View key={r.line} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 3 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Ionicons name={r.errors.length ? 'close-circle' : r.warnings.length ? 'alert-circle' : 'checkmark-circle'} size={18} color={r.errors.length ? C.danger : r.warnings.length ? C.wait : C.good} />
                <Text style={{ flex: 1, fontWeight: '700', color: C.ink }} numberOfLines={1}>{r.title || L(`Ligne ${r.line}`, `Line ${r.line}`)}</Text>
                <Text style={{ fontWeight: '800', color: C.brand }}>{r.data.prices?.[0] ? money(r.data.prices[0].p, r.data.currency ?? currency) : ''}</Text>
              </View>
              {r.errors.length ? <Text style={{ color: C.danger, fontSize: fs(13), marginLeft: 26 }}>{r.errors.join(' · ')}</Text> : null}
              {!r.errors.length && r.warnings.length ? <Text style={{ color: C.muted, fontSize: fs(13), marginLeft: 26 }}>{r.warnings.join(' · ')}</Text> : null}
              {r.update ? <Text style={{ color: C.blue, fontSize: fs(13), marginLeft: 26 }}>{L(`Mise à jour de ${r.data.sku}`, `Updates ${r.data.sku}`)}</Text> : null}
            </View>
          ))}
          {list.length > 60 ? <Text style={textMuted}>{L(`et ${list.length - 60} autres lignes`, `and ${list.length - 60} more lines`)}</Text> : null}
        </Panel>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, padding: 14, paddingBottom: 20, gap: 6 }}>
        <Button title={L(`Importer ${ok.length} produit${ok.length > 1 ? 's' : ''}`, `Import ${ok.length} product${ok.length > 1 ? 's' : ''}`)} icon="cloud-upload-outline" disabled={!ok.length || map.title == null} onPress={() => send()} />
        {bad.length ? <Text style={[textMuted, { textAlign: 'center' }]}>{L(`${bad.length} ligne${bad.length > 1 ? 's' : ''} à corriger ne ser${bad.length > 1 ? 'ont' : 'a'} pas envoyée${bad.length > 1 ? 's' : ''}.`, `${bad.length} line${bad.length > 1 ? 's' : ''} to fix will not be sent.`)}</Text> : null}
      </View>

      <CategorySheet visible={catOpen} onClose={() => setCatOpen(false)} cats={cats} value={category} onPick={setCategory} L={L} />
      <Sheet visible={!!column} onClose={() => setColumn(null)} title={(() => { const c: any = COLUMNS.find((x: any) => x.key === column); return c ? (lang === 'en' ? c.en : c.fr) : ''; })()}>
        {[-1, ...file.header.map((_, i) => i)].map((i) => {
          const on = i === -1 ? map[column ?? ''] == null : map[column ?? ''] === i;
          return (
            <Pressable key={i} onPress={() => { setMap((m) => { const n = { ...m }; if (column) { for (const k of Object.keys(n)) if (n[k] === i) delete n[k]; if (i === -1) delete n[column]; else n[column] = i; } return n; }); setColumn(null); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }}>{i === -1 ? L('Aucune colonne', 'No column') : file.header[i] || L(`Colonne ${i + 1}`, `Column ${i + 1}`)}</Text>{i >= 0 && file.rows[0]?.cells[i] ? <Text style={textMuted} numberOfLines={1}>{file.rows[0].cells[i]}</Text> : null}</View>
              {on ? <Ionicons name="checkmark" size={20} color={C.brand} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}
