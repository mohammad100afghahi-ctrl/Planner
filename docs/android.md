# اپ اندروید — راهنمای کار

**اپ اندروید (`android/`، از ۲۰۲۶-۱۲-۰۲).**
- اپ = همون سایت داخل Chrome، تمام‌صفحه (TWA با `androidbrowserhelper`). صفحه‌ها و اعلان‌های push
  از سایت میان، پس **تغییر سایت نسخهٔ تازهٔ اپ نمی‌خواد.** فقط کد بومی (`android/`) با انتشار به گوشی می‌رسه.
- انتشار: versionCode (و versionName) در `android/version.properties` بالا → commit و پوش → `android/release.sh
  "یادداشت"`. اسکریپت امضا رو با assetlinks مقایسه می‌کنه و release `android-v<code>` با `madar.apk` می‌سازه.
  **قبلش شبیه‌ساز `medium_phone` رو روشن کن:** `release.sh` خودش APK ساخته‌شده رو با `tests/android/play-protect.sh` (چک نصب Google) امتحان
  می‌کنه و اگه «passed» نشد منتشر نمی‌کنه (یه ساخت تازه از همون کد معمولاً رد می‌شه). اگه بعد از انتشار روی گوشی بسته شد:
  `gh release edit android-v<N> --prerelease --latest=false` و نسخهٔ قبلی سالم `--latest`؛ ولی اپ فقط نسخهٔ بالاتر از خودش رو می‌گیره، پس
  کسی که فایل بسته‌شده رو (با «Install anyway») نصب کرده فقط با یه نسخهٔ بالاتر و سالم درمیاد.
  اپ موقع باز شدن و هر ۱۲ ساعت `releases/latest` رو چک می‌کنه (`update/Updater.kt`) و با PackageInstaller
  نصب می‌کنه؛ اگه اندروید تپ بخواد، اعلان «نسخهٔ تازهٔ مدار آماده‌ست» میاد. لینک نصب اول/دستی:
  `https://github.com/mohammad100afghahi-ctrl/Planner/releases/latest/download/madar.apk`.
- کلید امضا **بیرون از مخزن**: `~/Projects/Madar-signing/` (یا `$MADAR_SIGNING_DIR`). گم بشه = آپدیت‌ها
  نصب نمی‌شن و اپ باید پاک و از نو نصب بشه. هیچ‌وقت توی مخزن یا GitHub Secrets نره.
- فایل تأیید (Digital Asset Links): چون سایت زیر `github.io/Planner` هست، فایل باید ریشهٔ دامنه باشه →
  مخزن جدای `mohammad100afghahi-ctrl.github.io` (`.well-known/assetlinks.json` + `.nojekyll`). منبعش
  `android/assetlinks.json`؛ اگه کلید یا package عوض شد هر دو. بدون این فایل اپ نوار آدرس نشون می‌ده.
- ساخت روی این مک: Android Studio و SDK در `~/Library/Android/sdk`، `android` CLI، Gradle از wrapper،
  `android/local.properties` (محلی). `./gradlew assembleRelease`. شبیه‌ساز: `android emulator start medium_phone`
  (Chrome داره). تست آپدیت: یه ساخت با `-PmadarVersionCode=<کمتر از آخرین release>` نصب کن و اپ رو باز کن.
- اجازهٔ اعلان: اندروید ۱۳+ اعلان‌های push سایت رو به اسم اپ نشون می‌ده، پس اپ بار اول خودش اجازهٔ اعلان می‌گیره.

**ویجت‌های گوشی (`android/app/src/main/kotlin/app/madar/widget/` + `ui-widget.js`، از ۲۰۲۶-۱۲-۰۴، اپ 1.14).**
- ویجت هیچ قاعده‌ای از خودش نداره: سایت یه «عکس لحظه‌ای» (`widgetSnapshot` در ui-widget.js، v:1) از همون `todayData`،
  `computeStreak`، `tvUpcoming` و `briefSections` صفحه‌ها می‌سازه و گوشی فقط نشونش می‌ده (`Widgets.kt`). «قفل امروز» تنها استثناست:
  از `LockStore` خود گوشی می‌خونه و هیچ راه نوشتنی نداره. «مادر» هیچ‌وقت روی ویجت نمیاد (صفحهٔ خانه رو هر کی گوشی دستشه می‌بینه).
