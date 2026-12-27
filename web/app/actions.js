'use server';
// Toutes les écritures passent par la session de l'utilisateur : les règles RLS et les gardes de la base décident.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { serverClient } from '@/lib/supabase-server';

function target(back, key, msg) {
  const [path, query = ''] = String(back || '/').split('?');
  const p = new URLSearchParams(query);
  p.delete('ok'); p.delete('err'); p.set(key, msg);
  return `${path}?${p}`;
}
function friendly(e) {
  const m = e?.message ?? String(e);
  if (/row-level security/i.test(m)) return 'Action non autorisée pour votre compte.';
  if (e?.code === '23505') return 'Cette valeur existe déjà.';
  if (e?.code === '23514' || e?.code === '22P02') return 'Une valeur saisie n’a pas le format attendu.';
  return m;
}
async function run(fd, work, ok = 'Modification enregistrée.') {
  const back = String(fd.get('_back') || '/');
  let dest;
  try {
    const db = await serverClient();
    const r = await work(db);
    dest = r?.go ?? target(back, 'ok', r?.ok ?? ok);
  } catch (e) {
    dest = target(back, 'err', friendly(e));
  }
  revalidatePath(back.split('?')[0]);
  redirect(dest);
}
const must = ({ data, error }) => { if (error) throw error; return data; };
const changed = (res) => {
  const rows = must(res);
  if (!rows?.length) throw new Error('Action non autorisée ou élément introuvable.');
  return rows;
};
const s = (fd, k) => { const v = fd.get(k); return v == null ? null : String(v).trim() || null; };
const n = (fd, k) => {
  const v = s(fd, k);
  if (v == null) return null;
  const x = Number(v.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(x)) throw new Error('Saisissez un nombre valide.');
  return x;
};
const me = async (db) => (await db.auth.getUser()).data.user;
const slugify = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export async function signOut() {
  const db = await serverClient();
  await db.auth.signOut({ scope: 'local' });
  redirect('/connexion');
}

