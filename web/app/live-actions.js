'use server';
// Écritures Elengi Live (espace vendeur et console) : toujours avec la session de l'utilisateur, la base décide.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { serverClient } from '@/lib/supabase-server';

function target(back, key, msg) {
  const [path, query = ''] = String(back || '/').split('?');
  const p = new URLSearchParams(query);
  p.delete('ok'); p.delete('err'); p.delete('boost'); p.set(key, msg);
  return `${path}?${p}`;
}
async function run(fd, work, ok = 'Modification enregistrée.') {
  const back = String(fd.get('_back') || '/');
  let dest;
  try {
    const db = await serverClient();
    const r = await work(db);
    dest = target(back, 'ok', r?.ok ?? ok);
  } catch (e) {
    const m = e?.message ?? String(e);
    dest = target(back, 'err', /row-level security/i.test(m) ? 'Action non autorisée pour votre compte.' : m);
  }
  revalidatePath(back.split('?')[0]);
  redirect(dest);
}
const must = ({ data, error }) => { if (error) throw error; return data; };
const s = (fd, k) => { const v = fd.get(k); return v == null ? null : String(v).trim() || null; };
const n = (fd, k) => {
  const v = s(fd, k);
  if (v == null) return null;
  const x = Number(v.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(x)) throw new Error('Saisissez un nombre valide.');
  return x;
};

// ---------- Vendeur ----------
export async function boostLive(fd) {
  return run(fd, async (db) => {
    const r = must(await db.rpc('boost_live', { p_stream: s(fd, 'stream_id'), p_daily: n(fd, 'daily'), p_days: Number(s(fd, 'days')) || 1, p_audience: { type: 'auto' } }));
    return { ok: r?.status === 'active' ? 'Boost du live en diffusion.' : r?.status === 'pending' ? 'Boost envoyé : l’équipe Elengi Mall le valide avant diffusion.' : 'Boost créé : ajoutez du crédit publicitaire pour le lancer.' };
  });
}
export async function liveWithdraw(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('live_withdraw_request', { p_store: s(fd, 'store_id'), p_amount: n(fd, 'amount'), p_account: s(fd, 'account_id') }));
  }, 'Demande de retrait envoyée : la finance la vérifie avant le versement.');
}
export async function liveWithdrawCancel(fd) {
  return run(fd, async (db) => { must(await db.rpc('live_withdraw_cancel', { p_id: s(fd, 'id') })); }, 'Demande de retrait annulée.');
}

