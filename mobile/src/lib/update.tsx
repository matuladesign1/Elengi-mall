// Nouvelle version de l'application.
// - Android : version.json publié avec chaque fichier APK (numéro, taille, nouveautés). La fiche de mise à jour
//   s'ouvre d'elle-même la première fois qu'une version est vue ; « Plus tard » la remet au lendemain, puis un
//   bandeau la rappelle. Une notification est affichée une seule fois par version.
// - Version web (iPhone) : /version.json change à chaque mise en ligne ; il suffit de recharger la page.
// - Après une mise à jour, les nouveautés sont présentées une fois.
// Rien ne s'ouvre pendant un appel, un paiement, une connexion ou une conversation.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Image, Linking, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BUILD, dateLabel, useApp } from './app';
import type { Lang } from './i18n';
import { PrimaryButton } from '@/components';
import { Sheet } from '@/shop';
import { C, fs, lh, R } from '@/theme';
import { Text } from '@/text';
import news from '../../nouveautes.json';

const LATEST = 'https://github.com/matuladesign1/Elengi-mall/releases/latest/download';
export const APK_URL = `${LATEST}/elengi-mall.apk`;
const RELEASES = 'https://api.github.com/repos/matuladesign1/Elengi-mall/releases/latest';
export const VERSION = Constants.expoConfig?.version ?? '5.4.0';
const WEB_ID = String((Constants.expoConfig as any)?.extra?.release ?? '');
const WEB = Platform.OS === 'web';
const EVERY = 3 * 3600_000;
const LATER = 24 * 3600_000;
const QUIET = /^\/(call|chat|pay|secure-pay|paiement|paylink|login|auth|verify-email|scan|photo-search)/;

export type Release = { version: string; build: number; id: string; date: string; size: number; minimum: number; notes: Partial<Record<Lang, string[]>> };

async function read(url: string): Promise<any> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12_000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: stop.signal });
    return r.ok ? await r.json() : null;
  } finally { clearTimeout(timer); }
}

// Dernière version publiée. Les publications d'avant la 5.4 n'ont pas de version.json : l'API de GitHub donne alors
// le numéro (elle est limitée à 60 questions par heure pour tous les abonnés d'un même opérateur).
async function latestRelease(): Promise<Release | null> {
  if (WEB) return read('/version.json');
  const j = await read(`${LATEST}/version.json`).catch(() => null);
  if (j?.build) return j;
  const g = await read(RELEASES);
  const m = /^android-([\d.]+)-(\d+)$/.exec(g?.tag_name ?? '');
  if (!m) return null;
  const apk = (g.assets ?? []).find((a: any) => a.name === 'elengi-mall.apk');
  return { version: m[1], build: Number(m[2]), id: m[2], date: g.published_at, size: Number(apk?.size) || 0, minimum: 0, notes: {} };
}
const isNew = (r: Release | null) => !!r && (WEB ? !!WEB_ID && !!r.id && r.id !== WEB_ID : BUILD > 0 && r.build > BUILD);
const isRequired = (r: Release | null) => !WEB && isNew(r) && BUILD < Number(r!.minimum || 0);

// État partagé entre le guetteur (toute l'application) et l'écran Réglages
type State = { release: Release | null; sheet: null | 'update' | 'news' };
let state: State = { release: null, sheet: null };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((f) => f()); };
const useUpdate = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => state, () => state);
export const useAvailable = () => { const { release } = useUpdate(); return isNew(release) ? release : null; };
export const showNews = () => set({ sheet: 'news' });

// Vérification demandée par la personne (Réglages, notification touchée) : ouvre la fiche s'il y a du nouveau
export async function checkNow(): Promise<'new' | 'latest' | 'dev' | 'error'> {
  if (!WEB && BUILD <= 0) return 'dev';
  const r = await latestRelease().catch(() => null);
  if (!r) return 'error';
  if (!isNew(r)) return 'latest';
  set({ release: r, sheet: 'update' });
  return 'new';
}

const sizeLabel = (bytes: number, lang: Lang) => `${Math.max(1, Math.round(bytes / 1048576))} ${lang === 'fr' || lang === 'ln' ? 'Mo' : 'MB'}`;

