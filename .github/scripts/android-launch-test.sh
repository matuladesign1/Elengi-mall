#!/usr/bin/env bash
# Test de lancement de l'application Android sur un téléphone virtuel :
# installe l'APK, ouvre l'application et plusieurs écrans, garde des captures et le journal,
# puis échoue si l'application s'est fermée ou si une erreur fatale apparaît.
set -u
OUT=test-lancement
PKG=com.elengimall.app
mkdir -p "$OUT"

echo "Architectures du téléphone : $(adb shell getprop ro.product.cpu.abilist)" | tee "$OUT/resume.txt"
echo "Version d'Android : $(adb shell getprop ro.build.version.release)" | tee -a "$OUT/resume.txt"
if ! adb install -r -g elengi-mall.apk 2>&1 | tee -a "$OUT/resume.txt" | grep -q Success; then
  echo "ÉCHEC : installation refusée" | tee -a "$OUT/resume.txt"
  exit 1
fi

adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 45
adb exec-out screencap -p > "$OUT/1-accueil.png"

# Écrans ouverts par lien direct (elengimall://...)
n=2
for route in categories search cart account; do
  adb shell am start -a android.intent.action.VIEW -d "elengimall://$route" "$PKG" > /dev/null 2>&1
  sleep 12
  adb exec-out screencap -p > "$OUT/$n-$route.png"
  n=$((n + 1))
done

# Défilement de l'accueil (chargement de la page suivante)
adb shell am start -a android.intent.action.VIEW -d "elengimall://" "$PKG" > /dev/null 2>&1
sleep 8
adb shell input swipe 540 1800 540 400 300
sleep 6
adb exec-out screencap -p > "$OUT/$n-accueil-defilement.png"

adb logcat -d > "$OUT/journal.txt"
grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNativeJS|JavascriptException|ReactNative" "$OUT/journal.txt" > "$OUT/journal-application.txt" || true

pid=$(adb shell pidof "$PKG" | tr -d '\r')
echo "Processus de l'application : ${pid:-aucun}" | tee -a "$OUT/resume.txt"
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -3 | tee -a "$OUT/resume.txt"

if [ -z "$pid" ] || grep -q "FATAL EXCEPTION" "$OUT/journal.txt"; then
  echo "ÉCHEC : l'application s'est fermée" | tee -a "$OUT/resume.txt"
  grep -A 30 "FATAL EXCEPTION" "$OUT/journal.txt" | head -80
  exit 1
fi
echo "RÉUSSI : l'application est restée ouverte sur tous les écrans" | tee -a "$OUT/resume.txt"