// ===================== Console =====================
export async function setStoreStatus(fd) {
  return run(fd, async (db) => {
    changed(await db.from('stores').update({ status: s(fd, 'status'), status_note: s(fd, 'note') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Statut de la boutique mis à jour.');
}
// Candidatures vendeur : prise de contact ou refus (l'acceptation crée la boutique par « Ajouter un vendeur »)
export async function reviewApplication(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    if (!['contacted', 'rejected', 'pending'].includes(status)) throw new Error('Statut inconnu.');
    changed(await db.from('seller_applications').update({ status, admin_note: s(fd, 'note') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Candidature mise à jour : le demandeur est prévenu.');
}
export async function reviewKyc(fd) {
  return run(fd, async (db) => {
    changed(await db.from('kyc_documents').update({ status: s(fd, 'status'), note: s(fd, 'note') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Document examiné.');
}
export async function moderateProduct(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    if (status === 'rejected' && !s(fd, 'note')) throw new Error('Indiquez au vendeur la raison du refus.');
    changed(await db.from('products').update({ status, status_note: s(fd, 'note') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Décision enregistrée.');
}
export async function saveCategory(fd) {
  return run(fd, async (db) => {
    const row = {
      slug: slugify(s(fd, 'slug') || s(fd, 'fr') || ''), sort: n(fd, 'sort') ?? 0, is_active: fd.get('is_active') === 'on',
      name: { fr: s(fd, 'fr'), en: s(fd, 'en'), ln: s(fd, 'ln'), sw: s(fd, 'sw') }, parent_id: s(fd, 'parent_id'),
    };
    if (!row.name.fr) throw new Error('Le nom en français est obligatoire.');
    const id = s(fd, 'id');
    if (id) changed(await db.from('categories').update(row).eq('id', id).select('id'));
    else must(await db.from('categories').insert(row));
  }, 'Catégorie enregistrée.');
}
export async function staffOrderStatus(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('update_order_status', { p_order: s(fd, 'id'), p_status: s(fd, 'status'), p_note: s(fd, 'note') }));
  }, 'Commande mise à jour.');
}
export async function confirmTransfer(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('confirm_bank_transfer', { p_order: s(fd, 'order_id'), p_reference: s(fd, 'reference'), p_amount: n(fd, 'amount') }));
  }, 'Virement confirmé : la commande est payée et le montant du vendeur est placé en séquestre.');
}
// Séquestre → libérable (la base vérifie que la commande est livrée). « Versé » passe uniquement par requestPayoutRelease.
export async function setPayoutStatus(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    if (!['releasable', 'held'].includes(status)) throw new Error('Pour marquer un versement versé, utilisez Finances → Validation des retraits.');
    changed(await db.from('payouts').update({ status }).eq('id', s(fd, 'id')).select('id'));
  }, 'Reversement mis à jour.');
}
// Virement effectué : versé tout de suite sous le seuil, sinon en attente d'une seconde personne (règle tenue par la base)
export async function requestPayoutRelease(fd) {
  return run(fd, async (db) => {
    const r = must(await db.rpc('payout_release_request', { p_payout: s(fd, 'id'), p_reference: s(fd, 'reference') }));
    return { ok: r?.released ? 'Versement enregistré comme versé.' : 'Demande enregistrée : une seconde personne doit la valider avant que le versement soit marqué versé.' };
  });
}
export async function decidePayoutRelease(fd) {
  return run(fd, async (db) => {
    const approve = s(fd, 'decision') === 'approve';
    must(await db.rpc('payout_release_decide', { p_request: s(fd, 'id'), p_approve: approve, p_note: s(fd, 'note') }));
    return { ok: approve ? 'Versement validé et marqué versé.' : 'Demande refusée : le versement reste à libérer.' };
  });
}
export async function saveDualThreshold(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const v = n(fd, 'threshold');
    if (v == null || v < 0 || v > 100000000) throw new Error('Saisissez un montant en USD, égal ou supérieur à zéro.');
    must(await db.from('platform_settings').upsert({ key: 'payout_dual_approval_usd', value: Math.round(v * 100) / 100, updated_by: user.id, updated_at: new Date().toISOString() }));
  }, 'Seuil de double validation enregistré.');
}
export async function resolveDispute(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    const done = ['resolved_buyer', 'resolved_seller', 'closed'].includes(status);
    if (done && !s(fd, 'resolution')) throw new Error('Décrivez la décision prise.');
    changed(await db.from('disputes').update({ status, resolution: s(fd, 'resolution'), ...(done ? { resolved_at: new Date().toISOString() } : {}) })
      .eq('id', s(fd, 'id')).select('id'));
  }, 'Litige mis à jour.');
}
export async function moderateMessage(fd) {
  return run(fd, async (db) => {
    changed(await db.from('messages').update({ moderation_status: s(fd, 'status') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Message traité.');
}
export async function closeReport(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    changed(await db.from('message_reports').update({ status: s(fd, 'status'), handled_by: user.id }).eq('id', s(fd, 'id')).select('id'));
  }, 'Signalement traité.');
}
export async function grantRole(fd) {
  return run(fd, async (db) => { must(await db.from('user_roles').insert({ user_id: s(fd, 'user_id'), role_key: s(fd, 'role') })); }, 'Rôle attribué.');
}
export async function revokeRole(fd) {
  return run(fd, async (db) => {
    changed(await db.from('user_roles').delete().eq('user_id', s(fd, 'user_id')).eq('role_key', s(fd, 'role')).select('role_key'));
  }, 'Rôle retiré.');
}
export async function setUserStatus(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('admin_set_user_status', { p_user: s(fd, 'user_id'), p_status: s(fd, 'status'), p_reason: s(fd, 'reason') }));
  }, 'Statut du compte mis à jour.');
}
export async function addRate(fd) {
  return run(fd, async (db) => {
    const rate = n(fd, 'rate');
    if (!rate || rate <= 0) throw new Error('Le taux doit être positif.');
    must(await db.from('exchange_rates').insert({ base: s(fd, 'base'), quote: s(fd, 'quote'), rate, source: s(fd, 'source') || 'saisie manuelle' }));
  }, 'Taux enregistré.');
}
export async function saveSetting(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const percent = n(fd, 'percent');
    if (percent == null || percent < 0 || percent > 50) throw new Error('Saisissez un pourcentage entre 0 et 50.');
    must(await db.from('platform_settings').upsert({ key: s(fd, 'key'), value: Math.round(percent * 100) / 10000, updated_by: user.id, updated_at: new Date().toISOString() }));
  }, 'Réglage enregistré.');
}
export async function toggleCountry(fd) {
  return run(fd, async (db) => {
    changed(await db.from('countries').update({ enabled: s(fd, 'enabled') === 'true' }).eq('code', s(fd, 'code')).select('code'));
  });
}

// ===================== Espace vendeur =====================
export async function createStore(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const name = s(fd, 'name');
    if (!name || name.length < 2) throw new Error('Indiquez le nom de votre entreprise.');
    if (!s(fd, 'city')) throw new Error('Indiquez la ville de votre entreprise.');
    const slug = `${slugify(name) || 'boutique'}-${Math.random().toString(36).slice(2, 6)}`;
    must(await db.from('stores').insert({
      owner_id: user.id, name, slug, city: s(fd, 'city'), seller_type: s(fd, 'seller_type') || 'retailer',
      description: s(fd, 'description'), country_code: 'CD',
    }));
    return { go: '/vendeur/boutique?ok=' + encodeURIComponent('Boutique créée. Complétez vos informations et ajoutez vos documents.') };
  });
}
export async function updateStore(fd) {
  return run(fd, async (db) => {
    changed(await db.from('stores').update({
      name: s(fd, 'name'), city: s(fd, 'city'), seller_type: s(fd, 'seller_type'), description: s(fd, 'description'),
      calls_enabled: fd.get('calls_enabled') === 'on',
    }).eq('id', s(fd, 'id')).select('id, status'));
  }, 'Boutique mise à jour.');
}
export async function savePrivate(fd) {
  return run(fd, async (db) => {
    // Les comptes de reversement ne se saisissent plus ici : ils ont leurs propres règles (Finances → Reversements)
    changed(await db.from('store_private').update({
      legal_name: s(fd, 'legal_name'), rccm: s(fd, 'rccm'), id_nat: s(fd, 'id_nat'), tax_id: s(fd, 'tax_id'),
      phone: s(fd, 'phone'), email: s(fd, 'email'), address: s(fd, 'address'), return_address: s(fd, 'return_address'),
      updated_at: new Date().toISOString(),
    }).eq('store_id', s(fd, 'store_id')).select('store_id'));
  }, 'Informations légales enregistrées.');
}
export async function setStoreLogo(fd) {
  return run(fd, async (db) => {
    changed(await db.from('stores').update({ logo_path: s(fd, 'path') }).eq('id', s(fd, 'store_id')).select('id'));
  }, 'Logo mis à jour.');
}
export async function registerKyc(fd) {
  return run(fd, async (db) => {
    must(await db.from('kyc_documents').insert({ store_id: s(fd, 'store_id'), doc_type: s(fd, 'doc_type'), file_path: s(fd, 'path') }));
  }, 'Document ajouté.');
}
export async function submitStore(fd) {
  return run(fd, async (db) => {
    const id = s(fd, 'id');
    const { count } = await db.from('kyc_documents').select('id', { count: 'exact', head: true }).eq('store_id', id);
    if (!count) throw new Error('Ajoutez au moins un document (RCCM ou pièce d’identité) avant d’envoyer votre demande.');
    changed(await db.from('stores').update({ status: 'pending' }).eq('id', id).select('id'));
  }, 'Demande de vérification envoyée. L’équipe Elengi Mall vous répond après examen de vos documents.');
}
export async function createProduct(fd) {
  return run(fd, async (db) => {
    const title = s(fd, 'title');
    if (!title || title.length < 3) throw new Error('Le titre doit faire au moins 3 caractères.');
    const row = must(await db.from('products').insert({
      store_id: s(fd, 'store_id'), title, category_id: s(fd, 'category_id'), unit: s(fd, 'unit') || 'piece',
      moq: n(fd, 'moq') ?? 1, currency: s(fd, 'currency') || 'USD', description: s(fd, 'description'),
    }).select('id').single());
    return { go: `/vendeur/produits/${row.id}?ok=` + encodeURIComponent('Produit créé en brouillon. Ajoutez photos et prix par quantité.') };
  });
}
export async function updateProduct(fd) {
  return run(fd, async (db) => {
    const attributes = String(fd.get('attributes') || '').split('\n').map((l) => l.split(/\s*[:：]\s*/)).filter((p) => p[0]?.trim() && p[1]?.trim())
      .map(([k, ...v]) => ({ k: k.trim(), v: v.join(': ').trim() }));
    const rows = changed(await db.from('products').update({
      title: s(fd, 'title'), category_id: s(fd, 'category_id'), description: s(fd, 'description'), unit: s(fd, 'unit'),
      moq: n(fd, 'moq') ?? 1, stock: n(fd, 'stock') ?? 0, currency: s(fd, 'currency'), seller_ref: s(fd, 'seller_ref'),
      lead_min_days: n(fd, 'lead_min_days'), lead_max_days: n(fd, 'lead_max_days'), weight_kg: n(fd, 'weight_kg'),
      shipping_terms: s(fd, 'shipping_terms'), return_policy: s(fd, 'return_policy'), attributes,
    }).eq('id', s(fd, 'id')).select('status'));
    if (rows[0].status === 'pending_review') return { ok: 'Fiche enregistrée. Elle repasse en vérification avant d’être publiée.' };
  }, 'Fiche produit enregistrée.');
}
export async function addMedia(fd) {
  return run(fd, async (db) => {
    const kind = s(fd, 'kind') === 'video' ? 'video' : 'image';
    must(await db.from('product_media').insert({ product_id: s(fd, 'product_id'), path: s(fd, 'path'), kind, sort: Math.floor(Date.now() / 1000) % 1000000 }));
    return { ok: kind === 'video' ? 'Vidéo ajoutée.' : 'Photo ajoutée.' };
  });
}
export async function deleteMedia(fd) {
  return run(fd, async (db) => {
    changed(await db.from('product_media').delete().eq('id', s(fd, 'id')).select('path'));
    await db.storage.from('product-media').remove([s(fd, 'path')]);
  }, 'Fichier supprimé.');
}
export async function addTier(fd) {
  return run(fd, async (db) => {
    const min_qty = n(fd, 'min_qty'), unit_price = n(fd, 'unit_price');
    if (!min_qty || min_qty < 1 || unit_price == null || unit_price < 0) throw new Error('Indiquez une quantité minimale et un prix unitaire valides.');
    must(await db.from('price_tiers').insert({ product_id: s(fd, 'product_id'), min_qty, unit_price }));
  }, 'Palier de prix ajouté.');
}
export async function deleteTier(fd) {
  return run(fd, async (db) => { changed(await db.from('price_tiers').delete().eq('id', s(fd, 'id')).select('id')); }, 'Palier supprimé.');
}
export async function setProductStatus(fd) {
  return run(fd, async (db) => {
    const id = s(fd, 'id'), status = s(fd, 'status');
    if (status === 'pending_review') {
      const [{ count: photos }, { count: tiers }] = await Promise.all([
        db.from('product_media').select('id', { count: 'exact', head: true }).eq('product_id', id),
        db.from('price_tiers').select('id', { count: 'exact', head: true }).eq('product_id', id),
      ]);
      if (!photos || !tiers) throw new Error('Ajoutez au moins une photo et un prix avant de soumettre le produit.');
    }
    changed(await db.from('products').update({ status }).eq('id', id).select('id'));
  }, 'Statut du produit mis à jour.');
}
// Suppression (tous les états), envoi en vérification et restauration : un ou plusieurs produits (migration 0030)
export async function bulkProducts(fd) {
  const action = s(fd, 'action');
  return run(fd, async (db) => {
    const ids = fd.getAll('ids').map(String).filter(Boolean);
    if (!ids.length) throw new Error('Cochez au moins un produit.');
    if (action === 'delete') {
      const r = must(await db.rpc('delete_products', { p_ids: ids }));
      const go = s(fd, '_go');
      const ok = `${r.deleted} produit${r.deleted > 1 ? 's supprimés' : ' supprimé'}. Restaurable${r.deleted > 1 ? 's' : ''} pendant ${r.days} jours.${r.ads_stopped ? ' La publicité est arrêtée, le reste revient à votre crédit.' : ''}`;
      return go ? { go: target(go, 'ok', ok) } : { ok };
    }
    if (action === 'submit') {
      const r = must(await db.rpc('submit_products', { p_ids: ids }));
      const skip = r.skipped ?? [];
      const miss = skip.slice(0, 5).map((x) => `« ${x.title} » (il manque ${x.missing.join(', ')})`).join(' ; ');
      if (!r.submitted) throw new Error(skip.length ? `Rien à envoyer : ${miss}.` : 'Ces produits sont déjà envoyés ou en ligne.');
      return { ok: `${r.submitted} produit${r.submitted > 1 ? 's envoyés' : ' envoyé'} en vérification.${skip.length ? ` À compléter : ${miss}${skip.length > 5 ? `, et ${skip.length - 5} autres` : ''}.` : ''}` };
    }
    if (action === 'restore') {
      must(await db.rpc('restore_products', { p_ids: ids }));
      return { ok: ids.length > 1 ? 'Produits restaurés en brouillon.' : 'Produit restauré en brouillon.' };
    }
    throw new Error('Action inconnue.');
  });
}
export async function createQuote(fd) {
  return run(fd, async (db) => {
    const rfq = must(await db.from('rfqs').select('id, store_id, buyer_id, product_id, quantity, products(title, currency, price_tiers(min_qty, unit_price))')
      .eq('id', s(fd, 'rfq_id')).single());
    const quote = must(await db.from('quotes').insert({
      store_id: rfq.store_id, rfq_id: rfq.id, buyer_id: rfq.buyer_id, currency: rfq.products?.currency || 'USD',
    }).select('id').single());
    if (rfq.products) {
      const tiers = [...(rfq.products.price_tiers ?? [])].sort((a, b) => b.min_qty - a.min_qty);
      const tier = tiers.find((t) => t.min_qty <= rfq.quantity) ?? tiers[tiers.length - 1];
      must(await db.from('quote_items').insert({
        quote_id: quote.id, product_id: rfq.product_id, description: rfq.products.title, quantity: rfq.quantity, unit_price: tier?.unit_price ?? 0,
      }));
    }
    return { go: `/vendeur/devis/${quote.id}?ok=` + encodeURIComponent('Devis préparé à partir de la demande. Vérifiez les lignes et les conditions.') };
  });
}
export async function saveQuote(fd) {
  return run(fd, async (db) => {
    const days = n(fd, 'valid_days') ?? 7;
    changed(await db.from('quotes').update({
      discount_rate: (n(fd, 'discount') ?? 0) / 100, shipping_fee: n(fd, 'shipping_fee') ?? 0, tax_rate: (n(fd, 'tax') ?? 0) / 100,
      delivery_min_days: n(fd, 'delivery_min_days'), delivery_max_days: n(fd, 'delivery_max_days'), incoterm: s(fd, 'incoterm'),
      terms: s(fd, 'terms'), refund_terms: s(fd, 'refund_terms'), valid_until: new Date(Date.now() + days * 86400000).toISOString(),
    }).eq('id', s(fd, 'id')).select('id'));
  }, 'Conditions enregistrées.');
}
export async function addQuoteItem(fd) {
  return run(fd, async (db) => {
    const quantity = n(fd, 'quantity'), unit_price = n(fd, 'unit_price');
    if (!s(fd, 'description') || !quantity || quantity <= 0 || unit_price == null || unit_price < 0) throw new Error('Complétez la désignation, la quantité et le prix.');
    must(await db.from('quote_items').insert({ quote_id: s(fd, 'quote_id'), description: s(fd, 'description'), quantity, unit_price, ref: s(fd, 'ref') }));
  }, 'Ligne ajoutée.');
}
export async function deleteQuoteItem(fd) {
  return run(fd, async (db) => { changed(await db.from('quote_items').delete().eq('id', s(fd, 'id')).select('id')); }, 'Ligne supprimée.');
}
export async function sendQuote(fd) {
  return run(fd, async (db) => {
    changed(await db.from('quotes').update({ status: 'sent' }).eq('id', s(fd, 'id')).select('id'));
  }, 'Devis envoyé. L’acheteur le reçoit dans sa messagerie et peut l’accepter depuis l’application.');
}
export async function sellerOrderStatus(fd) {
  return run(fd, async (db) => {
    const id = s(fd, 'id'), status = s(fd, 'status');
    must(await db.rpc('update_order_status', { p_order: id, p_status: status, p_note: s(fd, 'note') }));
    if (status === 'shipped' && (s(fd, 'carrier') || s(fd, 'tracking'))) {
      must(await db.from('shipments').upsert({ order_id: id, carrier: s(fd, 'carrier'), tracking_number: s(fd, 'tracking'), status: 'in_transit' }, { onConflict: 'order_id' }));
    }
  }, 'Commande mise à jour.');
}