function AppHead({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Image source={require('../../assets/icon.png')} style={{ width: 60, height: 60, borderRadius: 14 }} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: fs(19), fontWeight: '800', color: C.ink }}>{title}</Text>
        {sub ? <Text style={{ fontSize: fs(14), color: C.muted }}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function Notes({ items, title }: { items: string[]; title?: string }) {
  if (!items.length) return null;
  return (
    <View style={{ gap: 10 }}>
      {title ? <Text style={{ fontSize: fs(15), fontWeight: '800', color: C.ink }}>{title}</Text> : null}
      {items.map((n) => (
        <View key={n} style={{ flexDirection: 'row', gap: 10 }}>
          <Ionicons name="checkmark-circle" size={20} color={C.brand} />
          <Text style={{ flex: 1, fontSize: fs(15), lineHeight: lh(21), color: C.text }}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

function UpdateSheet({ release, visible, required, onLater }: { release: Release; visible: boolean; required: boolean; onLater: () => void }) {
  const { t, lang } = useApp();
  const [started, setStarted] = useState(false);
  const size = release.size ? sizeLabel(release.size, lang) : '';
  const notes = release.notes?.[lang] ?? release.notes?.fr ?? [];
  const steps = [size ? t('update_step1', size) : t('update_step1_plain'), t('update_step2'), t('update_step3')];
  const go = () => {
    if (WEB) { (globalThis as any).location?.reload(); return; }
    Linking.openURL(APK_URL).then(() => setStarted(true)).catch(() => undefined);
  };
  return (
    <Sheet visible={visible} onClose={onLater} title={t('update_available')} locked={required}
      footer={(
        <View style={{ gap: 4 }}>
          <PrimaryButton title={WEB ? t('update_reload') : started ? t('update_again') : t('update_now')} icon={WEB ? 'refresh' : 'cloud-download-outline'} onPress={go} />
          {!required && (
            <Pressable onPress={onLater} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: 12 }}>
              <Text style={{ fontSize: fs(16), fontWeight: '700', color: C.deep }}>{t('later')}</Text>
            </Pressable>
          )}
        </View>
      )}>
      <AppHead title={`Elengi Mall ${release.version}`} sub={[size, dateLabel(release.date, lang)].filter(Boolean).join(' · ')} />
      {required && <Text style={{ fontSize: fs(15), lineHeight: lh(21), color: C.wait, backgroundColor: C.waitBg, borderRadius: R.md, padding: 12, overflow: 'hidden' }}>{t('update_required')}</Text>}
      <Notes items={notes} title={t('whats_new')} />
      {WEB ? <Text style={{ fontSize: fs(14), lineHeight: lh(20), color: C.muted }}>{t('update_web_sub')}</Text> : (
        <View style={{ backgroundColor: C.paper, borderRadius: R.md, padding: 14, gap: 12 }}>
          {steps.map((s, i) => {
            const done = started && i === 0;
            return (
              <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: done ? C.good : C.brand, alignItems: 'center', justifyContent: 'center' }}>
                  {done ? <Ionicons name="checkmark" size={16} color={C.white} /> : <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(14) }}>{i + 1}</Text>}
                </View>
                <Text style={{ flex: 1, fontSize: fs(15), color: C.ink }}>{s}</Text>
              </View>
            );
          })}
          <Text style={{ fontSize: fs(13.5), lineHeight: lh(19), color: C.muted }}>{started ? t('update_started') : t('update_keep')}</Text>
        </View>
      )}
    </Sheet>
  );
}

function NewsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, lang } = useApp();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('whats_new')} footer={<PrimaryButton title={t('continue_app')} onPress={onClose} />}>
      <AppHead title={`Elengi Mall ${VERSION}`} sub={t('version_installed')} />
      <Notes items={(news.version === VERSION && (news.notes as any)[lang]) || []} />
    </Sheet>
  );
}

export function UpdateWatcher() {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const path = usePathname() ?? '';
  const { release, sheet } = useUpdate();
  const [due, setDue] = useState<null | 'update' | 'news'>(null); // à ouvrir dès que l'écran s'y prête
  const [banner, setBanner] = useState(false);
  const last = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;
  const quiet = QUIET.test(path);

  useEffect(() => {
    if (Platform.OS === 'ios') return; // l'App Store met l'application à jour lui-même
    const welcome = async () => {
      const seen = await AsyncStorage.getItem('seen_version');
      if (seen === VERSION) return;
      await AsyncStorage.setItem('seen_version', VERSION);
      // Première ouverture après une mise à jour (les versions d'avant la 5.4 n'ont laissé que « update_notified »)
      const updated = !!seen || (BUILD > 0 && Number(await AsyncStorage.getItem('update_notified')) === BUILD);
      if (updated && news.version === VERSION) setDue('news');
    };
    const check = async () => {
      if (Date.now() - last.current < EVERY) return;
      last.current = Date.now();
      try {
        const r = await latestRelease();
        if (!r || !isNew(r)) return;
        set({ release: r });
        const id = String(r.build || r.id);
        const [who, until] = String((await AsyncStorage.getItem('update_later')) ?? '').split('|');
        if (isRequired(r) || who !== id) setDue('update');
        else if (Date.now() > Number(until)) setBanner(true);
        if (WEB || (await AsyncStorage.getItem('update_notified')) === id) return;
        await AsyncStorage.setItem('update_notified', id);
        await Notifications.scheduleNotificationAsync({
          content: {
            title: tRef.current('update_notif_title'), body: tRef.current('update_notif_body', r.version),
            data: { kind: 'app_update', version: r.build }, sound: 'default', color: '#D5053F',
          },
          trigger: { channelId: 'general' } as any,
        }).catch(() => undefined);
      } catch { /* hors ligne : nouvel essai au prochain retour dans l'application */ last.current = 0; }
    };
    const first = setTimeout(() => { welcome().catch(() => undefined).then(check); }, 4000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { clearTimeout(first); sub.remove(); };
  }, []);

  useEffect(() => {
    if (!due || quiet || sheet) return;
    set({ sheet: due });
    setDue(null);
  }, [due, quiet, sheet]);

  const later = () => {
    set({ sheet: null });
    setBanner(false);
    if (release) AsyncStorage.setItem('update_later', `${release.build || release.id}|${Date.now() + LATER}`).catch(() => undefined);
  };
  const available = isNew(release) ? release! : null;
  return (
    <>
      <NewsSheet visible={sheet === 'news'} onClose={() => set({ sheet: null })} />
      {available && <UpdateSheet release={available} visible={sheet === 'update' && !(quiet && isRequired(available))} required={isRequired(available)} onLater={later} />}
      {available && banner && !sheet && !quiet && (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 70, zIndex: 50 }}>
          <Pressable onPress={() => set({ sheet: 'update' })} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.deep, borderRadius: 16, padding: 14,
              shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
            <Ionicons name="cloud-download-outline" size={26} color={C.white} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: C.white, fontWeight: '800', fontSize: fs(15) }}>{t('update_banner', available.version)}</Text>
              <Text style={{ color: '#FFD6E0', fontSize: fs(13) }}>{t('update_banner_sub')}</Text>
            </View>
            <Pressable onPress={later} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('later')}>
              <Ionicons name="close" size={20} color="#FFD6E0" />
            </Pressable>
          </Pressable>
        </View>
      )}
    </>
  );
}
