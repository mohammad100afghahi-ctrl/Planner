---
name: release-android
description: انتشار نسخهٔ تازهٔ اپ اندروید گوشی مدار بعد از تغییر کد android/ (نه android/tv/). وقتی کد بومی گوشی عوض شده و باید به گوشی کاربر برسه.
---

# انتشار اپ گوشی

1. `versionCode` و `versionName` رو در `android/version.properties` یکی بالا ببر.
2. commit و پوش روی main.
3. شبیه‌ساز رو روشن کن: `android emulator start medium_phone`. `release.sh` بدون اون منتشر نمی‌کنه، چون اول APK رو با
   `tests/android/play-protect.sh` چک می‌کنه.
4. `android/release.sh "یادداشت کوتاه فارسی"`. اسکریپت امضا رو با `android/assetlinks.json` مقایسه می‌کنه و release
   `android-v<code>` با `madar.apk` می‌سازه.
5. اپ گوشی خودش `releases/latest` رو چک می‌کنه. به کاربر بگو آپدیت از اعلان میاد.

اگه بعد از انتشار Play Protect روی گوشی بستش: `gh release edit android-v<N> --prerelease --latest=false` و نسخهٔ سالم قبلی رو
`--latest` کن. جزئیات: `docs/android.md`.