// ===================== Vitrine de la boutique =====================
const list = (fd, k) => fd.getAll(k).map((v) => String(v).trim()).filter(Boolean);
export async function saveShowcase(fd) {
  return run(fd, async (db) => {
    const year = n(fd, 'year_established'), area = n(fd, 'factory_area_m2');
    if (year != null && (year < 1900 || year > new Date().getFullYear())) throw new Error('Année de création invalide.');
    changed(await db.from('stores').update({
      province: s(fd, 'province'), year_established: year, employees_range: s(fd, 'employees_range'),
      factory_area_m2: area ? Math.round(area) : null,
      main_markets: (s(fd, 'main_markets') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20),
      services: list(fd, 'services'), customization: list(fd, 'customization'),
      contact_name: s(fd, 'contact_name'), contact_title: s(fd, 'contact_title'),
    }).eq('id', s(fd, 'store_id')).select('id'));
  }, 'Vitrine enregistrée.');
}
export async function setContactAvatar(fd) {
  return run(fd, async (db) => {
    changed(await db.from('stores').update({ contact_avatar_path: s(fd, 'path') }).eq('id', s(fd, 'store_id')).select('id'));
  }, 'Photo du contact mise à jour.');
}
export async function addStoreMedia(fd) {
  return run(fd, async (db) => {
    must(await db.from('store_media').insert({ store_id: s(fd, 'store_id'), kind: s(fd, 'kind') || 'company', path: s(fd, 'path'), sort: Math.floor(Date.now() / 1000) % 1000000 }));
  }, 'Photo ajoutée à la vitrine.');
}
export async function updateStoreMedia(fd) {
  return run(fd, async (db) => {
    changed(await db.from('store_media').update({ caption: s(fd, 'caption'), kind: s(fd, 'kind') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Photo mise à jour.');
}
export async function deleteStoreMedia(fd) {
  return run(fd, async (db) => {
    const rows = changed(await db.from('store_media').delete().eq('id', s(fd, 'id')).select('path'));
    await db.storage.from('store-assets').remove([rows[0].path]);
  }, 'Photo retirée.');
}
export async function saveFaq(fd) {
  return run(fd, async (db) => {
    const row = { question: s(fd, 'question'), answer: s(fd, 'answer'), sort: n(fd, 'sort') ?? 0 };
    if (!row.question || !row.answer) throw new Error('Indiquez la question et la réponse.');
    const id = s(fd, 'id');
    if (id) changed(await db.from('store_faqs').update(row).eq('id', id).select('id'));
    else must(await db.from('store_faqs').insert({ ...row, store_id: s(fd, 'store_id') }));
  }, 'Question enregistrée.');
}
export async function deleteFaq(fd) {
  return run(fd, async (db) => { changed(await db.from('store_faqs').delete().eq('id', s(fd, 'id')).select('id')); }, 'Question supprimée.');
}

// ===================== Certifications =====================
export async function addCertification(fd) {
  return run(fd, async (db) => {
    if (!s(fd, 'name') || !s(fd, 'document_path')) throw new Error('Indiquez le nom de la certification et joignez le justificatif.');
    must(await db.from('certifications').insert({
      store_id: s(fd, 'store_id'), product_id: s(fd, 'product_id'), name: s(fd, 'name'), issuer: s(fd, 'issuer'), number: s(fd, 'number'),
      valid_until: s(fd, 'valid_until'), document_path: s(fd, 'document_path'), image_path: s(fd, 'image_path'), status: 'pending',
    }));
  }, 'Certification envoyée : l’équipe Elengi Mall la vérifie avant de l’afficher.');
}
export async function deleteCertification(fd) {
  return run(fd, async (db) => {
    const rows = changed(await db.from('certifications').delete().eq('id', s(fd, 'id')).select('document_path, image_path'));
    await db.storage.from('kyc-documents').remove([rows[0].document_path]);
    if (rows[0].image_path) await db.storage.from('store-assets').remove([rows[0].image_path]);
  }, 'Certification retirée.');
}
export async function reviewCertification(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    if (status === 'rejected' && !s(fd, 'note')) throw new Error('Indiquez au vendeur la raison du refus.');
    changed(await db.from('certifications').update({ status, note: s(fd, 'note') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Décision enregistrée.');
}
export async function setTrademark(fd) {
  return run(fd, async (db) => {
    changed(await db.from('stores').update({ trademark_verified: s(fd, 'value') === 'true' }).eq('id', s(fd, 'id')).select('id'));
  }, 'Marque déposée mise à jour.');
}

// ===================== Fiche produit enrichie =====================
export async function saveProductExtras(fd) {
  return run(fd, async (db) => {
    const qty = fd.getAll('lead_qty'), days = fd.getAll('lead_days');
    const lead_times = qty.map((q, i) => ({ min_qty: Math.floor(Number(String(q).trim())), days: String(days[i] ?? '').trim() === '' ? null : Math.floor(Number(days[i])) }))
      .filter((x) => Number.isFinite(x.min_qty) && x.min_qty >= 1 && (x.days === null || (Number.isFinite(x.days) && x.days >= 0 && x.days <= 365)))
      .sort((a, b) => a.min_qty - b.min_qty);
    changed(await db.from('products').update({
      lead_times, disclaimer: s(fd, 'disclaimer'), customization_note: s(fd, 'customization_note'), featured: fd.get('featured') === 'on',
    }).eq('id', s(fd, 'id')).select('id'));
  }, 'Présentation enregistrée.');
}
export async function addVariant(fd) {
  return run(fd, async (db) => {
    if (!s(fd, 'name')) throw new Error('Nommez l’option (ex. : couleur rouge, 50 kg).');
    must(await db.from('product_variants').insert({ product_id: s(fd, 'product_id'), name: s(fd, 'name'), price: n(fd, 'price'), stock: n(fd, 'stock') ?? 0 }));
  }, 'Option ajoutée.');
}
export async function deleteVariant(fd) {
  return run(fd, async (db) => { changed(await db.from('product_variants').delete().eq('id', s(fd, 'id')).select('id')); }, 'Option supprimée.');
}

// ===================== Avis et signalements =====================
export async function replyReview(fd) {
  return run(fd, async (db) => { must(await db.rpc('reply_review', { p_review: s(fd, 'id'), p_reply: s(fd, 'reply') })); }, 'Réponse publiée.');
}
export async function moderateReview(fd) {
  return run(fd, async (db) => {
    changed(await db.from('reviews').update({ status: s(fd, 'status') }).eq('id', s(fd, 'id')).select('id'));
  }, 'Avis mis à jour.');
}
export async function handleProductReport(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const action = s(fd, 'status');
    if (action === 'withdraw') {
      if (!s(fd, 'note')) throw new Error('Indiquez au vendeur pourquoi le produit est retiré.');
      changed(await db.from('products').update({ status: 'rejected', status_note: s(fd, 'note') }).eq('id', s(fd, 'product_id')).select('id'));
    }
    changed(await db.from('product_reports').update({ status: action === 'withdraw' ? 'actioned' : action, handled_by: user.id }).eq('id', s(fd, 'id')).select('id'));
  }, 'Signalement traité.');
}

// ===================== Réglages de la fiche produit =====================
export async function savePaymentMethods(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    must(await db.from('platform_settings').upsert({ key: 'accepted_payment_methods', value: list(fd, 'methods'), updated_by: user.id, updated_at: new Date().toISOString() }));
  }, 'Moyens de paiement enregistrés.');
}
export async function saveProtection(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const keys = ['secure_payment', 'refund_policy', 'support', 'data_privacy'], langs = ['fr', 'en', 'ln', 'sw'];
    const value = Object.fromEntries(keys.map((k) => [k, {
      title: Object.fromEntries(langs.map((l) => [l, s(fd, `${k}.title.${l}`) ?? ''])),
      body: Object.fromEntries(langs.map((l) => [l, s(fd, `${k}.body.${l}`) ?? ''])),
    }]));
    if (keys.some((k) => !value[k].title.fr || !value[k].body.fr)) throw new Error('Le titre et le texte en français sont obligatoires pour chaque garantie.');
    must(await db.from('platform_settings').upsert({ key: 'order_protection', value, updated_by: user.id, updated_at: new Date().toISOString() }));
  }, 'Protection des commandes enregistrée.');
}
export async function saveSupportEmail(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const email = s(fd, 'email');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Adresse e-mail invalide.');
    must(await db.from('platform_settings').upsert({ key: 'support_email', value: email ?? '', updated_by: user.id, updated_at: new Date().toISOString() }));
  }, 'Contact du service client enregistré.');
}

