// Éléments partagés des commandes : étiquette d'état, actions de l'acheteur, signalement d'un problème, facture PDF
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './lib/supabase';
import { useApp } from './lib/app';
import { PrimaryButton, sx, toast } from './components';
import { Sheet } from './shop';
import { C, fs } from './theme';
import { Text, TextInput } from './text';

export const ORDER_SELECT = '*, order_items(id, description, quantity, unit_price, line_total, product_id, products(id, title, product_media(path, sort, kind))), stores(id, name, logo_path, city, country_code), disputes(id, status), reviews(id), coupons(code, title)';

export const statusTone = (s: string) =>
  ['delivered', 'completed', 'paid'].includes(s) ? { fg: C.good, bg: C.goodBg }
    : ['cancelled', 'refunded'].includes(s) ? { fg: C.muted, bg: '#ECEDEF' }
      : s === 'disputed' ? { fg: C.danger, bg: '#FCE4E6' } : { fg: C.wait, bg: C.waitBg };

export function StatusPill({ s }: { s: string }) {
  const { t } = useApp();
  const tone = statusTone(s);
  return <Text style={{ alignSelf: 'flex-start', color: tone.fg, backgroundColor: tone.bg, fontWeight: '800', fontSize: fs(12.5), paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' }}>{t(`orders_status_${s}`)}</Text>;
}

const REASONS = ['not_received', 'not_as_described', 'damaged', 'late', 'other'] as const;
export function DisputeSheet({ order, onClose, onDone }: { order: any; onClose: () => void; onDone: () => void }) {
  const { t, userId } = useApp();
  const [reason, setReason] = useState<(typeof REASONS)[number]>('not_received');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    const { error } = await supabase.from('disputes').insert({ order_id: order.id, opened_by: userId, reason, description: text.trim() || null });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    toast(t('dispute_sent')); onDone();
  }
  return (
    <Sheet visible onClose={onClose} title={t('report_problem')} footer={<PrimaryButton title={t('send')} busy={busy} onPress={send} />}>
      <Text style={sx.small}>{order.number} · {order.stores?.name}</Text>
      {REASONS.map((r) => (
        <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ selected: reason === r }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
          <Ionicons name={reason === r ? 'radio-button-on' : 'radio-button-off'} size={22} color={reason === r ? C.brand : C.muted} />
          <Text style={{ fontSize: fs(15.5), color: C.text }}>{t(`dr_${r}`)}</Text>
        </Pressable>
      ))}
      <TextInput value={text} onChangeText={setText} multiline maxLength={2000} placeholder={t('dispute_details')} placeholderTextColor={C.muted}
        style={[sx.input, { minHeight: 90, textAlignVertical: 'top' }]} />
    </Sheet>
  );
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

// Facture de la commande (PDF) à partir des montants enregistrés par la base
export async function shareInvoice(o: any, t: (k: string, ...a: (string | number)[]) => string, money: (v: number, c: string) => string, buyer: { name?: string | null; email?: string | null }) {
  const a = o.shipping_address ?? {};
  const rows = (o.order_items ?? []).map((i: any) => `<tr><td>${esc(i.description)}</td><td class="n">${i.quantity}</td><td class="n">${esc(money(i.unit_price, o.currency))}</td><td class="n">${esc(money(i.line_total ?? i.quantity * i.unit_price, o.currency))}</td></tr>`).join('');
  const line = (label: string, v: number, strong = false) => `<tr class="${strong ? 'tot' : ''}"><td colspan="3">${esc(label)}</td><td class="n">${esc(money(v, o.currency))}</td></tr>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#1F1A1C;padding:28px;font-size:12.5px}
    h1{color:#D5053F;font-size:24px;margin:0} .muted{color:#6A5F65} table{width:100%;border-collapse:collapse;margin-top:18px}
    th,td{padding:8px 6px;border-bottom:1px solid #E7E0E3;text-align:left} th{font-size:11.5px;color:#6A5F65;text-transform:none}
    .n{text-align:right} .tot td{font-weight:800;font-size:14px;border-bottom:none} .grid{display:flex;gap:24px;margin-top:18px}
    .grid div{flex:1} .badge{display:inline-block;padding:3px 9px;border-radius:999px;background:#E2F3E9;color:#0D6B43;font-weight:700}
  </style></head><body>
    <h1>Elengi Mall</h1><div class="muted">${esc(t('invoice'))} · ${esc(o.number)} · ${esc(new Date(o.paid_at ?? o.created_at).toLocaleDateString())}</div>
    <div class="grid">
      <div><b>${esc(t('seller'))}</b><br>${esc(o.stores?.name)}<br><span class="muted">${esc([o.stores?.city, o.stores?.country_code].filter(Boolean).join(', '))}</span></div>
      <div><b>${esc(t('buyer'))}</b><br>${esc(a.full_name ?? buyer.name ?? '')}<br><span class="muted">${esc([a.street, a.commune, a.city, a.country_code].filter(Boolean).join(', '))}<br>${esc(buyer.email ?? '')}</span></div>
    </div>
    <p><span class="badge">${esc(t(`orders_status_${o.status}`))}</span></p>
    <table><tr><th>${esc(t('item'))}</th><th class="n">${esc(t('quantity'))}</th><th class="n">${esc(t('unit_price'))}</th><th class="n">${esc(t('amount'))}</th></tr>
      ${rows}
      ${line(t('subtotal'), Number(o.subtotal))}
      ${Number(o.discount_amount) > 0 ? line(t('discount'), -Number(o.discount_amount)) : ''}
      ${Number(o.shipping_fee) > 0 ? line(t('shipping'), Number(o.shipping_fee)) : ''}
      ${Number(o.tax_amount) > 0 ? line(t('tax'), Number(o.tax_amount)) : ''}
      ${line(t('total'), Number(o.total), true)}
    </table>
    <p class="muted">${esc(t('invoice_note'))}</p>
  </body></html>`;
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${t('invoice')} ${o.number}` });
  else toast(t('error'), 'error');
}
