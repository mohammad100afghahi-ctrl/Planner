#!/bin/bash
# Builds the signed APK and publishes it as the GitHub release the installed app
# updates itself from (app/src/main/kotlin/app/madar/update/Updater.kt).
#
#   1. bump versionCode (+ versionName) in android/version.properties
#   2. commit and push
#   3. start the medium_phone emulator (the Play Protect check), then android/release.sh "short note about what changed"
#
# The signing key is outside the repo (~/Projects/Madar-signing, or $MADAR_SIGNING_DIR).
set -euo pipefail
cd "$(dirname "$0")"

code=$(grep '^versionCode=' version.properties | cut -d= -f2)
name=$(grep '^versionName=' version.properties | cut -d= -f2)
tag="android-v$code"
notes="${1:-نسخهٔ $name}"

last=$(gh release list --limit 50 --json tagName --jq '[.[].tagName | select(startswith("android-v")) | ltrimstr("android-v") | tonumber] | max // 0')
if [ "$code" -le "$last" ]; then
  echo "versionCode $code is not above the last release ($last): bump it in version.properties" >&2
  exit 1
fi
if [ -n "$(git status --porcelain -- .)" ]; then
  echo "android/ has uncommitted changes: commit and push first" >&2
  exit 1
fi
git fetch -q origin main
head=$(git rev-parse HEAD)
if ! git merge-base --is-ancestor "$head" origin/main; then
  echo "this commit isn't on GitHub yet: push first" >&2
  exit 1
fi

./gradlew -q --no-daemon :app:clean :app:assembleRelease
apk=app/build/outputs/apk/release/app-release.apk

# The APK must be signed with the key the site trusts (assetlinks.json),
# otherwise the app shows a URL bar and can't update over the installed one.
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
apksigner=$(ls -d "$sdk"/build-tools/*/apksigner | tail -1)
cert=$("$apksigner" verify --print-certs "$apk" | sed -n 's/.*SHA-256 digest: //p' | head -1 | tr 'a-f' 'A-F')
trusted=$(tr -d ':' < assetlinks.json | grep -o '[0-9A-F]\{64\}' | head -1)
if [ -z "$cert" ] || [ "$cert" != "$trusted" ]; then
  echo "APK certificate ($cert) doesn't match assetlinks.json ($trusted)" >&2
  exit 1
fi

# Play Protect blocked 1.16, 1.17 and 1.19 on the phone: nothing is published that its install check doesn't pass today
# (needs the medium_phone emulator running; tests/android/play-protect.sh).
if ! ../tests/android/play-protect.sh "$apk"; then
  echo "Play Protect didn't pass this APK (or couldn't be asked): not published" >&2
  exit 1
fi

out=$(mktemp -d)
cp "$apk" "$out/madar.apk"
gh release create "$tag" "$out/madar.apk" --target "$head" --title "Android $name" --notes "$notes" --latest
rm -rf "$out"
echo "published $tag — installed apps pick it up on their next launch"