// ===================== Messagerie de la boutique : assistant IA, langue, fuseau horaire =====================
export async function saveAssistant(fd) {
  return run(fd, async (db) => {
    const lang = s(fd, 'lang') || 'fr', timezone = s(fd, 'timezone');
    if (timezone && !/^[A-Za-z]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(timezone)) throw new Error('Fuseau horaire invalide.');
    changed(await db.from('stores').update({ ai_assistant: fd.get('ai_assistant') === 'on', lang, timezone }).eq('id', s(fd, 'store_id')).select('id'));
  }, 'Réglages de la messagerie enregistrés.');
}

// ===================== Coupons de la boutique =====================
const kinDate = (d, end) => (d ? `${d}T${end ? '23:59:59' : '00:00:00'}+01:00` : null); // jour entier, heure de Kinshasa
export async function createCoupon(fd) {
  return run(fd, async (db) => {
    const code = (s(fd, 'code') || '').toUpperCase().replace(/\s+/g, '-');
    if (!/^[A-Z0-9-]{4,32}$/.test(code)) throw new Error('Code : 4 à 32 caractères, lettres sans accent, chiffres ou tirets (ex. : BIENVENUE-10).');
    const type = s(fd, 'discount_type') === 'amount' ? 'amount' : 'percent';
    const value = n(fd, 'value');
    if (!value || value <= 0) throw new Error('Indiquez la valeur de la réduction.');
    if (type === 'percent' && value > 90) throw new Error('Une réduction en pourcentage ne peut pas dépasser 90 %.');
    const min = n(fd, 'min_order') ?? 0;
    if (min < 0) throw new Error('La commande minimale ne peut pas être négative.');
    const currency = s(fd, 'currency');
    if ((type === 'amount' || min > 0) && !currency) throw new Error('Choisissez la devise du montant.');
    const starts = kinDate(s(fd, 'starts_on'), false) ?? new Date().toISOString(), ends = kinDate(s(fd, 'ends_on'), true);
    if (ends && new Date(ends) <= new Date(starts)) throw new Error('La date de fin doit suivre la date de début.');
    const limit = n(fd, 'usage_limit'), perUser = n(fd, 'per_user_limit') ?? 1;
    if (limit != null && (limit < 1 || !Number.isInteger(limit))) throw new Error('Le nombre total d’utilisations doit être un entier positif.');
    if (perUser < 1 || perUser > 100 || !Number.isInteger(perUser)) throw new Error('Utilisations par acheteur : de 1 à 100.');
    must(await db.from('coupons').insert({
      store_id: s(fd, 'store_id'), code, title: s(fd, 'title'), discount_type: type, value, min_order: min, currency,
      starts_at: starts, ends_at: ends, usage_limit: limit, per_user_limit: perUser, is_public: fd.get('is_public') === 'on', is_active: true,
    }));
  }, 'Coupon créé. Les acheteurs le récupèrent sur vos fiches produit et dans leur panier.');
}
export async function setCouponActive(fd) {
  return run(fd, async (db) => {
    changed(await db.from('coupons').update({ is_active: s(fd, 'active') === 'true' }).eq('id', s(fd, 'id')).select('id'));
  }, 'Coupon mis à jour.');
}

