---
name: release-tv
description: انتشار نسخهٔ تازهٔ اپ تلویزیون مدار بعد از تغییر کد android/tv/. تغییر داشبورد (ui-tv.js) این رو نمی‌خواد.
---

# انتشار اپ تلویزیون

1. `versionCode` و `versionName` رو در `android/tv/version.properties` یکی بالا ببر.
2. commit و پوش روی main.
3. `android/release-tv.sh "یادداشت کوتاه فارسی"`. release `tv-v<code>` با `madar-tv.apk` و `--latest=false` ساخته می‌شه.
4. چک کن `releases/latest` هنوز یه `android-v…` باشه، چون اپ گوشی همون رو می‌خونه و نباید ساخت تلویزیون رو بگیره.
5. به کاربر بگو تلویزیونش (اندروید ۱۱) یه بار «Update» می‌خواد. `TvUpdater` هر ۶ ساعت چک می‌کنه.

جزئیات: `docs/tv.md`.
