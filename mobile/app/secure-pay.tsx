// Page de paiement du prestataire (Stripe ou CinetPay) dans l'application, avec l'adresse réelle affichée.
// Elengi Mall n'injecte rien dans cette page et n'y lit rien : la carte se saisit chez le prestataire.
// Le retour vers /paiement/retour est intercepté et ferme la page ; le paiement est ensuite vérifié par le serveur.
import { router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/lib/app';
import { EmptyState } from '@/components';
import { currentSecurePage, finishSecurePage, parseReturn, type SecureResult } from '@/securepay';
import { C, fs, sz } from '@/theme';
import { Text } from '@/text';

const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };

export default function SecurePay() {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const page = useMemo(() => currentSecurePage(), []);
  const web = useRef<WebView>(null);
  const finished = useRef(false);
  const back = useRef(false);
  const [host, setHost] = useState(page ? hostOf(page.url) : '');
  const [secure, setSecure] = useState(true);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const done = useCallback((r: SecureResult) => {
    if (finished.current) return;
    finished.current = true;
    finishSecurePage(r);
    if (router.canGoBack()) router.back(); else router.replace('/');
  }, []);

  // Ouverte sans demande de l'application (lien externe) : rien à afficher
  useEffect(() => { if (!page) done({ etat: 'closed' }); }, [page, done]);
  useEffect(() => () => { if (!finished.current) { finished.current = true; finishSecurePage({ etat: 'closed' }); } }, []);

  const askClose = useCallback(() => {
    Alert.alert(t('secure_close_q'), t('secure_close_sub'), [
      { text: t('secure_stay'), style: 'cancel' },
      { text: t('secure_leave'), style: 'destructive', onPress: () => done({ etat: 'closed' }) },
    ]);
  }, [t, done]);

  // Bouton retour d'Android : page précédente du prestataire, sinon confirmation avant de quitter
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (back.current) web.current?.goBack(); else askClose();
      return true;
    });
    return () => sub.remove();
  }, [askClose]));

  if (!page) return null;
  const isReturn = (u: string) => u.startsWith(page.returnUrl) || u.startsWith('elengimall://paiement');

  const onRequest = (req: { url: string }) => {
    const u = req.url;
    if (isReturn(u)) { done(parseReturn(u)); return false; }
    if (u.startsWith('https://') || u.startsWith('about:') || u.startsWith('blob:') || u.startsWith('data:')) return true;
    // Liens vers une autre application (appel d'un code USSD, application de l'opérateur…) : ouverts par le téléphone
    if (/^(tel|intent|market|mpesa|airtel|orangemoney)[:]/i.test(u)) Linking.openURL(u).catch(() => undefined);
    return false; // http non chiffré et adresses inconnues : jamais ouverts
  };
  const onNav = (nav: WebViewNavigation) => {
    back.current = nav.canGoBack;
    if (isReturn(nav.url)) { done(parseReturn(nav.url)); return; }
    if (nav.url.startsWith('http')) { setHost(hostOf(nav.url)); setSecure(nav.url.startsWith('https://')); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.white }}>
      <View style={{ paddingTop: insets.top, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.white }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, height: 54 }}>
          <Pressable onPress={askClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('close')}>
            <Ionicons name="close" size={sz(26)} color={C.ink} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name={secure ? 'lock-closed' : 'warning'} size={sz(14)} color={secure ? C.good : C.danger} />
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: fs(15) }} numberOfLines={1}>{host || t('secure_page')}</Text>
            </View>
            <Text style={{ color: C.muted, fontSize: fs(12) }}>{t('secure_page')}</Text>
          </View>
          <View style={{ width: 26 }}>{loading ? <ActivityIndicator color={C.brand} /> : null}</View>
        </View>
      </View>
      {Platform.OS === 'web' ? (
        // Version web : la page du prestataire s'ouvre dans un nouvel onglet ; au retour, la commande est vérifiée
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
          <Text style={{ color: C.ink, fontSize: fs(16), textAlign: 'center' }}>{t('secure_page')}</Text>
          <Pressable accessibilityRole="button" onPress={() => { try { (globalThis as any).open?.(page.url, '_blank', 'noopener'); } catch { /* fenêtre bloquée */ } }}
            style={{ backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 26, paddingVertical: 13 }}>
            <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(16) }}>{host || t('secure_page')} ›</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => done({ etat: 'closed' })} hitSlop={10}>
            <Text style={{ color: C.deep, fontWeight: '700', fontSize: fs(15) }}>{t('close')}</Text>
          </Pressable>
        </View>
      ) : failed ? (
        <EmptyState icon="cloud-offline-outline" title={t('error')} text={t('secure_load_error')} action={t('retry')}
          onAction={() => { setFailed(false); setLoading(true); setAttempt((n) => n + 1); }} />
      ) : (
        <WebView key={attempt} ref={web} source={{ uri: page.url }} originWhitelist={['*']} style={{ flex: 1 }}
          onShouldStartLoadWithRequest={onRequest} onNavigationStateChange={onNav}
          onLoadStart={() => setLoading(true)} onLoadEnd={() => setLoading(false)}
          onError={() => { setLoading(false); setFailed(true); }}
          javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false}
          mixedContentMode="never" allowFileAccess={false} allowsBackForwardNavigationGestures
          applicationNameForUserAgent="ElengiMall" webviewDebuggingEnabled={false} />
      )}
    </View>
  );
}
