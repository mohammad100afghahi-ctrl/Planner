#!/bin/bash
# Play Protect's verdict on an APK, as a phone would get it on install: installs it on the running emulator with
# Google's install-time check switched on, then says «passed» or «BLOCKED» (and taps «Got it», never «Install anyway»).
#
#   tests/android/play-protect.sh android/app/build/outputs/apk/release/app-release.apk
#
# Needs an emulator image with Google Play (medium_phone), booted. Uninstalls the app first (it's a test device).
# Run it on every release APK before it becomes the one the app updates to: 1.16, 1.17 and 1.19 were blocked
# on the phone (PROJECT_CONTEXT.md, 2026-12-08). A pass is only today's verdict; Google can flag a file later.
set -u
apk="$1"
pkg=$("$(ls -d ~/Library/Android/sdk/build-tools/*/ | tail -1)aapt" dump badging "$apk" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
tmp=$(mktemp -d)
adb uninstall "$pkg" >/dev/null 2>&1
adb shell settings put global verifier_verify_adb_installs 1
adb install "$apk" > "$tmp/install.log" 2>&1 &
pid=$!
verdict="no answer in 90 s"
for _ in $(seq 1 45); do
  sleep 2
  if ! kill -0 $pid 2>/dev/null; then verdict="passed ($(tail -1 "$tmp/install.log"))"; break; fi
  adb shell uiautomator dump /sdcard/pp.xml >/dev/null 2>&1; adb pull /sdcard/pp.xml "$tmp/ui.xml" >/dev/null 2>&1
  if grep -q "Harmful app blocked" "$tmp/ui.xml"; then
    verdict="BLOCKED (Harmful app blocked)"
    at=$(python3 -c "import re,sys;s=open(sys.argv[1]).read();m=re.search(r'text=\"Got it\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"',s);print((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2)" "$tmp/ui.xml")
    adb shell input tap $at; sleep 2; kill $pid 2>/dev/null
    break
  fi
done
adb shell settings put global verifier_verify_adb_installs 0
rm -rf "$tmp"
echo "$pkg $(shasum -a 256 "$apk" | cut -c1-12)…: $verdict"
[[ $verdict == passed* ]]
