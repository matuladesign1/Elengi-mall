// Candidature vendeur : page présentée comme une page web dans l'application (barre d'adresse sécurisée).
// La personne envoie ses coordonnées et son entreprise ; l'équipe Elengi Mall examine la demande,
// la contacte si besoin, puis ouvre la boutique depuis la console. Suivi de la demande sur la même page.
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { FadeIn, PressScale, toast } from '@/components';
import { Loading } from '@/ui';
import { C, R, fs, lh, shadow } from '@/theme';
import { Text } from '@/text';
import { ownsStore, setMode, useL } from '@/seller/kit';

const COUNTRIES: [string, string, string][] = [
  ['CD', '+243', 'RD Congo'], ['CG', '+242', 'Congo-Brazzaville'], ['AO', '+244', 'Angola'], ['RW', '+250', 'Rwanda'], ['BI', '+257', 'Burundi'],
  ['UG', '+256', 'Ouganda'], ['KE', '+254', 'Kenya'], ['TZ', '+255', 'Tanzanie'], ['ZM', '+260', 'Zambie'], ['CM', '+237', 'Cameroun'],
  ['ZA', '+27', 'Afrique du Sud'], ['CA', '+1', 'Canada'], ['US', '+1', 'États-Unis'], ['FR', '+33', 'France'], ['BE', '+32', 'Belgique'],
  ['CN', '+86', 'Chine'], ['AE', '+971', 'Émirats arabes unis'], ['TR', '+90', 'Turquie'],
];
const flag = (cc: string) => cc.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
const TYPES: Record<string, [string, string]> = {
  retailer: ['Détaillant', 'Retailer'], wholesaler: ['Grossiste', 'Wholesaler'], manufacturer: ['Fabricant', 'Manufacturer'],
  distributor: ['Distributeur', 'Distributor'], importer: ['Importateur', 'Importer'], artisan: ['Artisan', 'Artisan'], company: ['Entreprise', 'Company'],
};

type App = { id: string; status: 'pending' | 'contacted' | 'approved' | 'rejected'; company_name: string; admin_note?: string | null; created_at: string; store_id?: string | null };

function Input({ icon, value, onChangeText, placeholder, error, ...rest }: any) {
  const [focus, setFocus] = useState(false);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.2, borderColor: error ? C.danger : focus ? C.brand : C.line, borderRadius: R.sm, paddingHorizontal: 12, backgroundColor: C.white, minHeight: 50 }}>
        {icon ? <Ionicons name={icon} size={18} color={focus ? C.brand : C.faint} /> : null}
        <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.faint}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          style={{ flex: 1, fontSize: fs(15), color: C.ink, paddingVertical: 12, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null) }} {...rest} />
      </View>
      {error ? <Text style={{ color: C.danger, fontSize: fs(12), marginTop: 4 }}>{error}</Text> : null}
    </View>
  );
}

function Label({ children, optional }: { children: string; optional?: string }) {
  return <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(14), marginBottom: 6 }}>{children}{optional ? <Text style={{ color: C.faint, fontWeight: '500' }}> {optional}</Text> : null}</Text>;
}

