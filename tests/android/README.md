# تست اپ اندروید روی شبیه‌ساز

ابزارهایی که ۲۰۲۶-۱۲-۰۲ باهاشون تست شد. مختصات‌ها و متن‌های انگلیسی مال شبیه‌ساز `medium_phone`
(۱۰۸۰×۲۴۰۰، اندروید ۱۶، انگلیسی، Pixel launcher) هستن. **هیچ‌وقت با حساب کاربر وارد سایت نشو.**

    android emulator start medium_phone      # تموم شد: android emulator stop medium_phone
    bash                                     # h.sh توی zsh کار نمی‌کنه
    source tests/android/h.sh
    (cd android && ./gradlew -q testDebugUnitTest assembleRelease)
    adb install -r android/app/build/outputs/apk/release/app-release.apk

## «قفل»

    adb shell am start -a android.intent.action.VIEW -d madar://lock    # سایت روی بخش «قفل» (ورود لازمه)
    # بدون ورود: با bridge.mjs به کانال صفحه برس و دستورها رو مستقیم بفرست (پایین‌تر)
    lock_on                                                             # سرویس، بدون رفتن به تنظیمات
    adb shell dpm set-active-admin app.madar/.lock.LockAdmin            # محافظت از حذف
    adb logcat -c; open_app com.google.android.youtube; sleep 4; top; locklog
    # دو‌صفحه‌ای: lock_off، دو تا اپ رو باز کن، split_with com.google.android.youtube، بعد lock_on
    # پنجرهٔ شناور:
    adb shell settings put global enable_freeform_support 1
    adb shell am start --windowingMode 5 -n "'com.google.android.youtube/.app.honeycomb.Shell\$HomeActivity'"
    # سایت:
    adb shell am start -a android.intent.action.VIEW -d https://m.youtube.com/ -p com.android.chrome
    # همون با  --esn android.support.customtabs.extra.SESSION  = مرورگر داخل اپ‌های دیگه
    # جلو کشیدن ساعت: settings put global auto_time 0 و cmd alarm set-time <ms> (بعدش برگردون)
    # زنگ: adb emu gsm call 5551234 / gsm cancel 5551234

«بدون نصب تازه» (Play): قانون رو بدون کانال با ساخت debug بنویس (`am force-stop app.madar.debug`، بعد `shared_prefs/lock.xml` با
`run-as` و `"rules"` = `[{"kind":"APP","target":"com.android.vending","label":"Google Play Store","mode":"NO_INSTALL","minutes":0,"from":0,"to":0}]`)
و سرویس `app.madar.debug/app.madar.lock.LockService` رو روشن کن (اولین بار فهرست اپ‌های فعلی رو نگه می‌داره). بعد یه اپی که توی اون فهرست
نبوده رو با `adb install -i com.android.vending x.apk` نصب کن (نصب‌کننده = Play) ← لاگ `new from a store, closed: 1`.
اپ آزمایشی بی‌دردسر: یه کپی از خود مدار با اسم دیگه — توی `app/build.gradle.kts` موقتاً `applicationIdSuffix = ".probe"` و توی
`app/src/debug/res/values/strings.xml` `file_provider_authority` = `app.madar.probe.fileprovider`، `assembleDebug`، APK رو کپی کن و هر دو رو
برگردون. `adb uninstall app.madar.probe` ← قانون توی prefs می‌مونه؛ `adb install` بدون `-i` و باز کردنش ← صفحهٔ «همیشه بسته».
**Play Protect:** `tests/android/play-protect.sh <apk>` (هر release گوشی قبل از انتشار). دستی: `adb shell settings put global verifier_verify_adb_installs 1` و `adb install -r` همون اسکن آپدیت واقعی رو اجرا می‌کنه
(بعدش برگردون به 0). هر چیزی که به سرویس دسترس‌پذیری یا مجوزها دست می‌زنه، قبل از انتشار این‌جوری امتحان بشه.

«اول انگلیسی»: `node tests/android/bridge.mjs 'tAsk("english.on", { goal:30, rest:5 })'` (سرویس قفل باید روشن باشه) ← `closed: true`؛
یوتیوب ← لاگ `stop 1 NoEnglish`، دکمهٔ «شروع انگلیسی» صفحهٔ بستن مدار رو روی بخش انگلیسی باز می‌کنه و مدار باز می‌مونه. ساعت رو با
`tAsk("english.start", { minutes:1 })` یا جلو کشیدن ساعت امتحان کن. خاموش کردن رمز می‌خواد (یا `english.off` رو با `lock_off` قبلش).
**این رو با ساخت release تست کن، نه debug:** ساخت debug (`app.madar.debug`) assetlinks نداره، پس مدار توی Custom Tab با نوار آدرس باز
می‌شه و قفل اون رو «سایت github.io» می‌بینه و می‌بنده.

