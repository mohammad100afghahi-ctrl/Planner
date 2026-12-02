# Helpers for driving an Android emulator. Use from bash (not zsh): source tests/android/h.sh
# Screenshots go to $OUT (default: a temp folder), never into the repo.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${OUT:-${TMPDIR:-/tmp}/madar-android}"
# a program is built and run from here, so the folder must be ours alone
mkdir -p -m 700 "$OUT" 2>/dev/null
if [ -L "$OUT" ] || [ ! -O "$OUT" ] || ! chmod 700 "$OUT"; then echo "not a private folder: $OUT" >&2; unset OUT; return 1; fi
export OUT

# shot name [long side]: $OUT/name.png, and a small $OUT/name_s.png to look at
shot(){ adb exec-out screencap -p > "$OUT/$1.png"; sips -Z "${2:-900}" "$OUT/$1.png" --out "$OUT/$1_s.png" >/dev/null; }
# the activity in front
top(){ adb shell dumpsys activity activities | grep -m1 topResumedActivity | sed -E 's/.*u0 ([^ ]+).*/\1/'; }
# every text on screen. uiautomator cuts accessibility services off for a moment:
# never call texts/t between opening a closed app and checking that «قفل» closed it
texts(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | grep -oE ' text="[^"]+"' | sed 's/ text=//' | tr '\n' ' '; echo; }
# t "label": tap the first node whose text contains it; t 'text="باشه"' for the exact text
t(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; local b; b=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -F 'text="' | grep -F -- "$1" | head -1 | grep -oE 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' '); set -- "$1" $b; [ -z "$2" ] && { echo "not found: $1"; return 1; }; adb shell input tap $(( ($2+$4)/2 )) $(( ($3+$5)/2 )); sleep 1; }
# last lines of «قفل» / of the updater
locklog(){ adb logcat -d -s MadarLock | tail -"${1:-5}" | sed -E 's/^.*MadarLock: //'; }
updlog(){ adb logcat -d -s MadarUpdater | tail -"${1:-5}" | sed -E 's/^.*MadarUpdater: //'; }
open_app(){ adb shell monkey -p "$1" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; }
task_id(){ adb shell dumpsys activity recents | grep -oE "Task\{[^}]*$1[^}]*\}" | head -1 | grep -oE '#[0-9]+' | tr -d '#'; }
# split_with package: the app in front on top, this one (already in recents) below
split_with(){ adb shell dumpsys activity service SystemUIService WMShell splitscreen moveToSideStage "$(task_id "$1")" 1 >/dev/null; }
lock_on(){ adb shell settings put secure enabled_accessibility_services app.madar/app.madar.lock.LockService; adb shell settings put secure accessibility_enabled 1; }
lock_off(){ adb shell settings put secure enabled_accessibility_services '""'; }
# sheet out.png a.png b.png …: side by side
sheet(){ [ -x "$OUT/montage" ] || swiftc -O "$HERE/montage.swift" -o "$OUT/montage" 2>/dev/null; local o="$1"; shift; "$OUT/montage" "$o" 1 "$@"; sips -Z 1200 "$o" >/dev/null; }