// ===================== Suivi des colis =====================
const SHIP_STEPS = ['ready', 'picked_up', 'in_transit', 'out_for_delivery', 'delayed', 'returned', 'lost'];
export async function addShipmentEvent(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const status = s(fd, 'status');
    if (!SHIP_STEPS.includes(status)) throw new Error('Choisissez l’étape du colis.');
    const order = s(fd, 'order_id');
    let ship = must(await db.from('shipments').select('id').eq('order_id', order).maybeSingle());
    if (!ship) ship = must(await db.from('shipments').insert({ order_id: order, status }).select('id').single());
    must(await db.from('shipment_events').insert({ shipment_id: ship.id, status, location: s(fd, 'location'), note: s(fd, 'note'), created_by: user.id }));
  }, 'Étape ajoutée : l’acheteur la voit dans le suivi de sa commande et reçoit une notification.');
}

// ===================== Console : virement bancaire, assistance =====================
const BANK_FIELDS = ['beneficiary', 'bank', 'account', 'iban', 'swift', 'branch', 'currency'];
export async function saveBankDetails(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const v = Object.fromEntries(BANK_FIELDS.map((k) => [k, s(fd, k)]).filter(([, x]) => x));
    const empty = Object.keys(v).length === 0;
    if (!empty && (!v.beneficiary || !v.bank || !(v.account || v.iban))) {
      throw new Error('Indiquez au minimum le bénéficiaire, la banque et le numéro de compte ou l’IBAN.');
    }
    if (v.swift && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(v.swift.toUpperCase().replace(/\s/g, ''))) throw new Error('Code SWIFT/BIC : 8 ou 11 caractères.');
    if (v.swift) v.swift = v.swift.toUpperCase().replace(/\s/g, '');
    // false = pas de coordonnées : l'application l'indique à l'acheteur au lieu d'afficher un virement incomplet
    must(await db.from('platform_settings').upsert({ key: 'bank_transfer_details', value: empty ? false : v, updated_by: user.id, updated_at: new Date().toISOString() }));
    return { ok: empty ? 'Coordonnées retirées : l’application n’affiche plus de virement.' : 'Coordonnées bancaires enregistrées : elles s’affichent aux acheteurs à l’étape du paiement.' };
  });
}
export async function replySupport(fd) {
  return run(fd, async (db) => {
    const user = await me(db);
    const body = s(fd, 'body');
    if (!body) throw new Error('Écrivez votre réponse.');
    must(await db.from('support_messages').insert({ ticket_id: s(fd, 'ticket_id'), sender_id: user.id, body: body.slice(0, 4000) }));
    await db.from('support_tickets').update({ assigned_to: user.id }).eq('id', s(fd, 'ticket_id')).is('assigned_to', null);
  }, 'Réponse envoyée : la personne la reçoit dans l’application.');
}
export async function setTicketStatus(fd) {
  return run(fd, async (db) => {
    const status = s(fd, 'status');
    if (!['open', 'pending', 'closed'].includes(status)) throw new Error('Statut inconnu.');
    changed(await db.from('support_tickets').update({ status, updated_at: new Date().toISOString() }).eq('id', s(fd, 'id')).select('id'));
  }, 'Ticket mis à jour.');
}

// ===================== Retraits des vendeurs (0019) =====================
// Toutes les règles d'argent sont tenues par la base : propriétaire seul, délai de 72 heures sur un nouveau compte,
// une demande ouverte par devise, référence du virement obligatoire et seconde validation au-delà du seuil.
const money = (v, cur) => {
  try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(Number(v)); }
  catch { return `${v} ${cur}`; }
};
export async function addPayoutAccount(fd) {
  return run(fd, async (db) => {
    const kind = s(fd, 'kind');
    const holder = s(fd, 'holder');
    if (!holder || holder.length < 2) throw new Error('Indiquez le titulaire du compte, au nom de l’entreprise ou du gérant.');
    let swift = null;
    if (kind === 'bank') {
      if (!s(fd, 'bank_name')) throw new Error('Indiquez le nom de la banque.');
      if (!s(fd, 'account_number')) throw new Error('Indiquez le numéro de compte ou l’IBAN.');
      swift = s(fd, 'swift')?.toUpperCase().replace(/\s/g, '') || null;
      if (swift && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(swift)) throw new Error('Code SWIFT/BIC : 8 ou 11 lettres et chiffres.');
    } else if (kind === 'mobile_money') {
      if (!['mpesa', 'airtel_money', 'orange_money', 'afrimoney'].includes(s(fd, 'operator'))) throw new Error('Choisissez l’opérateur Mobile Money.');
      if (!s(fd, 'phone')) throw new Error('Indiquez le numéro Mobile Money.');
    } else {
      throw new Error('Choisissez un compte bancaire ou un compte Mobile Money.');
    }
    must(await db.rpc('add_payout_account', {
      p_store: s(fd, 'store_id'), p_kind: kind, p_holder: holder,
      p_bank_name: kind === 'bank' ? s(fd, 'bank_name') : null, p_account_number: kind === 'bank' ? s(fd, 'account_number') : null, p_swift: swift,
      p_operator: kind === 'mobile_money' ? s(fd, 'operator') : null, p_phone: kind === 'mobile_money' ? s(fd, 'phone') : null,
      p_currency: s(fd, 'currency'),
    }));
  }, 'Compte ajouté. Par sécurité, il devient utilisable dans 72 heures ; toute l’équipe de la boutique a reçu une notification.');
}
export async function removePayoutAccount(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('remove_payout_account', { p_account: s(fd, 'id') }));
  }, 'Compte supprimé : il ne peut plus recevoir de retrait.');
}
export async function requestWithdrawal(fd) {
  return run(fd, async (db) => {
    const account = s(fd, 'account_id');
    if (!account) throw new Error('Choisissez le compte qui reçoit l’argent.');
    const r = must(await db.rpc('request_withdrawal', { p_account: account, p_currency: s(fd, 'currency') }));
    return { ok: `Demande de retrait envoyée : ${money(r.amount, r.currency)}. Vous recevez une notification avec la référence du virement dès qu’il est fait.` };
  });
}
export async function cancelWithdrawal(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('cancel_withdrawal', { p_request: s(fd, 'id') }));
  }, 'Demande annulée : le montant redevient disponible.');
}
export async function payWithdrawal(fd) {
  return run(fd, async (db) => {
    const r = must(await db.rpc('withdrawal_pay', { p_request: s(fd, 'id'), p_reference: s(fd, 'reference') }));
    return { ok: r?.paid ? 'Retrait payé : le vendeur reçoit une notification avec la référence du virement.' : 'Référence enregistrée : une seconde personne doit valider avant que le retrait soit marqué payé.' };
  });
}
export async function decideWithdrawal(fd) {
  return run(fd, async (db) => {
    const approve = s(fd, 'decision') === 'approve';
    must(await db.rpc('withdrawal_decide', { p_request: s(fd, 'id'), p_approve: approve, p_note: s(fd, 'note') }));
    return { ok: approve ? 'Retrait validé et marqué payé.' : 'Paiement refusé : la demande revient dans « À payer » avec votre motif.' };
  });
}
export async function resolvePaymentAttention(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('resolve_payment_attention', { p_attempt: s(fd, 'id'), p_note: s(fd, 'note') }));
  }, 'Vérification notée : elle reste visible dans le journal d’audit.');
}