// Suivi de la demande : envoyée, examen, contact, boutique ouverte
function Status({ app, L, onNew }: { app: App; L: (fr: string, en: string) => string; onNew: () => void }) {
  const idx = app.status === 'contacted' ? 2 : app.status === 'approved' ? 4 : 1;
  const steps = [L('Demande envoyée', 'Application sent'), L('Examen par l’équipe', 'Team review'), L('Prise de contact', 'We contact you'), L('Boutique ouverte', 'Store opened')];
  const rejected = app.status === 'rejected';
  return (
    <FadeIn style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 18, gap: 14, ...shadow }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: rejected ? C.waitBg : app.status === 'approved' ? C.goodBg : C.blush }}>
          <Ionicons name={rejected ? 'alert-circle' : app.status === 'approved' ? 'checkmark-circle' : 'time'} size={34} color={rejected ? C.wait : app.status === 'approved' ? C.good : C.brand} />
        </View>
        <Text style={{ fontSize: fs(19), fontWeight: '900', color: C.ink, textAlign: 'center' }}>
          {rejected ? L('Candidature non retenue', 'Application not accepted') : app.status === 'approved' ? L('Votre boutique est ouverte', 'Your store is open') : L('Candidature envoyée', 'Application sent')}
        </Text>
        <Text style={{ color: C.muted, fontSize: fs(13.5), lineHeight: lh(20), textAlign: 'center' }}>
          {rejected ? (app.admin_note || L('Votre demande n’a pas été retenue pour le moment. Vous pouvez envoyer une nouvelle demande.', 'Your application was not accepted for now. You can send a new one.'))
            : app.status === 'approved' ? L('Ajoutez vos produits depuis l’espace vendeur.', 'Add your products from the seller center.')
            : app.status === 'contacted' ? L('Notre équipe vous contacte par téléphone ou par e-mail pour compléter quelques informations.', 'Our team will contact you by phone or e-mail to complete a few details.')
            : L('L’équipe Elengi Mall examine votre demande et vous contacte pour la suite. Vous recevrez une notification.', 'The Elengi Mall team is reviewing your application and will contact you. You will get a notification.')}
        </Text>
      </View>
      {!rejected && (
        <View style={{ gap: 0, paddingHorizontal: 6 }}>
          {steps.map((s, i) => {
            const done = i < idx;
            const cur = i === idx;
            return (
              <View key={s} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ alignItems: 'center' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? C.brand : cur ? C.blush : C.paper, borderWidth: cur ? 2 : 0, borderColor: C.brand }}>
                    {done ? <Ionicons name="checkmark" size={14} color={C.white} /> : null}
                  </View>
                  {i < steps.length - 1 ? <View style={{ width: 2, height: 22, backgroundColor: i < idx ? C.brand : C.line }} /> : null}
                </View>
                <Text style={{ fontSize: fs(14), color: done || cur ? C.ink : C.faint, fontWeight: cur ? '800' : '600', paddingTop: 2 }}>{s}</Text>
              </View>
            );
          })}
        </View>
      )}
      <View style={{ backgroundColor: C.paper, borderRadius: R.sm, padding: 12 }}>
        <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{L('Entreprise', 'Company')}</Text>
        <Text style={{ color: C.ink, fontWeight: '800', fontSize: fs(15) }}>{app.company_name}</Text>
        <Text style={{ color: C.muted, fontSize: fs(12.5), marginTop: 4 }}>{L('Envoyée le ', 'Sent on ')}{new Date(app.created_at).toLocaleDateString()}</Text>
      </View>
      {app.status === 'approved' ? (
        <PressScale onPress={() => { setMode('seller'); router.replace('/seller'); }} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15.5) }}>{L('Ouvrir l’espace vendeur', 'Open seller center')}</Text>
        </PressScale>
      ) : rejected ? (
        <PressScale onPress={onNew} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15.5) }}>{L('Envoyer une nouvelle demande', 'Send a new application')}</Text>
        </PressScale>
      ) : (
        <PressScale onPress={() => router.push('/support')} style={{ borderWidth: 1.2, borderColor: C.line, borderRadius: R.pill, paddingVertical: 13, alignItems: 'center' }}>
          <Text style={{ color: C.ink, fontWeight: '800', fontSize: fs(15) }}>{L('Contacter l’assistance', 'Contact support')}</Text>
        </PressScale>
      )}
    </FadeIn>
  );
}

