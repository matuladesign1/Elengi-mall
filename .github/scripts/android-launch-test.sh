#!/usr/bin/env bash
# Test de lancement de l'application Android sur un téléphone virtuel :
# installe l'APK, ouvre l'application et plusieurs écrans, relève les textes affichés,
# garde des captures et le journal, puis échoue si l'application s'est fermée.
set -u
OUT=test-lancement
PKG=com.elengimall.app
mkdir -p "$OUT"

textes() { # relève les textes visibles de l'écran courant
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/$1.xml" > /dev/null 2>&1
  printf -- '--- %s : ' "$1" | tee -a "$OUT/resume.txt"
  grep -oE '(text|content-desc)="[^"]+"' "$OUT/$1.xml" 2>/dev/null \
    | sed -E 's/^(text|content-desc)="(.*)"$/\2/' | head -45 | tr '\n' '|' | tee -a "$OUT/resume.txt"
  echo | tee -a "$OUT/resume.txt"
}

processus() { # numéro du processus de l'application, vide si elle est fermée
  adb shell "ps -A 2>/dev/null; ps 2>/dev/null" | tr -d '\r' | awk -v p="$PKG" '$NF == p { print $2; exit }'
}

echo "Architectures du téléphone : $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')" | tee "$OUT/resume.txt"
echo "Version d'Android : $(adb shell getprop ro.build.version.release | tr -d '\r')" | tee -a "$OUT/resume.txt"
if ! adb install -r -g elengi-mall.apk 2>&1 | tee -a "$OUT/resume.txt" | grep -q Success; then
  echo "ÉCHEC : installation refusée" | tee -a "$OUT/resume.txt"
  exit 1
fi

adb logcat -c
debut=$(date +%s)
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 45
adb exec-out screencap -p > "$OUT/1-accueil.png"
textes 1-accueil

# Écrans ouverts par lien direct (elengimall://...)
n=2
for route in categories messages cart account search settings orders notifications coupons favorites photo-search scan payment-methods secure-pay paiement; do
  adb shell am start -a android.intent.action.VIEW -d "elengimall://$route" "$PKG" > /dev/null 2>&1
  sleep 10
  adb exec-out screencap -p > "$OUT/$n-$route.png"
  textes "$n-$route"
  n=$((n + 1))
done

# Retour à l'accueil et défilement
adb shell am start -a android.intent.action.VIEW -d "elengimall://" "$PKG" > /dev/null 2>&1
sleep 8
adb shell input swipe 540 1800 540 500 300
sleep 6
adb exec-out screencap -p > "$OUT/$n-accueil-defilement.png"
textes "$n-accueil-defilement"

# Erreurs rattrapées par l'application pendant l'ouverture des écrans
if adb logcat -d | grep -q "ELENGI_ERREUR"; then
  echo "ÉCHEC : erreur de l'application pendant l'ouverture des écrans" | tee -a "$OUT/resume.txt"
  adb logcat -d | grep -A 14 "ELENGI_ERREUR" | head -80
  adb logcat -d > "$OUT/journal.txt"
  exit 1
fi

# Appuis réels : onglets, puces, rail des catégories (lent puis rapide), défilement, pages du compte
echo "--- Appuis sur l'écran :" | tee -a "$OUT/resume.txt"
if ! python3 .github/scripts/android-touch.py "$OUT"; then
  echo "ÉCHEC pendant les appuis sur l'écran (cause détaillée ci-dessus)" | tee -a "$OUT/resume.txt"
  adb logcat -d > "$OUT/journal.txt"
  exit 1
fi

adb logcat -d > "$OUT/journal.txt"
echo "--- Messages de l'application (JavaScript) :"
grep -E "ReactNativeJS" "$OUT/journal.txt" | head -40 || true

pid=$(processus)
echo "Processus de l'application : ${pid:-aucun} (test de $(( $(date +%s) - debut )) s)" | tee -a "$OUT/resume.txt"
adb shell dumpsys activity activities | tr -d '\r' | grep -E "ResumedActivity" | head -2 | tee -a "$OUT/resume.txt"

plantage_java=$(grep -A1 "FATAL EXCEPTION" "$OUT/journal.txt" | grep -c "Process: $PKG")
plantage_natif=$(grep -c ">>> $PKG <<<" "$OUT/journal.txt")
if [ -z "$pid" ] || [ "$plantage_java" -gt 0 ] || [ "$plantage_natif" -gt 0 ]; then
  echo "ÉCHEC : l'application s'est fermée" | tee -a "$OUT/resume.txt"
  grep -A 30 "FATAL EXCEPTION" "$OUT/journal.txt" | head -60
  grep -B 2 -A 25 ">>> $PKG <<<" "$OUT/journal.txt" | head -60
  exit 1
fi
echo "RÉUSSI : l'application est restée ouverte sur tous les écrans" | tee -a "$OUT/resume.txt"