// ===================== Monétisation (migration 0023) =====================
// Taux saisis en pourcentage dans la console, enregistrés en fraction (5 % → 0,05) par la base, sans flottant côté serveur.
const pctToRate = (fd, k) => {
  const v = n(fd, k);
  if (v == null) throw new Error('Saisissez le taux en pourcentage.');
  if (v < 0 || v > 50) throw new Error('Le taux doit être entre 0 et 50 %.');
  return Number((v / 100).toFixed(5));
};
const dt = (fd, k) => {
  const v = s(fd, k);
  if (!v) return null;
  const d = new Date(`${v}${v.length <= 16 ? ':00' : ''}+01:00`);  // saisie à l'heure de Kinshasa
  if (Number.isNaN(d.getTime())) throw new Error('Date invalide.');
  return d.toISOString();
};
export async function saveCommissionRule(fd) {
  return run(fd, async (db) => {
    const scope = s(fd, 'scope');
    const target = scope === 'plan' ? s(fd, 'plan_key') : scope === 'category' ? s(fd, 'category_id')
      : scope === 'store' ? s(fd, 'store_id') : scope === 'product' ? s(fd, 'product_id') : null;
    if (scope !== 'b2b' && !target) throw new Error('Choisissez à quoi s’applique la règle.');
    must(await db.rpc('commission_rule_save', {
      p_scope: scope, p_target: target, p_rate: pctToRate(fd, 'rate'), p_starts_at: dt(fd, 'starts_at'), p_ends_at: dt(fd, 'ends_at'),
      p_priority: n(fd, 'priority'), p_b2b_only: fd.get('b2b_only') === 'on', p_is_promo: fd.get('is_promo') === 'on',
      p_label: s(fd, 'label'), p_contract_ref: s(fd, 'contract_ref'), p_replaces: s(fd, 'replaces'),
    }));
  }, 'Règle de commission enregistrée. Les commandes déjà payées gardent leur taux.');
}
export async function endCommissionRule(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('commission_rule_end', { p_rule: s(fd, 'id'), p_at: dt(fd, 'at') }));
  }, 'Règle terminée. Elle reste dans l’historique.');
}
export async function saveSellerPlan(fd) {
  return run(fd, async (db) => {
    const int = (k) => { const v = n(fd, k); if (v != null && (!Number.isInteger(v) || v < 0)) throw new Error('Saisissez un nombre entier positif.'); return v; };
    const features = String(fd.get('features') || '').split('\n').map((x) => x.trim()).filter(Boolean);
    must(await db.rpc('seller_plan_save', {
      p_key: s(fd, 'key'), p_name: { fr: s(fd, 'name_fr'), en: s(fd, 'name_en') || s(fd, 'name_fr') },
      p_price_month: n(fd, 'price_month') ?? 0, p_price_year: n(fd, 'price_year'), p_currency: s(fd, 'currency') || 'USD',
      p_limits: { max_products: int('max_products'), max_team: int('max_team') }, p_features: features,
      p_is_public: fd.get('is_public') === 'on', p_is_active: fd.get('is_active') === 'on', p_tier: int('tier'), p_sort: int('sort'),
    }));
  }, 'Formule enregistrée.');
}
export async function setStorePlan(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('store_set_plan', { p_store: s(fd, 'store_id'), p_plan: s(fd, 'plan_key'), p_note: s(fd, 'note') }));
  }, 'Formule de la boutique modifiée.');
}

