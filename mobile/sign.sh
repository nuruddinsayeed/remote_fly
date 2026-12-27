#!/usr/bin/env bash
# Sign the Android app with our own key. A phone takes a new version only if it
# has the same key as the one before, so there is one for all of them.
#   mobile/sign.sh RemoteFly.apk
# The key is a text: a private key and its certificate, both as PEM. It comes
# from $ANDROID_KEY (on GitHub, a secret of the repository) or from
# ~/.remotefly/android-key.pem. README.md says how to make one.
set -euo pipefail
APK="$1"
KEY="${ANDROID_KEY:-$(cat ~/.remotefly/android-key.pem 2> /dev/null || true)}"
if [ -z "$KEY" ]; then
  echo "::error::There is no key to sign the app with. See “The Android app” in README.md." >&2
  exit 1
fi

TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)"
signer () { "$TOOLS/apksigner" -J-enable-native-access=ALL-UNNAMED "$@"; }      # or Java 24 and later warn
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
openssl pkcs8 -topk8 -nocrypt -outform DER -out "$TMP/key" <<< "$KEY"
openssl x509 -out "$TMP/certificate" <<< "$KEY"
signer sign --key "$TMP/key" --cert "$TMP/certificate" --v4-signing-enabled false "$APK"
signer verify --print-certs "$APK" | grep "SHA-256"
