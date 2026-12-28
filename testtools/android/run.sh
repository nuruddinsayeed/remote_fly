#!/bin/bash
# The Android app in a simulated phone: every part of app.js, one after another,
# because there is only one phone. About seven minutes.
#
#   bash android/run.sh              all parts
#   bash android/run.sh usb          just one
#
# Build the app first (build_android.sh) and start the phone. One made in
# Android Studio will do, if its system image is a "Google APIs" one: those of
# "Google Play" do not let the tests be root. It stays changed until it is
# restarted. Beside it this needs playwright, and for Bluetooth Google's Bumble:
# pip install bumble grpcio protobuf. Without it those two parts are left out.
#
# Android 17, 14 and 11 have been tried. Android 11 loses its Wi-Fi when it is
# made to take USB devices, so there "the radio can be used instead" fails. The
# simulated phones have Bluetooth since Android 13.
#
# ANDROID_SERIAL says which phone if there are several, PYTHON which Python has
# pymavlink, BUMBLE which has Bumble, and OUT where screenshots go.
cd "$(dirname "$0")" || exit 1
export OUT=${OUT:-$(mktemp -d)}
rc=0
parts="radio phone usb firmware files"
"${BUMBLE:-python3}" -I -c "import bumble, grpc" 2> /dev/null && parts="bluetooth modules $parts" || echo "without Bluetooth: there is no Bumble"
for part in ${*:-$parts}; do node app.js "$part" || rc=1; done
echo "screenshots: $OUT"
exit $rc