// ---------- Console ----------
export async function adminLiveAction(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('admin_live_action', { p_stream: s(fd, 'stream_id'), p_action: s(fd, 'action'), p_reason: s(fd, 'reason'), p_days: Number(s(fd, 'days')) || null }));
  }, 'Décision enregistrée.');
}
export async function adminLiveReport(fd) {
  return run(fd, async (db) => { must(await db.rpc('admin_live_report_handle', { p_report: s(fd, 'id'), p_action: s(fd, 'action'), p_note: s(fd, 'note') })); }, 'Signalement traité.');
}
export async function adminLiveWithdrawal(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('admin_live_withdrawal', { p_id: s(fd, 'id'), p_action: s(fd, 'action'), p_reason: s(fd, 'reason'), p_reference: s(fd, 'reference') }));
  }, 'Retrait mis à jour.');
}
export async function adminConfirmCoins(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('confirm_coin_order', { p_order: s(fd, 'id'), p_method: s(fd, 'method') ?? 'bank_transfer', p_reference: s(fd, 'reference'), p_amount: n(fd, 'amount') }));
  }, 'Paiement constaté : les pièces sont créditées.');
}
export async function adminRefundCoins(fd) {
  return run(fd, async (db) => { must(await db.rpc('coin_order_refund', { p_order: s(fd, 'id'), p_reason: s(fd, 'reason') })); }, 'Commande remboursée : pièces retirées, remboursement à verser.');
}
export async function adminGrantCoins(fd) {
  return run(fd, async (db) => {
    const email = s(fd, 'email');
    const { data: uid, error } = await db.rpc('admin_user_by_email', { p_email: email });
    if (error || !uid) throw new Error('Aucun compte avec cette adresse e-mail.');
    must(await db.rpc('admin_coin_grant', { p_user: uid, p_coins: Number(s(fd, 'coins')) || 0, p_memo: s(fd, 'memo') }));
  }, 'Pièces offertes.');
}
export async function adminSavePack(fd) {
  return run(fd, async (db) => {
    const row = { coins: Number(s(fd, 'coins')), price: n(fd, 'price'), label: s(fd, 'label'), active: fd.get('active') === 'on', sort: Number(s(fd, 'sort')) || 0, updated_at: new Date().toISOString() };
    if (!(row.coins > 0) || !(row.price > 0)) throw new Error('Nombre de pièces et prix obligatoires.');
    const id = s(fd, 'id');
    must(id ? await db.from('coin_packs').update(row).eq('id', id).select('id') : await db.from('coin_packs').insert(row).select('id'));
  }, 'Pack enregistré.');
}
export async function adminSaveGift(fd) {
  return run(fd, async (db) => {
    const row = {
      key: s(fd, 'key'), icon: s(fd, 'icon'), coins: Number(s(fd, 'coins')), category: s(fd, 'category') === 'premium' ? 'premium' : 'classic',
      animation: s(fd, 'animation') ?? 'float', active: fd.get('active') === 'on', sort: Number(s(fd, 'sort')) || 0,
      name: { fr: s(fd, 'name_fr'), en: s(fd, 'name_en') ?? s(fd, 'name_fr'), ln: s(fd, 'name_ln') ?? s(fd, 'name_fr'), sw: s(fd, 'name_sw') ?? s(fd, 'name_en') ?? s(fd, 'name_fr') },
      description: { fr: s(fd, 'desc_fr') ?? '', en: s(fd, 'desc_en') ?? s(fd, 'desc_fr') ?? '' }, updated_at: new Date().toISOString(),
    };
    if (!row.key || !row.icon || !(row.coins > 0) || !row.name.fr) throw new Error('Clé, icône, nom et prix en pièces obligatoires.');
    // Image du cadeau (PNG ou WebP sans fond, 900 Ko au plus) : remplace l'emoji dans les lives
    const file = fd.get('image');
    if (file && typeof file === 'object' && file.size > 0) {
      if (file.size > 900 * 1024) throw new Error('Image trop lourde (900 Ko au plus).');
      const ext = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : null;
      if (!ext) throw new Error('Image en PNG ou WebP, sans fond.');
      const path = `gifts/${row.key}-${Date.now()}.${ext}`;
      const up = await db.storage.from('live-media').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw new Error(up.error.message);
      row.image_path = path;
    } else if (fd.get('remove_image') === 'on') row.image_path = null;
    const id = s(fd, 'id');
    must(id ? await db.from('live_gift_catalog').update(row).eq('id', id).select('id') : await db.from('live_gift_catalog').insert(row).select('id'));
  }, 'Cadeau enregistré.');
}
export async function adminLiveSettings(fd) {
  return run(fd, async (db) => {
    const words = (s(fd, 'banned_words') ?? '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
    must(await db.rpc('live_settings_save', { p: {
      enabled: fd.get('enabled') === 'on', coins_per_usd: n(fd, 'coins_per_usd'), cdf_per_usd: n(fd, 'cdf_per_usd'), gift_commission_pct: n(fd, 'gift_commission_pct'),
      promo_coins_earn: fd.get('promo_coins_earn') === 'on', hold_days: Number(s(fd, 'hold_days')), min_withdrawal_usd: n(fd, 'min_withdrawal_usd'),
      require_verified_store: fd.get('require_verified_store') === 'on', comment_max_len: Number(s(fd, 'comment_max_len')), comment_interval_s: Number(s(fd, 'comment_interval_s')),
      max_hours: Number(s(fd, 'max_hours')), custom_min_coins: Number(s(fd, 'custom_min_coins')), custom_max_coins: Number(s(fd, 'custom_max_coins')), banned_words: words,
    } }));
  }, 'Paramètres Elengi Live enregistrés.');
}
export async function adminBadgeSettings(fd) {
  return run(fd, async (db) => {
    const keys = ['new_days', 'top_sales_min', 'popular_views_7d', 'fast_ship_days', 'fast_ship_min_orders', 'best_offer_ratio', 'price_drop_pct', 'repurchase_min_buyers', 'promo_max_pct', 'promo_max_days'];
    const value = Object.fromEntries(keys.map((k) => [k, n(fd, k)]).filter(([, v]) => v != null));
    const { data: u } = await db.auth.getUser();
    must(await db.from('platform_settings').upsert({ key: 'badges', value, updated_by: u.user.id, updated_at: new Date().toISOString() }).select('key'));
  }, 'Conditions des badges enregistrées.');
}

// ---------- Promotions (vendeur) ----------
export async function promoStart(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('promo_start', { p_product: s(fd, 'product_id'), p_pct: n(fd, 'pct'), p_days: Number(s(fd, 'days')) || 0 }));
    return { ok: 'Promotion lancée : les prix réduits sont en ligne et le badge PROMO s’affiche.' };
  });
}
export async function promoStop(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('promo_stop', { p_product: s(fd, 'product_id') }));
    return { ok: 'Promotion arrêtée : les prix d’origine sont rétablis.' };
  });
}

// Annonces Elengi Mall de l'accueil (migration 0036, permission marketing.manage)
export async function adminSaveHomeBanner(fd) {
  return run(fd, async (db) => {
    const kind = s(fd, 'link_kind');
    const row = {
      title: s(fd, 'title'), subtitle: s(fd, 'subtitle'), cta_label: s(fd, 'cta_label'), image_path: s(fd, 'image_path'), bg_color: s(fd, 'bg_color'),
      link_kind: kind, link_value: s(fd, 'link_value'), sort: Number(s(fd, 'sort')) || 0, is_active: fd.get('is_active') === 'on',
      starts_at: s(fd, 'starts_at') ? new Date(`${s(fd, 'starts_at')}:00+01:00`).toISOString() : null,
      ends_at: s(fd, 'ends_at') ? new Date(`${s(fd, 'ends_at')}:00+01:00`).toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (!row.title) throw new Error('Le titre est obligatoire.');
    if (kind === 'url' && !/^https:\/\//.test(row.link_value ?? '')) throw new Error('Le lien doit commencer par https://');
    const id = s(fd, 'id');
    must(id ? await db.from('home_banners').update(row).eq('id', id).select('id') : await db.from('home_banners').insert(row).select('id'));
  }, 'Annonce enregistrée.');
}
export async function adminDeleteHomeBanner(fd) {
  return run(fd, async (db) => { must(await db.from('home_banners').delete().eq('id', s(fd, 'id')).select('id')); }, 'Annonce supprimée.');
}
