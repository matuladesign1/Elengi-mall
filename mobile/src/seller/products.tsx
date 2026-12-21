// Espace vendeur · Produits : unités acceptées, suppression (dans tous les états), choix de la catégorie, export.
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { shareText } from '@/lib/files';
import { PressScale, SearchBar, toast } from '@/components';
import { Sheet } from '@/shop';
import { C, R, fs } from '@/theme';
import { Text } from '@/text';
import { exportCsv, plain } from '@/product-import';

type LFn = (fr: string, en: string) => string;

// Unités de la base ; les libellés viennent de unitLabel
export const UNIT_CODES = ['piece', 'set', 'pair', 'box', 'carton', 'bag', 'can', 'kg', 'ton', 'litre', 'metre', 'pallet'];

export const CURRENCIES = ['USD', 'CDF'];

// Supprime après confirmation. La base retire le produit de la boutique, des paniers et de la publicité ;
// les commandes déjà passées gardent leur détail. Restaurable pendant 30 jours.
export function askDelete(products: { id: string; title: string; status: string }[], L: LFn, onDone: () => void) {
  const n = products.length;
  if (!n) return;
  const live = products.filter((p) => p.status === 'published').length;
  Alert.alert(
    n === 1 ? L('Supprimer ce produit ?', 'Delete this product?') : L(`Supprimer ${n} produits ?`, `Delete ${n} products?`),
    `${n === 1 ? `« ${products[0].title.slice(0, 80)} »\n\n` : ''}${live ? L('Il disparaît tout de suite de votre boutique, des paniers et de la publicité. ', 'It disappears right away from your store, carts and ads. ') : ''}${L('Vous pourrez le restaurer pendant 30 jours.', 'You can restore it for 30 days.')}`,
    [{ text: L('Non', 'No'), style: 'cancel' }, { text: L('Supprimer', 'Delete'), style: 'destructive', onPress: async () => {
      const { data, error } = await supabase.rpc('delete_products', { p_ids: products.map((p) => p.id) });
      if (error) { toast(error.message, 'error'); return; }
      const d = Number(data?.deleted) || n, ads = Number(data?.ads_stopped) || 0;
      toast(`${d === 1 ? L('Produit supprimé.', 'Product deleted.') : L(`${d} produits supprimés.`, `${d} products deleted.`)}${ads ? L(' Sa publicité est arrêtée, le reste revient à votre crédit.', ' Its ad is stopped; the rest returns to your credit.') : ''}`);
      onDone();
    } }]);
}

export async function sendForReview(ids: string[], L: LFn): Promise<{ submitted: number; skipped: { id: string; title: string; missing: string[] }[] } | null> {
  const { data, error } = await supabase.rpc('submit_products', { p_ids: ids });
  if (error) { toast(error.message, 'error'); return null; }
  const n = Number(data?.submitted) || 0, skipped = data?.skipped ?? [];
  toast(n ? L(`${n} produit${n > 1 ? 's' : ''} envoyé${n > 1 ? 's' : ''} en vérification.`, `${n} product${n > 1 ? 's' : ''} sent for review.`) : L('Rien à envoyer : complétez d’abord les fiches.', 'Nothing to send: complete the products first.'), n ? 'ok' : 'info');
  return { submitted: n, skipped };
}

// Exporte tous les produits de la boutique avec leur SKU, dans le même format que l'import
export async function exportProducts(storeId: string, lang: string, L: LFn) {
  const rows: any[] = [];
  for (let from = 0; from < 5000; from += 500) {
    const { data, error } = await supabase.from('products').select('*, price_tiers(min_qty, unit_price, seller_unit_price), product_variants(options), product_media(path, sort, kind)').eq('store_id', storeId).neq('status', 'archived').order('created_at').range(from, from + 499);
    if (error) { toast(error.message, 'error'); return; }
    rows.push(...(data ?? []));
    if ((data ?? []).length < 500) break;
  }
  if (!rows.length) { toast(L('Aucun produit à exporter.', 'No product to export.'), 'info'); return; }
  const { data: cats } = await supabase.from('categories').select('id, name, parent_id, slug');
  await shareText(`produits-elengi-${new Date().toISOString().slice(0, 10)}.csv`, exportCsv(rows, { lang, categories: cats ?? [], imageUrl: (p: string) => publicUrl('product-media', p) ?? '' }));
}

export function CategorySheet({ visible, onClose, cats, value, onPick, L }: { visible: boolean; onClose: () => void; cats: any[]; value?: string | null; onPick: (id: string) => void; L: LFn }) {
  const { lang } = useApp();
  const [q, setQ] = useState('');
  const name = (c: any) => pick(c?.name, lang);
  const groups = useMemo(() => {
    const k = plain(q);
    return cats.filter((c) => !c.parent_id).map((t) => ({ t, subs: cats.filter((c) => c.parent_id === t.id && (!k || plain(name(c)).includes(k) || plain(name(t)).includes(k))) })).filter((g) => !k || g.subs.length || plain(name(g.t)).includes(k));
  }, [cats, q, lang]);
  const take = (id: string) => { onPick(id); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose} title={L('Catégorie', 'Category')}>
      <SearchBar placeholder={L('Rechercher une catégorie', 'Search a category')} value={q} onChangeText={setQ} />
      {groups.map(({ t, subs }) => (
        <View key={t.id} style={{ gap: 6 }}>
          <PressScale onPress={() => take(t.id)}><Text style={{ fontWeight: '900', color: value === t.id ? C.brand : C.ink, fontSize: fs(15) }}>{name(t)}</Text></PressScale>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {subs.map((c) => {
              const on = value === c.id;
              return <PressScale key={c.id} onPress={() => take(c.id)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}><Text style={{ color: on ? C.brand : C.text, fontWeight: '700', fontSize: fs(13.5) }}>{name(c)}</Text></PressScale>;
            })}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

// Référence Elengi Mall : toujours donnée automatiquement, jamais saisie
export function SkuTag({ sku, small }: { sku?: string | null; small?: boolean }) {
  if (!sku) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name="barcode-outline" size={small ? 13 : 16} color={C.muted} />
      <Text selectable style={{ fontSize: fs(small ? 12 : 14), color: small ? C.muted : C.ink, fontWeight: small ? '600' : '800' }}>{sku}</Text>
    </View>
  );
}
