#!/bin/bash
# Builds the signed TV APK (android/tv) and publishes it as the GitHub release the
# TV app updates itself from (tv/src/main/kotlin/app/madar/tv/TvUpdater.kt).
#
#   1. bump versionCode (+ versionName) in android/tv/version.properties
#   2. commit and push
#   3. android/release-tv.sh "short note about what changed"
#
# The release is tagged tv-v<code> and marked "not latest": the phone app updates
# from releases/latest and must never see a TV build. Most TV changes are site
# changes (ui-tv.js) and need no release at all.
# The signing key is outside the repo (~/Projects/Madar-signing, or $MADAR_SIGNING_DIR).
set -euo pipefail
cd "$(dirname "$0")"

code=$(grep '^versionCode=' tv/version.properties | cut -d= -f2)
name=$(grep '^versionName=' tv/version.properties | cut -d= -f2)
tag="tv-v$code"
notes="${1:-نسخهٔ $name تلویزیون}"

last=$(gh release list --limit 100 --json tagName --jq '[.[].tagName | select(startswith("tv-v")) | ltrimstr("tv-v") | tonumber] | max // 0')
if [ "$code" -le "$last" ]; then
  echo "versionCode $code is not above the last TV release ($last): bump it in tv/version.properties" >&2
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

./gradlew -q --no-daemon :tv:clean :tv:assembleRelease
apk=tv/build/outputs/apk/release/tv-release.apk

# Same key as the phone app: an update signed with any other key won't install.
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
apksigner=$(ls -d "$sdk"/build-tools/*/apksigner | tail -1)
cert=$("$apksigner" verify --print-certs "$apk" | sed -n 's/.*SHA-256 digest: //p' | head -1 | tr 'a-f' 'A-F')
trusted=$(tr -d ':' < assetlinks.json | grep -o '[0-9A-F]\{64\}' | head -1)
if [ -z "$cert" ] || [ "$cert" != "$trusted" ]; then
  echo "APK certificate ($cert) doesn't match the signing key (assetlinks.json: $trusted)" >&2
  exit 1
fi

out=$(mktemp -d)
cp "$apk" "$out/madar-tv.apk"
gh release create "$tag" "$out/madar-tv.apk" --target "$head" --title "TV $name" --notes "$notes" --latest=false
rm -rf "$out"
echo "published $tag — TVs pick it up within 6 hours (or when مدار next starts)"
echo "first install: https://github.com/mohammad100afghahi-ctrl/Planner/releases/download/$tag/madar-tv.apk"