// ===================== Abonnements des vendeurs (migration 0024) =====================
// Le prix vient toujours de la formule, côté base ; aucune action ici ne prélève d'argent.
export async function subscribePlan(fd) {
  return run(fd, async (db) => {
    const period = s(fd, 'period') === 'year' ? 'year' : 'month';
    const r = must(await db.rpc('subscribe_plan', { p_store: s(fd, 'store_id'), p_plan: s(fd, 'plan_key'), p_period: period }));
    return { ok: `Facture ${r.number} créée. Votre formule s’active dès que l’équipe Elengi Mall a reçu le paiement.` };
  });
}
export async function cancelSubscription(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('cancel_subscription', { p_store: s(fd, 'store_id') }));
  }, 'Abonnement annulé : votre formule reste active jusqu’à la fin de la période payée.');
}
export async function resumeSubscription(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('resume_subscription', { p_store: s(fd, 'store_id') }));
  }, 'Abonnement repris : il sera renouvelé à l’échéance après paiement.');
}
export async function voidSubscriptionInvoice(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('void_subscription_invoice', { p_invoice: s(fd, 'invoice_id'), p_reason: s(fd, 'reason') }));
  }, 'Facture annulée.');
}
const SUB_METHODS = ['bank_transfer', 'mobile_money', 'mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'other'];
export async function confirmSubscriptionPayment(fd) {
  return run(fd, async (db) => {
    const method = SUB_METHODS.includes(s(fd, 'method')) ? s(fd, 'method') : 'bank_transfer';
    const amount = n(fd, 'amount');
    if (amount == null) throw new Error('Saisissez le montant reçu.');
    must(await db.rpc('confirm_subscription_payment', { p_invoice: s(fd, 'invoice_id'), p_reference: s(fd, 'reference'), p_amount: amount, p_method: method }));
  }, 'Paiement enregistré : la formule de la boutique est active.');
}

// ===================== Elengi Ads (migration 0025) =====================
// Crédit prépayé : rien n'est prélevé ici ; les montants et tarifs sont contrôlés par la base.
export async function requestAdTopup(fd) {
  return run(fd, async (db) => {
    const amount = n(fd, 'amount');
    if (amount == null) throw new Error('Saisissez le montant de la recharge.');
    const r = must(await db.rpc('ads_topup_request', { p_store: s(fd, 'store_id'), p_amount: amount, p_currency: 'USD' }));
    return { ok: `Recharge ${r.number} créée. Le crédit est ajouté dès que l’équipe Elengi Mall a reçu le paiement.` };
  });
}
export async function voidAdTopup(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('ads_topup_void', { p_topup: s(fd, 'topup_id'), p_reason: s(fd, 'reason') }));
  }, 'Recharge annulée.');
}
export async function confirmAdTopup(fd) {
  return run(fd, async (db) => {
    const method = SUB_METHODS.includes(s(fd, 'method')) ? s(fd, 'method') : 'bank_transfer';
    const amount = n(fd, 'amount');
    if (amount == null) throw new Error('Saisissez le montant reçu.');
    must(await db.rpc('ads_topup_confirm', { p_topup: s(fd, 'topup_id'), p_reference: s(fd, 'reference'), p_amount: amount, p_method: method }));
  }, 'Paiement enregistré : le crédit publicitaire de la boutique est ajouté.');
}
export async function saveAdCampaign(fd) {
  return run(fd, async (db) => {
    const billing = s(fd, 'billing');
    const flat = ['daily', 'weekly', 'monthly'].includes(billing);
    const keywords = String(fd.get('keywords') || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const id = must(await db.rpc('ads_campaign_save', {
      p_id: s(fd, 'id'), p_store: s(fd, 'store_id'), p_placement: s(fd, 'placement'), p_billing: billing,
      p_starts: dt(fd, 'starts_at'), p_ends: dt(fd, 'ends_at'),
      p_budget: flat ? null : n(fd, 'budget'), p_bid: flat ? null : n(fd, 'bid'), p_daily_budget: flat ? null : n(fd, 'daily_budget'),
      p_product: s(fd, 'product_id'), p_category: s(fd, 'category_id'), p_keywords: keywords,
      p_title: s(fd, 'title'), p_image_path: s(fd, 'image_path'), p_name: s(fd, 'name'),
    }));
    if (fd.get('banner_extras') === '1') {
      must(await db.rpc('ads_campaign_extras', { p_id: id, p_subtitle: s(fd, 'subtitle'), p_cta: s(fd, 'cta_label'), p_video_path: s(fd, 'video_path'), p_bg: s(fd, 'bg_color') }));
    }
    if (fd.get('submit') === '1') must(await db.rpc('ads_campaign_submit', { p_id: id }));
    return { ok: fd.get('submit') === '1' ? 'Campagne envoyée : l’équipe Elengi Mall la valide avant diffusion. Son budget est réservé sur votre crédit.' : 'Brouillon enregistré.' };
  });
}
export async function submitAdCampaign(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('ads_campaign_submit', { p_id: s(fd, 'id') }));
  }, 'Campagne envoyée : l’équipe Elengi Mall la valide avant diffusion.');
}
export async function setAdCampaign(fd) {
  const action = s(fd, 'action');
  const msg = { pause: 'Campagne en pause.', resume: 'Campagne relancée.', end: 'Campagne arrêtée : le budget non dépensé revient au crédit publicitaire.' }[action] ?? 'Modification enregistrée.';
  return run(fd, async (db) => {
    must(await db.rpc('ads_campaign_set', { p_id: s(fd, 'id'), p_action: action, p_reason: s(fd, 'reason') }));
  }, msg);
}
// Boost (migration 0031)
export async function discardBoost(fd) {
  return run(fd, async (db) => { must(await db.rpc('boost_discard', { p_id: s(fd, 'id') })); }, 'Boost supprimé.');
}
export async function bulkAds(fd) {
  const action = s(fd, 'action');
  const verb = { approve: ['acceptée', 'acceptées'], reject: ['refusée', 'refusées'], pause: ['suspendue', 'suspendues'], resume: ['relancée', 'relancées'], end: ['retirée', 'retirées'] }[action];
  return run(fd, async (db) => {
    const ids = fd.getAll('ids').map(String).filter(Boolean);
    if (!verb) throw new Error('Action inconnue.');
    if (!ids.length) throw new Error('Cochez au moins une publicité.');
    if (action === 'reject' && !s(fd, 'reason')) throw new Error('Indiquez le motif du refus : il est envoyé au vendeur.');
    const r = must(await db.rpc('admin_ads_bulk', { p_ids: ids, p_action: action, p_reason: s(fd, 'reason') }));
    const err = r.errors ?? [];
    if (!r.done && err.length) throw new Error(err[0].error);
    return { ok: `${r.done} publicité${r.done > 1 ? 's' : ''} ${verb[r.done > 1 ? 1 : 0]}.${err.length ? ` ${err.length} non traitée${err.length > 1 ? 's' : ''} : ${err[0].name ?? ''} (${err[0].error}).` : ''}` };
  });
}
export async function saveBoostSettings(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('boost_settings_save', { p_enabled: fd.get('enabled') === 'on', p_cpc: n(fd, 'cpc'), p_cpm: n(fd, 'cpm'), p_min_daily: n(fd, 'min_daily'), p_max_daily: n(fd, 'max_daily'),
      p_max_days: Math.round(n(fd, 'max_days') ?? 0), p_auto: fd.get('auto') === 'on', p_manual_above: n(fd, 'manual_above') ?? 0, p_frequency: Math.round(n(fd, 'frequency') ?? 0) }));
  }, 'Réglages du Boost enregistrés : ils s’appliquent aux nouveaux boosts.');
}
export async function reviewAdCampaign(fd) {
  const approve = fd.get('decision') === 'approve';
  return run(fd, async (db) => {
    must(await db.rpc('ads_campaign_review', { p_id: s(fd, 'id'), p_approve: approve, p_reason: s(fd, 'reason') }));
  }, approve ? 'Campagne acceptée : elle est diffusée entre ses dates.' : 'Campagne refusée : le vendeur est prévenu.');
}
export async function saveAdPlacement(fd) {
  return run(fd, async (db) => {
    const billing = ['cpc', 'cpm', 'daily', 'weekly', 'monthly'].filter((b) => fd.get(`b_${b}`) === 'on');
    const int = (k) => { const v = n(fd, k); if (v != null && (!Number.isInteger(v) || v < 1)) throw new Error('Saisissez un nombre entier positif.'); return v; };
    must(await db.rpc('ad_placement_save', {
      p_key: s(fd, 'key'), p_name_fr: s(fd, 'name_fr'), p_billing: billing,
      p_min_cpc: n(fd, 'min_cpc'), p_min_cpm: n(fd, 'min_cpm'), p_rate_daily: n(fd, 'rate_daily'), p_rate_weekly: n(fd, 'rate_weekly'),
      p_rate_monthly: n(fd, 'rate_monthly'), p_max_slots: int('max_slots'), p_per_request: int('per_request'),
      p_is_active: fd.get('is_active') === 'on', p_description: s(fd, 'description'),
    }));
  }, 'Emplacement enregistré.');
}

// ============ Livraison Elengi (migration 0026) ============
const csv = (fd, k) => (s(fd, k) ?? '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

export async function saveDeliverySettings(fd) {
  return run(fd, async (db) => {
    const days = n(fd, 'release_days');
    if (days == null || !Number.isInteger(days)) throw new Error('Indiquez un nombre de jours entier.');
    must(await db.rpc('delivery_settings_save', { p_enabled: fd.get('enabled') === 'on', p_release_days: days }));
  }, 'Réglages de livraison enregistrés.');
}

export async function saveDeliveryZone(fd) {
  return run(fd, async (db) => {
    if (!s(fd, 'name')) throw new Error('Donnez un nom à la zone.');
    must(await db.rpc('delivery_zone_save', {
      p_id: s(fd, 'id'), p_country: s(fd, 'country') ?? 'CD', p_city: s(fd, 'city'), p_commune: s(fd, 'commune'),
      p_name: s(fd, 'name'), p_distance_km: n(fd, 'distance_km') ?? 0, p_is_active: fd.get('is_active') === 'on', p_sort: n(fd, 'sort') ?? 0,
    }));
  }, 'Zone enregistrée.');
}

export async function saveDeliveryRate(fd) {
  return run(fd, async (db) => {
    if (n(fd, 'base_price') == null) throw new Error('Indiquez le prix de base.');
    if (n(fd, 'cost_value') == null) throw new Error('Indiquez le coût du transporteur.');
    must(await db.rpc('delivery_rate_save', {
      p_id: s(fd, 'id'), p_zone: s(fd, 'zone_id'), p_service: s(fd, 'service'), p_currency: s(fd, 'currency'),
      p_base: n(fd, 'base_price'), p_per_kg: n(fd, 'per_kg') ?? 0, p_per_km: n(fd, 'per_km') ?? 0, p_min: n(fd, 'min_price') ?? 0,
      p_max_weight: n(fd, 'max_weight_kg'), p_cost_mode: s(fd, 'cost_mode'), p_cost_value: n(fd, 'cost_value'),
      p_lead_min: n(fd, 'lead_min_days') ?? 0, p_lead_max: n(fd, 'lead_max_days') ?? 1, p_is_active: fd.get('is_active') === 'on',
    }));
  }, 'Tarif enregistré.');
}

export async function saveDeliveryPartner(fd) {
  return run(fd, async (db) => {
    const services = ['standard', 'express', 'international'].filter((k) => fd.get(`svc_${k}`) === 'on');
    const mode = s(fd, 'cost_mode');
    must(await db.rpc('delivery_partner_save', {
      p_id: s(fd, 'id'), p_kind: s(fd, 'kind'), p_name: s(fd, 'name'), p_email: s(fd, 'email'), p_phone: s(fd, 'phone'),
      p_cities: csv(fd, 'cities'), p_services: services, p_status: s(fd, 'status') ?? 'active',
      p_cost_mode: mode || null, p_cost_value: mode ? n(fd, 'cost_value') : null, p_note: s(fd, 'note'),
    }));
  }, 'Partenaire enregistré.');
}

export async function assignDelivery(fd) {
  return run(fd, async (db) => {
    if (!s(fd, 'partner_id')) throw new Error('Choisissez un livreur.');
    must(await db.rpc('delivery_assign', { p_order: s(fd, 'order_id'), p_partner: s(fd, 'partner_id') }));
  }, 'Course confiée au livreur.');
}

// Étape de course (livreur affecté). La photo de remise est envoyée avant, depuis le navigateur.
export async function deliveryStep(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('delivery_update', {
      p_shipment: s(fd, 'shipment_id'), p_status: s(fd, 'status'), p_note: s(fd, 'note'), p_location: s(fd, 'location'),
      p_proof_path: s(fd, 'proof_path'),
    }));
  }, 'Course mise à jour.');
}