وب‌اپ نصب‌شده (PWA): `tests/android/fake-webapk.sh atest1 Probe squoosh.app` (توضیح بالای فایل؛ اول خط فرمان Chrome). لاگ `web app task N`
یعنی task یاد گرفته شد. آخرش وب‌اپ‌های آزمایشی رو uninstall و `/data/local/tmp/chrome-command-line` رو پاک کن.

صفحه‌هایی که باید با رمز فعال بسته بشن: اطلاعات اپ مدار، حذف، صفحهٔ سرویس دسترسی، مدیر دستگاه. باید باز بمونن:
خود تنظیمات، فهرست اپ‌ها، فهرست دسترسی، Wi-Fi، اطلاعات بقیهٔ اپ‌ها، **و پنجره‌های نصب آپدیت خود مدار**.
آخر تست قفل رو با رمز از صفحهٔ خودش خاموش کن، وگرنه `adb uninstall` نمی‌تونه.

## کانال سایت ↔ گوشی («قفل»)

    adb forward tcp:19333 localabstract:chrome_devtools_remote
    node tests/android/bridge.mjs 'tAsk("state")' 'tAsk("rule.put", { isNew:true, rule:{ kind:"SITE", target:"x.com", mode:"ALWAYS" } })'
    adb logcat -d -s MadarBridge          # channel requested / ready
    # رمز: tAsk("…") که needPassword داد، بعد tOpen("password") و توی برگه رمز رو تایپ کن

`bridge.mjs` صفحه رو دوباره لود می‌کنه تا پورت رو بگیره (برای همین جای «ورود» مهم نیست) و جواب‌های تکه‌تکه رو سرهم می‌کنه.
فهرست اپ‌های زیاد رو با یه ساخت موقت امتحان کن: توی `LockOps` شاخهٔ `"apps"`، `Phone.launchable(c).let { l -> List(12) { l }.flatten() }` (برگردون!). تازه که assetlinks عوض شده، Google تا
یه ساعت نسخهٔ قدیمی رو نگه می‌داره و کانال باز نمی‌شه (`channel requested: true` ولی `ready` نه). روی شبیه‌ساز می‌شه منتظر نموند:
توی Chrome `chrome://flags` ← «Enable command line on non-rooted devices» روشن، بعد
`adb shell "echo '_ --disable-digital-asset-link-verification-for-url=https://mohammad100afghahi-ctrl.github.io' > /data/local/tmp/chrome-command-line"`
و Chrome رو force-stop کن. آخرش فایل رو پاک و فلگ رو Default کن.

## ویجت‌ها

