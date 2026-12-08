#!/bin/bash
# Play Protect's verdict on an APK, as a phone would get it on install: installs it on the running emulator with
# Google's install-time check switched on. Exit 0 and «passed» only when adb itself reports Success; «BLOCKED» when
# Play Protect's dialog comes up (closed with its «Got it», never «Install anyway») or the install fails verification;
# anything else is an error (exit 2), never a pass.
#
#   tests/android/play-protect.sh android/app/build/outputs/apk/release/app-release.apk
#
# Needs an emulator image with Google Play (medium_phone), booted. Uninstalls the app first (it's a test device).
# Run it on every release APK before it becomes the one the app updates to: 1.16, 1.17 and 1.19 were blocked
# on the phone (PROJECT_CONTEXT.md, 2026-12-08). A pass is only today's verdict: a phone that sends the file for
# Google's security check can get it flagged minutes later (1.17, 1.19, 1.20). «Send for a security check?» (unknown
# file) is answered «Don't send» and isn't a pass either.
set -uo pipefail
apk="${1:?usage: play-protect.sh <apk>}"
# an emulator only: this uninstalls the app, and a phone or TV may be on adb too
export ANDROID_SERIAL="${ANDROID_SERIAL:-$(adb devices | awk '$1 ~ /^emulator-/ && $2 == "device" { print $1; exit }')}"
[[ $ANDROID_SERIAL == emulator-* ]] || { echo "no emulator running (start medium_phone): Play Protect not checked"; exit 2; }
[[ -f $apk ]] || { echo "no such file: $apk"; exit 2; }
aapt="$(ls -d ~/Library/Android/sdk/build-tools/*/ | tail -1)aapt"
pkg=$("$aapt" dump badging "$apk" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
[[ $pkg =~ ^[A-Za-z0-9_.]+$ ]] || { echo "can't read the package name of $apk"; exit 2; }

tmp=$(mktemp -d)
orig=$(adb shell settings get global verifier_verify_adb_installs | tr -d '\r')
pid=
cleanup() {
  [[ -n $pid ]] && kill "$pid" 2>/dev/null
  if [[ $orig =~ ^[01]$ ]]; then adb shell settings put global verifier_verify_adb_installs "$orig"
  else adb shell settings delete global verifier_verify_adb_installs >/dev/null; fi
  rm -rf "$tmp"
}
trap cleanup EXIT INT TERM

# Play Protect's dialog (Play Store's own window): its «Got it», never «Install anyway». BACK doesn't close it.
blocked_on_screen() {
  adb shell uiautomator dump /sdcard/pp.xml >/dev/null 2>&1 && adb pull /sdcard/pp.xml "$tmp/ui.xml" >/dev/null 2>&1 || return 1
  python3 - "$tmp/ui.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
nodes = [n for n in ET.parse(sys.argv[1]).iter('node') if n.get('package') == 'com.android.vending']
sys.exit(0 if any(n.get('text') == 'Harmful app blocked' for n in nodes) else 1)
PY
}
unknown_on_screen() {
  python3 - "$tmp/ui.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
nodes = [n for n in ET.parse(sys.argv[1]).iter('node') if n.get('package') == 'com.android.vending']
sys.exit(0 if any((n.get('text') or '').startswith('Send app for a security check') for n in nodes) else 1)
PY
}
dismiss() {
  local at
  at=$(python3 - "$tmp/ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
box = lambda n: [int(v) for v in re.findall(r'\d+', n.get('bounds', ''))]
nodes = [n for n in ET.parse(sys.argv[1]).iter('node') if n.get('package') == 'com.android.vending']
frame = next(box(n) for n in nodes if n.get('resource-id') == 'android:id/content')
x0, y0, x1, y1 = box(next(n for n in nodes if n.get('text') in ('Got it', "Don't send")))
x, y = (x0 + x1) // 2, (y0 + y1) // 2
assert frame[0] <= x <= frame[2] and frame[1] <= y <= frame[3]
print(x, y)
PY
  ) || return 1
  [[ $at =~ ^[0-9]+\ [0-9]+$ ]] || return 1
  adb shell input tap $at
  sleep 2
  ! blocked_on_screen
}

if blocked_on_screen; then dismiss || { echo "an old Play Protect dialog is on screen and won't close"; exit 2; }; fi
adb uninstall "$pkg" >/dev/null 2>&1
adb shell settings put global verifier_verify_adb_installs 1
[[ $(adb shell settings get global verifier_verify_adb_installs | tr -d '\r') == 1 ]] || { echo "couldn't switch the check on"; exit 2; }

adb install "$apk" > "$tmp/install.log" 2>&1 &
pid=$!
dialog=no
for _ in $(seq 1 45); do
  sleep 2
  kill -0 "$pid" 2>/dev/null || break
  if blocked_on_screen; then
    dialog=yes
    dismiss || echo "(couldn't close the dialog; close it by hand with «Got it»)"
    sleep 2
    break
  fi
  if unknown_on_screen; then
    dialog=unknown
    dismiss || echo "(couldn't close the dialog; close it by hand with «Don't send»)"
    sleep 2
    break
  fi
done
if kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null; rc=timeout; else wait "$pid"; rc=$?; fi
pid=
last=$(grep -E 'Success|Failure' "$tmp/install.log" | tail -1)
sum="$pkg $(shasum -a 256 "$apk" | cut -c1-12)…"

if [[ $rc == 0 && $last == Success* && $dialog == no ]]; then
  echo "$sum: passed"; exit 0
elif [[ $dialog == unknown ]]; then
  echo "$sum: UNKNOWN to Play Protect (asked to send it for a security check; not sent)"; exit 2
elif [[ $dialog == yes || $last == *VERIFICATION_FAILURE* ]]; then
  echo "$sum: BLOCKED (${last:-Play Protect dialog})"; exit 1
else
  echo "$sum: ERROR, no verdict (adb: ${last:-$rc})"; exit 2
fi