- دو راه رسیدن داده: (۱) سایت باز توی اپ عکس رو بعد از هر رندر از کانال «قفل» می‌فرسته (`widget.snapshot` → `LockOps` → `Widgets.op`)؛
  (۲) اپ بسته = صفحهٔ پنهان: `WidgetSync` (WorkManager: بعد از تیک/افزودن با ۱.۵ ثانیه تأخیر، هر ساعت، ۰۰:۰۲) سایت رو توی یه WebView
  نامرئی (`WidgetPage`، `MadarWidget/<code>` ته user agent، کانال `MadarWidget` فقط برای origin سایت) باز می‌کنه؛ سایت (`IN_WIDGET_APP`)
  وارد می‌شه، تیک‌ها و کارهای تازه رو با تابع‌های خودش انجام می‌ده (`toggleTaskDone`، `tvParseSpoken` برای «فردا ساعت ۵ …»)، عکس تازه
  می‌ده و بسته می‌شه. یکی‌یکی (Mutex)، سقف ۶۰ ثانیه.
- نشست صفحهٔ پنهان **جدا** از سایته (refresh token یه‌بارمصرفه؛ مشترک باشه دو طرف هم رو بیرون می‌ندازن): جواب `widget.snapshot`
  اگه `needSession` بود، سایت از `tv-pair {action:"device"}` (با JWT کاربر، نه توکن هوش مصنوعی) یه `token_hash` می‌گیره و با
  `widget.session` به گوشی می‌ده؛ صفحهٔ پنهان با `verifyOtp` نشست خودش رو می‌سازه. توکن یه‌بارمصرف، ۵۰ دقیقه. خروج از حساب توی اپ =
  `widget.signout` = پاک شدن عکس، کارهای منتظر و نشست صفحهٔ پنهان.
- کلید صندوق برای ویجت‌ها و زنگ (از ۲۰۲۶-۱۲-۲۰، `ui-widget.js`): «کارها» قفله، پس عکس ویجت روی دستگاه بی‌کلید فقط «یه کار» /
  «یه یادآوری» داره و زنگ‌ها رو عوض نمی‌کنه (عکس بدون `alarms` = زنگ‌های قبلی می‌مونن). تنظیمات ← امنیت ← صندوق رمزدار ← «ویجت‌ها و زنگ»
  (فقط توی اپ، وقتی صندوق روی گوشی بازه): رمز صندوق → توکن `vk1` + کلید (base64url، ۴۳ نویسه) + `token_hash` تازه از همون راه
  `widget.session` (الگوی `TOKEN` در Widgets.kt از اپ 1.33 عوض نشده، پس نسخهٔ تازهٔ اپ نمی‌خواد). صفحهٔ پنهان کلید رو جدا می‌کنه،
  نگه می‌داره (`vaultKeep`) و با بقیه‌ش وارد می‌شه. تا کلید نرسیده، کار تازه از ویجت منتظر می‌مونه (نوشتن بی‌کلید ممکن نیست).
- تیک و کار تازه فوری روی ویجت دیده می‌شن (`WidgetStore`، روی عکس سوار می‌شن) و تا رسیدن به سایت می‌مونن؛ کار تازه شناسهٔ خودش رو داره
  که دوبار ثبت نشه؛ بعد از ۲۴ ساعت دور ریخته می‌شن. «بعدی» و «قفل» با TIME_TICK (وقتی پروسه زنده‌ست) و `redrawIn` شمارش می‌کنن.
- ظاهر: «برجسته» سایت (از اپ 1.33؛ `widget_card`، `widget_row` با نوار زرشکی سمت راست و `widget_row_done` خاکستری برای کار
  انجام‌شده، `widget_pill` با لبهٔ پایینی، بقیهٔ `drawable/widget_*`؛ رنگ‌های `w_*` در colors.xml)، فونت Vazirmatn از `res/font`
  (RemoteViews فقط این‌طوری فونت می‌گیره). آیکون‌ها همون Font Awesome سایت (`wi_*`). برگهٔ «افزودن» (`AddTaskActivity`) پنجرهٔ جدا با
  پس‌زمینهٔ تیره (blur «شیشه‌ای» برداشته شد).
- دادهٔ تازه‌ای توی دیتابیس نیست، پس پشتیبان/MCP/بریف تغییری نمی‌خوان. بخش تازه‌ای که به سایت اضافه بشه و زمان‌دار باشه، اگه به درد
  ویجت می‌خوره، توی `widgetSnapshot` هم بیاد (v رو بالا نبر مگه شکل عکس عوض بشه؛ اپ عکس با v دیگه رو نمی‌گیره).
- تست: `tests/android/README.md` ← «ویجت‌ها» (ساخت debug با `-PmadarWidgetUrl` روی harness، بدون ورود به حساب).

