// Notifications dans la barre du téléphone : messages, appels, commandes, paiements à faire,
// connexions au compte, recherches et toutes les notifications du compte.
// - Avec Firebase (google-services.json présent à la compilation) : le téléphone est inscrit et le serveur
//   « push » envoie les notifications même application fermée.
// - Sans Firebase : l'application les affiche elle-même tant qu'elle tourne (temps réel Supabase).
// Une notification d'une conversation n'est pas affichée quand cette conversation est ouverte à l'écran.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { getLocales } from 'expo-localization';
import { supabase } from './supabase';
import { useApp } from './app';
import { APK_URL, checkNow } from './update';

const FIREBASE = !!(Constants.expoConfig as any)?.extra?.firebase;

// Écran ouvert, pour ne pas annoncer un message de la conversation qu'on lit déjà
let currentPath = '';
export const setPushPath = (p: string) => { currentPath = p || ''; };

export const deviceName = () => {
  const c: any = Platform.constants ?? {};
  if (Platform.OS === 'android') return [c.Manufacturer, c.Model].filter(Boolean).join(' ').slice(0, 80) || 'Android';
  return 'iPhone';
};

// Canaux Android : la personne peut régler chacun dans les réglages du téléphone
const L = (getLocales()[0]?.languageCode ?? 'fr').toLowerCase();
const tr = (fr: string, en: string, ln: string, sw: string) => (L === 'en' ? en : L === 'ln' ? ln : L === 'sw' ? sw : fr);
const CHANNELS: [string, string, Notifications.AndroidImportance][] = [
  ['messages', tr('Messages', 'Messages', 'Masolo', 'Ujumbe'), Notifications.AndroidImportance.HIGH],
  ['calls', tr('Appels', 'Calls', 'Mabiangi', 'Simu'), Notifications.AndroidImportance.MAX],
  ['orders', tr('Commandes', 'Orders', 'Bakomandi', 'Maagizo'), Notifications.AndroidImportance.HIGH],
  ['payments', tr('Paiements à faire', 'Payments due', 'Kofuta', 'Malipo'), Notifications.AndroidImportance.HIGH],
  ['security', tr('Connexions au compte', 'Account sign-ins', 'Bokoti na konti', 'Kuingia kwenye akaunti'), Notifications.AndroidImportance.HIGH],
  ['search', tr('Recherches', 'Searches', 'Bolukiluki', 'Utafutaji'), Notifications.AndroidImportance.DEFAULT],
  ['live', tr('Vendeurs en direct', 'Sellers live', 'Bateki na live', 'Wauzaji mubashara'), Notifications.AndroidImportance.HIGH],
  ['general', tr('Notifications', 'Notifications', 'Bayebisi', 'Arifa'), Notifications.AndroidImportance.DEFAULT],
];
export const channelOf = (kind: string) =>
  kind.startsWith('message') ? 'messages'
  : kind.startsWith('call') ? 'calls'
  : kind.startsWith('security') ? 'security'
  : kind.startsWith('search') ? 'search'
  : kind.startsWith('live_started') || kind.startsWith('live_scheduled') ? 'live'
  : /^(order_payment_due|payment)/.test(kind) ? 'payments'
  : /^(order|shipment|dispute|refund)/.test(kind) ? 'orders'
  : 'general';

let prepared = false;
function prepare() {
  if (prepared) return;
  prepared = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        const d: any = n.request.content.data ?? {};
        const inChat = !!d.conversation_id && currentPath === `/chat/${d.conversation_id}`;
        // Appel entrant pendant que l'application est ouverte : l'écran d'appel s'ouvre déjà
        const callOpen = d.kind === 'call_incoming' && AppState.currentState === 'active';
        const show = !inChat && !callOpen;
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });
    if (Platform.OS === 'android') {
      for (const [id, name, importance] of CHANNELS) {
        Notifications.setNotificationChannelAsync(id, {
          name, importance, sound: 'default', vibrationPattern: [0, 250, 200, 250], lightColor: '#D5053F',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
        }).catch(() => undefined);
      }
    }
  } catch { /* module natif absent (web) */ }
}

// Appels entrants déjà présentés (notification touchée ou écran ouvert par l'application) : un seul écran par appel
export const shownCalls = new Set<string>();

