#!/usr/bin/env python3
"""Appuis réels dans l'application, comme le ferait une personne : onglets du bas, onglets et puces de
l'accueil, rail des catégories (lent puis rapide), défilement, recherche, réglages.
Après chaque série, vérifie que l'application est toujours ouverte ; sinon affiche le rapport de
plantage d'Android et sort avec le code 1.

Usage : android-touch.py <dossier de sortie>
Aucun compte n'est connecté : rien n'est créé ni modifié sur la plateforme."""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PKG = 'com.elengimall.app'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'test-lancement'
journal = open(f'{OUT}/appuis.txt', 'a', encoding='utf-8')


def say(msg):
    print(msg, flush=True)
    journal.write(msg + '\n')
    journal.flush()


def adb(*args, timeout=60):
    try:
        return subprocess.run(['adb', *args], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ''


def pid():
    out = adb('shell', 'pidof', PKG).strip()
    if out:
        return out.split()[0]
    for line in adb('shell', 'ps -A 2>/dev/null; ps 2>/dev/null').splitlines():
        parts = line.split()
        if parts and parts[-1] == PKG:
            return parts[1]
    return ''


def foreground():
    out = adb('shell', 'dumpsys', 'activity', 'activities')
    m = re.search(r'(?:mResumedActivity|ResumedActivity)[^\n]*?\s([a-zA-Z0-9_.]+)/', out)
    return m.group(1) if m else ''


def crash_report(step):
    say(f'ÉCHEC : l\'application s\'est fermée pendant « {step} »')
    log = adb('logcat', '-d', timeout=120)
    with open(f'{OUT}/journal-plantage.txt', 'w', encoding='utf-8') as f:
        f.write(log)
    lines = log.splitlines()
    shown = 0
    for i, line in enumerate(lines):
        if 'FATAL EXCEPTION' in line or f'>>> {PKG} <<<' in line or 'JavascriptException' in line:
            for l in lines[max(0, i - 3): i + 45]:
                say(l)
            shown += 1
            if shown >= 2:
                break
    for line in [l for l in lines if 'ReactNativeJS' in l][-25:]:
        say(line)
    sys.exit(1)


def js_errors():
    """Erreurs rattrapées par le filet de sécurité de l'application (marqueur ELENGI_ERREUR)."""
    lines = adb('logcat', '-d', '-v', 'brief', timeout=120).splitlines()
    out = []
    for i, line in enumerate(lines):
        if 'ELENGI_ERREUR' in line:
            out.extend(lines[i:i + 14])
    return out


def alive_or_die(step):
    errs = js_errors()
    if errs:
        say(f'ÉCHEC : erreur de l\'application pendant « {step} » (rattrapée sans fermeture, mais à corriger)')
        for l in errs[:80]:
            say(l)
        sys.exit(1)
    time.sleep(0.6)
    if not pid():
        time.sleep(1.5)
        if not pid():
            crash_report(step)
    fg = foreground()
    if fg and fg != PKG:
        say(f'  (écran d\'une autre application : {fg} — retour)')
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(1)


def nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
    raw = adb('shell', 'cat', '/sdcard/ui.xml')
    start = raw.find('<?xml')
    if start < 0:
        return []
    try:
        root = ET.fromstring(raw[start:raw.rfind('>') + 1])
    except ET.ParseError:
        return []
    found = []
    for n in root.iter('node'):
        if n.get('package') != PKG:
            continue
        m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        found.append({
            'label': (n.get('content-desc') or n.get('text') or '').strip(),
            'text': (n.get('text') or '').strip(),
            'clickable': n.get('clickable') == 'true',
            'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2,
            'cx': (x1 + x2) // 2, 'cy': (y1 + y2) // 2,
        })
    return found


def screen_size():
    m = re.search(r'(\d+)x(\d+)', adb('shell', 'wm', 'size'))
    return (int(m.group(1)), int(m.group(2))) if m else (1080, 2400)


def tap_xy(x, y):
    adb('shell', 'input', 'tap', str(x), str(y))


def tap_label(label, contains=False):
    for n in nodes():
        lab = n['label'].lower()
        ok = label.lower() in lab if contains else lab == label.lower()
        if ok and n['x2'] > n['x1'] and n['y2'] > n['y1']:
            tap_xy(n['cx'], n['cy'])
            return True
    return False


def open_link(path):
    adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', f'elengimall://{path}', PKG)
    time.sleep(4)


def swipe_up(w, h, fast=False):
    adb('shell', 'input', 'swipe', str(w // 2), str(int(h * 0.78)), str(w // 2), str(int(h * 0.3)), '150' if fast else '350')


def main():
    w, h = screen_size()
    say(f'Écran : {w}x{h}')
    # Animations du système réactivées, comme sur un vrai téléphone
    for key in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
        adb('shell', 'settings', 'put', 'global', key, '1')
    if not pid():
        adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
        time.sleep(20)
    open_link('')
    alive_or_die('ouverture de l\'accueil')

    # 1. Onglets du bas, trois tours, de plus en plus vite
    tabs = ['Categories', 'Messages', 'Cart', 'My Elengi', 'Home']
    for tour, pause in enumerate([2.5, 1.2, 0.4]):
        for label in tabs:
            if not tap_label(label):
                say(f'  onglet introuvable : {label}')
            time.sleep(pause)
        alive_or_die(f'onglets du bas, tour {tour + 1}')
    say('OK onglets du bas')

    # 2. Accueil : onglets du haut et puces
    open_link('')
    for label in ['Manufacturers', 'Global', 'AI mode', 'Products', 'Global', 'Products']:
        tap_label(label)
        time.sleep(2)
        alive_or_die(f'accueil, onglet {label}')
    chips = [n for n in nodes() if n['clickable'] and n['label'] and h * 0.15 < n['cy'] < h * 0.6 and (n['y2'] - n['y1']) < h * 0.06]
    say(f'  puces et raccourcis visibles : {", ".join(c["label"] for c in chips[:14])}')
    for c in chips[:10]:
        if c['label'].lower() in ('photo search', 'voice search', 'search', 'scan', 'notifications'):
            continue
        tap_xy(c['cx'], c['cy'])
        time.sleep(1.5)
        alive_or_die(f'accueil, appui sur « {c["label"]} »')
        if foreground() == PKG and not tap_label('Home'):
            open_link('')
    for _ in range(4):
        swipe_up(w, h)
        time.sleep(1)
    alive_or_die('accueil, défilement')
    say('OK accueil')

    # 3. Catégories : chaque élément du rail, lentement puis très vite
    open_link('categories')
    time.sleep(3)
    rail = [n for n in nodes() if n['clickable'] and n['x2'] <= w * 0.3 and n['y1'] > h * 0.12]
    say(f'  rail : {len(rail)} éléments ({", ".join(r["label"] for r in rail[:12])})')
    for r in rail:
        tap_xy(r['cx'], r['cy'])
        time.sleep(1.8)
    alive_or_die('rail des catégories, lentement')
    for _ in range(3):
        for r in rail:
            tap_xy(r['cx'], r['cy'])
            time.sleep(0.25)
    time.sleep(3)
    alive_or_die('rail des catégories, très vite')
    tiles = [n for n in nodes() if n['clickable'] and n['x1'] >= w * 0.25 and h * 0.15 < n['cy'] < h * 0.85]
    if tiles:
        tap_xy(tiles[0]['cx'], tiles[0]['cy'])
        time.sleep(4)
        alive_or_die('ouverture d\'une sous-catégorie')
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(2)
    say('OK catégories')

    # 4. Recherche : onglets, filtres, retour
    open_link('search')
    for label in ['Suppliers', 'Products']:
        tap_label(label)
        time.sleep(1.5)
    alive_or_die('recherche')
    adb('shell', 'input', 'keyevent', '4')
    time.sleep(1.5)

    # 5. Mon Elengi, réglages et pages du compte, avec retour arrière
    for path in ['account', 'settings', 'coupons', 'favorites', 'history', 'notifications', 'support', 'protection']:
        open_link(path)
        time.sleep(1.5)
        for n in [x for x in nodes() if x['clickable'] and h * 0.2 < x['cy'] < h * 0.8][:3]:
            if any(k in n['label'].lower() for k in ('delete', 'sign out', 'log out', 'supprimer')):
                continue
            tap_xy(n['cx'], n['cy'])
            time.sleep(1.5)
            alive_or_die(f'{path}, appui sur « {n["label"]} »')
            adb('shell', 'input', 'keyevent', '4')
            time.sleep(1)
        alive_or_die(path)
    say('OK compte et réglages')

    # 6. Va-et-vient rapide entre écrans
    for _ in range(2):
        for path in ['', 'categories', 'cart', 'account', 'messages', 'search']:
            open_link(path)
            time.sleep(0.8)
    time.sleep(3)
    alive_or_die('va-et-vient rapide')
    say('RÉUSSI : aucun plantage pendant les appuis')


if __name__ == '__main__':
    main()
