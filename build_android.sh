#!/usr/bin/env bash
# Build the Android app, for phones and tablets. It shows the same pages as
# ./start.sh and gives them the USB cable and the radio.
#   ./build_android.sh              makes mobile/RemoteFly-<version>.apk
#   ./build_android.sh --install    and puts it on the phone on the USB cable
# It needs Node 24, Java 21 and the Android SDK, or newer ones: see README.md.
set -e
cd "$(dirname "$0")"
case "${1:-}" in
  --install|"") ;;
  *) echo "usage: ./build_android.sh [--install]" >&2; exit 2 ;;
esac

if ! java -version > /dev/null 2>&1; then
  echo "Java was not found. Install Java 21 or newer, for example from https://adoptium.net" >&2
  exit 1
fi
for SDK in "${ANDROID_HOME:-}" "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
  if [ -d "$SDK/platforms" ]; then export ANDROID_HOME="$SDK"; break; fi
done
if [ -z "${ANDROID_HOME:-}" ]; then
  echo "The Android SDK was not found. Install Android Studio from https://developer.android.com/studio and start it once." >&2
  exit 1
fi

VERSION="$(tr -d '[:space:]' < VERSION)"
APK="mobile/RemoteFly-${VERSION}.apk"
echo "Building the Android app (v${VERSION})..."
npm --prefix frontend install --no-audit --no-fund --loglevel error
npm --prefix frontend run build:web -- --logLevel warn --outDir ../mobile/www --emptyOutDir
npm --prefix mobile install --no-audit --no-fund --loglevel error
(cd mobile && npx cap copy android > /dev/null)
(cd mobile/android && ./gradlew --quiet --console=plain assembleDebug)
cp mobile/android/app/build/outputs/apk/debug/app-debug.apk "$APK"
echo "Done: $APK"

if [ "${1:-}" = "--install" ]; then "$ANDROID_HOME/platform-tools/adb" install -r "$APK"; fi