// Ouvre l'écran lié à la notification touchée
function openFrom(data: any) {
  if (!data) return;
  if (data.call_id && String(data.kind ?? '').startsWith('call')) {
    if (shownCalls.has(data.call_id)) return;
    shownCalls.add(data.call_id);
  }
  // Mise à jour : la fiche avec les nouveautés ; sans réponse du serveur, le téléchargement direct
  if (data.kind === 'app_update') { checkNow().then((r) => { if (r === 'error') Linking.openURL(APK_URL).catch(() => undefined); }); return; }
  if (data.notification_id) supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', data.notification_id).then(() => undefined);
  const url: string | undefined =
    typeof data.url === 'string' && data.url.startsWith('/') ? data.url
    : data.conversation_id ? `/chat/${data.conversation_id}`
    : data.order_id ? `/order/${data.order_id}`
    : data.stream_id && String(data.kind ?? '').startsWith('live_') ? `/live/${data.stream_id}`
    : data.campaign_id ? `/seller/ads/${data.campaign_id}`
    : String(data.kind ?? '').startsWith('ad_') ? '/seller/ads'
    : data.product_id ? `/product/${data.product_id}`
    : data.ticket_id ? `/support/${data.ticket_id}`
    : '/notifications';
  setTimeout(() => { try { router.push(url as any); } catch { /* navigation pas encore prête */ } }, 350);
}

// Désinscrit ce téléphone avant la déconnexion (sinon le compte suivant recevrait les notifications)
export async function unregisterPushDevice() {
  try {
    const token = await AsyncStorage.getItem('push_token');
    if (token) await supabase.rpc('unregister_push_device', { p_token: token });
    await AsyncStorage.removeItem('push_token');
  } catch { /* hors ligne : le serveur nettoiera l'appareil plus tard */ }
}

// Demande l'autorisation d'afficher des notifications (Android 13 et plus, iPhone)
export async function askPushPermission(): Promise<boolean> {
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch { return false; }
}

async function registerRemote(): Promise<boolean> {
  if (!FIREBASE || Platform.OS === 'web') return false;
  try {
    const { data: token } = await Notifications.getDevicePushTokenAsync();
    if (typeof token !== 'string' || token.length < 20) return false;
    const { error } = await supabase.rpc('register_push_device', { p_token: token, p_platform: Platform.OS, p_device: deviceName() });
    if (error) return false;
    await AsyncStorage.setItem('push_token', token);
    return true;
  } catch { return false; }
}

// Affiche une notification sur ce téléphone (mode sans Firebase)
function showLocal(kind: string, title: string, body: string, data: any) {
  Notifications.scheduleNotificationAsync({
    content: { title, body, data: { ...data, kind }, sound: 'default', color: '#D5053F' },
    trigger: Platform.OS === 'android' ? { channelId: channelOf(kind) } : null,
  }).catch(() => undefined);
}

export function PushNotifications() {
  const { userId, t, lang } = useApp();
  const remote = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;
  const langRef = useRef(lang);
  langRef.current = lang;

  // Réglages et toucher d'une notification (aussi celle qui a ouvert l'application)
  useEffect(() => {
    prepare();
    let sub: { remove: () => void } | undefined;
    try {
      sub = Notifications.addNotificationResponseReceivedListener((r) => openFrom(r.notification.request.content.data));
      const last = Notifications.getLastNotificationResponse();
      if (last) { Notifications.clearLastNotificationResponse(); openFrom(last.notification.request.content.data); }
    } catch { /* module natif absent */ }
    return () => sub?.remove();
  }, []);

  // Inscription du téléphone à la connexion, puis temps réel si Firebase n'est pas branché
  useEffect(() => {
    if (!userId) { remote.current = false; return; }
    let alive = true;
    let tokenSub: { remove: () => void } | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    (async () => {
      const allowed = await askPushPermission();
      if (!alive || !allowed) return;
      remote.current = await registerRemote();
      if (!alive) return;
      if (remote.current) {
        try { tokenSub = Notifications.addPushTokenListener(() => { registerRemote(); }); } catch { /* rien */ }
        return;
      }
      // Sans Firebase : les nouvelles notifications et les nouveaux messages arrivent par le temps réel
      channel = supabase.channel(`push-${userId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (p: any) => {
          const n = p.new;
          showLocal(n.kind, n.title, n.body ?? '', { ...(n.data ?? {}), notification_id: n.id });
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (p: any) => {
          const m = p.new;
          if (!m || m.sender_id === userId || m.kind === 'system' || m.kind === 'call') return;
          const tt = tRef.current;
          const { data: conv } = await supabase.from('conversations').select('buyer_id, stores(name)').eq('id', m.conversation_id).maybeSingle();
          const title = conv && (conv as any).buyer_id === userId ? ((conv as any).stores?.name ?? tt('push_new_message')) : tt('push_new_message');
          const body = m.kind === 'voice' ? `🎤 ${tt('push_voice')}` : m.kind === 'image' ? `📷 ${tt('push_photo')}`
            : m.kind === 'document' ? `📄 ${tt('push_document')}` : m.kind === 'product' ? `🛍️ ${tt('push_product')}`
            : String(m.translations?.[langRef.current] ?? m.body ?? '').slice(0, 200);
          showLocal('message_new', title, body, { conversation_id: m.conversation_id, message_id: m.id, url: `/chat/${m.conversation_id}` });
        })
        .subscribe();
    })();
    return () => { alive = false; tokenSub?.remove(); if (channel) supabase.removeChannel(channel); };
  }, [userId]);

  return null;
}