export async function addDeliveryAccount(fd) {
  return run(fd, async (db) => {
    const kind = s(fd, 'kind');
    if (kind === 'mobile_money' && !['mpesa', 'airtel_money', 'orange_money', 'afrimoney'].includes(s(fd, 'operator'))) {
      throw new Error('Choisissez l’opérateur Mobile Money.');
    }
    must(await db.rpc('delivery_payout_account_add', {
      p_kind: kind, p_holder: s(fd, 'holder'), p_bank_name: s(fd, 'bank_name'), p_account_number: s(fd, 'account_number'),
      p_operator: s(fd, 'operator'), p_phone: s(fd, 'phone'), p_currency: s(fd, 'currency'),
    }));
  }, 'Compte ajouté : il sera utilisable dans 72 heures.');
}

export async function removeDeliveryAccount(fd) {
  return run(fd, async (db) => { must(await db.rpc('delivery_payout_account_remove', { p_account: s(fd, 'account_id') })); }, 'Compte retiré.');
}

export async function requestDeliveryWithdrawal(fd) {
  return run(fd, async (db) => {
    const r = must(await db.rpc('delivery_withdrawal_request', { p_account: s(fd, 'account_id'), p_currency: s(fd, 'currency') }));
    return { ok: `Demande de retrait envoyée : ${r.amount} ${r.currency}.` };
  });
}

export async function cancelDeliveryWithdrawal(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('delivery_withdrawal_cancel', { p_withdrawal: s(fd, 'withdrawal_id'), p_note: s(fd, 'note') }));
  }, 'Demande de retrait annulée.');
}

export async function payDeliveryWithdrawal(fd) {
  return run(fd, async (db) => {
    must(await db.rpc('delivery_withdrawal_pay', { p_withdrawal: s(fd, 'withdrawal_id'), p_reference: s(fd, 'reference') }));
  }, 'Retrait enregistré comme payé.');
}

// ---------- Bureaux de retrait et liens de paiement (migration 0028) ----------
export async function saveOffice(fd) {
  return run(fd, async (db) => {
    const row = {
      name: s(fd, 'name'), city: s(fd, 'city'), commune: s(fd, 'commune'), street: s(fd, 'street'),
      details: s(fd, 'details'), phone: s(fd, 'phone'), hours: s(fd, 'hours'), updated_at: new Date().toISOString(),
    };
    if (!row.name || !row.city || !row.street) throw new Error('Nom, ville et adresse du bureau sont requis.');
    const id = s(fd, 'id');
    if (id) changed(await db.from('store_offices').update(row).eq('id', id).select('id'));
    else must(await db.from('store_offices').insert({ ...row, store_id: s(fd, 'store_id') }));
  }, 'Bureau enregistré.');
}

export async function setOfficeActive(fd) {
  return run(fd, async (db) => {
    changed(await db.from('store_offices').update({ is_active: s(fd, 'active') === '1', updated_at: new Date().toISOString() })
      .eq('id', s(fd, 'id')).select('id'));
  }, 'Bureau mis à jour.');
}

export async function createPaymentLink(fd) {
  return run(fd, async (db) => {
    const products = fd.getAll('product_id'); const qtys = fd.getAll('quantity'); const prices = fd.getAll('price'); const descs = fd.getAll('description');
    const items = [];
    for (let i = 0; i < qtys.length; i++) {
      const pid = String(products[i] ?? '').trim(); const desc = String(descs[i] ?? '').trim();
      const qty = String(qtys[i] ?? '').trim(); const price = String(prices[i] ?? '').trim().replace(/\s/g, '').replace(',', '.');
      if (!pid && !desc) continue;
      if (!/^\d{1,7}$/.test(qty) || Number(qty) < 1) throw new Error(`Ligne ${i + 1} : quantité invalide.`);
      if (price && !/^\d{1,10}(\.\d{1,2})?$/.test(price)) throw new Error(`Ligne ${i + 1} : prix invalide.`);
      if (!pid && !price) throw new Error(`Ligne ${i + 1} : indiquez votre prix pour un article hors catalogue.`);
      items.push({ ...(pid ? { product_id: pid } : {}), ...(desc ? { description: desc } : {}), quantity: Number(qty), ...(price ? { price } : {}) });
    }
    if (!items.length) throw new Error('Ajoutez au moins un article.');
    const deliver = fd.get('deliver') === '1';
    const fee = deliver ? n(fd, 'delivery_fee') : null;
    if (deliver && (fee == null || fee < 0)) throw new Error('Indiquez le prix de la livraison calculé pour ce client (0 si offerte).');
    const sd = s(fd, 'ship_days');
    if (sd != null && !/^\d{1,3}$/.test(sd)) throw new Error('Délai d’expédition : un nombre de jours, de 0 à 120.');
    const shipDays = sd == null ? null : Number(sd);
    const conv = s(fd, 'conversation_id');
    if (conv && !/^[0-9a-f-]{36}$/i.test(conv)) throw new Error('Discussion invalide.');
    const r = must(await db.rpc('payment_link_create', {
      p_store: s(fd, 'store_id'), p_items: items, p_delivery_fee: fee, p_pickup: fd.get('pickup') === '1',
      p_offices: fd.getAll('office_id').map(String).filter(Boolean), p_note: s(fd, 'note'),
      p_days: Number(s(fd, 'days') ?? 7), p_currency: s(fd, 'currency'),
      p_ship_days: shipDays, p_shipping_method: s(fd, 'shipping_method'), p_conversation: conv,
    }));
    if (conv) return { go: `/vendeur/messages/${conv}?ok=${encodeURIComponent('Commande envoyée dans la discussion : le client peut payer depuis la carte.')}` };
    return { go: `/vendeur/liens?ok=${encodeURIComponent('Lien de paiement créé : copiez-le et envoyez-le à votre client.')}&lien=${r.token}` };
  });
}

export async function sendPaymentLink(fd) {
  return run(fd, async (db) => {
    const conv = s(fd, 'conversation_id');
    if (!conv) throw new Error('Choisissez la discussion du client.');
    must(await db.rpc('payment_link_send', { p_link: s(fd, 'id'), p_conversation: conv }));
    return { go: `/vendeur/messages/${conv}?ok=${encodeURIComponent('Commande envoyée dans la discussion.')}` };
  });
}

export async function cancelPaymentLink(fd) {
  return run(fd, async (db) => { must(await db.rpc('payment_link_cancel', { p_link: s(fd, 'id') })); }, 'Lien annulé.');
}

export async function acceptPaymentLink(fd) {
  return run(fd, async (db) => {
    const token = s(fd, 'token');
    if (!/^[0-9a-f]{32}$/.test(token ?? '')) throw new Error('Lien invalide.');
    const choice = s(fd, 'choice');
    must(await db.rpc('payment_link_accept', {
      p_token: token, p_choice: choice, p_office: choice === 'pickup' ? s(fd, 'office_id') : null,
      p_address: { full_name: s(fd, 'full_name'), phone: s(fd, 'phone'), city: s(fd, 'city'), commune: s(fd, 'commune'),
                   street: s(fd, 'street'), details: s(fd, 'details') },
    }));
    return { go: `/lien/${token}?ok=${encodeURIComponent('Commande prête : choisissez votre moyen de paiement.')}` };
  });
}
