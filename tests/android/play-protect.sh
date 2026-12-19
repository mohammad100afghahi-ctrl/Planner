#!/bin/bash
# Play Protect's verdict on an APK, as a phone would get it on install: installs it on the running emulator with
# Google's install-time check switched on. Exit 0 and «passed» only when adb itself reports Success and every look at
# the screen during the install could be read and showed no Play Store window; «BLOCKED» (exit 1) when Play Protect's
# dialog comes up (closed with its «Got it», never «Install anyway») or the install fails verification; anything else
# (a Play Store window it doesn't know, a screen it can't read, no answer) is exit 2, never a pass.
#
#   tests/android/play-protect.sh android/app/build/outputs/apk/release/app-release.apk
#
# Needs an emulator image with Google Play (medium_phone), booted. Uninstalls the app first (it's a test device).
# Run it on every release APK before it becomes the one the app updates to: 1.16, 1.17 and 1.19 were blocked
# on the phone (git history of PROJECT_CONTEXT.md, 2026-12-08). A pass is only today's verdict: a phone that sends the file for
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

# What Play Store has on screen, from a fresh dump: «blocked» (Play Protect's «Harmful app blocked»), «unknown» («Send
# app for a security check?»), «other» (a Play Store window this script doesn't know), «none», or «unreadable» (no dump
# after three tries: nothing can be said about the screen then, so a run that saw it is never a pass).
screen() {
  local ok=
  rm -f "$tmp/ui.xml"
  for _ in 1 2 3; do
    adb shell uiautomator dump /sdcard/pp.xml >/dev/null 2>&1 && adb pull /sdcard/pp.xml "$tmp/ui.xml" >/dev/null 2>&1 \
      && [[ -s $tmp/ui.xml ]] && { ok=1; break; }
    sleep 1
  done
  [[ -n $ok ]] || { echo unreadable; return; }
  python3 - "$tmp/ui.xml" <<'PY' || echo unreadable
import sys, xml.etree.ElementTree as ET
nodes = [n for n in ET.parse(sys.argv[1]).iter('node') if n.get('package') == 'com.android.vending']
texts = [n.get('text') or '' for n in nodes]
if 'Harmful app blocked' in texts: print('blocked')
elif any(t.startswith('Send app for a security check') for t in texts): print('unknown')
else: print('other' if nodes else 'none')
PY
}
# Taps the button labelled exactly «$1» in Play Store's window from the last screen() (inside that window, nothing
# else), then waits for the screen to be clear of Play Store. Never «Install anyway», «Send this time» or «Always send».
dismiss() {
  local at
  at=$(python3 - "$tmp/ui.xml" "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
box = lambda n: [int(v) for v in re.findall(r'\d+', n.get('bounds', ''))]
nodes = [n for n in ET.parse(sys.argv[1]).iter('node') if n.get('package') == 'com.android.vending']
frame = next(box(n) for n in nodes if n.get('resource-id') == 'android:id/content')
buttons = [n for n in nodes if n.get('text') == sys.argv[2]]
assert len(buttons) == 1
x0, y0, x1, y1 = box(buttons[0])
x, y = (x0 + x1) // 2, (y0 + y1) // 2
assert frame[0] <= x <= frame[2] and frame[1] <= y <= frame[3]
print(x, y)
PY
  ) || return 1
  [[ $at =~ ^[0-9]+\ [0-9]+$ ]] || return 1
  adb shell input tap $at
  for _ in 1 2 3; do
    sleep 2
    [[ $(screen) == none ]] && return 0
  done
  return 1
}

# Left over from a run that was stopped: its dialog is closed the same way; Play Store open as an app goes Home.
case $(screen) in
  blocked) dismiss 'Got it' || { echo "an old Play Protect dialog is on screen and won't close («Got it»)"; exit 2; } ;;
  unknown) dismiss "Don't send" || { echo "an old Play Protect dialog is on screen and won't close («Don't send»)"; exit 2; } ;;
  other)
    adb shell input keyevent KEYCODE_HOME; sleep 2
    [[ $(screen) == none ]] || { echo "Play Store is on screen and won't go: close it on the emulator, then run this again"; exit 2; } ;;
  unreadable) echo "can't read the emulator's screen: Play Protect not checked"; exit 2 ;;
esac
adb uninstall "$pkg" >/dev/null 2>&1
adb shell settings put global verifier_verify_adb_installs 1
[[ $(adb shell settings get global verifier_verify_adb_installs | tr -d '\r') == 1 ]] || { echo "couldn't switch the check on"; exit 2; }

adb install "$apk" > "$tmp/install.log" 2>&1 &
pid=$!
seen=none   # the worst the screen showed while the install ran: blocked > unknown > other > unreadable > none
for _ in $(seq 1 45); do
  sleep 2
  kill -0 "$pid" 2>/dev/null || break
  now=$(screen)
  case $now in
    blocked)
      seen=blocked
      dismiss 'Got it' || echo "(couldn't close the dialog; close it by hand with «Got it»)"
      break ;;
    unknown)
      seen=unknown
      dismiss "Don't send" || echo "(couldn't close the dialog; close it by hand with «Don't send»)"
      break ;;
    other) seen=other ;;
    unreadable) [[ $seen == none ]] && seen=unreadable ;;
  esac
done
if kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null; rc=timeout; else wait "$pid"; rc=$?; fi
pid=
last=$(grep -E 'Success|Failure' "$tmp/install.log" | tail -1)
sum="$pkg $(shasum -a 256 "$apk" | cut -c1-12)…"

if [[ $seen == blocked || $last == *VERIFICATION_FAILURE* ]]; then
  echo "$sum: BLOCKED (${last:-Play Protect dialog})"; exit 1
elif [[ $seen == unknown ]]; then
  echo "$sum: UNKNOWN to Play Protect (asked to send it for a security check; not sent)"; exit 2
elif [[ $seen == other ]]; then
  echo "$sum: ERROR, Play Store showed a window this script doesn't know during the install (look at the emulator)"; exit 2
elif [[ $seen == unreadable ]]; then
  echo "$sum: ERROR, the screen couldn't be read during the install, so a Play Protect dialog may have been missed"; exit 2
elif [[ $rc == 0 && $last == Success* ]]; then
  echo "$sum: passed"; exit 0
else
  echo "$sum: ERROR, no verdict (adb: ${last:-$rc})"; exit 2
fi