ساخت debug (`app.madar.debug`، کنار release نصب می‌شه) که صفحهٔ پنهانش به‌جای سایت واقعی harness رو باز می‌کنه (دادهٔ نمونه، بدون حساب):

    # harness روشن روی پورت 8773 (launch.json: planner-harness)
    (cd android && ./gradlew -q assembleDebug -PmadarWidgetUrl=http://10.0.2.2:8773/app?app=widget)
    adb install -r android/app/build/outputs/apk/debug/app-debug.apk
    adb shell monkey -p app.madar.debug -c android.intent.category.LAUNCHER 1   # یه بار باز کن، وگرنه اپ «stopped» ـه و ویجتش کشیده نمی‌شه
    adb logcat -s MadarWidget          # page: token / job / snapshot / signed-out

- گذاشتن ویجت: نگه داشتن روی صفحهٔ خانه ← Widgets ← «مدار» (آخر فهرست). `input draganddrop` شبیه‌ساز رو انداخت؛ کشیدن با
  `adb shell "input motionevent DOWN x y; sleep 1.5; input motionevent MOVE x y2; sleep 0.4; input motionevent MOVE x y3; sleep 1.2; input motionevent UP x y3"`.
- نشست بدون ورود: harness خودش «واردشده»ست و توکن نمی‌خواد؛ فقط گوشی باید فکر کنه راه ورود داره: با `adb shell run-as app.madar.debug`
  توی `shared_prefs/madar_widget.xml` مقدار `session` رو `OK` بذار (ساخت debug assetlinks نداره، پس کانال Chrome بهش نمی‌رسه).
  روی release و سایت واقعی، با `bridge.mjs`: `tAsk("widget.snapshot", { v:1, at:Date.now(), tasks:[] })` ← `needSession:true` (اگه ویجتی
  گذاشته شده) و `tAsk("widget.session", { token_hash:"not-a-real-token-abcdefgh" })` ← لاگ `page: token` بعد `page: signed-out`.
- «قفل امروز» با قاعده‌های آزمایشی: `lock_on` و `rule.put` از `bridge.mjs` (بالا). آخرش سرویس رو خاموش کن.
- بعد از ریستارت شبیه‌ساز ویجت‌ها خودشون دوباره کشیده می‌شن (`MadarApp`).

## زنگ یادآوری

بدون ورود و بدون صبر برای یادآوری واقعی: `adb shell pm grant app.madar android.permission.POST_NOTIFICATIONS`، مدار رو باز کن، بعد

    node tests/android/bridge.mjs 'tAsk("widget.snapshot", { v:1, at:Date.now(), tasks:[], alarms:[{ title:"آزمایش", at:Date.now()+60000 }] })'
    adb logcat -s MadarAlarm      # next alarm in 59s ← fire: 1 due, 1 ringing ← ringing ← confirmed

- صدا: `adb shell dumpsys audio | grep "state:started" | grep USAGE_ALARM`. ساعتِ زنگ: `adb shell dumpsys alarm | grep -A6 app.madar.alarm.FIRE`.
- راه push: با `cdp.mjs` از service worker سایت اعلان بساز: `showNotification("یادآوری کار", { body:"آزمایش", tag:"medar-task-x", timestamp:Date.now() })`.
- همون عنوان تا ۹۰ ثانیه بعد از زنگش دوباره زنگ نمی‌زنه (یکی حساب می‌شه)؛ بین دو تست عنوان رو عوض کن.
- `bridge.mjs` با صفحهٔ خاموش گیر می‌کنه: اول snapshot، بعد `input keyevent 223`.

## آپدیت خودکار

یه ساخت با `-PmadarVersionCode=<کمتر از آخرین release>` نصب کن (قبلش uninstall)، باز کن، `updlog`.

## اعلان push

`adb forward tcp:19333 localabstract:chrome_devtools_remote`، بعد `cdp.mjs` (اجرای JS توی صفحهٔ داخل اپ) و
`push.mjs` (اعلان واقعی با کلید یه‌بارمصرف). آخرش `adb forward --remove tcp:19333`.

## تله‌ها

- **اول `export ANDROID_SERIAL=emulator-5554`** (یا سریال شبیه‌ساز خودت): شاید یه دستگاه واقعی (مثلاً تلویزیون) هم به adb وصل باشه و
  `h.sh` سریال نمی‌ده. `adb kill-server` اون رو قطع می‌کنه. شبیه‌ساز جدا و بی‌رد: `emulator @galaxy_z_fold7 -port 5570 -read-only -no-snapshot -no-window`.
- `uiautomator dump` (یعنی `t` و `texts`) سرویس‌های دسترسی رو لحظه‌ای قطع می‌کنه؛ وسط تست بستن صداش نزن.
- `t "باشه"` روی عنوانی که «باشه» داره هم می‌زنه؛ `t 'text="باشه"'` بنویس.
- کیبورد که بالا بیاد پنجره جابه‌جا می‌شه؛ بین فیلدها با `input keyevent 61` (Tab) برو.
- بعد از بیدار شدن شبیه‌ساز از snapshot، اتصال اعلان گوگل مرده‌ست: یه بار
  `cmd connectivity airplane-mode enable` و `disable`.
- پورت ۹۲۲۲ روی این مک شاید مال یه ابزار دیگه باشه. `adb` گاهی لحظه‌ای «device offline» می‌شه؛ نتیجهٔ اون لحظه
  رو قبول نکن و دوباره اجرا کن.
- **Chrome 158 عنوان صفحه رو به دسترس‌پذیری نمی‌ده** (متن WebView خالیه). قفل صفحهٔ خود مدار رو از روی task می‌شناسه
  (`taskId=` توی `AccessibilityWindowInfo.toString()` در برابر `ActivityManager.appTasks`). شبیه‌ساز با Chrome قدیمی‌تر این رو نشون نمی‌ده.
- بعد از `adb install -r` روی ساخت release کانال سایت ↔ گوشی گاهی مرده‌ست (`bridge` جواب `{}` می‌ده): Chrome رو `force-stop` کن و مدار رو دوباره باز کن.
- انیمیشن‌ها: `adb shell screenrecord`، بعد `frames.swift` (فریم‌ها) و `sheet` (کنار هم).
