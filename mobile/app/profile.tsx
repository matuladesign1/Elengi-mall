// Mon profil : photo, identité, contact, type de compte, entreprise, informations fiscales et préférences
// d'approvisionnement. Les coordonnées restent privées (jamais visibles des vendeurs ni des autres acheteurs).
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { publicUrl, uid as newId, uploadFile } from '@/lib/media';
import { pick, useApp } from '@/lib/app';
import { Avatar, Card, PrimaryButton, sx, toast } from '@/components';
import { Sheet, flag } from '@/shop';
import { brandLabel, useSavedCards } from '@/payments';
import { C, R, fs, sz } from '@/theme';
import { Text, TextInput } from '@/text';
import { PayLogo, PayLogos } from '@/paylogo';

const ROLES = ['buyer', 'reseller', 'retailer', 'manufacturer', 'individual', 'other'];
const FREQ = ['weekly', 'monthly', 'quarterly', 'yearly', 'occasional'];
const BUDGET = ['lt_1k', '1k_10k', '10k_100k', '100k_1m', 'gt_1m'];

function Choices({ items, value, onPick, label }: { items: string[]; value: string | null; onPick: (v: string) => void; label: (k: string) => string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((k) => (
        <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="radio" accessibilityState={{ selected: value === k }}
          style={{ borderRadius: R.pill, borderWidth: 1, borderColor: value === k ? C.brand : C.line, backgroundColor: value === k ? C.blush : C.white, paddingHorizontal: 12, paddingVertical: 7 }}>
          <Text style={{ color: value === k ? C.brand : C.text, fontWeight: '700', fontSize: fs(13.5) }}>{label(k)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Field({ label, value, onChange, ...props }: { label: string; value: string; onChange: (v: string) => void; [k: string]: any }) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={sx.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholderTextColor={C.muted} style={sx.input} {...props} />
    </View>
  );
}

export default function Profile() {
  const { t, lang, userId, session, profile, reloadProfile, countries } = useApp();
  const [p, setP] = useState<any>(null);
  const [priv, setPriv] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [countrySheet, setCountrySheet] = useState(false);
  const { cards } = useSavedCards(userId);

  useEffect(() => {
    if (!userId) { router.replace('/login'); return; }
    setP({ full_name: profile?.full_name ?? '', city: profile?.city ?? '', country_code: profile?.country_code ?? 'CD', account_type: profile?.account_type ?? 'individual', company_name: profile?.company_name ?? '', avatar_path: profile?.avatar_path ?? null });
    supabase.from('user_private').select('phone, company_role, company_address, tax_info, sourcing_frequency, sourcing_budget').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setPriv({ phone: data?.phone ?? '', company_role: data?.company_role ?? null, company_address: data?.company_address ?? '', tax_info: data?.tax_info ?? {}, sourcing_frequency: data?.sourcing_frequency ?? null, sourcing_budget: data?.sourcing_budget ?? null }));
  }, [userId, profile?.id]);
  if (!p || !priv) return null;

  const set = (k: string, v: any) => setP((x: any) => ({ ...x, [k]: v }));
  const setPv = (k: string, v: any) => setPriv((x: any) => ({ ...x, [k]: v }));
  const setTax = (k: string, v: string) => setPriv((x: any) => ({ ...x, tax_info: { ...(x.tax_info ?? {}), [k]: v } }));

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    const a = res.assets?.[0];
    if (res.canceled || !a) return;
    setPhoto(true);
    try {
      const path = await uploadFile('avatars', `${userId}/avatar-${newId()}.jpg`, a.uri, a.mimeType ?? 'image/jpeg');
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId);
      if (error) throw error;
      set('avatar_path', path); reloadProfile(); toast(t('photo_updated'));
    } catch (e: any) { toast(e.message ?? t('error'), 'error'); }
    setPhoto(false);
  }
  async function save() {
    setBusy(true);
    const tax = Object.fromEntries(Object.entries(priv.tax_info ?? {}).map(([k, v]) => [k, String(v ?? '').trim()]).filter(([, v]) => v));
    const [a, b] = await Promise.all([
      supabase.from('profiles').update({
        full_name: p.full_name.trim() || null, city: p.city.trim() || null, country_code: p.country_code, account_type: p.account_type,
        company_name: p.account_type === 'business' ? p.company_name.trim() || null : null,
      }).eq('id', userId),
      supabase.from('user_private').update({
        phone: priv.phone.trim() || null, company_role: priv.company_role, company_address: priv.company_address.trim() || null, tax_info: tax,
        sourcing_frequency: priv.sourcing_frequency, sourcing_budget: priv.sourcing_budget,
      }).eq('user_id', userId),
    ]);
    setBusy(false);
    const err = a.error ?? b.error;
    if (err) return toast(err.message, 'error');
    reloadProfile(); toast(t('saved'));
  }

  const business = p.account_type === 'business';
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', paddingVertical: 18, gap: 8 }}>
        <Pressable onPress={pickPhoto} disabled={photo} accessibilityRole="button" accessibilityLabel={t('change_photo')}>
          <Avatar uri={publicUrl('avatars', p.avatar_path)} name={p.full_name || session?.user.email} size={92} />
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.white }}>
            <Ionicons name={photo ? 'hourglass-outline' : 'camera'} size={15} color={C.white} />
          </View>
        </Pressable>
        <Text style={sx.small}>{t('member_since', new Date(profile?.created_at ?? Date.now()).getFullYear())}</Text>
      </View>

      <Card title={t('personal_info')}>
        <Field label={t('full_name')} value={p.full_name} onChange={(v) => set('full_name', v)} autoComplete="name" />
        <View style={{ gap: 5 }}>
          <Text style={sx.label}>{t('email')}</Text>
          <Pressable onPress={() => router.push('/settings/security')} style={[sx.input, { flexDirection: 'row', alignItems: 'center' }]}>
            <Text style={{ flex: 1, color: C.ink, fontSize: fs(16) }} numberOfLines={1}>{session?.user.email}</Text>
            <Text style={{ color: C.brand, fontWeight: '700' }}>{t('edit')}</Text>
          </Pressable>
        </View>
        <Field label={t('phone')} value={priv.phone} onChange={(v) => setPv('phone', v)} keyboardType="phone-pad" autoComplete="tel" placeholder="+243 …" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={sx.label}>{t('country')}</Text>
            <Pressable onPress={() => setCountrySheet(true)} style={[sx.input, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
              <Text style={{ fontSize: fs(18) }}>{flag(p.country_code)}</Text>
              <Text style={{ flex: 1, color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{pick(countries.find((c) => c.code === p.country_code)?.name, lang) || p.country_code}</Text>
              <Ionicons name="chevron-down" size={16} color={C.muted} />
            </Pressable>
          </View>
          <View style={{ flex: 1 }}><Field label={t('city')} value={p.city} onChange={(v) => set('city', v)} /></View>
        </View>
      </Card>

      <Card title={t('payment_methods')}>
        <Pressable onPress={() => router.push('/payment-methods')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: sz(40), height: sz(40), borderRadius: 11, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="card" size={sz(20)} color={C.brand} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            {cards?.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${brandLabel(cards[0].brand)} ${t('card_ending', cards[0].last4)}`}>
                <PayLogo id={cards[0].brand} h={18} />
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('card_ending', cards[0].last4)}</Text>
              </View>
            ) : <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15.5) }}>{t('add_card')}</Text>}
            {cards?.length ? <Text style={sx.small}>{`${t('saved_cards')} : ${cards.length}`}</Text> : <PayLogos ids={['visa', 'mastercard', 'amex']} h={15} />}
          </View>
          <Ionicons name="chevron-forward" size={sz(18)} color={C.faint} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="lock-closed" size={sz(13)} color={C.good} />
          <Text style={[sx.small, { flex: 1 }]}>{t('pay_secure_note')}</Text>
        </View>
      </Card>

      <Card title={t('account_type')}>
        <Choices items={['individual', 'business']} value={p.account_type} onPick={(v) => set('account_type', v)} label={(k) => t(`acct_${k}`)} />
        {business && (
          <>
            <Field label={t('company_name')} value={p.company_name} onChange={(v) => set('company_name', v)} />
            <Text style={sx.label}>{t('company_role')}</Text>
            <Choices items={ROLES} value={priv.company_role} onPick={(v) => setPv('company_role', v)} label={(k) => t(`role_${k}`)} />
            <Field label={t('company_address')} value={priv.company_address} onChange={(v) => setPv('company_address', v)} multiline />
          </>
        )}
      </Card>

      {business && (
        <Card title={t('tax_info')}>
          <Text style={sx.small}>{t('tax_info_sub')}</Text>
          <Field label="NIF" value={priv.tax_info?.nif ?? ''} onChange={(v) => setTax('nif', v)} autoCapitalize="characters" />
          <Field label="RCCM" value={priv.tax_info?.rccm ?? ''} onChange={(v) => setTax('rccm', v)} autoCapitalize="characters" />
          <Field label={t('national_id')} value={priv.tax_info?.id_nat ?? ''} onChange={(v) => setTax('id_nat', v)} autoCapitalize="characters" />
          <Field label={t('vat_number')} value={priv.tax_info?.vat ?? ''} onChange={(v) => setTax('vat', v)} autoCapitalize="characters" />
        </Card>
      )}

      <Card title={t('sourcing_prefs')}>
        <Text style={sx.small}>{t('sourcing_prefs_sub')}</Text>
        <Text style={sx.label}>{t('sourcing_frequency')}</Text>
        <Choices items={FREQ} value={priv.sourcing_frequency} onPick={(v) => setPv('sourcing_frequency', v)} label={(k) => t(`freq_${k}`)} />
        <Text style={sx.label}>{t('sourcing_budget')}</Text>
        <Choices items={BUDGET} value={priv.sourcing_budget} onPick={(v) => setPv('sourcing_budget', v)} label={(k) => t(`budget_${k}`)} />
      </Card>

      <View style={{ padding: 16 }}>
        <PrimaryButton title={t('save')} icon="checkmark" busy={busy} onPress={save} />
      </View>

      <Sheet visible={countrySheet} onClose={() => setCountrySheet(false)} title={t('country')}>
        {countries.map((c) => (
          <Pressable key={c.code} onPress={() => { set('country_code', c.code); setCountrySheet(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            <Text style={{ fontSize: fs(22) }}>{flag(c.code)}</Text>
            <Text style={{ flex: 1, fontSize: fs(16), color: C.ink }}>{pick(c.name, lang)}</Text>
            {p.country_code === c.code && <Ionicons name="checkmark" size={22} color={C.brand} />}
          </Pressable>
        ))}
      </Sheet>
    </ScrollView>
  );
}
