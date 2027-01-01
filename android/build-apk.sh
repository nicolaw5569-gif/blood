#!/usr/bin/env bash
# Собирает подписанный APK с веб-движком внутри (WebView + локальные assets).
# Первый запуск качает инструменты в android/tools/ (готовая Java — PyPI-пакет
# jdk4py, apktool/apksigner — npm-пакет @postar/apktool-node); интернет нужен
# только при первой сборке. Android SDK не требуется.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOOLS="$ROOT/android/tools"
VENV="$TOOLS/venv"
JARS="$TOOLS/jars"
BUILD="$ROOT/android/build"
KS="$BUILD/blood.keystore"
KEY_PASS="${BLOOD_KEY_PASS:-blood1234}"
mkdir -p "$JARS" "$BUILD"

# 1) Java-рантайм (java + keytool) из PyPI
if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q jdk4py
fi
JAVA_HOME="$("$VENV/bin/python" -c 'from jdk4py import JAVA_HOME; print(JAVA_HOME)')"
JAVA="$JAVA_HOME/bin/java"
KEYTOOL="$JAVA_HOME/bin/keytool"
"$JAVA" -version 2>&1 | head -1

# 2) apktool (сборка APK из smali+манифеста+assets) и apksigner (подпись) — из npm
if [ ! -f "$JARS/apktool.jar" ] || [ ! -f "$JARS/apksigner.jar" ]; then
  TMP="$(mktemp -d)"
  (cd "$TMP" && npm pack @postar/apktool-node@0.3.4 --silent >/dev/null && tar xzf postar-apktool-node-0.3.4.tgz)
  cp "$TMP/package/lib/apktool.jar" "$TMP/package/lib/apksigner.jar" "$JARS/"
  rm -rf "$TMP"
fi

# 3) Веб-часть: один classic-скрипт для WebView (ES-модули с file:// не работают)
node "$ROOT/android/bundle.mjs"
node --check "$ROOT/android/app-src/assets/app.js"

# 4) APK без подписи: манифест -> binary XML (aapt2 внутри apktool), smali -> dex, + assets
"$JAVA" -jar "$JARS/apktool.jar" b "$ROOT/android/app-src" -o "$BUILD/unsigned.apk"

# 5) Выравнивание zip (граница 4 байта, dex/resources.arsc без сжатия) — как у aapt2;
#    без этого шага часть устройств отказывается запускать APK, собранный apktool
python3 "$ROOT/android/zipalign.py" "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

# 6) Ключ подписи (создаётся один раз; храните android/build/blood.keystore,
#    чтобы обновления ставились поверх без удаления приложения)
if [ ! -f "$KS" ]; then
  "$KEYTOOL" -genkeypair -alias blood -keyalg RSA -keysize 2048 -sigalg SHA256withRSA \
    -validity 9125 -storetype PKCS12 -keystore "$KS" \
    -dname "CN=BLOOD 3D, OU=BLOOD, O=BLOOD" -storepass "$KEY_PASS" -keypass "$KEY_PASS"
fi

# 7) Подпись v1+v2 и проверка
"$JAVA" -jar "$JARS/apksigner.jar" sign \
  --ks "$KS" --ks-pass "pass:$KEY_PASS" --key-pass "pass:$KEY_PASS" \
  --out "$BUILD/blood-3d-signed.apk" "$BUILD/aligned.apk"
"$JAVA" -jar "$JARS/apksigner.jar" verify --verbose --print-certs "$BUILD/blood-3d-signed.apk"

cp "$BUILD/blood-3d-signed.apk" "$ROOT/blood-3d.apk"
echo "Готово: $ROOT/blood-3d.apk ($(du -h "$ROOT/blood-3d.apk" | cut -f1))"
echo "Установите файл на телефон и разрешите установку из неизвестных источников."