export default function Apply() {
  const { userId, profile, session, requireAuth } = useApp();
  const L = useL();
  const insets = useSafeAreaInsets();
  const [app, setApp] = useState<App | null | undefined>(undefined);
  const [fresh, setFresh] = useState(false);
  const [f, setF] = useState({ full_name: '', country: 'CD', phone: '', company_name: '', business_type: 'retailer', city: '', products: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(true);
  const country = useMemo(() => COUNTRIES.find((c) => c[0] === f.country) ?? COUNTRIES[0], [f.country]);

  useFocusEffect(useCallback(() => {
    if (!userId) { setApp(null); return; }
    (async () => {
      if (await ownsStore(userId)) { setMode('seller'); router.replace('/seller'); return; }
      const { data } = await supabase.from('seller_applications').select('id, status, company_name, admin_note, created_at, store_id')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
      setApp((data as App) ?? null);
      setF((p) => ({ ...p, full_name: p.full_name || profile?.full_name || '', city: p.city || profile?.city || '' }));
    })();
  }, [userId]));

  async function submit() {
    if (!requireAuth()) return;
    const e: Record<string, string> = {};
    if (f.full_name.trim().length < 2) e.full_name = L('Indiquez votre nom complet.', 'Enter your full name.');
    const digits = f.phone.replace(/[^0-9]/g, '');
    if (digits.length < 6 || digits.length > 15) e.phone = L('Numéro de téléphone incomplet.', 'Incomplete phone number.');
    if (f.company_name.trim().length < 2) e.company_name = L('Indiquez le nom de votre entreprise.', 'Enter your company name.');
    if (f.city.trim().length < 2) e.city = L('Indiquez votre ville.', 'Enter your city.');
    setErrors(e);
    if (Object.keys(e).length) return;
    if (!agree) return toast(L('Acceptez d’être contacté par l’équipe Elengi Mall.', 'Agree to be contacted by the Elengi Mall team.'), 'error');
    setBusy(true);
    const { data, error } = await supabase.from('seller_applications').insert({
      user_id: userId, full_name: f.full_name.trim(), phone_country: country[1], phone: digits, company_name: f.company_name.trim(),
      business_type: f.business_type, city: f.city.trim(), country_code: country[0], products: f.products.trim() || null,
    }).select('id, status, company_name, admin_note, created_at, store_id').single();
    setBusy(false);
    if (error) {
      if (error.code === '23505') return toast(L('Vous avez déjà une demande en cours.', 'You already have an application in progress.'), 'error');
      return toast(L('Envoi impossible, réessayez.', 'Could not send, try again.'), 'error');
    }
    setFresh(false); setApp(data as App);
    toast(L('Candidature envoyée', 'Application sent'));
  }

  const showForm = app === null || fresh;
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      {/* Barre de page web dans l'application */}
      <View style={{ paddingTop: insets.top, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
          <PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} label={L('Fermer', 'Close')} hitSlop={10}>
            <Ionicons name="close" size={24} color={C.ink} />
          </PressScale>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14.5) }} numberOfLines={1}>{L('Devenir vendeur', 'Become a seller')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="lock-closed" size={10} color={C.good} />
              <Text style={{ color: C.muted, fontSize: fs(11.5) }} numberOfLines={1}>elengi-mall-app.vercel.app</Text>
            </View>
          </View>
          <View style={{ width: 24 }} />
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} keyboardShouldPersistTaps="handled">
          <LinearGradient colors={['#2A0A14', '#A10230', '#D5053F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 54, gap: 10, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -30, top: -20, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.07)' }} />
            <View style={{ position: 'absolute', right: 40, bottom: -50, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.06)' }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ backgroundColor: C.white, borderRadius: 10, padding: 4 }}><Image source={require('../../assets/splash-icon.png')} style={{ width: 26, height: 26 }} /></View>
              <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(16) }}>Elengi Mall</Text>
              <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ color: C.white, fontSize: fs(11), fontWeight: '700' }}>{L('Vendeurs', 'Sellers')}</Text></View>
            </View>
            <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(26), lineHeight: lh(32) }}>{L('Commencez à vendre sur Elengi Mall', 'Start selling on Elengi Mall')}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: fs(14), lineHeight: lh(21) }}>{L('Touchez des acheteurs dans toute la RD Congo et au-delà : devis, messagerie traduite, appels et paiement sécurisé.', 'Reach buyers across DR Congo and beyond: quotes, translated chat, calls and secure payment.')}</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {[['people', L('Des milliers d’acheteurs', 'Thousands of buyers')], ['shield-checkmark', L('Paiement protégé', 'Protected payment')], ['chatbubbles', L('Assistance dédiée', 'Dedicated support')]].map(([i, t]) => (
                <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <Ionicons name={i as any} size={13} color={C.white} /><Text style={{ color: C.white, fontSize: fs(12), fontWeight: '700' }}>{t}</Text>
                </View>
              ))}
            </View>
          </LinearGradient>

          <View style={{ marginTop: -34, paddingHorizontal: 14, gap: 14 }}>
            {app === undefined ? <View style={{ backgroundColor: C.white, borderRadius: R.lg }}><Loading /></View>
              : !userId ? (
                <FadeIn style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 18, gap: 12, ...shadow }}>
                  <Text style={{ fontSize: fs(17), fontWeight: '900', color: C.ink }}>{L('Connectez-vous pour envoyer votre demande', 'Sign in to send your application')}</Text>
                  <Text style={{ color: C.muted, fontSize: fs(13.5) }}>{L('Votre boutique sera liée à votre compte Elengi Mall.', 'Your store will be linked to your Elengi Mall account.')}</Text>
                  <PressScale onPress={() => router.push('/login')} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 14, alignItems: 'center' }}>
                    <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(15.5) }}>{L('Se connecter', 'Sign in')}</Text>
                  </PressScale>
                </FadeIn>
              ) : !showForm && app ? <Status app={app} L={L} onNew={() => setFresh(true)} />
              : (
                <FadeIn style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 18, gap: 14, ...shadow }}>
                  <View>
                    <Text style={{ fontSize: fs(19), fontWeight: '900', color: C.ink }}>{L('Soumettez votre candidature', 'Submit your application')}</Text>
                    <Text style={{ color: C.muted, fontSize: fs(13), marginTop: 3 }}>{L('Un administrateur examine votre demande, vous contacte pour quelques éléments, puis vous donne accès à votre boutique.', 'An administrator reviews your request, contacts you for a few details, then gives you access to your store.')}</Text>
                  </View>
                  <View>
                    <Label>{L('Nom complet', 'Full name')}</Label>
                    <Input icon="person-outline" value={f.full_name} onChangeText={(v: string) => setF({ ...f, full_name: v })} placeholder={L('Prénom et nom', 'First and last name')} maxLength={120} error={errors.full_name} autoComplete="name" />
                  </View>
                  <View>
                    <Label>{L('Numéro de téléphone', 'Phone number')}</Label>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <PressScale onPress={() => setPicker(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.2, borderColor: C.line, borderRadius: R.sm, paddingHorizontal: 10, minHeight: 50 }} label={L('Pays', 'Country')}>
                        <Text style={{ fontSize: fs(18) }}>{flag(country[0])}</Text>
                        <Text style={{ fontWeight: '700', color: C.ink, fontSize: fs(15) }}>{country[1]}</Text>
                        <Ionicons name="chevron-down" size={14} color={C.muted} />
                      </PressScale>
                      <View style={{ flex: 1 }}>
                        <Input value={f.phone} onChangeText={(v: string) => setF({ ...f, phone: v.replace(/[^0-9 ]/g, '') })} placeholder="812 345 678" keyboardType="phone-pad" maxLength={18} error={errors.phone} autoComplete="tel" />
                      </View>
                    </View>
                  </View>
                  <View>
                    <Label>{L('Nom de l’entreprise', 'Company name')}</Label>
                    <Input icon="business-outline" value={f.company_name} onChangeText={(v: string) => setF({ ...f, company_name: v })} placeholder={L('Ex. : Ets Matula & Fils', 'E.g. Matula & Sons Ltd')} maxLength={120} error={errors.company_name} />
                  </View>
                  <View>
                    <Label>{L('Type d’activité', 'Business type')}</Label>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {Object.entries(TYPES).map(([k, v]) => { const on = f.business_type === k; return (
                        <PressScale key={k} onPress={() => setF({ ...f, business_type: k })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.pill, borderWidth: 1.2, borderColor: on ? C.brand : C.line, backgroundColor: on ? C.blush : C.white }}>
                          <Text style={{ color: on ? C.brand : C.text, fontWeight: on ? '800' : '600', fontSize: fs(13.5) }}>{L(v[0], v[1])}</Text>
                        </PressScale>); })}
                    </View>
                  </View>
                  <View>
                    <Label>{L('Ville', 'City')}</Label>
                    <Input icon="location-outline" value={f.city} onChangeText={(v: string) => setF({ ...f, city: v })} placeholder="Kinshasa, Lubumbashi, Goma…" maxLength={80} error={errors.city} />
                  </View>
                  <View>
                    <Label optional={L('(facultatif)', '(optional)')}>{L('Produits que vous vendez', 'Products you sell')}</Label>
                    <Input value={f.products} onChangeText={(v: string) => setF({ ...f, products: v })} placeholder={L('Ex. : costumes homme, pagnes wax, chaussures…', 'E.g. men’s suits, wax fabrics, shoes…')} multiline maxLength={600} style={{ flex: 1, fontSize: fs(15), color: C.ink, paddingVertical: 12, minHeight: 80, textAlignVertical: 'top' }} />
                  </View>
                  <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
                    <Ionicons name={agree ? 'checkbox' : 'square-outline'} size={20} color={agree ? C.brand : C.faint} />
                    <Text style={{ flex: 1, color: C.muted, fontSize: fs(12.5), lineHeight: lh(18) }}>{L('J’accepte d’être contacté par l’équipe Elengi Mall au sujet de ma demande.', 'I agree to be contacted by the Elengi Mall team about my application.')}</Text>
                  </Pressable>
                  <PressScale onPress={submit} disabled={busy} style={{ backgroundColor: C.brand, borderRadius: R.pill, paddingVertical: 15, alignItems: 'center', opacity: busy ? 0.7 : 1 }}>
                    <Text style={{ color: C.white, fontWeight: '900', fontSize: fs(16) }}>{busy ? L('Envoi…', 'Sending…') : L('Soumettre', 'Submit')}</Text>
                  </PressScale>
                  <Text style={{ color: C.faint, fontSize: fs(12), textAlign: 'center' }}>{L('Compte : ', 'Account: ')}{session?.user.email}</Text>
                </FadeIn>
              )}

            <View style={{ backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 12 }}>
              <Text style={{ fontWeight: '900', color: C.ink, fontSize: fs(16) }}>{L('Comment ça marche', 'How it works')}</Text>
              {[['document-text-outline', L('Envoyez votre demande', 'Send your application'), L('Vos coordonnées et votre entreprise, en une minute.', 'Your details and company, in a minute.')],
                ['call-outline', L('L’équipe vous contacte', 'The team contacts you'), L('Pour vérifier quelques éléments (documents, adresse, produits).', 'To check a few details (documents, address, products).')],
                ['storefront-outline', L('Votre boutique est ouverte', 'Your store opens'), L('Ajoutez vos produits et recevez vos premières commandes.', 'Add products and receive your first orders.')]].map(([i, t, s], n) => (
                <View key={t} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={i as any} size={20} color={C.brand} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(14) }}>{n + 1}. {t}</Text>
                    <Text style={{ color: C.muted, fontSize: fs(12.5) }}>{s}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setPicker(false)} />
        <View style={{ backgroundColor: C.white, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, maxHeight: '70%', paddingBottom: insets.bottom + 8 }}>
          <Text style={{ fontWeight: '900', fontSize: fs(17), color: C.ink, padding: 16 }}>{L('Indicatif du pays', 'Country code')}</Text>
          <ScrollView>
            {COUNTRIES.map(([cc, code, name]) => (
              <PressScale key={cc} onPress={() => { setF({ ...f, country: cc }); setPicker(false); }} scale={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: cc === f.country ? C.mist : C.white }}>
                <Text style={{ fontSize: fs(20) }}>{flag(cc)}</Text>
                <Text style={{ flex: 1, color: C.ink, fontSize: fs(15) }}>{name}</Text>
                <Text style={{ color: C.muted, fontWeight: '700' }}>{code}</Text>
                {cc === f.country ? <Ionicons name="checkmark" size={18} color={C.brand} /> : null}
              </PressScale>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
