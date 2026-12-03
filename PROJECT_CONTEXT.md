# مدار — نقشه و راهنمای پروژه

قانون‌ها توی CLAUDE.md هستن؛ این فایل «کجا چیه» و «چطور انجامش بدم» رو نگه می‌داره، و
پایینش تاریخچهٔ تغییرهاست. بدون هیچ اطلاعات شخصی (مخزن عمومیه).

## پروژه (به‌روز ۲۰۲۶-۱۲-۰۲)

- مخزن: https://github.com/mohammad100afghahi-ctrl/Planner — شاخهٔ main، سایت از main
  با GitHub Pages منتشر می‌شه: https://mohammad100afghahi-ctrl.github.io/Planner/
- پوشهٔ محلی: `/Users/m.b.a/Projects/Planner` (قبلاً `~/Documents/Planner`؛ یادداشت‌های
  تاریخچه هنوز مسیر قدیمی رو دارن).
- Supabase: پروژهٔ «Planner»، ref `byqowlvyupcusjjyxwaf`، از طریق Supabase MCP.
- فقط Claude روی پروژه کار می‌کنه (Codex از ۲۰۲۶-۱۱ دیگه نه؛ یادداشت‌های قدیمی Codex توی
  تاریخچه مونده‌ن).
- روی این Mac: Supabase CLI و deno نیست، node هست؛ `gh` وارد حسابه (برای release). edge functionها با
  `deploy_edge_function` در Supabase MCP و با کل محتوای فایل deploy می‌شن؛ بعدش با
  `get_edge_function` با مخزن مقایسه کن.

## ادامه از اینجا (به‌روز ۲۰۲۶-۱۲-۰۳)

هر جلسه که کاری تموم شد یا ترتیب عوض شد، همین بخش رو به‌روز کن. بخش شخصی‌ترش اول CLAUDE.local.md ـه.

**الان چی منتشره:** سایت sw `v133`؛ اپ اندروید 1.13 (versionCode 15، release `android-v15`)؛ اپ تلویزیون 1.4 (versionCode 6،
release `tv-v6`). همه‌چیز روی main ـه، کار نیمه‌تموم و شاخهٔ باز نیست.

**تازه‌ترین (۲۰۲۶-۱۲-۰۳، دور دوم تلویزیون):** کارت یادآوری روی هر برنامه، «قفل تلویزیون» (برنامه‌های تماشا، سقف روزانه، ساعت‌های
بسته، کارت «N دقیقه تماشا، یه‌سره»، رمز در پنجرهٔ خود اپ)، کار با صدا، تایمر بزرگ انگلیسی، «بعدی»، حالت مهمان (تاریخچهٔ همین روز، پایین).
همه روی harness و شبیه‌ساز Google TV (اندروید ۱۴) تست شدن. ۲۰۲۶-۱۲-۰۴ اپ 1.1 با adb روی تلویزیون کاربر نصب شد و کانال اونجا هم
وصل شد (دکمه‌های قفل و میکروفون اومدن)؛ کارت، قفل و صدا اونجا هنوز امتحان نشدن. **منتظر:** کاربر «قفل مدار» رو از تنظیمات ← دسترسی‌پذیری روشن کنه، برنامه‌های تماشا رو خودش انتخاب کنه، و کسی که رمز «قفل» گوشی
دستشه همون رمز رو یه بار روی تلویزیون بزنه. چیزهایی که فقط اونجا معلوم می‌شه: کلید جست‌وجوی ریموت به اپ می‌رسه یا نه (دکمهٔ
Assistant به اپ نمی‌رسه؛ میکروفون کنار «برنامه امروز» همیشه هست)، تشخیص گفتار فارسی روی تلویزیون خودش، و متن‌های تنظیمات اون برای Guard.

**تازه‌ترین (۲۰۲۶-۱۲-۰۳): اپ تلویزیون** برای Google TV — داشبورد تلویزیونی، ورود با QR از گوشی، صفحه هیچ‌وقت
نمی‌خوابه، با روشن شدن تلویزیون خودش میاد (پایین، «راهنمای کار»). روی تلویزیون خود کاربر (اندروید ۱۱) نصب شد (با adb از
همین مک)، وارد شد و کار می‌کنه؛ بعدش به خواستهٔ کاربر پوستهٔ «شیشه‌ای» و رفتن روی سررسیدها با ریموت اضافه شد (sw v122)، و
نشونهٔ «موارد بیشتر پایین‌تر»: سررسیدها صفحه‌به‌صفحه با نقطه‌ها (sw v126).
**منتظر:** نظر کاربر بعد از چند روز استفاده. چیزهایی که فقط روی تلویزیون خودش معلوم می‌شه: صفحهٔ «Display over other apps» توی
تنظیمات تلویزیون هست یا نه (اگه نیست: `adb shell appops set app.madar.tv SYSTEM_ALERT_WINDOW allow` و بعد `adb shell svc power reboot`)،
Energy saver روی Never می‌ره یا نه، اندازهٔ صحنه روی صفحهٔ خودش، ورود QR با حساب واقعی (approve با کاربر واقعی تست نشده)، و
اولین آپدیت (اندروید بار اول یه «Install» می‌پرسه).

**قبل‌تر («قفل»):** صفحهٔ «قفل» از اپ 1.5 یه بخش خود سایته (`ui-lock.js`) که با کانال postMessage با گوشی حرف می‌زنه (پایین، «راهنمای
کار»). ۲۰۲۶-۱۲-۰۳ کاربر «به گوشی وصل نشد» دید: گوشیش هنوز اپ 1.4 داشت (صفحهٔ بومی قدیمی) و آپدیت نرسیده بود. بعد با 1.8 هم
گفت وصل نشد → 1.9. علت واقعی رو خط تشخیص روی گوشیش نشون داد: Chrome 158 کانال رو با origin
`android-app://<host سایت>` می‌ده (Chrome 133 شبیه‌ساز: `android-app://<host سایت>/app.madar`) و صفحه ردش می‌کرد → حالا
`LOCK_ORIGIN` هر سه شکل رو قبول می‌کنه (sw v119؛ v116 تا v118 شکل Chrome 133 رو رد می‌کردن). روی گوشیش وصل شد (و Allow restricted settings هم). بعد «افزودن اپ» خطا داد و خط رو انداخت: فهرست
اپ‌ها با آیکون چند مگابایت بود و از سقف ~۱ مگابایتی Binder رد نمی‌شد → اپ 1.10 + sw v118 (تکه‌تکه، پایین «راهنمای کار»). منتظر
اینکه بگه فهرست اومد. → اومد. بعد صفحهٔ بستن (`BlockScreen`) بازطراحی شد (اپ 1.11، سفت‌تر در 1.12 و 1.13، تاریخچهٔ ۲۰۲۶-۱۲-۰۳ پایین)؛ منتظر نظر کاربر روی گوشیش. کارت «وصل
نشد» یه خط ریز خاکستری انگلیسی داره (`lockDiag`: نسخهٔ Chrome، از کجا باز شده (`app` = توی اپ)، چند بار پورت اومد، origin ردشده،
نسخهٔ اپ از آخرین hello). اگه دوباره گفت، اسکرین‌شات همین خط رو بخواه: `no-ref`/چیزی جز `app` = صفحه توی اپ نیست (PWA قدیمی یا
Chrome)؛ `ports 0` = Chrome اصلاً کانال نداد (assetlinks، warmup)؛ `origin …` = origin با الگو نخوند؛ `ports ≥ 1` بدون وصل =
پیام‌ها برنمی‌گردن (session). بعد `adb logcat -s MadarBridge` (دیباگ بی‌سیم؛ کد جفت‌سازی رو خود کاربر بزنه)؛ `channel requested: true`
بدون `ready` = assetlinks (رابطهٔ use_as_origin) یا کش یه‌ساعتهٔ Google؛ `requested: false` = Chrome warmup نشده. وصل شدن روی
گوشیش تأیید شد؛ برداشتن خط تشخیص (`lockDiag` در ui-lock.js) هنوز مونده، با تغییر بعدی سایت.
هشدار «App was denied access» موقع روشن کردن دسترسی‌پذیری = «تنظیمات محدودشده»ی اندروید برای هر اپ بیرون از فروشگاه؛ از کد
دور زدنی نیست و نباید باشه: اطلاعات اپ ← ⋮ ← Allow restricted settings (یه بار).

**منتظر جواب کاربر:** نتیجهٔ «قفل» روی گوشی سامسونگ. فقط روی شبیه‌ساز (Pixel launcher) تست شده. اگه گزارش اومد:

| گزارش | کجا رو ببین |
|---|---|
| Pop-up یا دو‌صفحه‌ای سامسونگ دور می‌زنه | `LockService.appWindows` / `stop` / `floating`؛ سیاه کردن پنجره در `BlockScreen.cover` |
| سایت توی مرورگری بسته نمی‌شه | شناسهٔ نوار آدرس در `Phone.addressBars` (فقط Chrome 133 دیده شده؛ بقیه از حافظه نوشته شدن) |
| سایت توی مرورگر داخل اپ (مثلاً تلگرام) باز می‌شه | `LockService.pageTitle` و `Sites.titleMatches` (فقط از عنوان صفحه) |
| یه صفحهٔ تنظیمات اشتباهی بسته می‌شه یا راه خاموش کردن باز مونده | `Guard.tampering` و فهرست `pages` (متن‌های One UI حدسی‌ان) |
| سرویس یا مدیر دستگاه روشن نمی‌شه | «Allow restricted settings» در اطلاعات اپ؛ Auto Blocker سامسونگ |
| پنجرهٔ آپدیت مدار بسته می‌شه | `Guard.off` (نباید به پنجرهٔ نصب بخوره) — فوری، چون جلوی رسیدن اصلاح رو می‌گیره |

**بعدش، به ترتیب:**
1. هر راه فراری که کاربر پیدا کرد: بستن، تست، انتشار.
2. ویجت‌ها. تا «قفل» جا نیفتاده سؤالش رو دوباره نپرس. گزینه‌های پیشنهادشده (انتخاب نشده): کارهای امروز با تیک، زنجیرهٔ
   انگلیسی، بریف (بدون ردیف «مادر» مگه بخواد، چون روی صفحهٔ اصلی دیده می‌شه)، افزودن سریع کار.
   مسئلهٔ حل‌نشده: ورود توی Chrome ـه و اپ بومی هیچ نشستی با Supabase نداره. refresh token سایت رو به اپ نده (با چرخش
   توکن، یکی از دو طرف بیرون می‌افته)؛ یه کلید جدا یا edge function با دسترسی محدود لازمه. هنوز طراحی نشده.

**گفته شده ولی ساخته نشده (بدون پرسیدن نساز):** وصل کردن قفل به کارهای مدار (تا کار مهم تموم نشده باز نشه)؛ سطح سخت با Device
Owner (یه بار سیم و برداشتن موقت حساب‌ها)؛ تعداد «جلوت رو گرفت» توی گزارش‌های مدار. بستن فقط یه بخش اپ‌ها (Reels، Shorts) رو کاربر نخواست.

**مشکل‌های شناخته‌شدهٔ باز:**
- Chrome مرده باشه و مدار از «برنامه‌های اخیر» باز بشه، بسته می‌شه (از آیکون درسته).
- آپدیت اپ وقتی صفحه بازه: تا بستن کامل، انیمیشن خروج به آیکون Chrome می‌ره.
- اجازهٔ اعلان بعد از حذف و نصب دوبارهٔ اپ تا راه‌اندازی دوبارهٔ Chrome روی «نپرسیده» می‌مونه.

## نقشهٔ پوشه‌ها

| کجا | چی |
|---|---|
| `index.html` | state، داده، Supabase، realtime، یادآورها، پشتیبان، push؛ اسکریپت پوسته اول `<head>` |
| `ui-shell.js` | کمک‌ها، ناوبری، قاب‌ها، render، ورود |
| `ui-today.js` / `ui-tasks.js` | امروز و «بریف» / تسک‌ها، ویرایشگر، تقویم |
| `ui-pages.js` | انگلیسی، تعمیرات، خریدها، اشتراک‌ها، ایده‌ها، پرامپت‌ها، تونستم، مادر |
| `ui-system.js` | تنظیمات، آرشیو، مرور هفته (پنهان) |
| `ui-lock.js` | «قفل» (فقط توی اپ اندروید؛ داده‌ش روی گوشیه و از کانال `LockBridge` میاد) |
| `ui-tv.js` | داشبورد تلویزیون و ورود با QR (فقط توی اپ تلویزیون، `IN_TV_APP`) + پنجرهٔ «ورود تلویزیون» روی گوشی |
| `ui.css` / `themes.css` / `tailwind.css` / `skins.css` | قانون‌های خوانایی / متغیرهای رنگ (یه پالت) / Tailwind ساخته‌شده (دستی ویرایش نشه) / پوسته‌ها: شیشه‌ای و برجسته (فقط شکل و عمق) |
| `hooshavar.js`، `hooshavar-*.js` | تب «هوشاور» و هر تمرینش (از ۲۰۲۶-۱۱-۲۸ هیچ تمرینی نیست) |
| `task-reminders.js` | یادآورهای تسک |
| `sw.js`، `manifest.json`، آیکون‌ها | PWA و کش |
| `oauth-consent.html` | صفحهٔ اجازهٔ هوش مصنوعی‌ها + فهرست وصل‌شده‌ها و «برگردون» |
| `sql/` | یه فایل برای هر بخش، شِمای دیتابیس. **مستنده، نه دستور اجرا** — اعمال‌شده‌ها رو دوباره کورکورانه اجرا نکن |
| `supabase/functions/` | `send-push` (اعلان‌ها و cronها)، `generate-ai-report` (مرور هفته)، `madar-mcp` (سرور MCP)، `tv-pair` (ورود تلویزیون با QR) |
| `tools/` | `tailwind-build.html` (ساخت tailwind.css، توی مرورگر)، `themes.py` (پالت رنگ → بالای themes.css) |
| `tests/ui-harness/` | اپ روی دادهٔ نمونه بدون Supabase (`serve.py`، `mock.js`، `fixture.js`) |
| `hooshavar-prompt-guide.md` | راهنمای نوشتن درخواست تمرین هوشاور |
| `counsellor-reviews/` | فقط محلی (exclude)، هیچ‌وقت commit نشه |
| `.claude/launch.json` | فقط محلی؛ `planner-harness` برای پیش‌نمایش |
| `tests/android/` | ابزار و دستور تست اپ روی شبیه‌ساز (`README.md`، `h.sh`، `cdp.mjs`، `push.mjs`) |
| `android/` | اپ اندروید (Kotlin، Gradle): خود سایت داخل Chrome (TWA) + آپدیت خودکار از GitHub Releases؛ `release.sh` انتشار، `version.properties` نسخه، `assetlinks.json` منبع فایل تأیید |
| `android/tv/` | اپ تلویزیون (Google TV): سایت توی WebView؛ `version.properties` خودش، انتشار با `android/release-tv.sh` |

## راهنمای کار («چطور»ِ قانون‌های CLAUDE.md)

**پیش‌نمایش و تست.** `preview_start` با `planner-harness` (پورت ۸۷۷۱) اپ واقعی رو روی
دادهٔ نمونه باز می‌کنه: `/app?view=<view>` (`&app=android` = مثل اپ نصب‌شده)؛ نوشتن‌ها فقط توی `window.__writes` جمع می‌شن.
گوشی ۳۷۵×۸۱۲، دسکتاپ از ۱۲۰۰ پیکسل به بالا. هر سه پوسته رو ببین. هیچ‌وقت با حساب کاربر وارد
نشو و توی سایت واقعی تابع ذخیره صدا نزن.

**جدول تازه.**
1. ستون `user_id uuid default auth.uid()` + `enable row level security` + policy
   «owner only»: `user_id = (select auth.uid())` برای `authenticated`.
2. `grant select, insert, update, delete` به `authenticated` (نه anon) و به `service_role`
   (edge functionها). جای خالی grant = خطای 42501 بی‌صدا.
3. `alter publication supabase_realtime add table …` + یه `registerRealtimeSync` در index.html.
4. policy محدودکنندهٔ «ai only via mcp» (یا «no ai» اگه هوش مصنوعی‌ها نباید ببینن) طبق
   `sql/mcp_security.sql`.
5. پشتیبان: جدول توی `private.backup_tables()` (بعد از والدهاش) با `create or replace`،
   + برچسب در `BACKUP_TABLE_LABELS` و شمارش در `currentBackupCounts`. اگه پشتیبان‌های
   قدیمی می‌شکنن، `version` در `private.backup_payload` بالا بره.
6. MCP: بخش در `SECTIONS` (و hooks) در `madar-mcp/index.ts`؛ کلید غیر `id` → `PK`.
7. شِما در `sql/<بخش>.sql`؛ اعمال با `apply_migration`.

**نوشتن داده.** نوشتن‌ها خوش‌بینانه‌ن (اول state و render). شکست: `persist(promise,
{message, rollback})` برای یه نوشتن ساده، وگرنه `writeFailed(label, error)` که
`scheduleReconcile()` رو صدا می‌زنه. هیچ مسیر شکستی مستقیم `loadAll()` صدا نزنه (حلقه).

**حذف با واگرد.** از state بردار، جاش و وابسته‌هاش رو نگه دار، `showUndoToast(msg, undoFn)`،
و حذف واقعی با `deferDelete(pendingXTimers, id, async () => { delete pendingXTimers[id]; … })`
(پنج ثانیه، یا همون لحظه که اپ می‌ره پس‌زمینه). واگرد: `clearTimeout(pendingXTimers[id]); delete
pendingXTimers[id];` — هر دو خط لازمن، وگرنه موقع رفتن به پس‌زمینه حذف واگردشده هم فرستاده می‌شه.
نمونه: `deletePurchase`، `deleteSubscription`، `deleteTag`.

**ظاهر.** کارت: `bg-slate-900 border-slate-800 rounded-2xl`؛ برچسب بخش: `text-[10px]
font-black text-slate-600`؛ حالت فعال: `bg-indigo-500/10 text-indigo-400
border-indigo-500/20`. `indigo` = رنگ تأکید پوسته (زرشکی در «مدار»)، `slate` = خنثی.
رنگ‌ها: `tools/themes.py` → `themes.css`؛ نگاشت کلاس‌ها در `tools/tailwind-build.html`.
پوسته‌ها (`<html data-skin>`، `skins.css`): فقط سطح، گوشه، سایه و دکمه — هیچ padding/width/margin/حاشیهٔ
ضخیم‌تر، تا چیدمان یک پیکسل هم تکون نخوره (نوار «برجسته» سایهٔ داخلیه، نه حاشیه). بعد از
تغییر، جای همهٔ عنصرها رو توی سه پوسته مقایسه کن (روش در تاریخچهٔ ۲۰۲۶-۱۱-۲۷).
آیکون Font Awesome 6.4، فونت وزیرمتن، متن فارسی خودمونی. letter-spacing روی فارسی نه.

**اعلان‌ها (send-push).** cron `daily-push-digest` ساعت ۸ بغداد → `digestFor()`؛ actionهای
جدا برای انگلیسی و هوشاور. شاخهٔ cron باید action ناشناخته رو رد کنه، وگرنه هر تیک خلاصهٔ
صبح می‌فرسته. کلیدهای VAPID توی دیتابیس‌ان؛ هیچ‌وقت محلی نخونشون.
از ۲۰۲۶-۱۱-۲۸ قاعده اینه: **فقط چیزی که ساعت مشخص داره یا از دست دادنش هزینه داره زنگ می‌زنه؛ بقیه
می‌ره توی صفحهٔ «بریف».** صبح فقط یه اعلان «مدار — بریف امروز» (فوری‌ترین ردیف + خط «مادر» + «و N
مورد دیگه»، با زدن صفحهٔ بریف باز می‌شه). اشتراک فقط روز هشدار خودش اعلان جدا داره؛ استریک فقط ۲۱؛
پشتیبان اعلان نداره. انگلیسی، یادآوری تسک و تایمر دست نخوردن. هر دادهٔ زمان‌دار تازه = یه ردیف در
`briefSections` و همون ردیف در `digestFor`. اعلان تازه فقط با همین قاعده اضافه بشه.

**هوش مصنوعی (Anthropic).** بلوک کمکی `AIError` / `aiErrorFrom(res)` /
`recordAIHealth(sb, uid, err|null)` رو کپی کن؛ مسیر cron برای هر کاربر جدا catch کنه.

**هوشاور.** تمرین تازه = `hooshavar-<اسم>.js` با `hooshavarRegister({id, order, load,
gate?, card, overlay?, summary?})` + `sql/hooshavar_<اسم>.sql` (خط‌های «حذف تمرین» بالاش)
+ یه `<script>` در index.html + فهرست کش sw.js + SOURCES در tools/tailwind-build.html.
اعلانش در `send-push/hooshavar-<اسم>.ts` با یه import و یه خط action. تمرین‌ها با
رویدادهای document به هم وصل می‌شن (مثلاً `hv-morning-done` که با لنگر صبح رفت).
کنار گذاشتن تمرین با «داده‌ها بمونن»: فایل و خط‌هاش حذف، اعلان/cron برداشته، جدول‌ها می‌مونن ولی
از MCP بیرون و policy «no ai» (نمونه: ۲۰۲۶-۱۱-۲۸ در تاریخچه).

**جاهایی که منطق دو جا تکرار شده (هر دو رو با هم عوض کن).**
- انتخاب مورد روز «مادر»: `motherItemForDay` در index.html و در send-push.
- روزهای کلاس انگلیسی: اپ و send-push.
- انگلیسی «جدول عادت»: روز استراحت (rest_day) در اپ و englishFor در send-push؛ «انجام‌شده» (جلسه‌ها + نسخهٔ حداقل با هر دو تیک) در computeStreak و streakState.
- تایمر «جلسهٔ امروز»: اپ (enFinishSession) و send-push (englishTimerRun روی cron هر دقیقهٔ task-reminders) — هر کدوم اول ببندش زنگ می‌زنه.
- ظرفیت روزانه: `dailyCapacity()` در index.html و `proposeWeek` در generate-ai-report.
- ردیف‌های «بریف»: `briefSections` در ui-today.js و `digestFor` در send-push (اعلان صبح ردیف‌ها رو می‌شمره).
- تمام شدن تسک → `syncHomeJobsFromTask` (تعمیر/نگهداری وصل‌شده).

**«قفل» (`android/app/src/main/kotlin/app/madar/lock/` + `ui-lock.js`، از ۲۰۲۶-۱۲-۰۲).** بستن اپ و سایت توی خود اپ اندروید.
صفحه‌ش از ۲۰۲۶-۱۲-۰۲ (اپ 1.5) **یه بخش خود سایته** (`ui-lock.js`، view `lock`، گوشی و دسکتاپ) که فقط توی اپ اندروید توی
«بخش‌ها» و فهرست کناری میاد (`IN_ANDROID_APP` در ui-shell.js). داده‌ش روی گوشیه و سایت هیچی ازش نگه نمی‌داره:
- **کانال سایت ↔ گوشی:** postMessage مخصوص TWA. اپ بعد از هر بار لود صفحه (`onNavigationEvent` = NAVIGATION_FINISHED در
  LauncherActivity) کانال می‌خواد (`LockBridge.connect`)؛ Chrome پورت رو با یه پیام خالی از `android-app://…/app.madar` به صفحه
  می‌ده و بقیه (اول `hello`) از خود پورت میاد. صفحه می‌پرسه `{id, op, args}` → `{id, ok, data|error}`؛ دستورها در `LockOps.run`.
  شرط‌ها: رابطهٔ `delegate_permission/common.use_as_origin` در assetlinks (مخزن `….github.io` + `android/assetlinks.json`)،
  `PostMessageService` در مانیفست، و یه بار warmup کردن Chrome (`LockBridge.warm`) — بدونش `requestPostMessageChannel` false می‌ده.
  session رو کتابخونه می‌سازه؛ با reflection از `TwaLauncher.mSession` گرفته می‌شه (minify خاموشه؛ اگه روشن شد keep rule لازمه).
- **رمز هیچ‌وقت توی صفحه تایپ نمی‌شه** (Chrome پیشنهاد ذخیره می‌ده، کیبورد یاد می‌گیره): دستوری که شل می‌کنه `{needPassword}`
  برمی‌گردونه و منتظر می‌مونه (`LockOps.pending`)، صفحه `madar://lock/password` رو باز می‌کنه، `LockLinkActivity` (برگهٔ پایین مثل
  `renderDialog` سایت، روی همون task) رمز رو می‌گیره، کار منتظر رو اجرا می‌کنه و وضعیت تازه رو با `done` می‌فرسته (واگردها با همین).
  `madar://lock/new-password|a11y|admin|appinfo` بقیهٔ کارهای بومی‌ان؛ `madar://lock` بدون مسیر (میان‌بر آیکون، دکمهٔ تنظیمات
  دسترسی‌پذیری، اعلان LockWatch): اگه صفحه باز و وصله فقط می‌ره روی «قفل» (`LockBridge.show`، بدون reload)،
  وگرنه اپ رو از نو روی `?view=lock` باز می‌کنه (`EXTRA_FRESH`). دکمهٔ «دوباره وصل شو» (از 1.9) `madar://lock/reconnect` رو باز
  می‌کنه که **همیشه** از نو باز می‌کنه: صفحه خودش گفته خط نداره، پس `show` رو امتحان نمی‌کنه.
- **تلهٔ session:** Chrome هر session رو با id ـش می‌شناسه و id پیش‌فرض کتابخونه = task id (`makeSessionId` همون task id رو
  برمی‌گردونه). با باز کردن از نو توی همون task،
  «channel ready» به callback لانچر قبلی می‌رسید و بعد از هر reload صفحه بی‌پورت می‌موند. برای همین هر باز کردن از نو id تازه
  می‌گیره (`LauncherActivity.sessionId`)، لینک‌ها و اعلان‌ها همون id رو (تا توی همون تب برن)، و جواب‌ها از session همون callbackی
  می‌رن که پیام رو آورده. id نباید هیچ‌وقت id یه process قبلی باشه، چون بعد از آپدیت (یا kill شدن process) صفحه توی همون task
  می‌مونه و process تازه با id قدیمی همون callback مردهٔ قبلی رو از Chrome می‌گرفت: صفحه پورت داشت، `show` جواب ۰ می‌داد، ولی هیچ
  پیامی از صفحه به اپ نمی‌رسید. تا 1.4 id = task id، 1.5–1.7 شمارندهٔ حافظه (۰، ۱، ۲…)، 1.8 شمارندهٔ prefs (۱، ۲…) که با idهای 1.7
  روی هم می‌افتاد؛ از 1.9: task id + عدد تصادفی ۱۰۰ تا ۲۰۰۰ × 2^20، هیچ‌وقت همون قبلی (prefs `session_generation`). `LockBridge.show`
  فقط با کانالی که توی همین process «ready» گفته؛ session یه process مرده هم ۰ برمی‌گردونه. صفحه هم هر درخواستی که ۸ ثانیه (`apps` ۳۰) جواب نگیره رو
  کانال مرده حساب می‌کنه (`lockLost`) و «دوباره وصل شو» نشون می‌ده. هر تغییری اینجا: reload بعد از `madar://lock` و بعد از باز کردن لینک سایت رو روی شبیه‌ساز تست کن.
- **صفحهٔ بستن (`BlockScreen.show(Block)`):** صفحهٔ خود مدار روی اپ بسته، ۶ ثانیه: بالا نشان و اسم مدار (`BrandMark`)، وسط نشان
  (`BlockArt`: مدار لوگو با سیاره‌ای که پشت و جلوی آیکون می‌چرخه، آیکون خاکستری اپ روی یه پلاک، قفل زرشکی، درخشش زرشکی که نفس
  می‌کشه؛ همه با Canvas، بدون عکس)، عنوان Vazirmatn 900، دلیل توی یه کپسول زرشکی (همیشه / سقف / ساعت) یا یه جمله (`note`)، دکمه‌ها،
  خط شمارش معکوس. صفحهٔ کوتاه (زیر ۵۶۰dp، گوشی خوابیده) بی‌نشان بالا و با دکمه‌های کنار هم. فونت سایت (Vazirmatn متغیر، OFL) توی
  `assets/fonts` ـه و `Fonts.get(context, وزن)` همهٔ متن‌های بومی (`Ui.text`، برگه‌های رمز) رو باهاش می‌نویسه. آیکون‌های کوچیک
  `res/drawable/lock_glyph_*` (Material). تست: `rule.put` با bridge، `lock_on`، `open_app`، `shot` (پیام ۶ ثانیه می‌مونه).
- هر دستور تازهٔ قفل = یه شاخه در `LockOps.run` + همون در `fakePhone` (tests/ui-harness/mock.js) + صدا زدنش در ui-lock.js.
- **پیام بلند تکه‌تکه:** هر `postMessage` یه تراکنش Binder ـه (سقف ~۱ MB، رشته UTF-16 یعنی ۲ بایت هر حرف). جواب بیشتر از ۵۰ هزار
  حرف (`LockBridge.PIECE`، مثلاً فهرست اپ‌ها با آیکون) به شکل `{type:'part', part, i, n, data}` می‌ره و `lockOnMessage` سرهمش می‌کنه
  (ترتیب مهم نیست). اگه یه جواب باز هم نرسید، گوشی `{id, ok:false}` می‌فرسته تا صفحه خط رو مرده حساب نکنه. آیکون‌ها WebP
  (~۳ هزار حرف هر کدوم). `fakePhone` جواب‌های بالای ۲۰۰۰ حرف رو تکه‌تکه و برعکس می‌فرسته، و `bridge.mjs` هم سرهم می‌کنه.
- harness: `&app=android` (با گوشی ساختگی؛ گزینه‌ها در tests/ui-harness/README.md).
- `LockService` (Accessibility) **همهٔ** پنجره‌ها رو می‌گرده، نه فقط پنجرهٔ فعال. `Rules.kt` = منطق خالص، تست: `./gradlew testDebugUnitTest`.
- فهرست بسته‌ها و همیشه‌بازها **کامل دست کاربره**؛ چیزی توی کد ثابت نکن. `Families` فقط می‌گه سایت و نسخه‌های دیگهٔ یه اپ چیه.
- سخت‌تر کردن آزاد، شل‌تر کردن رمز (`loosens`). رمز هش‌شده؛ ساعت از `LockClock` (شبکه)، هیچ‌وقت از System.currentTimeMillis.
- **صفحه به هیچ شل کردنی اعتماد نمی‌شه (از اپ 1.6):** هر شل کردن جدا رمز می‌خواد (جلسهٔ ۱۰ دقیقه‌ایِ بعد از رمز حذف شد، چون یه
  رمز برای یه تغییر کوچیک ۱۰ دقیقه همه‌چیز، حتی خاموش کردن سرویس، رو باز می‌کرد)؛ برگهٔ رمز متن «چی باز می‌شه» رو نشون می‌ده که
  خود گوشی می‌نویسه (`Pending.what`)، فقط همون یه کار رو اجرا می‌کنه و درخواست منتظر ۲ دقیقه اعتبار داره؛ اسم اپ قانون‌ها (که
  نسخه‌های کپی/تغییرنام‌داده رو هم با اون می‌گیره) از گوشیه نه صفحه؛ «رمز گم شده» فقط با ضربه روی برگهٔ خود گوشی
  (`madar://lock/reset`) شروع می‌شه. Guard همیشه با رمز روشنه؛ فقط صفحهٔ «فعال کردن» مدیر دستگاه وقتی هنوز خاموشه آزاده.
  دستور تازه‌ای که شل می‌کنه = حتماً از `gate` با یه `what` رد بشه. اسمی که یه اپ روی خودش گذاشته، هر جا توی جملهٔ مدار میاد
  (`what`، صفحهٔ بستن) از `plainName` (Rules.kt) رد بشه؛ `Rule.label` خام می‌مونه چون `Families.sameApp` باهاش مقایسه می‌کنه.
- داده‌ها فقط روی گوشی‌ان (SharedPreferences «lock»): توی Supabase، پشتیبان، MCP و بریف نیستن، چون هر راه نوشتن از بیرون یه راه
  شل کردن بدون رمزه (کانال صفحه هم شل کردن رو فقط با رمزِ چک‌شده روی گوشی انجام می‌ده). مرورگر تازه = یه خط در `Phone.addressBars` (شناسهٔ نوار آدرس).
- تست روی شبیه‌ساز: `tests/android/README.md`.

**اپ اندروید (`android/`، از ۲۰۲۶-۱۲-۰۲).**
- اپ = همون سایت داخل Chrome، تمام‌صفحه (TWA با `androidbrowserhelper`). صفحه‌ها و اعلان‌های push
  از سایت میان، پس **تغییر سایت نسخهٔ تازهٔ اپ نمی‌خواد.** فقط کد بومی (`android/`) با انتشار به گوشی می‌رسه.
- انتشار: versionCode (و versionName) در `android/version.properties` بالا → commit و پوش → `android/release.sh
  "یادداشت"`. اسکریپت امضا رو با assetlinks مقایسه می‌کنه و release `android-v<code>` با `madar.apk` می‌سازه.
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

**اپ تلویزیون (`android/tv/` + `ui-tv.js`، از ۲۰۲۶-۱۲-۰۳).**
- Google TV کروم نداره، پس TWA نمی‌شه: اپ = سایت توی یه WebView تمام‌صفحه (`TvActivity`) با `MadarTV/<code>` ته user agent.
  سایت با `IN_TV_APP` (ui-tv.js) به‌جای نسخهٔ گوشی/دسکتاپ `renderTv()` رو می‌کشه (شاخهٔ اول `render()` در ui-shell.js).
  **تغییر داشبورد = تغییر سایت؛ APK تازه نمی‌خواد.** فقط کد `android/tv/` با انتشار می‌رسه.
- صحنه: ۹۶۰×۵۴۰ (viewport WebView تلویزیون‌ها) که با `--tv-zoom` اندازهٔ صفحه می‌شه، با حاشیهٔ overscan ۵٪ (`.tv-stage` در ui.css).
  روی صحنه: ساعت و تاریخ، نوارهای وضعیت، کارهای امروز، استریک و انگلیسی، سررسیدهای `briefSections` (بدون «مادر» و پشتیبان).
  بقیهٔ کارها از گوشی؛ داشبورد عمداً کم‌ه. ریموت (`tvKey`، از v128): هر فلش حلقه رو به نزدیک‌ترین `[data-tvnav]` همون طرف می‌بره
  (`tvNeighbour`: فاصله + ۵ برابرِ دوری در جهت عمود). هر `.tv-list` از بیرون یه تکه‌ست: ورود بهش = ردیفی که آخرین بار اونجا بود
  (`tvLastAt[data-scroll]`)، بالا/پایین توی خودش ردیف‌به‌ردیف، و از دو سرش به چیز بعد از فهرست. بی‌حلقه: چپ = سررسیدها، بقیه = کارها.
  بعد از رندر حلقه سر جاش برمی‌گرده (`tvFocusSave/Restore`: توی فهرست همون شمارهٔ ردیف، بیرونش همون `data-tvnav`؛ `tvFocusWant`
  برای برگشتن از یه صفحه؛ صفحهٔ تازه `data-tvdefault` خودش). Back: `tvBack()` (اپ 1.1 به بعد اول از صفحه می‌پرسه؛ Escape توی harness).
  **بالای صفحه:** نوار «بعدی» وسط (`tvNextBar`: اولین یادآوری کار یا کلاس انگلیسیِ امروز که هنوز نرسیده، با «N دقیقهٔ دیگه»؛ بالای ۳
  ساعت «ساعت HH:MM»؛ `tvUpcoming(hours)` همین فهرست رو برای کارت‌های اپ هم می‌ده)، و دکمهٔ «حالت مهمان» کنار ساعت.
  **حالت مهمان:** فقط ساعت بزرگ و تاریخ؛ OK یا Back فوری برمی‌گردونه، وگرنه بعد از `TV_GUEST_MS` (۳ ساعت) خودش. مهلت توی
  localStorage (`madar-tv-guest`) که با reload نیمه‌شب نپره.
  **تایمر بزرگ انگلیسی:** ردیف انگلیسی کارت زنجیره یه دکمه‌ست؛ OK = `enStartSession` (همون تایمر گوشی) و صفحهٔ تمام‌قد شمارش معکوس
  (`renderTvTimer`، حلقه با انیمیشن CSS که از شروع جلسه حساب می‌شه). «برگشت» = داشبورد و جلسه ادامه داره (ردیف انگلیسی زمان
  مونده رو نشون می‌ده)، «توقف و ثبت» = `enFinishSession(…, false)`. تموم شد → «جلسه تموم شد» `TV_TIMER_DONE_MS` (۳۰ ثانیه) و بعد داشبورد.
  OK روی کار = تیک (`TvActivity` کلید DPAD_CENTER رو Enter می‌کنه) = همون `toggleTaskDone` بدون پنجرهٔ «چقدر طول کشید»؛ روی
  سررسید کاری نمی‌کنه. سررسیدها همه‌شون توی یه فهرست اسکرول‌دار (`.tv-grow`)؛ ردیفی که حلقه روشه متن کاملش رو نشون می‌ده
  (`.tv-focus:focus .truncate`). ۲۰ ثانیه بی‌دکمه → حلقهٔ انتخاب محو.
  فهرستی که بلندتر از کارتشه (`.tv-list`، فهرست کارها): لبه‌ای که ردیف بیشتری پشتشه محو می‌شه (`tv-fade-top/bottom`، ماسک
  ۲۸px) و `scroll-margin` ردیف انتخاب‌شده رو بیرون از محوشدگی نگه می‌داره. **سررسیدها** (`data-pages`) صفحه‌به‌صفحه‌ان: هر صفحه
  ردیف‌هایی که کامل جا می‌شن (`tvPageTops`)، نقطه‌ها کنار عنوان (`.tv-dots`، نقطهٔ روشن = صفحهٔ فعلی، راست = صفحهٔ اول)، و تا ریموت
  جای دیگه‌ست هر `TV_PAGE_MS` (۲۰ ثانیه، خواستهٔ کاربر) صفحهٔ بعد میاد (`tvTurnPages`، اسکرول نرم). ریموت که روی سررسید بره صفحه‌ش فوری میاد
  (`tvShowPageOf`). یه فاصله‌گیر ته فهرست (`data-tv-spacer`) جا می‌ده که صفحهٔ آخر هم از ردیف اول خودش شروع بشه؛ اندازه‌ش بدون صفر
  کردن حساب می‌شه، وگرنه اسکرول نرم وسط راه بریده می‌شد. `tvEdges` بعد از هر رندر (`tvAfterRender` در شاخهٔ TV ui-shell.js، یه بار
  قبل از برگردوندن اسکرول هم)، اسکرول، resize، فونت و هر دکمهٔ ریموت اجرا می‌شه. برچسب «N مورد دیگه» و تعداد کل کنار عنوان رو کاربر
  زشت دید (v124–v125) و برداشته شدن. نکته: ثابت‌هایی که بلوک `if(IN_TV_APP)` بالای فایل استفاده می‌کنه باید بالاتر از اون تعریف
  بشن (const قبل از تعریف = کل فایل از کار می‌افته). توی harness پنل مرورگر وقتی پنهانه اسکرول نرم دیر تموم می‌شه.
- **کانال اپ و صفحه (اپ 1.1 به بعد، `TvBridge.kt` ↔ آخر ui-tv.js):** `WebViewCompat.addWebMessageListener` یه شیء `MadarTV` فقط به
  صفحه‌های origin خود سایت می‌ده (`SITE_URL`؛ فریم‌های دیگه نه). پیام JSON `{id, op, args}` → `{id, ok}` یا `{id, error}`؛ خبر خود اپ
  `{event}` (فعلاً فقط `lock`). `tvCall(op)` یه promise ـه؛ `tvAppHas('voice'|'lock')` از جواب `hello`. اپ 1.0 کانال نداره و دکمه‌های
  قفل و میکروفون نمی‌آن. opها: `hello`، `sync`، `voice`، `lock.state|apps|set|close|password|unpassword|lost|settings`.
- **کارت روی برنامه‌ها (`TvCard`، `Reminders`، `StayService`):** صفحه بعد از هر رندر و هر ۵ ثانیه `tvSyncNative()` می‌فرسته (فقط اگه
  عوض شده باشه): یادآوری‌های ۳۰ ساعت آینده (`tvUpcoming`؛ کار سر ساعتش، کلاس ۱۰ دقیقه زودتر)، مهلت حالت مهمان، و یه خط «بعدی».
  اپ هر ۱۰ ثانیه هر یادآوری رسیده رو یه بار کارت می‌کنه (تا ۱۰ دقیقه دیرتر؛ نه در حالت مهمان؛ وقتی کارتی رو صفحه‌ست صبر می‌کنه).
  کارت گوشهٔ بالا راست، ۱۵ ثانیه، کلید ریموت رو نمی‌گیره؛ از سرویس قفل `TYPE_ACCESSIBILITY_OVERLAY`، وگرنه با «Display over other apps».
  یادآوری‌ها از صفحه میان، پس اگه مدار از صبح باز نشده باشه کارتی نیست (اپ همیشه بازه، با روشن شدن تلویزیون میاد).
- **قفل تلویزیون (`android/tv/…/lock/`، صفحه: دکمهٔ قفل کنار ساعت، `renderTvLock`):** فقط روی تلویزیون، نه دیتابیس نه MCP (قانون ۲۰).
  کاربر خودش برنامه‌های «تماشا» رو انتخاب می‌کنه (هیچ فهرست ثابتی نیست). `TvLockService` (دسترسی‌پذیری) زمان روی صفحهٔ اون‌ها رو
  می‌شمره: کارت «N دقیقه تماشا، یه‌سره» هر `nudgeMin` (با خط «بعدی»؛ ۵ دقیقه دوری = از نو)، کارت ۵ دقیقه قبل از سقف و قبل از
  ساعت‌های بسته، و سر سقف روزانه یا توی ساعت‌های بسته HOME + `BlockActivity` (همون طرح صفحهٔ بستن گوشی؛ «برگشت به مدار» یا «وقت
  بیشتر» ۱۵/۳۰/۶۰ دقیقه با رمز). هر شل کردن (کم کردن برنامه، سقف بیشتر یا خاموش، ساعت کمتر) رمز می‌خواد و پنجرهٔ رمز دقیقاً می‌گه چی
  باز می‌شه (`TvBridge.describe`)؛ سفت کردن آزاده. رمز: PBKDF2، انتظار بیشتر بعد از هر رمز غلط، «رمز رو گم کردم» = ۷ روز بعد برداشته
  می‌شه (با ساعت شبکه/سرور، `TvClock`). با رمز، `Guard` صفحه‌های تنظیماتی که قفل رو خاموش می‌کنن می‌بنده: صفحهٔ اطلاعات مدار
  (توقف اجباری، حذف، پاک کردن داده…)، و صفحهٔ خود «قفل مدار» در دسترسی‌پذیری (عنوان `decor_title` = اسم سرویس، یا اسم + سوئیچ روی
  صفحهٔ کم‌متن). **اندروید ۱۴ به بعد** اون صفحه (و کل پنجرهٔ تنظیمات وقتی ریموت روی «قفل مدار» ـه، چون سوئیچش کنار فهرست دیده می‌شه)
  رو از هر سرویس دیگه پنهان می‌کنه (root خالی): پنجرهٔ تنظیماتِ ناخوندنی تا ۱۰ ثانیه بعد از دیدن اسم مدار = همون صفحه. «باز کردن با رمز»
  = Guard ده دقیقه خاموش. محدودیت‌ها: تلویزیون device admin نداره؛ developer options/adb راه بازه.
- **کار با صدا:** میکروفون کنار «برنامه امروز» (و کلید SEARCH ریموت، اگه تلویزیون بفرسته) → `SpeechRecognizer` با fa-IR (از 1.3؛
  بدون پنجرهٔ صدای Google) → پنجرهٔ «دارم گوش می‌دم…» خود صفحه با کلمه‌های تا اینجا (رویداد `voice`) و «لغو» (`voice.stop`) → متن به
  صفحه → `tvParseSpoken` (امروز/امشب/فردا/پس‌فردا/روز هفته/«N روز دیگه»، «ساعت پنج و نیم»، «۱۸:۴۵»، صبح/ظهر/عصر/شب؛ ساعت بی‌قید
  = نزدیک‌ترین بعدی، روز دیگه ۱–۶ بعدازظهر؛ «یادم بنداز که» از عنوان می‌ره) → پنجرهٔ «کار تازه» با «ثبت / دوباره بگو / لغو» → همون
  ردیف `tasks` با `reminder_at` (پس پشتیبان، MCP، بریف و اعلان گوشی خودشون دارن). اپ بار اول اجازهٔ میکروفون (`RECORD_AUDIO`)
  رو می‌پرسه. روی Google TV اندروید ۱۱ پنجرهٔ صدای `RecognizerIntent` (`katniss`) حتی با این اجازه برای اپ دیگه بسته می‌شد (logcat:
  `call for recognition service without RECORD_AUDIO permissions`)، برای همین 1.3 مستقیم سرویس تشخیص (`SpeechRecognizer`) رو صدا
  می‌زنه. صدا فقط تا ۴ ثانیه بعد از OK (یا جست‌وجوی) واقعی ریموت شروع می‌شه، هر فشار یه بار، و توی حالت مهمان
  نه (`lastKeyAt`/`PRESS_KEYS`/`Reminders.guest` در TvActivity)، پس صفحه خودش نمی‌تونه میکروفون رو روشن کنه. سقف گوش دادن ۱۵ ثانیه‌ست
  (بعدش `stopListening` و اگه ۶ ثانیه بعد هم جوابی نبود، `network`)؛ صفحه هم اگه جواب نرسید `voice.stop` می‌فرسته. فارسی آفلاین روی
  Google TV نیست (logcat: `Soda recognizer failed to initialize`)، پس صدا اینترنت می‌خواد. کلید جست‌وجوی ریموت این تلویزیون به اپ
  نمی‌رسه (جست‌وجوی Google باز می‌شه). توی پنجره هایلایت ریموت با بی‌کاری نمی‌ره. خطاها به صفحه می‌رسن: `denied`، `network`، `failed`، `none`، `language`، `unavailable`. توی پنجره‌های
  `.tv-modal` ریموت بیرون نمی‌ره (`tvScope`).
- **پیام‌ها روی تلویزیون (`tvNotice`، از sw v133):** `showInfoToast`/`showSaveError` روی تلویزیون نوار پهن گوشی نیستن؛ همون کارت
  `TvCard` اپ‌ان: بالا راست توی overscan، به پهنای متن (۳۰۰ تا ۴۲۰px)، نشان گرد، برچسب ریز، متن، و خط ۵۶px که با زمانش تموم می‌شه.
  ✕ و دکمه نداره (ریموت هیچ‌وقت نباید بره اونجا؛ خودش می‌ره: اطلاع ۷ ثانیه روی تلویزیون، خطا ۸). «چی شد — چی کار کنی»: بخش بعد از
  « — » خط دوم و رنگیه. `showInfoToast(message, { icon, tone, label })`، tone یکی از `ok/info/warn/error/muted`
  (`TOAST_TONE_TEXT` در ui-shell.js؛ گوشی و دسکتاپ هم رنگ و آیکونش رو می‌گیرن، چیدمانشون همونه). انیمیشن‌ها با `at`/`ms` روی state
  عقب کشیده می‌شن (مثل حلقهٔ تایمر) تا رندر وسطش از نو پخششون نکنه. سطح: `.tv-notice` در ui.css + skins.css (شیشه‌ای مات با blur، برجسته
  توپر)، نه کلاس‌های سطح Tailwind (شیشه‌ای اون‌ها رو تقریباً شفاف می‌کنه). پنجرهٔ «دارم گوش می‌دم» (`.tv-listen`، `.tv-mic`): حلقه‌هایی که
  از میکروفون بیرون می‌رن (عقب‌کشیده با `--tv-mic-t`)، جای دو خط برای کلمه‌ها تا پنجره بزرگ و کوچیک نشه. حالت‌های خالی/خطای صفحه‌های
  قفل: `tvPageState`.
- **پوسته:** تلویزیون صفحهٔ تنظیمات نداره و پیش‌فرضش «شیشه‌ای» ـه (`SKIN_DEFAULT` در اسکریپت اول index.html، خواستهٔ کاربر). در
  شیشه‌ای، `.tv-screen` شفافه تا نور پشت صفحه دیده بشه (skins.css). توی harness پوسته رو دستی بذار: user agent ساختگی بعد از اون
  اسکریپت میاد.
  ساعت هر ۵ ثانیه فقط متن `#tv-clock`؛ روز عوض شد → reload (`checkDayChange`).
- **ورود با QR (`supabase/functions/tv-pair`، جدول `tv_pairings`):** تلویزیون `start` → `{id, secret, code}` (فقط هش secret
  ذخیره می‌شه، ۱۰ دقیقه؛ حداکثر ۱۰ کد باز از هر آدرس IP و ۵۰۰ در کل). QR = `<آدرس سایت>?tv=<id>`؛ **عدد ۴ رقمی `code` فقط کنار QR
  روی تلویزیون دیده می‌شه، نه توی QR و نه توی لینک.** گوشی (اپ مدار یا Chrome، وارد شده) با `?tv=` پنجرهٔ «ورود تلویزیون» رو نشون
  می‌ده (`bootApp` → `state.tvApprove`) و عدد رو می‌خواد؛ «تأیید» = `approve` با توکن کاربر و عدد → `auth.admin.generateLink(magiclink)`
  و فقط `hashed_token` ـش روی ردیف. چرا عدد: لینک رو هر کسی می‌تونه بسازه و بفرسته؛ بدون عدد، یه «تأیید» روی لینک یه غریبه حساب رو
  به دستگاه اون می‌داد. ۵ عدد غلط = کد پاک و تلویزیون کد تازه نشون می‌ده؛ `tv_pair_attempt` اول تلاش رو می‌شمره بعد عدد رو نگاه
  می‌کنه (یه دستور)، تا درخواست‌های هم‌زمان بیشتر از ۵ بار نگاه نگیرن. تلویزیون هر ۲.۵ ثانیه `poll` با secret؛ token_hash یه بار تحویل می‌شه (ردیف همون لحظه پاک) و
  `verifyOtp({token_hash, type:'magiclink'})` (اگه نشد `email`). کد نزدیک انقضا خودش عوض می‌شه. توکن‌های هوش مصنوعی (claim
  `client_id`) نمی‌تونن تأیید کنن. `tv_pairings` فقط برای service_role ـه و دادهٔ کاربر نیست (لولهٔ موقت ورود)، برای همین توی
  پشتیبان، MCP، بریف و realtime **نیست**. کتابخونهٔ QR (`qrcode-generator@2.0.4`، jsDelivr با SRI) فقط روی صفحهٔ ورود تلویزیون لود می‌شه.
- **هیچ‌وقت نخوابیدن:** `FLAG_KEEP_SCREEN_ON` جلوی محافظ صفحه و خاموشی معمولی رو می‌گیره. «Energy saver» گوگل TV
  (`attentive_timeout`: خاموشی بعد از چند ساعت بی‌دکمه) این پرچم رو عمداً نادیده می‌گیره؛ فقط از تنظیمات تلویزیون:
  Settings ← System ← Power & Energy ← Energy saver ← Never (یا بیشترین). هر دو روی شبیه‌ساز دیده شد.
- **خودش باز شدن:** `StayService` (foreground، specialUse، اعلان کم‌اهمیت) `SCREEN_ON` رو می‌گیره و ۲ ثانیه بعد (بعد از لانچر)
  `TvActivity` رو جلو میاره؛ `BootReceiver` بعد از روشن شدن کامل و بعد از آپدیت (`MY_PACKAGE_REPLACED`). جلو اومدن از پس‌زمینه
  فقط با «Display over other apps» (SYSTEM_ALERT_WINDOW) مجازه؛ اپ بار اول یه پنجره می‌ده که صفحه‌ش رو باز کنه (اگه اون صفحه روی
  تلویزیون نباشه، پنجره نمیاد و راهش adb ـه، پایین). Back = مدار می‌ره پشت، بسته نمی‌شه.
- **انتشار:** versionCode در `android/tv/version.properties` بالا → commit و پوش → `android/release-tv.sh "یادداشت"` → release
  `tv-v<code>` با `madar-tv.apk` و **`--latest=false`**: اپ گوشی `releases/latest` رو می‌خونه و هیچ‌وقت نباید ساخت تلویزیون رو ببینه
  (بعد از هر انتشار چک کن `releases/latest` هنوز `android-v…` ـه). `TvUpdater` ۱ دقیقه بعد از شروع و هر ۶ ساعت ۳۰ release آخر رو
  می‌خونه و بزرگ‌ترین `tv-v` رو با PackageInstaller نصب می‌کنه؛ همون کلید امضای اپ گوشی. لینک نصب اول:
  `https://github.com/mohammad100afghahi-ctrl/Planner/releases/download/tv-v<code>/madar-tv.apk` (نه `latest`).
- **تست:** harness `&app=tv` (و `&login=1&app=tv`، `&pair=approved`؛ tests/ui-harness/README.md). شبیه‌ساز: AVD دستی `google_tv`
  (۱۹۲۰×۱۰۸۰، `system-images;android-34;google-tv;arm64-v8a`، در `~/.android/avd`): `emulator -avd google_tv`. ساخت debug روی
  harness: `./gradlew :tv:installDebug '-PmadarTvSiteUrl=http://10.0.2.2:8771/app?app=tv'` (http فقط در debug؛ نقل‌قول برای zsh). اگه
  نسخهٔ release روی شبیه‌ساز باشه، امضاها نمی‌خونن: اول `uninstall`. سرویس قفل: `settings put secure enabled_accessibility_services
  app.madar.tv/app.madar.tv.lock.TvLockService` و `accessibility_enabled 1`. دستور دادن به صفحه روی شبیه‌ساز: `adb forward tcp:9333
  localabstract:webview_devtools_remote_<pid>` و DevTools Protocol (`Runtime.evaluate`؛ debug قابل دیباگه). تشخیص گفتار شبیه‌ساز باز
  می‌شه ولی صدا نمی‌گیره؛ مسیر متن تا کار با `&voice=` در harness تست می‌شه. تله‌ها: اجازهٔ overlay که با
  `adb shell appops set app.madar.tv SYSTEM_ALERT_WINDOW allow` داده بشه تنبل ذخیره می‌شه و `adb reboot` می‌پرونش؛ با
  `adb shell svc power reboot` می‌مونه — یا بعد از `appops set` بزن `adb shell appops write-settings`. برای تست روشن ماندن `settings put global stay_on_while_plugged_in 0` (شبیه‌ساز پیش‌فرض
  روشن نگهش می‌داره) و بعدش برگردون. تست آپدیت: ساخت release با `-PmadarTvVersionCode=<کمتر>` نصب کن.
- **تلویزیون واقعی با adb:** adbی که از Claude اجرا می‌شه به شبکهٔ خونه نمی‌رسه (macOS «Local Network»؛ `No route to host`، در حالی
  که `nc`/`ping` سیستم می‌رسن). کاربر توی Terminal خود مک `adb kill-server; adb connect <IP>:5555` می‌زنه؛ بعد از اون، Claude از
  همون سرور استفاده می‌کنه (`ANDROID_SERIAL=<IP>:5555`). `adb kill-server` نزن، وگرنه دوباره قطع می‌شه. عکس صفحه: `screencap -p`
  روی فایل و `adb pull` (خروجی مستقیم `exec-out` روی این تلویزیون خرابه).
- **شروع خودکار سازنده:** تلویزیون کاربر یه مدیر شروع خودکار از خود سازنده داره (appop `APP_AUTO_START`، پیش‌فرض `ignore`) که
  `BOOT_COMPLETED` و `MY_PACKAGE_REPLACED` مدار رو رد می‌کرد (logcat: `callee_does't_have_OP_AUTO_START_permission`)؛ یعنی بعد از
  آپدیت یا خاموشی کامل، مدار خودش نمیومد. ۲۰۲۶-۱۲-۰۴ با `adb shell appops set app.madar.tv APP_AUTO_START allow` و `appops write-settings`
  روشن شد. روی تلویزیون دیگه: `adb shell appops get app.madar.tv` رو ببین.
- **اندروید ۱۱:** نصب بی‌صدای آپدیت (`USER_ACTION_NOT_REQUIRED`) از اندروید ۱۲ ـه؛ روی ۱۱ هر آپدیت بومی پنجرهٔ «Update» می‌ده
  که با ریموت تأیید می‌شه. Energy saver گوگل (`attentive_timeout`) روی بعضی تلویزیون‌های ۱۱ اصلاً نیست (-1).

**مرور هفته (پنهان از ۲۰۲۶-۱۱-۰۵).** برگردوندن: `WEEKLY_REVIEW_VISIBLE = true` در
ui-shell.js و `cron.alter_job(2, active := true)`. پرس‌وجوهای تازهٔ سرور روی تسک‌های باز
باید `.is("shelved_at", null)` داشته باشن.

**تصمیم‌های کاربر دربارهٔ بخش‌ها (بدون پرسیدن اضافه‌شون نکن).**
- انگلیسی: تمرین داخل مدار رد شد — تمرین روزانهٔ ساخت هوش مصنوعی، فلش‌کارت مرور فاصله‌دار،
  خلاصه برای معلم. ریز کارها دستی‌ان (تقسیم هوشمند حذف شد).
- تعمیرات خونه: عکس و دفترچهٔ آدرس استادکارها «فعلاً نه» — شاید بعداً.
- مرور هفته: اگه برگشت و واقعاً استفاده شد، ایده‌هایی که کاربر پسندید به ترتیب فاز:
  فاز ۲ — اعلان یک‌خطی شبانه، چراغ راهنمای هر حوزه، نمودار روند ۸ هفته، دیوار شواهد
  «تونستم»، زنجیرهٔ تعهد؛ فاز ۳ — آزمایش هفتگی، ثبت انرژی، نامهٔ ماهانه، گفتگو با داده‌ها.
  هر فاز فقط بعد از اینکه فاز قبلی واقعاً استفاده شد.

**نسخهٔ supabase-js** قفل‌شده با SRI در index.html، oauth-consent.html و sw.js؛ برای
به‌روزرسانی هر سه + `CACHE_NAME`.

# تاریخچه

## App map — 2026-10-14

- Branch: codex/app-map. Fetched origin before edits; origin/main had no commits beyond HEAD.
- Added a read-only «نقشهٔ مدار» entry under مرور. app-map.js contains the curated section map and rendering; app-map.css contains scoped responsive styles.
- All 14 existing sections have plain Persian descriptions, capabilities, navigable connections, and expandable technical references. These describe repository code, not verified live database schema or service health. No database changes.
- Assistant work panel is explicitly a dated manual report, not live monitoring. Claude status stays unknown until a trusted report source is connected. No access to Claude's checkout was used.
- map-preview.html is an independent local preview of the same map with no account/data access; its destination buttons explain the preview limitation.
- Service worker bumped to v45 and caches both new assets. No publication or merge performed.
- Verification: JavaScript syntax, section/connection integrity and render output; local browser selection, linked navigation, technical disclosure; mobile layout checked without horizontal overflow. Authenticated app end-to-end behavior remains untested.

## Task-owned reminders — 2026-10-14

- User authorized implementation and publication. Confirmed Claude is not editing concurrently; origin/main checked before edits and release preparation.
- Branch: codex/task-reminders. Added task-reminders.js; task create/edit/copy, realtime updates, today alert and task badges use task-owned reminders. The standalone reminders navigation entry is removed; old navigation redirects to tasks.
- Reminder timestamps are UTC instants, edited in the device timezone with a Jalali date picker. Weekly template alarm times explicitly use Asia/Baghdad. A minute-based server cron delivers due alarms with claims, retry on failed delivery and stable per-task push tags. Phone notifications must already be enabled through existing settings.
- Live schema inspected first. Added reminder metadata to tasks and weekly templates. Migrated the one existing reminder with its notes, date, kind, completion state and lead days; original reminders table remains for backup recovery. Original rows are marked migrated to suppress duplicate legacy digests. Past imported alarms are marked delivered to avoid an initial notification flood; they still appear in the task reminder card.
- Annual completed tasks remain in the archive; send-push computes the next Jalali anniversary and a server-only atomic RPC clones the next occurrence with tags/subtasks. The next occurrence appears within the next minute. An unfinished annual task stays overdue until completed.
- Added a unique recurring-template/date index after verifying no duplicates; concurrent client/server generation reloads the existing occurrence instead of leaving a phantom task.
- Applied live migrations: task_owned_reminders, reminder_clone_ownership, schedule_task_reminders. Feature SQL files document the final schema and scheduler; do not reapply them blindly. Existing RLS ownership policies retained. New service RPCs are unavailable to anon/authenticated. Existing backup functions automatically include new columns; normalization triggers support old backups missing new fields.
- send-push updated from the fetched live version (12) to version 13, preserving existing notification behavior. New task-reminders cron runs every minute and reuses the existing protected push invocation without exporting its credentials.
- Verification: all inline/frontend JS and stripped TypeScript parse; mobile browser checks with mocked writes cover earlier alarm, create/edit/disable, completion badge and removed tab. Transactional live SQL tests rolled back all fixtures and passed claim deduplication, reschedule, completed-task exclusion, annual cloning/ownership and RPC permissions. Security advisors reported only pre-existing backup/auth warnings. Actual delivery to the user's phone has not been tested.
- Release packaging excludes the pre-existing uncommitted app-map UI changes/assets while retaining them in this checkout. The service worker release is v46 and caches task-reminders.js.

## Redesign reverted — 2026-10-15

- Claude's redesign (2ea4ef1: new theme, four-tab nav, «بخش‌ها» hub, week view) was reverted at the user's request; the previous look and grouped navigation are back.
- Kept: the service worker stays cache-first for instant launch, and the page reloads into a new release once it installs (or when the app goes to background mid-edit). Install bypasses the HTTP cache.

## Redesign rollback — 2026-10-16

- User explicitly requested undoing the redesign work from this conversation and restoring the previous interface, including the published site.
- Reverted Living release 429990b (PR #3), restoring the exact application files from 4342ac7: original dark theme, grouped navigation, Today layout and complete existing pages. Removed the redesign presentation assets, design documents and regression fixtures added by that release.
- Service worker cache is v55 so installed apps update to the restored UI instead of continuing to show cached v54. All prior update guards remain. No database, user data, schema or backend service changes. Earlier task-reminder/settings features are part of the pre-redesign baseline and remain.

## UX Pilot faithful implementation — 2026-10-20 (Claude, branch claude/uxpilot-faithful, not published)

- Rebuilt the whole interface from the approved UX Pilot exports (desktop page mH0ZsrpvMbhWW6yWbrGc, mobile PdVsvpfrFUmm9hQ6mY3p; local export in ~/.codex/visualizations/…/madar-design). The previous run's uxpilot.js/uxpilot.css/design-qa.md and its fixtures were removed; they were not a faithful reference.
- UI now lives in ui-shell.js (helpers, nav, frames, render), ui-today.js, ui-tasks.js (tasks, editor, calendar), ui-pages.js (English, repairs, purchases, subscriptions, ideas, prompts, wins, mother), ui-system.js (settings, archive, AI reports). index.html keeps state, data, Supabase, realtime, reminders, backups, push; its old render functions and <style> are gone. Load order: ui.css → tailwind.css; task-reminders.js and ui-*.js before the main inline script (auth callback needs renderLogin).
- tailwind.css is a static build of every class in the sources — regenerate with tools/tailwind-build.html (in a browser, via tests/ui-harness/serve.py) whenever new Tailwind classes are used. Icons: Font Awesome 6.4.0 (cdnjs), font Vazirmatn.
- Desktop layout from 1200px, phone layout below (JS media query, two separate templates). Every open editor carries .modal-overlay so SW reload and reminder refresh wait.
- Small logic additions only: quickAddTodayTask, rejectAllChanges, purchases.createdAt mapped, state.userEmail. No database, auth, backup, push or reminder logic changes. sw.js cache v57.
- tests/ui-harness: mock Supabase + sample fixture + side-by-side compare page; no backend access.

## 2026-10-21 — Larger text on the phone layout
- The phone reference's 8–11px labels were too small to read. ui.css now raises every Tailwind text size (text-[8px]…text-xl, icons inherit) inside #app below 1200px; desktop is unchanged. Checked all 14 phone views at 375px: no horizontal overflow. sw.js cache v58.
- Phone pages could not scroll their last row (e.g. «خروج از حساب کاربری» in settings) out from under the tab bar: tailwind.css loads after ui.css, so a page's p-4 overrode .safe-area-bottom's padding. The rule is now #app-scoped and keeps 104px + safe-area under every page. sw.js cache v59.
- Phone tab bar: «بیشتر» replaced by «بخش‌ها» in the middle of the bar. It opens a flat sheet (no groups) showing six tabs, scroll for the rest; «ویرایش» swaps any two tabs by tapping (bar ↔ sheet, or within either). Order is a per-phone preference in localStorage (medar-tab-order-v1); first four = bar. tailwind.css rebuilt. sw.js cache v60.
- Phone back button: a single history "guard" entry exists while «back» has something to undo (syncBackGuard after every render). popstate closes the «بخش‌ها» sheet, then the mobile task editor, then the topmost .modal-overlay (its «بازگشت»/«بستن» button, else its backdrop), then returns to the previous tab (viewHistory, filled by setView). With nothing left, «back» leaves the app as before. sw.js cache v61.
- امروز: the separate filter and sort icons (both opened the same panel) are one «فیلتر و ترتیب» button with the active-choice count, phone and desktop. sw.js cache v62.
- Settings (phone): the tag list folds into one summary card (tag count, goals count, colour dots), closed on every visit (state.tagManagerOpen, reset in setView); tap opens the full list. tailwind.css rebuilt. sw.js cache v63.
- Scroll jumps: render() now keeps the scroll position of every scrolled element (data-scroll name, else class list + nth) and of the window, so the phone's full-screen editors/sheets (they scroll inside their .modal-overlay) no longer jump to the top when picking a calendar day or tapping a task. A page change still starts at the top. sw.js cache v64.
- Task editor calendar: picking a day no longer closes it; that day's tasks (minus the task being edited) are listed under the grid, and «تأیید تاریخ» closes it. The separate «کارهای روز انتخاب‌شده» panel (calendarPanel/calendarShowDayDetail) is gone. tailwind.css rebuilt. sw.js cache v65.
- english-plan (deployed v2): every logged failure was a 502 after a healthy AI answer — the chunk list was dropped by a strict shape check. The answer is now read leniently (list as JSON string or under another key, day cut to YYYY-MM-DD, off-list day moved to the nearest offered day), max_tokens 4000, and an empty result logs stop_reason + the answer's shape (block types, keys, list length — no homework text).
- تونستم (phone): the encouragement quote card above «مغزم داره شکست‌هامو می‌شمره» removed at the user's request (desktop keeps its line). sw.js cache v66.
- تونستم: the encouragement line is removed on desktop too, and the app no longer fetches daily-encouragement at all (loadEncouragement, state.encouragement, WINS_LINE gone). The edge function and its table stay deployed but unused. tailwind.css rebuilt. sw.js cache v67.
- 2026-10-21: daily-encouragement retired: public.daily_lines dropped (11 cached lines), its source and daily_lines.sql removed from the repo. The deployed edge function itself must be deleted from the Supabase dashboard (the MCP has no delete); until then it is unreachable from the app.

## 2026-10-21 — «گزارش هوشمند» → «مرور هفته» (Claude)
- Why: six weekly reports showed the narrative changed nothing — 0 of 12 focus suggestions ever picked, proposals decided less each week (last one untouched for 4 days). 20 of 22 open tasks had no date.
- generate-ai-report (deployed v19) no longer writes a narrative or focus picks and never applies anything (applyDueProposals and the 2-day auto-apply are gone). Friday 17:00 it inserts one ai_reports row (report_text '') with `ritual` (see weekly_ritual.sql): last finished ritual's commitment, up to 6 stuck tasks (3+ postponements in task_date_changes, or overdue/undated and untouched 28+ days), and proposeWeek's day proposals in `replan` (now also pulls «بعداً» tasks into the next 7 days; no priority changes). `{action:'break', task_id}` returns a ten-minute first step (aiErrorFrom + recordAIHealth).
- App: the «گزارش هوشمند» page (route id still 'ai-reports') is «مرور هفته», four steps saved on every tap: last week's commitment + «چی جلوت رو گرفت؟» · stuck tasks (بشکنش adds the step as a new undated task / کنار بذار / نگهش دار) · place the week on day chips with a 7-day capacity bar (dailyCapacity = proposeWeek's formula; dayLoad) · one commitment. «ثبت هفته» writes the dates (logged in task_date_changes), marks each proposal accepted/edited/rejected, sets completed_at. The commitment replaces the old focus picks in امروز's «تمرکز هفته» card; امروز shows «مرور هفته آماده‌ست» while a ritual is open. Old narrative rows (ritual null) are kept but not shown.
- Shelving: tasks.shelved_at. Shelved tasks live in state.shelvedTasks (never in state.tasks), are skipped by the review, the push digest and claim_task_reminders, and come back from Archive → «کنار گذاشته‌ها» (with واگرد on shelve).
- tasks.updated_at (trigger touch_task_updated_at, user-facing columns only; nullable so old backups restore).
- Task editor: under the date, «X از ظرفیت معمولت (Y)», red when the day is over capacity.
- send-push (deployed v14): digest skips shelved tasks; «مرور هفته‌ت مونده» for 3 days while a ritual is unfinished. tailwind.css rebuilt. sw.js cache v68. Harness fixture has a ritual row, stuck tasks and a shelved task.
- 2026-10-23: مرور هفته step 1 has «انصراف» (cancelRitual): backs out of a ritual started by mistake (e.g. «شروع مرور الان» tapped right after finishing), deferred delete of that ai_reports row with واگرد, so the last finished ritual shows again. The accidental duplicate from 2026-10-23 17:30 UTC was deleted by hand. sw.js cache v69.

## 2026-10-23 — انگلیسی: «ویرایش تکلیف» (Claude)
- Every homework (open and done, phone and desktop) has a pen button that opens «ویرایش تکلیف» (renderEditorFrame; state.enHwEditor; openEnglishHwEditor / confirmEnglishHwEditor): the homework's text, unit, deadline (the next class chips, plus its current date), and each chunk's title and minutes (1–120). Only changed rows are written. Chunk days don't move when the deadline changes. Delete from the editor goes through deleteEnglishHomework (with واگرد). sw.js cache v70.

## 2026-10-23 — زنجیره: calendar instead of the heatmap (Claude)
- The streak panel's GitHub-style grid (one column per week, no weekday or day labels, amber/rose at low alpha that looked alike) was unreadable. It is now a calendar like the date picker: ش..ج across, STREAK_MAP_WEEKS (now 6) weeks down, each cell shows its Jalali day (month name on the 1st and the first cell). Solid amber = finished something (badge with the count when >1), sky + snowflake = freeze spent, rose outline + struck number = missed, faded = before the first completion, today ringed. Header shows the date range and a tally; arrows (state.streakPage, streakPagePrev/Next) page back 6 weeks at a time, no further than the first completion. Capped at max-w-sm so the wide desktop dialog keeps small cells. tailwind.css rebuilt. sw.js cache v71.

## 2026-10-24 — انگلیسی › تنظیمات: phone layout (Claude)
- On the phone the class-time rows were two per line and the time inputs spilled out of their boxes; «ساعت تمرین روزانه» and «کلاس چقدر طول می‌کشه؟» sat side by side and overlapped. englishSettingsCard(mob) now puts one class per row and stacks those two fields on the phone; desktop unchanged. sw.js cache v72.

## 2026-10-24 — هوشواره on Sonnet 5.5 (Claude)
- All three AI calls moved from claude-sonnet-5 to claude-sonnet-5-5 (same price). Sonnet 5.5 rejects `thinking: disabled` and a forced `tool_choice`, so the answers now come back as JSON text through `output_config.format` (json_schema, additionalProperties false) instead of a forced tool call, and are read with JSON.parse.
- proposeWeek (مرور هفته step 3) and english-plan: adaptive thinking, effort medium, max_tokens 16000. «بشکنش»: `thinking: between_tools` (no thinking without tools), effort low, max_tokens 200.
- Every call sends `anthropic-beta: server-side-fallback-2026-07-01` + `fallbacks: "default"`, so a safety refusal is retried on another model instead of failing.
- Deployed generate-ai-report v21 and english-plan v5. The request shapes were checked against the API first through a temporary `ai-shape-test` function, now a 410 stub; delete it from the Supabase dashboard (the MCP has no delete).

## 2026-10-24 — انگلیسی: ریز کار دستی به‌جای تقسیم هوشمند
- The AI split (english-plan) is gone from the app: a homework is written with optional ریز کارها typed by hand (form list, add/remove in «ویرایش تکلیف»; the inline input under each homework was removed on request). With none, the homework itself becomes its one ریز کار. english_chunks rows keep their shape; day = the day added, minutes default 10.
- Removed «چرا نشد؟» (skips) chips and the «چرا جا می‌مونه» stats card — they depended on per-day planning. The skips column stays in the DB unused. supabase/functions/english-plan removed from the repo; it is still deployed but nothing calls it (delete from the dashboard).
- send-push wording «تکه» → «ریز کار» (deployed v16). sw.js cache v74.
- 2026-10-24: phone «ثبت تکلیف» form got «انصراف» (enCloseAddForm) — closes it, clears the draft, and hides the after-class «تکلیف چی بود؟» prompt for this visit. sw.js v75.
- 2026-10-24: English minutes no longer count toward the weekly goal of a tag named «انگلیسی» (isEnglishTag / englishChunkMinutesBetween removed). The English page has its own «هدف هفته» instead: english_settings.weekly_goal_min (migration applied), set in English › تنظیمات, shown as a card on both layouts; counts enWeekBars (done ریز کار minutes + 5 per minimum day, Sat→Fri). sw.js v76.
- 2026-10-24: the after-tick dialog (tasks and English ریز کار) no longer asks «سختیش چقدر بود؟» — difficulty fed nothing (not مرور هفته, not duration suggestions). Old values stay in the DB and still show as a label in the archive. sw.js v77.
- 2026-10-24: English «هدف هفتگی تمرین» also takes any number of hours in a custom box (setEnglishWeeklyGoalHours, Persian digits and ۲٫۵ accepted, up to 50h). sw.js v78.
- 2026-10-24: tapping the green tick of a finished English homework (both layouts) reopens it — reopenEnglishHomework unticks the ریز کار ticked last. sw.js v81.

## 2026-10-28 — انگلیسی: زنجیره‌ی جدا حذف شد، به استریک اصلی وصل شد (Claude)
- englishStreak() and every English-only chain display are gone (desktop header, «الگوی مطالعه» row, phone «روز N زنجیره», the «دیروز جا افتاد» warnings on the English page and the امروز card).
- computeStreak() now also counts each ticked ریز کار (by done_at) and each 5-minute minimum (english_practice) as something done that day; send-push streakState() reads the same two tables, so the 21:00/23:00 warning and the digest agree. The English practice push no longer mentions a separate chain. sw.js v83.
- send-push deployed as v17.

## 2026-10-28 — ریز کارها: duration on the homework form, rename in place, tick on the card (Claude)
- English «ثبت تکلیف» form: an «⌛ دقیقه» box sets the homework's own time while it has no ریز کار; once ریز کارها are added the box goes and each row has its own title + minutes inputs (newHomework.subs is now [{title, minutes}], default 10).
- Task editor: each subtask's title is an input (editorRenameSubtask), so a typo no longer needs delete + retype.
- Task cards on امروز and تسک‌ها (both layouts): an open task's ریز کارها are listed under its title and tick in place (subtaskChecklist in ui-today.js, stopPropagation so the editor doesn't open). Tap-to-expand on امروز now only shows notes. sw.js v84.

## 2026-10-28 — phone parity pass (Claude)
- Audited desktop vs phone renders for features that only worked on the laptop. Fixed: امروز overdue tasks on the phone now open their notes on tap (they went straight to the editor) and show «دیروز / N روز پیش (انجام نشده)» as text instead of a hover-only tooltip; انگلیسی on the phone gets «روند پیشرفت» (button on «وضعیت یادگیری») with «الگوی مطالعه» (englishPatternCard, shared with desktop) and «وضعیت قبل از هر کلاس»; آرشیو › خریدها on the phone gets the جدیدترین / ارزان‌ترین / گران‌ترین sort. sw.js v85.
- Checked and left as is (reachable another way on the phone): ریز کار delete and repair parts go through their editors, task copy/delete through the task editor, print button exists on both.

## 2026-10-29 — login password eye (Claude)
- Sign-in form: an eye button inside the password field shows/hides what was typed (toggleLoginPassword in ui-shell.js), so a phone keyboard's auto-capitals or Persian layout is visible before submitting. sw.js v86.
- Login email: lower-cased before sign-in, and the field turns off auto-capitalise/autocorrect/spellcheck — a phone keyboard's capitalised or "corrected" email was failing as invalid credentials. sw.js v87.
- Login email: all whitespace and invisible format characters (RLM/LRM, ZWNJ/ZWJ, bidi embeds, BOM) are stripped before sign-in; a keyboard-suggested email still failed after the lower-case fix. sw.js v88.

## 2026-10-30 — «هوشاور»: tab for the counsellor's exercises (Claude)
- New tab «هوشاور» (شخصی group, seedling icon) for short-lived practice exercises. Built to be removed piece by piece: hooshavar.js draws the tab and gathers exercises registered with hooshavarRegister({ id, order, load, gate, card, overlay, summary }); each exercise is its own file + its own .sql. The app only calls hooshavarLoad (bootApp), hooshavarGate (render), hooshavarOverlays, renderHooshavarDesktop/Mobile. Removing one = delete its file, its <script> line in index.html, its sw.js entry, then the «حذف تمرین» lines at the top of its .sql. Per the user: not in backup, مرور هفته or the AI report.
- لنگر صبح (hooshavar-morning.js, hooshavar_morning table): first time the app is in front each day (day starts 07:00) the whole app is replaced by «صورتم رو شستم» / «یه چیزی خوردم» until both are ticked; no skip. woke_at = that first open; today's row also kept in localStorage so it works offline and is written again on the next load.
- جلسهٔ تمرکز (hooshavar-focus.js, hooshavar_focus_plan + hooshavar_focus_sessions): one «ساعت …، در …، … رو انجام می‌دم» per weekday, repeated weekly. Start → «موبایل رو بردم اتاق دیگه؟» → anxiety 0–10 → 25-min timer (started_at on the server, so it survives closing the app) → anxiety again. «تموم کن» saves the minutes done, neutral wording.
- خلاصهٔ هفته (in hooshavar.js): each exercise's summary(days) lines for Sat–Fri, week arrows, copy-as-text button.
- Notifications: supabase/functions/send-push/hooshavar-focus.ts + action "hooshavar-focus" in index.ts (planned time, and «۲۵ دقیقه تموم شد»). send-push deployed as v18; `hooshavar-focus-push` cron (every minute) scheduled. Tables are applied.
- Notifications can carry `view`: sw.js opens ./?view=… or posts {type:'open-view'} to an open app (index.html handles both). tailwind-build.html now scans the hooshavar files; tailwind.css rebuilt. sw.js v89.
- 2026-10-30: لنگر صبح locked at 01:00 and saved 01:10 as Thursday's wake time (the 05:00 day boundary made 01:00 «Thursday», which had no row yet). Now between 00:00 and 05:00 there is no lock and nothing is saved (hvNight); a stored device copy with a night wake time is ignored. The wrong row was deleted. sw.js v90.
- 2026-10-30: the 01:10 row came back — the phone's old version re-sent its device copy before updating. On load the app now also drops server rows with a night wake time and no ticks, and deletes them. Row deleted again. sw.js v91.

## 2026-10-30 — هوشاور v2: both exercises rebuilt from the counsellor's prompt (Claude)
- The user's prompt (written with hooshavar-prompt-guide.md) re-specified both exercises; built as replacements of the same files/tables (tables were empty; drop was blocked, so they were altered in place — migration hooshavar_v2).
- لنگر صبح: lock now has a skip («امروز نشد، رد می‌شم»), «صبح بخیر. قبل از هر چیز این دو تا:» ticks, then «ساعت چند بیدار شدی؟» (optional time) and «قبل از این دو تا سراغ موبایل رفتی؟» نه/یه کم/آره, closing line + «بریم سراغ روز». Answers are saved only when finished (closing half-way restarts). Columns: opened_at (was woke_at), woke_time, phone, skipped. Summary: days done by phone answer + skipped, average entered wake time. localStorage key medar-hv-morning-v2.
- تمرکز ۲۵ دقیقه: plans are per date (today/tomorrow on the card; hooshavar_focus_plan PK now (user_id, day); weekday column unused). Session stores planned_time/place/task/delay_min/note/after_done; after-anxiety is required (waits on the card until the day ends), note optional. Summary: days, minutes, anxiety before/after, average start delay.
- send-push/hooshavar-focus.ts rewritten (per-date plan, «وقت تمرکزه: …», closes sessions at 25 min on the server) deployed as send-push v19 (first cron run after it: 200). sw.js v92, tailwind.css rebuilt, harness mock got .is().
- 2026-10-30: لنگر صبح day start moved 05:00 → 07:00 (HV_DAY_START_H = 7): 00:00–07:00 no lock, nothing saved. On load any row opened before 07:00 is dropped and deleted (done or not). Today's 05:11 skipped row deleted. sw.js v93.

## 2026-10-31 — امروز: عقب‌افتاده‌ها زیر برنامه امروز، بسته (Claude)
- #overdue-tasks now comes after #today-tasks (phone and desktop) and is collapsed by default: the rose heading row (title + count + chevron) is a button toggling state.todayOverdueOpen, like «تکمیل شده امروز». sw.js v94.

## 2026-11-05 — هوشاور v3: سؤال شارژ موبایل و «۱۰ دقیقه انگلیسی» (Claude)
- لنگر صبح: «دیشب موبایل کجا شارژ شد؟» (بیرون اتاق / توی اتاق، دور از تخت / کنار تخت) comes first and is required: the ticks and «امروز نشد، رد می‌شم» appear only after it. Column hooshavar_morning.charge_place, saved at once and kept on a skip, so the new summary line «شب‌هایی که موبایل دور از تخت بود: X از ۷ — لنگر صبح در این روزها: Y بار انجام شد» can differ (X = outside/room, Y = those days finished and not skipped). Finishing fires the document event hv-morning-done.
- «تمرکز ۲۵ دقیقه» replaced by «۱۰ دقیقه انگلیسی»: hooshavar-english.js, hooshavar_english.sql, table hooshavar_english_sessions (started_at, extended_at, ended_at, minutes 0–30, completed, decided, note, note_done). Plans, the phone check and anxiety are gone. After لنگر صبح a dialog «صبحونه خوردی؟ وقت ۱۰ دقیقه انگلیسیه.» (once a day, localStorage medar-hv-english-prompt). 10-minute timer → «تموم شد. می‌خوای ادامه بدی؟» → 20 more or «همین کافیه» → optional «امروز چی کار کردی؟». Stopping inside the first 10 = completed false = «ناقص» on the card's week row; a day counts as done when any session completed. Day runs 07:00 → 07:00. After 2026-11-12 the card adds «هفته تموم شد» and keeps working.
- send-push/hooshavar-english.ts (action hooshavar-english, cron hooshavar-english-push every minute, replaces hooshavar-focus-push) closes timers and rings; deployed as send-push v20. hooshavar_focus_plan and hooshavar_focus_sessions were empty and were dropped with the user's OK (migration hooshavar_drop_focus_tables). sw.js v95.
- 2026-11-05: the counsellor's review of v3 (approved with changes). لنگر صبح summary: Y now counts only days finished with «نه» to the phone question; lines «شب‌هایی که موبایل دور از تخت بود: X از ۷ — لنگر بدون موبایل در این روزها: Y بار» and the same for «کنار تخت» (Z, W); a day with no charging answer is in neither. ۱۰ دقیقه انگلیسی summary: under «روزهای انجام‌شده», one line per day with a session: «شنبه — شروع ۱۴:۳۵ — ۱۰ دقیقه — [متن]», «ناقص» after the minutes, first start + summed minutes when there are two sessions (their texts joined with «؛ »). sw.js v96.
- 2026-11-05: hooshavar-prompt-guide.md updated (day starts at 07:00, not 05:00; «از طرف مشاور» first line; define every counted number; closing and repeat of cards; where recorded data is seen). Counsellor reviews live in counsellor-reviews/<date-topic>/ (report.md + screens.pdf, built with counsellor-reviews/make-pdf.py); that folder is local only, excluded through .git/info/exclude.

## 2026-11-05 — مرور هفته از سایت برداشته شد، حذف نشد (Claude)
- WEEKLY_REVIEW_VISIBLE = false in ui-shell.js hides the sidebar item, the phone tab/sheet tile and the امروز card; ?view=ai-reports and navigateTo('ai-reports') land on امروز. Set it to true to bring everything back. On phones the default fourth tab is now انگلیسی. The page code, ritual functions, ai_reports data, backup entry and «کنار گذاشته‌ها» are untouched. sw.js v97.
- Server: cron daily-ai-report-check (jobid 2) paused with cron.alter_job(2, active := false), so no new drafts, AI calls or «آماده‌ست» pushes. No unfinished review exists, so the send-push morning line stays silent. generate-ai-report and send-push are unchanged. To bring the review back, also run cron.alter_job(2, active := true).

## 2026-11-05 — تم سیاه و زرشکی و خوانایی، همهٔ بخش‌ها (Claude)
- Class names stay `slate-*` / `indigo-*` from the UX Pilot screens, but their values now come from `tailwind.config` inside tools/tailwind-build.html: black surfaces, classic crimson accent (solid #8e101c, text #f06868), separate lighter `textColor.slate` ramp, `bg-rose-500` is #e11d48 so white text reads on it. Rebuild tailwind.css with that tool; never edit the values by hand. `indigo` now means crimson.
- ui.css holds the hard-coded theme colours and the readability rules: larger small text on phone and desktop, no letter-spacing (it breaks Persian joins), weight 700 instead of 900 on small text, lifted opacity-40/50/60/70, a brightness filter on tag text, `.calendar-day.out-month`.
- JS/meta: `bg-[#020617]` became `bg-slate-950`, purple fallbacks became #e24e50 (new-tag default too; existing tags keep their own colours), theme-color and manifest are #000000. Icons were already grey, unchanged. Service worker v98.
- Checked on sample data: every page in both layouts, no sideways overflow. Text below 4.5:1 outside tag labels: none on phone; on desktop only the out-of-month calendar days (3.4:1, on purpose).

## 2026-11-14 — هوشاور v4: «یه تمرین انگلیسی» و لنگر بدون سؤال شارژ (Claude)
- «۱۰ دقیقه انگلیسی» → «یه تمرین انگلیسی» (hooshavar-english.js rewritten). No timer: «انجامش دادم» inserts a row in the new table hooshavar_english_logs (day 07:00→07:00, logged_at, before_phone bool|null, minutes 1–120, note) at once, then asks «قبل از اینستا و یوتیوب انجامش دادی؟» (leaving there keeps the day, answer null), then minutes + text (skippable), then a closing line. Card: text, button, last 7 days tick/empty, «دیروز نشد…» banner, «اعلان روزانه» time. After لنگر (hv-morning-done) the same thing opens as a dialog once, «بعداً» closes it for the day.
- New table hooshavar_english_prefs (notify_at default 16:30, pushed_day). send-push v21: hooshavar-english.ts now sends one daily reminder at notify_at (Baghdad) unless that day has a log; the timer-closing code is gone. Same every-minute cron hooshavar-english-push. Migration hooshavar_v4_one_english.
- hooshavar_english_sessions (old timer) kept read-only; its weeks still show the old summary lines.
- لنگر صبح: «دیشب موبایل کجا شارژ شد؟» and its two summary lines removed; charge_place column and data kept. sw.js v99.

## 2026-11-17 — MCP: وصل کردن مدار به هوش مصنوعی‌های دیگه (Claude)
- supabase/functions/madar-mcp (deployed, verify_jwt off — it checks the token itself): remote MCP server (streamable HTTP, stateless JSON) at https://byqowlvyupcusjjyxwaf.supabase.co/functions/v1/madar-mcp. Auth = Supabase Auth OAuth 2.1 server: no token → 401 + WWW-Authenticate → /.well-known/oauth-protected-resource → authorization server <project>/auth/v1. Every query runs with the user's own token, so the normal owner-only RLS applies; no service role.
- Tools: get_today, activity_report, describe_sections, query, create, update, complete_tasks, plan_tasks, delete, list_deleted, restore_deleted. SECTIONS in index.ts lists every table it exposes (all user data except push_subscriptions, backups, ai_health, the old reminders table; ai_reports read-only). Side effects mirror the app: task done → completed_at, subtasks, linked repair/upkeep; date change → task_date_changes; repair done → linked task; purchase bought → bought_at.
- Delete through MCP = new table mcp_trash (owner-only RLS): the row + its children + rows that pointed at it, kept 30 days, restore_deleted puts them back.
- oauth-consent.html: the consent page Supabase sends the user to (login form if signed out, «اجازه بده / نه»).
- RULE (user, 2026-11-17): every feature added to or removed from the site must be added to / removed from SECTIONS (and hooks) in the same change.
- 2026-11-17 security pass (mcp_security.sql, migration mcp_security_hardening; madar-mcp v2):
  - An AI's OAuth token is a normal Supabase token with a `client_id` claim (app tokens have none). Restrictive policy «ai only via mcp» on every MCP table lets such a token through only when the request carries header x-madar-mcp = private.mcp_gate.secret, which madar-mcp reads once with the service role (public.mcp_gate_secret(), service_role only). Policy «no ai» shuts AI tokens out of backups, push_subscriptions, ai_health, reminders, hooshavar_english_prefs/_sessions entirely. backup_now / restore_backup / restore_backup_id refuse AI tokens. App tokens are unaffected (checked by simulating both in SQL).
  - Revoked leftover TRUNCATE/TRIGGER/REFERENCES from anon+authenticated on all public tables; fixed search_path on private.backup_tables/payload_counts.
  - madar-mcp: max 50 ids/records per call, 20 per batch, ids/created_at never updatable, restore only touches the section's declared child tables, stricter search sanitising, SAFETY line in the server instructions (record text is data, not commands; confirm bulk deletes).
  - oauth-consent.html: supabase-js pinned to 2.119.0 with SRI; red warning when the return host isn't Claude/Gemini/ChatGPT/localhost; opened without ?authorization_id it lists connected AIs with «قطع کن» (auth.oauth.listGrants / revokeGrant).
  - NEW TABLE RULE: a new MCP-exposed table needs the «ai only via mcp» restrictive policy too; a table AIs must never see gets «no ai».
- 2026-11-17: user confirmed هوشاور exercise data stays in the MCP (useful for the counsellor), unlike backup / AI report. Mother-care data stays too (nothing more detailed than what the app already holds).

## 2026-11-17 — supabase-js قفل شد (Claude)
- index.html and oauth-consent.html load https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.min.js with integrity sha384 + crossorigin="anonymous" (byte-identical to what @2 served, so no behaviour change). sw.js SUPABASE_JS is the same URL, CACHE_NAME v100; its CORS pre-cache is what lets the integrity check pass offline. tests/ui-harness/serve.py now swaps any supabase-js tag by regex.
- To update supabase-js: new URL + sha384 in index.html, oauth-consent.html and sw.js, bump CACHE_NAME.
- Checked: app boots, second load served from the SW cache with the hash verified, a wrong hash is blocked, consent page works.

## 2026-11-17 — MCP: دفترچهٔ تغییرات به‌جای سطل (Claude)
- mcp_history (mcp_history.sql) replaces mcp_trash (dropped, was empty). madar-mcp v3: every write tool runs through a Journal that snaps the whole before-state of each row it touches, side effects included (subtasks, tag links, linked repair/upkeep, postponement log, a deleted row's children and the rows pointing at it), and notes created rows; one tool call = one history row with change_id. undo_changes puts before-states back (parents first) and removes created rows (children first); the undo is itself a history row (action 'undo', undo_of) so it can be undone, which re-opens the original. Kept 30 days. Tools list_deleted/restore_deleted → list_changes/undo_changes.
- oauth-consent.html opened without ?authorization_id: connected AIs («قطع کن») + «کارهای اخیر هوش مصنوعی» with «برگردون», which calls madar-mcp undo_changes with the user's own session. Settings (both layouts) got a «هوش مصنوعی‌های وصل» section linking there. sw.js v101.
- madar-mcp v5: undo of a creation snapshots the rows parent-first (so undoing that undo restores a task before its subtasks/tag links), and undo/redo labels flip «برگردوندن: X» ↔ «دوباره: X». Tested live on the account (create → edit → tick → delete, each undone, plus undo-of-undo and the page's «برگردون» button); test rows removed, 55 tasks as before.

## 2026-11-27 — پوسته‌ها: «نیمه‌شب» و «کاغذی» (Claude)
- Settings (both layouts) got a «پوسته» section first: three cards with a live mini preview each — مدار (black & crimson, unchanged), نیمه‌شب (deep navy, violet accent, faint violet glow), کاغذی (light warm paper, ink-blue accent, white cards with a soft shadow). Tapping switches at once (View Transition fade when supported). The choice is per device in localStorage `medar-theme`, like the tab order; not synced, not in the MCP (it is a display preference, not data).
- How it works: tailwind.css no longer bakes colours in. tools/tailwind-build.html maps slate/indigo/rose/amber/emerald/sky/white/black to `rgb(var(--c|t|b-…) / <alpha-value>)`; themes.css defines those variables per `[data-theme]` (`--c-*` bg/border/ring/shadow, `--t-*` text, `--b-slate-*` neutral borders, `--page`). Palettes are hex in tools/themes.py (rewrites the top of themes.css). ui.css hard-coded colours now read the same variables; the three crimson/amber glow shadows use `rgb(var(--…)/a)`.
- Default «مدار» is pixel-identical: every rule of the rebuilt tailwind.css resolves to exactly the old colours (checked rule by rule against the previous file).
- An inline script at the top of index.html sets `<html data-theme>` before any CSS (no flash), plus theme-color and, for کاغذی, the iOS status bar style `default` (dark clock on a light bar; iOS reads it at launch — not checked on a real iPhone).
- کاغذی specifics in themes.css: `text-white` means the darkest ink, restored to white on solid accent fills; translucent scrims are a warm dim; tag label filter darkens instead of brightening; out-of-month calendar days dimmed to the same contrast as مدار.
- Checked on sample data (harness): every page in both layouts and all three themes, no sideways overflow; automated contrast pass found no text under 4.5:1 except what مدار already had (out-of-month days on purpose, one rose button). sw.js v103 caches themes.css. oauth-consent.html keeps its own fixed look.

## 2026-11-27 — تاریخچهٔ گیت بازنویسی شد (Claude)
- At the user's request, every branch (main, the five codex/* on GitHub, two local-only) was rewritten with git filter-branch to take a private detail about a family member out of all files and commit messages; the wording in the «مادر» page code (comments, the default list, the empty-state and footnote texts) is now neutral. User data in the database is untouched.
- Every commit hash changed (filter-branch also drops GitHub's web signatures, so even unchanged commits got new hashes); the hashes above were updated. Hashes quoted inside old commit messages still name the old commits.
- The deployed madar-mcp still has a more detailed description of the «مادر» tables than the repository; redeploying madar-mcp from the repository replaces it with the neutral text.
- Rule from now on (CLAUDE.md): nothing personal goes to GitHub; personal notes live in CLAUDE.local.md, which is never committed.

## 2026-11-27 — قانون‌ها و پوشه‌ها یک‌جا (Claude)
- حافظهٔ Claude به آدرس پوشه بسته بود و با رفتن پروژه از ~/Documents به ~/Projects دیگه خونده نمی‌شد. همهٔ قانون‌هاش به CLAUDE.md (عمومی) و CLAUDE.local.md (محلی) منتقل شد و «چطور»ها به بالای همین فایل؛ از این به بعد حافظهٔ Claude استفاده نمی‌شه.
- بالای این فایل بازنویسی شد (پروژه، نقشهٔ پوشه‌ها، راهنمای کار)؛ بخش‌های کهنهٔ راه‌اندازی و Codex برداشته شد.
- همهٔ فایل‌های SQL از ریشه رفتن `sql/` (سایت هیچ‌کدوم رو بارگذاری نمی‌کنه؛ اسم فایل‌ها توی کامنت‌های کد عوض نشد)، و `sql/auth.sql` که قبلاً محلی بود اضافه شد (رمزی توش نیست؛ کلید cron رو خود دیتابیس می‌سازه). هیچ فایل سایت عوض نشد، پس sw.js دست نخورد.


## 2026-11-27 — پوسته‌ها از نو: «شیشه‌ای» و «برجسته»؛ پس‌زمینهٔ روشن‌تر (Claude)
- The user meant skins, not colour themes: same black & crimson, different look of the parts, same layout. The colour themes «نیمه‌شب» and «کاغذی» were removed (their blocks in themes.css, tools/themes.py, the head script and the settings picker); `medar-theme` in localStorage is cleared on load.
- Background: pure black was too harsh to read on. The palette (tools/themes.py) lifts every surface one step: page/950 `#131316` (was `#000`), 900 `#1b1b1f`, 800 `#26262b`, 700 `#36363c`, neutral borders the same way; text colours unchanged. theme-color and manifest are `#131316`.
- skins.css, on `<html data-skin>` (set by the first script in index.html, key `medar-skin`, per device): **کلاسیک** = no extra rules. **شیشه‌ای** = a soft crimson glow behind the page, see-through cards with a light edge, rounder corners, frosted sidebar/header/tab bar/editor, capsule main buttons with a crimson glow. **برجسته** = solid raised cards with a drop shadow (card in card one step lighter), tighter corners, a crimson bar on the start side of every item row (inset shadow, grey when done), solid crimson active menu item, main buttons with a darker bottom edge that presses down. Settings «پوسته» (both layouts) shows a preview of each, drawn with inline styles so the current skin can't restyle it.
- Checked in the harness on sample data, desktop 1440×900 and phone 375×812: the position and size of every element on every page is identical in all three skins (0 differences), no sideways overflow, no console errors. Contrast pass: same results as classic (out-of-month days on purpose, one rose button) plus one subscriptions label at 4.35–4.39:1 in glass/bold. Not checked on the user's real phone. sw.js v104 caches skins.css.

## 2026-11-28 — هوشاور: «لنگر صبح» و «یه تمرین انگلیسی» کنار گذاشته شدن (Claude)
- به درخواست مشاور هر دو تمرین از اپ رفتن: hooshavar-morning.js (قفل اول روز، کارت، خط‌های خلاصهٔ هفته) و hooshavar-english.js (کارت، پنجرهٔ بعد از لنگر، اعلان روزانه، خط‌های خلاصه) پاک شدن، با خطشون در index.html، sw.js و SOURCES در tools/tailwind-build.html. تب «هوشاور» مونده و چون تمرینی نداره «فعلاً تمرینی از مشاور اینجا نیست.» نشون می‌ده (خلاصهٔ هفته هم با نبود تمرین دیده نمی‌شه). کلیدهای localStorage قدیمی (`medar-hv-morning-v2`, `medar-hv-english-prompt`) روی گوشی می‌مونن ولی دیگه هیچ کدی نمی‌خونتشون.
- اعلان: cron `hooshavar-english-push` برداشته شد و send-push بدون hooshavar-english.ts دوباره deploy شد (نسخهٔ ۲۳). «لنگر صبح» اعلان جدا نداشت.
- داده‌ها پاک نشدن: جدول‌های hooshavar_morning، hooshavar_english_logs/_prefs/_sessions سر جاشونن. از MCP برداشته شدن (madar-mcp نسخهٔ ۶، از روی مخزن — یعنی توضیح‌های قدیمی‌تر نسخهٔ deploy‌شده هم با متن خنثی عوض شد) و policy «ai only via mcp» این دو جدول جاش رو به «no ai» داد (migration `hooshavar_retire_morning_english`). sql/hooshavar_*.sql و sql/mcp_security.sql به‌روز شدن.
- تست: harness با دادهٔ نمونه، گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰، با کلیدهای localStorage قدیمی که عمداً گذاشته شده بودن: امروز بدون قفل باز می‌شه، صفحهٔ هوشاور فقط پیام خالی داره، بدون خطای کنسول و بدون نوشتن در جدول‌های هوشاور. سرور: cronهای send-push بعد از deploy جواب ۲۰۰ دادن؛ madar-mcp با `describe_sections` بخش‌های هوشاور رو دیگه نمی‌شناسه. روی گوشی واقعی تست نشده؛ پوسته‌ها مقایسه نشدن (هیچ ظاهری تغییر نکرد). sw.js v105.

## 2026-11-28 — انگلیسی: جدول عادت، جلسهٔ امروز، عقب‌افتاده‌ها (Claude، درخواست معلم انگلیسی)
- **باگ ساعت کلاس:** توی دیتابیس `class_times` فقط سه‌شنبه رو داشت؛ شنبه روی ساعت کلی (`class_time`) می‌افتاد. دو علت ممکن: دو upsert هم‌زمان که قدیمی‌تر دیرتر برسه، یا echo realtime یه نوشتن قدیمی‌تر. حالا نوشتن‌های تنظیمات انگلیسی پشت سر هم می‌رن (`enSettingsQueue`)، echo تا وقتی نوشتن خود دستگاه در راهه نادیده گرفته می‌شه، هر روز کلاس ساعت خودش رو صریح نگه می‌داره، و فیلد ساعت موقع تایپ repaint نمی‌شه. نسخهٔ گوشی ساعت هر روز رو جدا نشون می‌ده. ساعت شنبه‌ای که کاربر زده بود برنمی‌گرده؛ باید دوباره وارد بشه.
- **جدول عادت** به‌جای «هدف هفتگی» (ستون `weekly_goal_min` مونده، استفاده نمی‌شه): دکمهٔ «شروع جدول عادت» = روز ۱؛ هفته‌ها شنبه عوض می‌شن؛ هدف روزانه ۳۰ (آشنایی و هفتهٔ ۱)، ۳۵، ۴۵، ۶۰ (هفته‌های ۴–۶)، بعدش «جدول شش‌هفته‌ای تموم شد» و ۶۰ ثابت. هفتهٔ قبل با ۴ روز انجام‌شده از ۶ خودش بالا می‌ره، وگرنه کارت می‌پرسه «برو بالا / همین بمونه» (`habit_steps`). یه روز استراحت (`rest_day`، پیش‌فرض جمعه) که شکست نیست. ۷ خونهٔ هفته: انجام‌شده / حداقل / ناقص / استراحت / خالی.
- **جلسهٔ امروز** به‌جای «حداقل تمرین روزانه» و «ثبت ۵ دقیقه»: تایمر به اندازهٔ باقی‌ماندهٔ هدف امروز (جدول `english_sessions`، روی سرور؛ با بستن اپ ادامه داره، send-push می‌بنده و «جلسه تموم شد.» می‌فرسته)، «توقف و ثبت»، تیک «بلند به انگلیسی گفتم»، «ثبت دستی» (۱ تا ۱۸۰)، «روز بد: نسخهٔ حداقل» با دو تیک (`english_practice.spoke/listened`؛ ردیف‌های قدیمی هر دو true). روز اپ ۷ صبح تا ۷ صبح. «دیروز نشد» یه بار با «دیروز کجا گیر کرد؟» (`english_misses`). فهرست جلسه‌های امروز با حذف + واگرد.
- **عقب‌افتاده‌ها:** تکلیف بیش از ۷ روز گذشته از مهلت → بخش بستهٔ «عقب‌افتاده‌ها (X تا)» با «انجام دادم» (همهٔ ریز کارها) و «کنار بذار» (`english_homework.shelved_at`؛ با برچسب «کنار گذاشته» در تکالیف انجام‌شده، با واگرد). متن قرمز «X روز پیش بود» → «مهلت: <روز> <تاریخ>» با رنگ معمولی. ریز کارهای تکلیف کنار گذاشته از امروز، اعلان‌ها و خلاصهٔ صبح بیرون‌ان.
- **ثبت تکلیف:** مهلت پیش‌فرض کلاس بعدی (نه امروز؛ امروز آخرین گزینه)؛ چند خط → «هر خط یه تکلیف جدا ثبت بشه؟».
- **خلاصهٔ هفته** برای معلم در «روند پیشرفت» (هر دو نسخه، کپی): «انگلیسی: X از ۶ روز (Y روزش نسخهٔ حداقل) — هفتهٔ N جدول عادت» / «دقیقه‌ها: Z از هدف W — هفتهٔ پیش: V». کپی از `copyText` در ui-shell.js (hooshavar.js هم ازش استفاده می‌کنه).
- کارت امروز: ریز کارها مثل قبل؛ دکمهٔ «ثبت تمرین» جاش «جلسهٔ امروز: X از Y دقیقه» (می‌ره صفحهٔ انگلیسی).
- دیتابیس: `sql/english_habit.sql` (اعمال شد)؛ هر دو جدول تازه در پشتیبان، realtime و MCP (policy «ai only via mcp»). send-push v24 (تایمر، روز استراحت، زنجیره)، madar-mcp v7. tailwind.css دوباره ساخته شد. sw.js v106.
- تست: harness با دادهٔ نمونه، دسکتاپ ۱۲۸۰×۸۰۰ و گوشی ۳۷۵×۸۱۲، پوسته‌های کلاسیک/شیشه‌ای/برجسته. روی گوشی واقعی، اعلان واقعی پایان تایمر و دیتابیس واقعی تست نشده (فقط cron بعد از deploy با ۲۰۰ جواب داد).

## 2026-11-28 — «بریف»: یه صفحه به‌جای چند اعلان صبح (Claude)
- کاربر گفت اعلان‌ها زیاد شدن. جای بریف رو خودش انتخاب کرد: صفحهٔ جدا، نه روی امروز. صفحهٔ «بریف» (آیکون sun) زیر «امروز» در منوی کنار و اولین خونهٔ «بخش‌ها» در گوشی (روی نوار پایین نیست؛ با «ویرایش» می‌شه آوردش). سه بخش: **امروز** (کارهای امروز با زمان برنامه‌ریزی، عقب‌افتاده‌ها، خط انگلیسی)، **سررسیدها** (یادآورها، اشتراک‌های due/overdue، نگهداری تا ۷ روز مونده، تعمیر فوری)، **یادت باشه** (مورد «مادر» روزهای خودش، زنجیره، پشتیبان). هر ردیف با زدن می‌ره صفحهٔ خودش. دادهٔ تازه‌ای نداره (پشتیبان و MCP عوض نشدن). نقطهٔ «ندیده» روی منو تا وقتی امروز بازش نکردی (localStorage `medar-brief-seen`، فقط اگه چیزی غیر از زنجیره/پشتیبان باشه).
- send-push v25: صبح یه اعلان «مدار — بریف امروز» (`view: brief`) به‌جای خلاصهٔ چندخطی + اعلان جدای مادر + سه اعلان برای هر اشتراک + اعلان پشتیبان. خط اول فوری‌ترین ردیف (سررسید امروز/گذشته → تعمیر فوری → کارهای امروز → عقب‌افتاده → انگلیسی → سررسیدهای بعدی)، خط دوم «مادر — …» اگه امروز روزشه و کلیدش روشنه، خط سوم «و N مورد دیگه توی بریف». اشتراک فقط روز هشداری که کاربر گذاشته اعلان جدا داره. استریک فقط ساعت ۲۱ (۲۳ برداشته شد). انگلیسی، یادآوری تسک، تایمر و مرور هفته (پنهان) دست نخوردن.
- متن‌ها: تنظیمات اعلان، راهنمای ویرایشگر اشتراک («تا روز آخر توی بریف می‌مونه»)، کلید «اعلان صبحگاهی» مادر در دسکتاپ («یه خط توی اعلان ۸ صبح»)، راهنمای نگهداری («توی بریف میاد»). sw.js v107. tailwind.css عوض نشد (فقط کلاس‌های موجود).
- تست: harness با دادهٔ نمونه، گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰؛ زدن ردیف به صفحهٔ درست می‌ره؛ نقطهٔ ندیده روی «بخش‌ها» و خونهٔ بریف میاد و بعد از دیدن می‌ره؛ جای همهٔ عنصرها در سه پوسته یکیه؛ بدون خطای کنسول. منطق اعلان صبح با node روی دادهٔ ساختگی (۵ حالت) تست شد. سرور: بعد از deploy یه درخواست با action ناشناخته ۴۰۰ «unknown action» گرفت و cron هر دقیقه ۲۰۰؛ اعلان واقعی صبح هنوز فرستاده نشده (اولیش فردا ۸ صبح) و روی گوشی واقعی تست نشده.

## 2026-11-30 — بازبینی کامل برای باگ (Claude)
- روش: eslint (no-undef/no-redeclare/…) روی همهٔ اسکریپت‌ها پشت سر هم به ترتیب بارگذاری، بررسی شناسه‌های آزاد توی همهٔ `on*="…"`ها با acorn، کلیک خودکار همهٔ دکمه‌های همهٔ صفحه‌ها (و دکمه‌های پنجره‌ای که باز می‌شه) در harness روی گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰، لاگ‌ها و cronهای سرور، advisorها، کلید اصلی جدول‌ها در برابر handlerهای realtime.
- **«روز بد: نسخهٔ حداقل» کار نمی‌کرد** (از 854f976): onclick به متغیر محلی `minOpen` اشاره می‌کرد → ReferenceError. حالا مقدارش توی رشته نوشته می‌شه.
- **`copyText` دو بار تعریف شده بود** (ui-shell.js و index.html)؛ نسخهٔ index.html برنده بود و پارامتر toast رو نمی‌گرفت، پس «خلاصه کپی شد» (انگلیسی، هوشاور) هیچ‌وقت نمیومد. یکی شد در ui-shell.js: true/false برمی‌گردونه و خطاش رو خودش نشون می‌ده.
- **روز عوض نمی‌شد وقتی اپ باز می‌موند:** `state.today` فقط موقع باز شدن ست می‌شد؛ بعد از نیمه‌شب «امروز» روز قبل رو نشون می‌داد و تسک‌های تکراری روز تازه ساخته نمی‌شدن. `checkDayChange()` (هر دقیقه + برگشتن به اپ) روز رو جلو می‌بره و یه `loadAll()` می‌زنه.
- **حذف‌هایی که توی پنجرهٔ واگرد (۵ ثانیه) بودن گم می‌شدن** اگه اپ می‌رفت پس‌زمینه یا بسته می‌شد. همهٔ ۱۸ حذف از `deferDelete(timers, key, run)` رد می‌شن؛ با `visibilitychange: hidden` و `pagehide` همون لحظه فرستاده می‌شن (`flushDeferredDeletes`) و پیام واگرد بسته می‌شه. DELETEها با `keepalive`. reload بعد از نسخهٔ تازهٔ sw موقع رفتن به پس‌زمینه ۳ ثانیه صبر می‌کنه تا این درخواست‌ها قطع نشن. **حذف تازه = `deferDelete`، نه setTimeout.**
- **سقف ۱۰۰۰ ردیف:** tasks، english_sessions، english_chunks، english_practice با `selectAllRows()` صفحه‌به‌صفحه خونده می‌شن (وگرنه بعد از چند سال قدیمی‌ترها بی‌صدا از آرشیو و زنجیره می‌افتادن). mock.js `range()` گرفت.
- پوسته: زدن پوستهٔ دیگه وسط انیمیشن یه unhandled rejection می‌داد؛ گرفته شد.
- **سرور:** حدود ۲٪ تماس‌های cron با send-push بعد از ۵ ثانیه (پیش‌فرض pg_net) قطع می‌شدن — یعنی گاهی اعلان صبح یه روز گم می‌شد. هر سه cron (۳، ۶، ۷) با `cron.alter_job` گرفتن `timeout_milliseconds := 30000` (sql/push.sql). send-push v26: یه تسک سالانه یا الگوی تکراری خراب دیگه کل یادآورها و تایمر انگلیسی رو نمی‌خوابونه (هر کدوم جدا catch).
- دیده شد و دست نخورد: توابع deploy‌شدهٔ بی‌استفاده (`ai-shape-test`، `english-plan`، `daily-encouragement`، و یه تابع دیگه که مال این اپ نیست و verify_jwt خاموشه — اسمش در CLAUDE.local.md) — فقط از داشبورد پاک می‌شن. advisor: «Leaked password protection» خاموشه (تنظیم Auth در داشبورد)، `private.backup_tables` search_path نداره (خطر عملی نداره).
- تست: harness با دادهٔ نمونه، گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰: کلیک خودکار ۷۰۰ دکمه بدون هیچ خطا؛ «نسخهٔ حداقل» باز و بسته می‌شه؛ «خلاصه کپی شد» با کلیک واقعی میاد؛ حذف با pagehide فرستاده می‌شه، حذف واگردشده نه، و حذف عادی بعد از ۵ ثانیه یه بار؛ عوض شدن روز سرتیتر رو عوض می‌کنه و یه بار loadAll می‌زنه. سرور: cron تسک‌ها بعد از deploy و تغییر cron جواب ۲۰۰. روی گوشی واقعی و دیتابیس واقعی (جز cron) تست نشده؛ ظاهر عوض نشد پس پوسته‌ها مقایسه نشدن. sw.js v108.

## 2026-12-02 — اپ اندروید: پوسته و آپدیت خودکار (Claude)
- قدم ۱ از برنامهٔ اپ (بعدی‌ها: ویجت‌ها، بعد بلاکر/لاکر). `android/` تازه: TWA که سایت رو تمام‌صفحه در Chrome
  باز می‌کنه (Chrome رو به مرورگر پیش‌فرض ترجیح می‌ده، چون ورود و اشتراک push سایت اونجاست)، اعلان‌های سایت با
  DelegationService به اسم اپ، اجازهٔ اعلان بار اول، آیکون از icon-maskable، رنگ #131316.
- آپدیت: WorkManager (باز شدن اپ + هر ۱۲ ساعت) → GitHub `releases/latest` → اگه `android-v<code>` بالاتره، APK
  مستقیم توی PackageInstaller session (اندروید ۱۲+ با USER_ACTION_NOT_REQUIRED، وگرنه اعلان «بزن تا نصب بشه»).
  همون نسخه تا ۶ ساعت دوباره دانلود نمی‌شه. بعد از نصب یه اعلان بی‌صدا «مدار به‌روز شد». Auto Blocker سامسونگ
  (STATUS_FAILURE_BLOCKED) پیام جدا داره.
- مخزن تازهٔ `mohammad100afghahi-ctrl.github.io` فقط برای assetlinks.json. package `app.madar`، minSdk 26،
  target 36، AGP 9.0.1. اولین release: versionCode 2 (۱ برای ساخت تستی شبیه‌ساز مصرف شد).
- چیزی توی سایت عوض نشد (sw.js دست نخورد).
- رفتار: اگه کار اپ توی «اخیر» هنوز زنده باشه، زدن آیکون همون صفحهٔ Chrome رو جلو میاره و LauncherActivity ساخته
  نمی‌شه، پس چک آپدیت فقط موقع باز شدن «سرد» و چک ۱۲ ساعته‌ست.
- تست: شبیه‌ساز اندروید ۱۶ (`medium_phone`، Chrome 133) با release واقعی android-v2: سایت تمام‌صفحه و بدون نوار
  آدرس (assetlinks تأیید شد)؛ اجازهٔ اعلان بار اول روی پس‌زمینهٔ تیره؛ آپدیت v1→v2: بدون اجازهٔ «نصب برنامه‌های
  ناشناس» اعلان «بزن تا نصب بشه» → صفحهٔ اجازه؛ با اجازه **بی‌صدا و بدون تپ** نصب شد، حتی وقتی اپ باز بود — صفحه
  بسته نشد و متن نیمه‌تایپ‌شده موند؛ اعلان بی‌صدای «مدار به‌روز شد». لغو نصب = اعلان پاک و ۶ ساعت بعد دوباره.
  روی گوشی واقعی (سامسونگ، Auto Blocker، ورود و push سایت داخل اپ) تست نشده.

## 2026-12-02 — اپ اندروید 1.1: اندازهٔ آیکون، خروج به اسم مدار (Claude)
- **آیکون:** icon-maskable کل لایهٔ ۱۰۸dp رو پر می‌کرد و مدار ~۲۵٪ بزرگ‌تر از آیکون نسخهٔ وب (WebAPK) دیده می‌شد.
  حالا `ic_launcher_foreground.xml` = همون PNG با `inset` ۱۲.۵٪ (۷۵٪ اندازه، مثل WebAPK؛ از اسکرین‌شات گوشی اندازه
  گرفته شد). پس‌زمینهٔ PNG همون `@color/icon_background`ئه، پس لبه‌ای دیده نمی‌شه. آیکون تک‌رنگ (themed) هم با
  inset ۲۲٪ هم‌اندازه شد.
- **خروج شبیه Chrome بود:** کتابخونه (android-browser-helper) LauncherActivity رو بلافاصله بعد از باز کردن صفحه
  `finish()` می‌کنه، پس کار اپ فقط صفحهٔ Chrome رو داره و launcher موقع رفتن به خانه/برگشت پنجره رو به آیکون **Chrome**
  می‌برد. حالا LauncherActivity نامرئی زیر صفحه به‌عنوان ریشهٔ کار می‌مونه (`finish()` بعد از `onPrepareIntent`
  نادیده، `onStop` محتوا رو خالی می‌کنه، و وقتی صفحه بسته شد کتابخونه توی `onRestart` می‌بندتش). انیمیشن خروج
  سفارشی (EXTRA_EXIT_ANIMATION_BUNDLE) امتحان شد و لازم نبود، چون کل کار یه‌جا بسته می‌شه و انیمیشن launcher رو می‌گیره.
- نکته: اگه آپدیت وقتی اپ بازه نصب بشه، اندروید LauncherActivity رو برمی‌داره (صفحه باز می‌مونه) و تا بسته شدن
  کامل اپ خروج دوباره به آیکون Chrome می‌ره؛ باز کردن بعدی درستش می‌کنه.
- تست: شبیه‌ساز اندروید ۱۶ (Pixel launcher) با ضبط ویدیو: قبل از تغییر خانه = پرواز به آیکون Chrome؛ بعد، خانه و
  برگشت هر دو = پرواز به آیکون مدار. زدن آیکون بعد از خانه همون صفحه رو جلو میاره؛ بعد از برگشت کار کامل بسته
  می‌شه و باز کردن تازه درسته؛ اجازهٔ اعلان بار اول درسته. آیکون روی شبیه‌ساز (ماسک دایره) لوگو ≈۶۰٪ قطر. روی
  گوشی سامسونگ کاربر تست نشده (launcher سامسونگ ممکنه کمی فرق کنه).

## 2026-12-02 — اپ اندروید 1.2: «نه» گفتن به آپدیت ۶ ساعت قفلش نمی‌کنه (Claude)
- کاربر روی گوشی دکمهٔ اشتباه رو زد و آپدیت تا ۶ ساعت دیگه پیشنهاد نمی‌شد (محدودیت «همون نسخه رو هر بار دانلود
  نکن»). حالا Updater شناسهٔ session منتظر رو نگه می‌داره (`pending_session`)؛ اگه کاربر لغو کنه (Cancel، یا
  «Don't install app» در Play Protect — هر دو STATUS_FAILURE_ABORTED) یا اعلان «بزن تا نصب بشه» رو کنار بزنه
  (deleteIntent → `InstallResultReceiver.ACTION_DISMISSED`)، فراموش می‌شه و **باز کردن بعدی اپ** (سرد) دوباره
  پیشنهاد می‌ده. abort یه session قدیمی‌تر که خود Updater ول کرده نادیده گرفته می‌شه (وگرنه اعلان تازه رو پاک می‌کرد).
  شکست‌های دیگه (Auto Blocker و …) همون ۶ ساعت.
- تست: شبیه‌ساز اندروید ۱۶، ساخت تستی versionCode 2 با این کد و release واقعی android-v3: لغو در پنجرهٔ «نصب از این
  منبع» → اعلان رفت → بستن کامل و باز کردن → دوباره اعلان؛ کنار زدن اعلان → باز کردن → دوباره اعلان؛ «Don't install
  app» در Play Protect → abort؛ با اجازهٔ نصب → v3 بی‌صدا نصب شد (installer = app.madar). روی گوشی واقعی تست نشده.

## 2026-12-02 — اعلان: اشتراک خودترمیم + اپ اندروید 1.3 (Claude)
- **نشونه:** کاربر به اپ اجازهٔ اعلان داده بود ولی اعلانی نمی‌اومد. `push_subscriptions` خالی بود: آدرس گوشی تا ۱۱:۰۰ UTC
  زنده بود؛ ۱۸:۲۸ با اعلان آزمایشی گوگل ۴۰۴/۴۱۰ داد و send-push ردیف رو پاک کرد. علت مردن با لاگ ثابت نشد؛ محتمل‌ترین:
  برداشتن آیکون قدیمی نسخهٔ وب (روی شبیه‌ساز حذف برنامهٔ وصل به سایت همون لحظه آدرس رو ۴۱۰ می‌کنه).
- **سایت** (index.html، sw v109): قبلاً هر boot همون آدرس رو دوباره ذخیره می‌کرد، پس آدرس مرده «روشن» می‌موند و هیچ‌وقت
  زنگ نمی‌زد. حالا: ردیف نباشه = آدرس مرده → `subscribePush(true)` آدرس تازه می‌گیره. اجازه هست ولی اشتراک نیست و
  `pushWanted()` → خودش ثبت می‌کنه (انتخاب این دستگاه در localStorage `medar-push` = on/off؛ اندروید نصب‌شده بدون انتخاب =
  on؛ دسکتاپ بدون انتخاب ثبت نمی‌شه). چک موقع boot و برگشتن به اپ (حداکثر دقیقه‌ای یه بار). «اعلان آزمایشی» آدرس
  مرده رو عوض می‌کنه و دوباره می‌فرسته؛ اگه اجازه نباشه همون رو می‌گه.
- **Chrome اجازه رو گیر می‌اندازه:** فهرست اپ‌های وصل به سایت توی حافظهٔ Chromeه. اگه مدار حذف و دوباره نصب بشه و Chrome
  زنده بمونه، سایت توی اپ `Notification.permission = default` می‌بینه، حتی بعد از بستن و باز کردن اپ؛ با راه‌اندازی دوبارهٔ
  Chrome (یا ریستارت گوشی) `granted` می‌شه. از کد ما درست‌شدنی نیست.
- **اپ 1.3 (versionCode 5):** باگ 1.1: چون LauncherActivity زیر صفحه می‌مونه، بعد از آپدیت یا kill شدن Chrome اولین ضربه روی
  آیکون اپ رو باز نمی‌کرد (کتابخونه توی onRestart می‌بستش). حالا `launchMode=singleTop`: ضربهٔ آیکون onNewIntent میاره → شروع
  از نو (VIEW + CLEAR_TASK)؛ بدون intent تازه (یعنی «برگشت» از صفحه) در onResume بسته می‌شه. محدودیت: اگه Chrome مرده باشه و از
  «برنامه‌های اخیر» باز بشه (نه آیکون) هنوز بسته می‌شه.
- **تست:** شبیه‌ساز اندروید ۱۶، Chrome 133، با push واقعی گوگل (کلید VAPID تستی، جواب دیتابیس شبیه‌سازی‌شده چون ورود نداشت):
  ثبت خودکار، آدرس مرده → تازه (قدیمی ۴۱۰، تازه ۲۰۱)، سالم = بدون کار، خاموش می‌مونه خاموش، اعلان آزمایشی؛ اعلان با اپ
  باز/پس‌زمینه/بسته به اسم مدار؛ زدن اعلان مدار رو باز می‌کنه. اپ: خانه و آیکون، برگشت، kill شدن Chrome، مردن process اپ،
  هر دو با هم. harness: تنظیمات ۳۷۵×۸۱۲ و ۱۲۸۰×۸۰۰ بدون خطا (ظاهر عوض نشد، پوسته‌ها مقایسه نشدن). روی گوشی واقعی و با
  حساب و دیتابیس واقعی تست نشده. نکتهٔ شبیه‌ساز: بعد از resume از snapshot اتصال GCM مرده‌ست؛ یه بار airplane mode.

## 2026-12-02 — «قفل»: بستن اپ‌ها و سایت‌ها، اپ اندروید 1.4 (Claude)
- صفحهٔ «قفل»: افزودن اپ (از فهرست گوشی، با جستجو) و سایت (آدرس)؛ هر کدوم «همیشه بسته»، «سقف روزانه» یا «ساعت‌های بسته».
  بستن اپی که سایت شناخته‌شده داره سایتش رو هم به‌صورت ردیف جدا اضافه می‌کنه. «قفل کل گوشی» برای چند دقیقه (تماس، پیامک،
  مخاطبین، ساعت، نقشه، مدار و انتخاب‌های کاربر باز). رمز دست یه نفر دیگه: باز کردن موقت، شل کردن، خاموش کردن؛ رمز گم‌شده بعد
  از ۷ روز (با ساعت شبکه) برداشته می‌شه؛ بعد از ۴ رمز اشتباه انتظار بیشتر و بیشتر.
- بستن: تمام‌صفحه و دو‌صفحه‌ای → خانه + پیام؛ پنجره‌ای که با خانه نره → فقط همون پنجره سیاه (لبهٔ بالا باز)؛ PiP → dismiss؛
  سایت → back، وگرنه google.com توی همون مرورگر (تب روی سایت بسته نمونه). مرورگری که آدرسش خونده نمی‌شه وقتی سایتی بسته‌ست
  خودش بسته می‌شه. صفحهٔ بی‌نوار آدرس (وب‌اپ، مرورگر داخل اپ‌ها) از عنوانش شناخته می‌شه. پیام با زنگ خوردن تلفن فوری کنار می‌ره.
- محافظت (فقط با رمز فعال): Device Admin بدون هیچ policy (دکمه‌های حذف و توقف اجباری خاموش) + بستن صفحه‌های خاموش کردن سرویس،
  اطلاعات اپ مدار، حذف و مدیر دستگاه. `LockWatch` هر ۱۵ دقیقه اگه سرویس خاموش باشه اعلان می‌ده.
- **تست:** ۶ تست واحد. شبیه‌ساز اندروید ۱۶ (Pixel launcher، Chrome 133، یوتیوب واقعی): تمام‌صفحه، دو‌صفحه‌ای (و برگشتن از «اخیر»)،
  پنجرهٔ شناور، پنجره‌ای که بسته نمی‌شه (با ساخت موقتی که خانه رو نمی‌زد)، تب Chrome، لینک داخل صفحه، custom tab، Chrome توی نصف
  صفحه، جستجوی «youtube.com» بسته نمی‌شه، سقف ۱ دقیقه، جلو کشیدن تاریخ، قفل کل گوشی، زنگ تلفن، رمز اشتباه و درست، باز کردن موقت،
  شمارش رمز گم‌شده، خاموش کردن، ریستارت گوشی، لینک از داخل سایت. harness: تنظیمات ۳۷۵×۸۱۲ و ۱۲۸۰×۸۰۰ (پوستهٔ کلاسیک).
- **تست نشده:** گوشی سامسونگ (دو‌صفحه‌ای و Pop-up سامسونگ، متن‌های تنظیمات One UI، مرورگر سامسونگ، Secure Folder، Dual Messenger،
  DeX)، اینستاگرام واقعی، Firefox و بقیهٔ مرورگرها، PiP، حالت «ساعت‌های بسته» روی دستگاه، پوسته‌های شیشه‌ای و برجسته.
- **محدودیت‌ها:** Safe mode، ریست گوشی، دستگاه دیگه، ADB. پنجرهٔ اجازهٔ سیستم روی اپ بسته تا باز باشه جلوی دیدن اپ زیرش رو می‌گیره
  (خود اپ زیرش قابل استفاده نیست).
- بعد از انتشار تست شد: ساخت تستی versionCode 5 با قفل روشن و رمز، خودش android-v6 رو از GitHub گرفت؛ محافظت جلوی پنجره‌های
  نصب و Play Protect رو نگرفت، آپدیت بی‌صدا نصب شد و سرویس، Device Admin و رمز موندن.

## 2026-12-02 — «قفل» از تنظیمات رفت توی «بخش‌ها» (Claude)
- کاربر خواست «قفل» توی تنظیمات نباشه و توی «بخش‌ها» باشه. حالا یه بخش در `NAV_GROUPS` (گروه «شخصی»، بعد از هوشاور) ـه: کاشی
  توی برگهٔ «بخش‌ها»ی گوشی و ردیف توی فهرست کناری دسکتاپ؛ با «ویرایش» می‌شه بردش روی نوار پایین. فقط توی اپ اندروید
  (`LOCK_URL` خالی نباشه)؛ زدنش برگه رو می‌بنده و صفحهٔ بومی قفل رو باز می‌کنه. هر دو ردیف تنظیمات (گوشی و دسکتاپ) و `lockHref` حذف شدن.
- harness: گزینهٔ `&app=android` (UA اندروید + display-mode standalone) تا بخش‌های مخصوص اپ دیده بشن.
- **تست:** harness، پوستهٔ کلاسیک (برگهٔ بخش‌ها توی شیشه‌ای هم دیده شد): گوشی ۳۷۵×۸۱۲ — کاشی «قفل» توی «بخش‌ها»، زدنش برگه رو
  می‌بنده و view عوض نمی‌شه، جابه‌جا کردنش روی نوار پایین، بدون `app=android` کاشی نیست؛ دسکتاپ ۱۲۸۰×۸۰۰ — ردیف توی فهرست
  کناری؛ تنظیمات هر دو اندازه بدون بخش قفل. خطای کنسول نبود. شبیه‌ساز (اپ 1.4، سایت منتشرشده): توی اپ `LOCK_URL` پره، یه
  ضربهٔ واقعی روی دکمه‌ای که `navigateTo('lock')` رو صدا می‌زنه صفحهٔ بومی قفل رو باز کرد و «برگشت» به مدار برگشت. خود برگهٔ
  «بخش‌ها» روی شبیه‌ساز دیده نشد (نیاز به ورود داره). روی گوشی سامسونگ کاربر تست نشده.

## 2026-12-02 — «قفل» شد یه بخش خود سایت؛ اپ اندروید 1.5 (Claude)
- کاربر پرسید چرا زدن «قفل» یه صفحهٔ دیگه باز می‌کنه، دو تا مدار توی «اخیر» هست و ظاهرش مثل بقیه نیست. علت: صفحه‌ش یه Activity
  بومی بود با `taskAffinity` جدا (task دوم) و ظاهر ساختهٔ Kotlin.
- حالا: `ui-lock.js` (view `lock`، گوشی و دسکتاپ، کلاس‌ها و دیالوگ‌های خود سایت، توی هر سه پوسته) + کانال postMessage مخصوص TWA
  (`LockBridge`، `LockOps`) + `LockLinkActivity` برای رمز (برگهٔ پایین مثل دیالوگ سایت) و صفحه‌های تنظیمات. `LockActivity` حذف شد.
  assetlinks: رابطهٔ `use_as_origin` اضافه شد (مخزن `….github.io` و `android/assetlinks.json`). هر حذف (قانون، اپ همیشه‌باز)
  واگرد داره. قانون ویرایش‌شده دیگه ته فهرست نمی‌ره (`LockStore.put`).
- **تست:** harness (`&app=android`، گوشی ساختگی): گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰، پوسته‌های کلاسیک/شیشه‌ای/برجسته؛ افزودن اپ با
  جستجو، سایت (آدرس اشتباه و درست)، سه حالت قانون، شل کردن با رمز، حذف + واگرد، قفل کل گوشی، حالت «وصل نشد». شبیه‌ساز (اپ 1.5،
  Chrome 133، سایت منتشرشدهٔ قبلی + اسکریپت تزریقی چون ورود نداریم): کانال باز شد، دستورهای state/apps/site/rule.put، برگهٔ رمز تازه،
  رمز اشتباه («اشتباهه») و درست، اجرای کار منتظر و رسیدن وضعیت با done، یه task مدار توی «اخیر»، reload پشت هم، reload بعد از
  `madar://lock` و بعد از باز کردن لینک سایت، میان‌بر با CLEAR_TASK. چون Google تا یه ساعت assetlinks قدیمی رو نگه می‌داشت، روی
  شبیه‌ساز با فلگ `--disable-digital-asset-link-verification-for-url` تست شد (روش در tests/android/README.md).
- **بعد از انتشار (شبیه‌ساز، بدون فلگ، با کش تازهٔ Google):** 1.4 نصب شد و خودش android-v7 رو گرفت (روی شبیه‌ساز چون با adb نصب شده بود
  اعلان «بزن تا نصب بشه» + Play Protect «Scan app» → «looks safe» لازم شد). روی 1.5 و سایت منتشرشده: کانال وصل، «قفل» توی «بخش‌ها»؛
  صفحه با دادهٔ خالی (بدون ورود) باز شد و با ضربهٔ واقعی: فهرست واقعی اپ‌ها با آیکون، جستجو، بستن YouTube (سایت‌هاش خودشون اضافه
  شدن)، «روشن کن» ← تنظیمات دسترسی‌پذیری توی همون task و «برگشت» به صفحه با کانال سالم؛ یه مدار توی «اخیر».
- **تست نشده:** صفحهٔ «قفل» با حساب واقعی و هر چیزی روی گوشی سامسونگ کاربر.

## 2026-12-02 — بازبینی امنیتی «قفل» بعد از بخش شدنش توی سایت؛ اپ اندروید 1.6 (Claude)
- کاربر پرسید این تغییر امنیتش رو ضعیف نمی‌کنه. دو تهدید بررسی شد: خود کاربر توی لحظهٔ ضعف، و کد بیرونی (هر اسکریپتی که توی صفحه
  اجرا بشه، اپ‌های دیگه، سایت‌های دیگه).
- **سالم بود:** اجرای قفل (`LockService`) دست نخورده؛ رمز هیچ‌وقت به سایت نمی‌رسه و فقط روی گوشی با انتظار بعد از اشتباه چک می‌شه؛
  کانال فقط به صفحه‌های همین دامنه توی اپ مدار می‌رسه (Chrome با assetlinks چک می‌کنه)؛ اپ‌ها و سایت‌های دیگه فقط می‌تونن
  `madar://lock/…` رو باز کنن که یا صفحهٔ تنظیماته یا برگه‌ای که ضربه یا رمز آدم می‌خواد؛ `PostMessageService` پیام رو فقط به
  callbackی می‌ده که خود صدازننده فرستاده؛ دادهٔ قفل جایی ذخیره نمی‌شه (نه snapshot، نه Supabase، نه پشتیبان، نه MCP)؛ تنها اسکریپت
  بیرونی صفحه supabase-js با SRI ـه؛ عنوان صفحه ثابت «مدار» ـه پس صفحهٔ قفل موقع «قفل کل گوشی» در دسترس می‌مونه.
- **درست شد:** (۱) جلسهٔ ۱۰ دقیقه‌ای بعد از رمز — از قبل بود ولی حالا هر کد صفحه هم توش آزاد بود؛ با رمزِ یه تغییر کوچیک می‌شد سرویس
  رو هم خاموش کرد. (۲) برگهٔ رمز نمی‌گفت چی رو تأیید می‌کنی. (۳) اسم اپ قانون از صفحه میومد و عوضش بی‌رمز آزاد بود. (۴) «رمز گم شده»
  از صفحه بی‌صدا شروع می‌شد. (۵) پاک شدن درخواست منتظر با شروع ناوبری، که با باز شدن `madar://lock/password` مسابقه داشت.
  جزئیات در «راهنمای کار» ← «قفل».
- **باقی‌مونده (عمداً):** اگه روزی توی سایت باگ XSS باشه، اسکریپتش می‌تونه فهرست اپ‌ها و قانون‌ها رو بخونه و چیزی رو **سخت‌تر** کنه
  (قانون تازه، قفل کل گوشی تا ۲۴ ساعت) که برگردوندنش رمز می‌خواد؛ شل کردن نه. سایت‌های دیگهٔ همین دامنهٔ github.io هم‌مبدأن.
- **تست:** شبیه‌ساز با 1.6: برگهٔ رمز متن تغییر رو نشون داد؛ بعد از رمز درست، دو شل کردن بعدی دوباره رمز خواستن؛ اسم «Phone» از صفحه
  نادیده گرفته شد؛ `reset.start` از کانال رد شد؛ با سرویس روشن، بلافاصله بعد از رمز درست (و وسط «۱۵ دقیقه باز») صفحهٔ سرویس توی
  تنظیمات دسترسی‌پذیری و صفحهٔ غیرفعال کردن مدیر دستگاه بسته شدن؛ فعال کردن مدیر دستگاه بعد از گذاشتن رمز کار کرد. harness: «رمز گم
  شده» از برگهٔ گوشی، دو شل کردن پشت هم هر کدوم جدا رمز خواستن، واگرد. روی گوشی سامسونگ تست نشده.

## 2026-12-03 — «قفل»: «به گوشی وصل نشد» روی گوشی کاربر؛ اپ اندروید 1.7 تا 1.9 (Claude)
- **علت:** گوشی کاربر هنوز اپ 1.4 داشت؛ «دوباره وصل شو» صفحهٔ بومی قدیمی 1.4 رو باز کرد. سایت از 1.5 به کانال postMessage تکیه
  داره و 1.4 کانال نداره. آپدیت نرسیده بود چون چک آپدیت فقط موقع باز شدن «سرد» اپ (ساخته شدن LauncherActivity) و هر ۱۲ ساعت
  بود؛ اپی که توی «اخیر» زنده‌ست با ضربهٔ آیکون LauncherActivity تازه نمی‌سازه.
- **اپ 1.7:** `UpdateWorker.checkSoon` روی هر لود صفحه (NAVIGATION_FINISHED) و هر برگشتن به اپ (TAB_SHOWN، که Chrome برای TWA
  می‌فرسته)، حداکثر ساعتی یه بار (prefs `update-checks`؛ `checkNow` هم زمان رو ثبت می‌کنه). Updater همون نسخه رو ۶ ساعت دوباره
  دانلود نمی‌کنه، پس نصب منتظر تکرار نمی‌شه.
- **سایت (sw v114):** `hello` کانال نسخهٔ اپ رو توی localStorage `medar-lock-app` نگه می‌داره. کارت «به گوشی وصل نشد»: اگه روی
  این دستگاه هیچ‌وقت hello نیومده (اپ ≤ 1.4) می‌گه اپ قدیمیه، با «نصب نسخهٔ تازه» (لینک مستقیم APK آخرین release؛ توی اپ،
  Chrome دانلودش می‌کنه و «Open» می‌ده) و «دوباره وصل شو»؛ وگرنه همون «دوباره وصل شو». متن راهنمای مرحلهٔ ۱ حالا همون پیام
  اندروید ۱۵+ رو می‌گه («App was denied access» → اطلاعات اپ ← ⋮ ← Allow restricted settings)، با `<bdi>` برای عبارت‌های انگلیسی.
- **تست:** harness (`&app=android`): گوشی ۳۷۵×۸۱۲ پوستهٔ کلاسیک و شیشه‌ای، دسکتاپ ۱۲۸۰×۸۰۰ پوستهٔ برجسته؛ کارت «اپ قدیمیه» با
  `phone=0` و localStorage خالی، کارت «دوباره وصل شو» با `medar-lock-app` ثبت‌شده، ثبت نسخه با hello گوشی ساختگی، متن راهنما با
  سرویس خاموش؛ بدون خطای کنسول. شبیه‌ساز (اندروید ۱۶، Chrome 133، ساخت 1.7 با adb): TAB_SHOWN (۵) و NAVIGATION_FINISHED (۲) میان؛
  باز شدن سرد یه چک، برگشتن توی همون ساعت بدون چک، برگشتن با ساعت دو ساعت جلو = چک؛ کانال قفل سالم؛ رفتن به آدرس APK از داخل
  صفحهٔ اپ دانلود کرد و صفحه سر جاش موند.
- **بعد از انتشار 1.7، روی شبیه‌ساز مسیر خود کاربر:** 1.4 از Chrome دانلود و از فایل نصب شد (packageSource 4، تنظیمات محدودشده
  deny). باز کردن سرد → v9 رو گرفت → اعلان «نسخهٔ تازهٔ مدار آماده‌ست» → «Install unknown apps» برای مدار → Play Protect «App scan
  recommended» → «Scan app» → «looks safe» → Install → 1.7 (installer حالا app.madar). لغو وسط کار: باز کردن سرد بعدی دوباره پرسید.
  هشدار «App was denied access» (`EnhancedConfirmationDialogActivity`) دقیقاً اومد؛ اطلاعات اپ ← ⋮ ← Allow restricted settings →
  appops `allow` → سرویس روشن شد (پنجرهٔ «full control» ← Allow). روی شبیه‌ساز قفل صفحه نیست پس رمز/اثر انگشت نخواست.
- **باگی که همین تست پیدا کرد (اپ 1.8 + sw v115):** بعد از آپدیت با صفحهٔ باز، «دوباره وصل شو» کانال می‌داد ولی صفحه جواب نمی‌گرفت
  (توضیح در «راهنمای کار» ← «تلهٔ session»). تست: نصب 1.8 روی 1.7 با صفحهٔ باز → `madar://lock` → `channel ready`، `state` جواب داد،
  `medar-lock-app` = 10. نصب دوباره و زدن آیکون → صفحهٔ قدیمی با کانال مرده (اپ از این راه خبردار نمی‌شه) → harness: درخواست بی‌جواب
  بعد از ~۸ ثانیه کارت «دوباره وصل شو» رو آورد.
- **دور دوم، همون روز (اپ 1.9 = android-v11، sw v116):** کاربر 1.8 رو گرفت ولی باز «وصل نشد» و «دوباره وصل شو» کمک نکرد. علت روی
  گوشی خودش معلوم نشد (دسترسی مستقیم نیست). دو ایراد پیدا شد که هر کدوم می‌تونست همین رو بسازه: (۱) شمارندهٔ 1.8 از ۱ شروع می‌شد،
  همون idهایی که 1.7 توی حافظه شمرده بود و Chrome هنوز callback مرده‌شون رو داشت؛ (۲) «دوباره وصل شو» اول `LockBridge.show` رو
  امتحان می‌کرد و session مرده هم ۰ برمی‌گردوند، پس اپ فکر می‌کرد صفحه وصله و هیچ‌وقت از نو باز نمی‌کرد — زدن‌های بعدی هم همین.
  اصلاح: id تصادفی دور از عددهای کوچیک، `show` فقط با کانال همین process، و مسیر `madar://lock/reconnect` که همیشه از نو باز
  می‌کنه. سایت: listener پیام‌ها رو می‌شمره و origin ردشده رو نگه می‌داره؛ کارت «وصل نشد» خط تشخیص `lockDiag` رو نشون می‌ده (موقت).
- **تست 1.9:** شبیه‌ساز (اندروید ۱۶، Chrome 133): نصب 1.9 زیر صفحهٔ باز → زدن آیکون → صفحهٔ کهنه بی‌جواب → `madar://lock/reconnect`
  → `channel ready`، `state` جواب داد، `medar-lock-app` = 11؛ دو بار دیگه «دوباره وصل شو» هر بار `channel ready` و جواب؛ توی «اخیر»
  فقط یه مدار. harness: کارت «وصل نشد» با خط تشخیص روی گوشی ۳۷۵×۸۱۲ (شیشه‌ای) و دسکتاپ ۱۲۸۰×۸۰۰ (برجسته)، بدون خطای کنسول.
  روی گوشی سامسونگ تست نشده.
- **علت واقعی (دور سوم، sw v117، بدون اپ تازه):** خط تشخیص روی گوشی کاربر: `Chrome 158 · app · ports 1 · origin
  android-app://<host سایت> · v -`. یعنی صفحه توی اپ بود و Chrome پورت رو داد، ولی origin پیام دیگه `android-app://app.madar`
  نبود (که Chrome 133 شبیه‌ساز می‌ده) و صفحه ردش می‌کرد؛ از 1.5 روی گوشی کاربر هیچ‌وقت کانال برقرار نشده بود. Chrome جدید
  `android-app://` + host همون originی رو می‌ده که اپ با `requestPostMessageChannel` خواسته (سایت؛ Digital Asset Links اون رو فقط به
  app.madar با امضای خودش می‌ده). هیچ صفحهٔ وبی نمی‌تونه پیامی با origin `android-app://` بفرسته. اصلاح: `LOCK_ORIGIN` هر دو شکل رو
  قبول می‌کنه، بقیه رد. درس: شبیه‌ساز Chrome 133 داره؛ رفتار Chrome تازه رو روی شبیه‌ساز نمی‌بینی.
- **تست v117:** harness: پیام ساختگی با origin `android-app://evil.example` رد شد (`origin` توی خط تشخیص)، با `android-app://` + host
  پذیرفته شد، hello نسخه رو ثبت کرد و درخواست جواب گرفت؛ گوشی ساختگی معمولی هم وصل شد، بدون خطای کنسول. روی گوشی کاربر هنوز دیده نشده.
- **«افزودن اپ» خطا می‌داد (اپ 1.10 = android-v12، sw v118):** روی گوشی کاربر (وصل‌شده) «در حال گرفتن فهرست اپ‌ها» چند ثانیه می‌موند،
  بعد خطا و قطع شدن. علت: جواب `apps` همهٔ اپ‌ها با آیکون PNG توی یه پیام بود (شبیه‌ساز: ۲۱ اپ = ۱۴۵ هزار حرف؛ گوشی با چند صد اپ
  = چند میلیون) و از سقف Binder رد نمی‌شد: `FAILED BINDER TRANSACTION`، `postMessage result -2`، صفحه ۳۰ ثانیه منتظر می‌موند و بعد
  `lockLost`. روی شبیه‌ساز با فهرست ۱۲ برابر (ساخت موقت) دقیقاً همین دیده شد (parcel 3.5 MB). اصلاح: تکه‌تکه کردن پیام‌های بلند
  (`LockBridge.send`)، سرهم کردن در صفحه (`lockOnMessage`)، آیکون WebP به‌جای PNG (نصف)، و جواب خطا اگه چیزی نرسید.
- **تست:** شبیه‌ساز با ساخت موقت ۱۲ برابر: ۲۵۲ اپ (۷۹۵ هزار حرف) تکه‌تکه رسید و سرهم شد، بدون خطای Binder؛ `state` بعدش سالم؛
  آیکون WebP توی Chrome باز شد (۹۶px). harness: فهرست اپ‌ها و وضعیت تکه‌تکه و برعکس رسیدن و درست سرهم شدن، گوشی ۳۷۵×۸۱۲ و دسکتاپ
  ۱۲۸۰×۸۰۰ (شیشه‌ای). روی گوشی کاربر هنوز دیده نشده.
- **اصلاح origin (sw v119):** موقع تست v118 روی شبیه‌ساز معلوم شد Chrome 133 origin رو `android-app://<host سایت>/app.madar` می‌ده،
  نه `android-app://app.madar` (یادداشت بالا که اینو گفته بود اشتباه بود). الگوی قدیمی (`.*app\.madar$`) این رو قبول می‌کرد، ولی
  الگوی سخت‌گیر v116 ردش می‌کرد؛ تست‌های 1.9 روی شبیه‌ساز هنوز با سایت قدیمی بودن و این رو نشون ندادن. حالا `LOCK_ORIGIN` این سه رو
  قبول می‌کنه: `android-app://app.madar`، `android-app://<host>`، `android-app://<host>/app.madar` (با یا بدون `/` آخر)؛ بقیه رد.
  درس: هر تغییر در ui-lock.js رو بعد از انتشار، روی صفحهٔ زندهٔ داخل اپ شبیه‌ساز (`cdp.mjs`) هم تست کن.

## 2026-12-03 — «قفل»: صفحهٔ بستن بازطراحی شد؛ اپ اندروید 1.11 (Claude)
- **خواستهٔ کاربر:** صفحه‌ای که موقع بستن یه اپ میاد «خیلی حرفه‌ای» باشه و اقتدار مدار رو نشون بده (عکس از ChatGPT اختیاری بود؛
  لازم نشد: همه‌چیز با Canvas کشیده می‌شه، تیز در هر اندازه و تقریباً بی‌حجم).
- **طراحی:** پس‌زمینهٔ سیاه مدار که پایینش یه درجه تیره‌تره؛ بالا نشان کوچیک مدار + «مَدار»؛ وسط `BlockArt`: همون مدار کج لوگو (۲۸°)
  به رنگ زرشکی دور آیکون خاکستری اپ (یا آیکون سایت/گوشی/سپر)، سیاره پشت پلاک می‌ره و از جلو برمی‌گرده (نیمهٔ پشتی مدار قبل از پلاک،
  نیمهٔ جلویی بعدش کشیده می‌شه)، یه مدار دوم کم‌رنگ برای عمق، درخشش زرشکی که آروم نفس می‌کشه، نشان قفل زرشکی گوشهٔ پلاک. زیرش عنوان
  درشت Vazirmatn 900، کپسول دلیل («همیشه بسته» تازه‌ست؛ قبلاً برای «همیشه» متنی نبود)، «برو به مدار» و «باشه»، خط شمارش معکوس تا
  بسته شدن خودکار. ورود: محو به پیدا، نشان با کمی overshoot، متن‌ها پشت سر هم بالا میان، یه تیک لرزش (REJECT).
- **فونت:** Vazirmatn متغیر (v33.0.3، OFL، از یه پروژهٔ محلی دیگهٔ کاربر کپی شد؛ مجوزش کنارشه) برای همهٔ متن‌های بومی؛ +۲۴۰KB.
- **تست (شبیه‌ساز اندروید ۱۶، ۱۰۸۰×۲۴۰۰):** YouTube «همیشه بسته»، YouTube Music «تا ساعت»، youtube.com توی Chrome (آیکون سایت)، قفل
  کل گوشی (آیکون گوشی)، صفحهٔ کوتاه و پهن (`wm size 2000x1080`، دکمه‌ها کنار هم)، برگهٔ رمز با فونت تازه. تست نشده: صفحهٔ «این صفحه
  بسته‌ست» (دستکاری؛ رمز لازمه)، مرورگری که آدرسش خونده نمی‌شه، و خود گوشی سامسونگ کاربر.
- **تلهٔ شبیه‌ساز:** بعد از Quick Boot، `LockClock` یه بار حدود ۳ ساعت عقب بود («تا ساعت …» عجیب دیده می‌شد). حدس (ثابت نشده):
  snapshot `elapsedRealtime` رو عقب می‌بره و هر دو راه `LockClock.now` روی همون حساب می‌کنن. بعد از cold boot (`-no-snapshot`)
  اختلافش با ساعت واقعی زیر ۱ ثانیه بود. روی گوشی واقعی اندازه گرفته نشده؛ اگه کاربر ساعت عجیب دید، از همین‌جا شروع کن.
- **اپ 1.12 (android-v14)، از بازبینی امنیتی خودکار:** آیکون اپ دیگه یه بار توی یه bitmap ۱۹۲px خود مدار کشیده می‌شه (`BlockArt.bounded`،
  داخل runCatching)؛ آیکون خراب یا خیلی بزرگ به‌جای از کار انداختن سرویس قفل، جاش رو به نشانهٔ پیش‌فرض می‌ده. اسم اپ قبل از نشستن روی
  صفحهٔ مدار تمیز می‌شه (`LockService.plain`: بدون خط تازه و نشانه‌های جهت متن، حداکثر ۴۰ حرف؛ نیم‌فاصله می‌مونه) تا هیچ اپی نتونه با
  اسمش پیامی به شکل پیام مدار بسازه. تست: شبیه‌ساز، YouTube بسته شد و آیکونش مثل قبل دیده شد.
- **اپ 1.13 (android-v15)، دور بعدی همون بازبینی:** تمیز کردن اسم ناقص بود (U+2028/2029 و بقیهٔ نویسه‌های نامرئی رد می‌شدن) و فقط روی
  صفحهٔ بستن کار می‌کرد، نه روی متن برگهٔ رمز که اسم اپ رو می‌گه. حالا `plainName` در Rules.kt: هر فاصله یا خط تازه = یه فاصله،
  نویسه‌های کنترلی/قالب‌بندی/خصوصی و «» حذف (تا اسم گیومهٔ خودش رو نبنده)، ۴۰ نویسه بدون نصف کردن ایموجی، نیم‌فاصله می‌مونه؛
  توی صفحهٔ بستن و هر سه متن `gate` که اسم دارن. تست: `RulesTest.names`؛ شبیه‌ساز (galaxy_z_fold7، فقط‌خواندنی، اندروید ۱۶، Chrome 133)
  با یه اپ آزمایشی که اسمش خط تازه، برگردوندن متن و «» داشت: صفحهٔ بستن، و برگهٔ رمز برای حذف قانون، عوض کردن قانون و همیشه‌باز.
  روی گوشی واقعی تست نشده.

## 2026-12-03 — اپ تلویزیون (Google TV): داشبورد، ورود با QR، همیشه روشن (Claude)
- **خواستهٔ کاربر:** مدار به شکل اپ روی تلویزیون Google TV ـش، با رابط مناسب تلویزیون ولی طراحی خود سایت، که تلویزیون رو
  نخوابونه و همیشه مدار رو نشون بده. جواب‌های کاربر: «داشبورد تلویزیونی» (ساعت و تاریخ، کارهای امروز با تیک از ریموت، بریف،
  زنجیرهٔ انگلیسی)، ورود با QR از گوشی، با روشن شدن تلویزیون خودش باز بشه، حالت شب لازم نیست (خودش خاموش می‌کنه).
- **ساخته شد:** `ui-tv.js` (داشبورد + صفحهٔ ورود QR + پنجرهٔ «ورود تلویزیون» روی گوشی)، edge function `tv-pair` (v1) و جدول
  `tv_pairings` (`sql/tv_pairings.sql`)، ماژول `android/tv` (WebView، StayService، BootReceiver، TvUpdater، بنر ۳۲۰×۱۸۰)،
  `android/release-tv.sh`. `release.sh` گوشی حالا فقط `:app` رو می‌سازه. sw v120. جزئیات در «راهنمای کار».
- **تست شد:**
  - harness: داشبورد ۹۶۰×۵۴۰ در هر سه پوسته، بالا/پایین و OK، تیک بدون پنجرهٔ مدت، جای حلقهٔ انتخاب بعد از تیک، QR ساخته و با
    BarcodeDetector خونده شد (لینک درست)، مسیر تأییدشده `verifyOtp` رو صدا می‌زنه، پنجرهٔ تأیید روی گوشی ۳۷۵×۸۱۲ و دسکتاپ ۱۲۸۰×۸۰۰.
  - شبیه‌ساز Google TV (اندروید ۱۴، ۱۹۲۰×۱۰۸۰، ساخت debug روی harness): نمایش، ریموت، پنجرهٔ اجازهٔ overlay و صفحه‌ش، روشن ماندن
    (wake lock نگه داشته شد؛ صفحهٔ خونه ۳۵ ثانیه‌ای خوابید، مدار نه)، Energy saver صفحه رو روی مدار هم خاموش می‌کنه (برای همین Never)،
    برگشتن مدار بعد از خواب و بیدار شدن و بعد از روشن شدن کامل، Back.
  - سرور زنده: `start`، `poll`، secret غلط، `approve` بدون ورود و بدون JWT.
  - **تست نشده:** `approve` با حساب واقعی (با حساب کاربر وارد نمی‌شم)، تلویزیون واقعی.
- **اپ تلویزیون 1.0 (tv-v2) منتشر شد.** آپدیت روی شبیه‌ساز تست شد (ساخت release با کد ۱): پیدا کردن tv-v2، پنجرهٔ «اجازهٔ نصب
  برنامه‌های ناشناس» (یه بار، از صفحهٔ خود تلویزیون با ریموت)، «Update»، نصب، و مدار خودش برگشت روی صفحه؛ بعدش installer خود مدار
  شد، پس آپدیت‌های بعدی بی‌صدان. `releases/latest` بعد از انتشار هنوز `android-v14` بود. صفحهٔ ورود روی سرور زنده QR درست داد.
- **بازبینی امنیتی خودکار (همون روز، sw v121، tv-pair v2):** (۱) فیشینگ با لینک: هر کسی می‌تونست کد بسازه و لینک `?tv=` ـش رو
  برای کاربر بفرسته؛ با یه «تأیید» دستگاه اون وارد حساب می‌شد → حالا گوشی عدد ۴ رقمی روی تلویزیون رو می‌خواد (نه توی QR، نه توی
  لینک)، ۵ بار غلط = کد پاک. شمارش تلاش اول با `update … returning` (تابع `tv_pair_attempt`)، چون نسخهٔ اولِ خودم (خوندن، بعد
  نوشتن شرطی) با درخواست‌های هم‌زمان بیشتر از ۵ بار نگاه می‌داد. (۲) سقف ۵۰ کد باز سراسری بود و با اسکریپت پر می‌شد و تلویزیون
  نمی‌تونست وارد بشه → ۱۰ از هر IP (هش) + ۵۰۰ در کل. تست: harness (عدد روی تلویزیون در سه پوسته؛ گوشی ۳۷۵×۸۱۲ عدد غلط با رقم فارسی
  → پیام توی همون پنجره و پنجره باز می‌مونه؛ دسکتاپ ۱۲۸۰×۸۰۰ عدد درست → `approve` با `code`، پیام موفقیت)، سرور زنده (`start` عدد
  می‌ده، IP ثبت می‌شه، `approve` بی‌ورود ۴۰۱، `tv_pair_attempt` یکی‌یکی می‌شمره و anon/authenticated اجازهٔ صدا زدنش رو ندارن).

## 2026-12-03 — تلویزیون: نصب روی تلویزیون کاربر، پوستهٔ شیشه‌ای، سررسیدها با ریموت (Claude)
- **نصب:** اپ تلویزیون 1.0 (همون فایل `tv-v2`) با adb روی تلویزیون کاربر (اندروید ۱۱، WebView 157، 1280×720 با density 213 = صحنهٔ
  ۹۶۰×۵۴۰) نصب شد؛ دو اجازه با appops. ورود با QR و عدد روی حساب واقعی کار کرد (اولین تست واقعی `approve`). روی تلویزیون:
  سرویس foreground روشن، SCREEN_BRIGHT_WAKE_LOCK مال مدار.
- **خواستهٔ کاربر:** (۱) پوستهٔ «شیشه‌ای» به‌جای کلاسیک؛ (۲) «می‌خوام برم روی سررسیدها نمی‌شه، چند مورده و رفته پایین».
- **ساخته شد (sw v122):** پیش‌فرض پوستهٔ تلویزیون شیشه‌ای و پس‌زمینهٔ `.tv-screen` در شیشه‌ای شفاف (وگرنه نور پشت صفحه پوشیده
  می‌شد و شیشه‌ای تقریباً همون کلاسیک دیده می‌شد). سررسیدها: همه (نه فقط ۴ تا) توی فهرست اسکرول‌دار، هر ردیف قابل انتخاب با ریموت
  (پایینِ آخرین کار، یا چپ)، ردیف انتخاب‌شده متن کامل.
- **تست:** harness ۹۶۰×۵۴۰ با کلیدهای واقعی کیبورد: چپ → سررسید، پایین تا ته با اسکرول، راست → برگشت به کارها، متن بلند روی ردیف
  انتخاب‌شده باز و بعدش دوباره کوتاه، سه پوسته. تشخیص پوسته از user agent فقط روی تلویزیون واقعی تست می‌شه (پایین).
- **روی تلویزیون کاربر (با adb):** نسخهٔ تازه بعد از باز کردن دوباره خودش اومد (service worker، چند ثانیه)؛ شیشه‌ای با نور پشت
  صفحه، چپ ریموت → اولین سررسید با متن کامل، پایین تا ته با اسکرول. یه ایراد: حلقهٔ ردیفی که تا لبهٔ فهرست اسکرول می‌شد پایینش
  بریده می‌شد (scrollIntoView لبهٔ خود ردیف رو می‌آورد، نه حلقه رو) → `.tv-focus { scroll-margin: 6px }` (sw v123؛ روی
  همون تلویزیون دوباره دیده شد: حلقه روی ردیف وسط و آخر کامله).

## 2026-12-03 — تلویزیون: نشونهٔ «موارد بیشتر پایین‌تر» (Claude)

- **خواستهٔ کاربر:** «توی سررسیدها نمی‌فهمم مورد دیگه‌ای پایین‌تر هست، چون دو مورد اول همهٔ جا رو گرفتن؛ هر جور بهتره حلش کن.»
- **ساخته شد (sw v124):** هر فهرست تلویزیون (سررسیدها و کارها) لبه‌ای که ردیف بیشتری پشتشه رو محو می‌کنه و پایین کارت برچسب
  «⌄ N مورد دیگه» نشون می‌ده؛ کنار عنوان «سررسیدها» تعداد کل («۴ مورد»). وقتی ریموت توی فهرسته برچسب کنار می‌ره (محوشدگی کافیه و
  برچسب روی حلقهٔ ردیف نمی‌افته). جزئیات: «راهنمای کار»، بخش تلویزیون.
- **تست:** harness با دادهٔ نمونه روی صحنهٔ ۹۶۰×۵۴۰، هر سه پوسته: شروع (پایین محو، «۳ مورد دیگه»)، چپ و پایین تا ته (هر دو لبه وسط
  فهرست، فقط بالا در آخر؛ ردیف انتخاب‌شده ۲۸px از لبه‌ها)، رندر دوباره، فهرست کارها با راست و پایین، صفحهٔ عادی سایت بدون خطا.
- **v125:** کاربر روی تلویزیون خودش دید و گفت تعداد کل کنار «سررسیدها» («۴ مورد») خیلی زشت شده → برداشته شد؛ محوشدگی و برچسب
  «N مورد دیگه» موندن.
- **روی تلویزیون کاربر دیده شد (v125، با adb):** عنوان «سررسیدها» بدون عدد، برچسب «۲ مورد دیگه» پایین کارت؛ چپ و پایین ریموت → برچسب
  کنار رفت، حلقهٔ ردیف انتخاب‌شده کامل، ردیف بالا و پایینش کم‌رنگ. (آدرس IP تلویزیون بعد از خاموش/روشن عوض می‌شه؛ اگه adb وصل نشد،
  اول آدرس تازه رو از تنظیمات شبکهٔ تلویزیون بپرس.)
- **v126:** کاربر گفت منظورش خود برچسب «۲ مورد دیگه» بود که زشته، نه عدد کنار عنوان → برچسب از هر دو فهرست برداشته شد. سررسیدها
  حالا صفحه‌به‌صفحه با نقطه‌های کنار عنوان، و خودش هر ۱۰ ثانیه ورق می‌خوره (جزئیات: «راهنمای کار»، بخش تلویزیون). فهرست کارها فقط
  محوشدگی داره (سرتیترش تعداد کارهای باز رو داره). همین‌جا یه باگ قبل از انتشار گرفته شد: `TV_PAGE_MS` بعد از بلوک شروع تعریف شده
  بود و کل ui-tv.js از کار می‌افتاد (ریموت جواب نمی‌داد). تست: harness، هر سه پوسته، ورق خودکار ۱→۲→۱، ریموت چپ/پایین/بالا روی هر
  چهار ردیف (ردیف انتخاب‌شده همیشه کامل دیده می‌شه، نقطه‌ها همراهش)، رندر دوباره، صفحهٔ عادی سایت.
  روی تلویزیون کاربر هم دیده شد (adb): نقطه‌ها کنار «سررسیدها»، صفحهٔ ۱ ← ۲ بعد از ۱۰ ثانیه، و با ریموت (چپ، پایین، پایین) صفحه فوری
  ورق خورد و حلقهٔ ردیف سوم کامل بود. نکته: `monkey -p app.madar.tv` بعد از force-stop همیشه بازش نمی‌کنه؛
  `adb shell am start -n app.madar.tv/.TvActivity` مطمئن‌تره. ولی force-stop و بلافاصله am start هم بی‌خطر نیست: Google TV
  (`BootModeAppToForeground`) لحظه‌ای که مدار بسته می‌شه صفحهٔ خانه رو میاره و ربع ثانیه بعد دوباره رو مدار باز می‌کنه. برای گرفتن نسخهٔ تازه
  force-stop لازم نیست (service worker خودش صفحه رو تازه می‌کنه)؛ اگه کردی، چند ثانیه صبر کن و بعد am start بزن. v127 روی تلویزیون:
  صفحهٔ ۱ دست‌کم ۲۱ ثانیه موند و بعد ورق خورد.
- **v127:** به خواستهٔ کاربر ورق خودکار سررسیدها از ۱۰ به ۲۰ ثانیه (`TV_PAGE_MS`).

## 2026-12-03 — تلویزیون: «بعدی»، حالت مهمان، تایمر بزرگ انگلیسی (Claude)

- **خواستهٔ کاربر:** از ایده‌های تلویزیون همه به‌جز «از تلویزیون به گوشی» و «چانک روز»: یادآوری روی هر برنامه، حواس‌جمع تماشا + قفل
  با رمز، تایمر بزرگ انگلیسی، «بعدی»، حالت مهمان (لغوشدنی)، کار با صدا. تست روی شبیه‌ساز، نه تلویزیون خودش.
- **سایت (sw v128):** «بعدی»، حالت مهمان و تایمر بزرگ (جزئیات: «راهنمای کار»، بخش تلویزیون) + ریموت از نو (نزدیک‌ترین در هر جهت).
  بقیه (کارت روی برنامه‌ها، قفل، صدا) نیاز به اپ تلویزیون تازه دارن.
- **CDN تیلویند** (`cdn.tailwindcss.com`) از این شبکه باز نمی‌شه (timeout؛ jsDelivr باز می‌شه)، پس `tools/tailwind-build.html` کار
  نکرد؛ کلاس‌های تازه با کلاس‌های موجود عوض شدن (gap-8، mt-10، pt-4).
- **تست:** harness روی ۹۶۰×۵۴۰، هر سه پوسته: «بعدی» با یادآوری ۴۲ دقیقه و ۹۵ دقیقه بعد، ریموت (راست، پایین، چپ، بالا… بین کارها،
  انگلیسی، سررسیدها و دکمهٔ مهمان)، مهمان روشن/OK/خاموش، تایمر: شروع، توقف زیر یه دقیقه (ثبت نشد)، جلسهٔ ۱۲ دقیقه‌ای (حلقه ۴۰٪)،
  تموم شدن خودکار → «جلسه تموم شد»، Escape. روی شبیه‌ساز و تلویزیون واقعی هنوز نه.
- **اپ تلویزیون 1.1 (`tv-v3`، sw v129):** کارت یادآوری روی هر برنامه، قفل تلویزیون، کار با صدا، و Back که اول از صفحه می‌پرسه (جزئیات:
  «راهنمای کار»، بخش تلویزیون). «از یه ساعتی گذشت» دو جور خونده می‌شد؛ هر دو ساخته شد: سقف روزانه و ساعت‌های بسته.
  بازبینی خودکار (حرف کاربر نبود): حالت مهمان اگه localStorage خطا می‌داد باز می‌موند → مهلتش حالا توی حافظهٔ صفحه‌ست و
  localStorage فقط برای reload.
- **تست روی harness** (پل ساختگی، ۹۶۰×۵۴۰، سه پوسته): hello/sync، میکروفون → پنجرهٔ «کار تازه» → ثبت (کار فردا با یادآوری ۱۷:۳۰، حلقه
  برمی‌گرده روی میکروفون)، ۱۷ جملهٔ نمونه برای `tvParseSpoken`، صفحهٔ قفل (سفت کردن فوری، شل کردن با رمز، انتخاب برنامه، Back)، اپ 1.0
  بدون دکمه‌ها، صفحهٔ گوشی بدون خطا.
- **تست روی شبیه‌ساز Google TV** (اندروید ۱۴، debug روی harness، کانال واقعی): کارت یادآوری روی صفحهٔ دیگه (دو یادآوری هم‌زمان: دومی
  ۱۰ ثانیه بعد جای اولی رو می‌گرفت → حالا صبر می‌کنه)، ساعت بسته → صفحهٔ بستن YouTube، «وقت بیشتر» بی‌رمز، گذاشتن رمز در پنجرهٔ اپ،
  شل کردن با متن دقیق «YouTube از برنامه‌های تماشا بیرون می‌ره»، Guard روی اطلاعات مدار، سقف ۲ دقیقه‌ای: کارت «۲ دقیقه مونده»، کارت
  «۱ دقیقه تماشا» با خط «بعدی»، و بستن سر سقف، رمز غلط «رمز درست نیست» و رمز درست = YouTube باز، تشخیص گفتار فارسی باز می‌شه و Back
  لغوش می‌کنه. **پیدا و درست شد:** صفحهٔ خود سرویس در دسترسی‌پذیری با «Enable» (کلمهٔ خاموش نداره) بسته نمی‌شد → قانون عنوان، و
  روی اندروید ۱۴ قانون پنجرهٔ ناخوندنی. **تست نشده:** گفتن واقعی (صدا روی شبیه‌ساز نمی‌رسه)، تلویزیون واقعی اندروید ۱۱ (پنجرهٔ Update،
  متن‌های تنظیماتش، کلید SEARCH ریموتش)، «رمز رو گم کردم» تا آخر ۷ روز.
- **۲۰۲۶-۱۲-۰۴، روی تلویزیون کاربر:** 1.1 با adb نصب شد (روی 1.0، داده و ورود موندن). بعد از نصب مدار خودش نیومد: مدیر شروع خودکار
  سازنده `MY_PACKAGE_REPLACED` رو رد کرده بود → `APP_AUTO_START` روشن شد (بالا، «راهنمای کار»). مدار باز شد، سرویس روشنه، دکمه‌های
  قفل و میکروفون هستن (یعنی `hello` روی WebView 157 و origin واقعی جواب داد). سرویس قفل هنوز روشن نشده (کار خود کاربره).
- **۲۰۲۶-۱۲-۰۴، میکروفون روی تلویزیون کاربر کار نکرد (1.1):** پنجرهٔ صدای Google باز و بسته می‌شد. علت: `RECORD_AUDIO` (بالا، «کار با
  صدا»). اپ 1.2 (`tv-v4`) + sw v130: اجازهٔ میکروفون بار اول، پیام برای هر خطا. شبیه‌ساز: پنجرهٔ اجازه میاد، «Don't allow» = پیام و حلقه
  روی میکروفون، «Allow» = صدای Google باز می‌شه، Back = بی‌صدا. گفتن واقعی هنوز فقط روی تلویزیون کاربر قابل امتحانه.
- **۲۰۲۶-۱۲-۰۴، صدا با 1.2 هم کار نکرد:** اجازهٔ میکروفون داده شد ولی پنجرهٔ صدای Google باز هم بسته می‌شد. اپ 1.3 (`tv-v5`) + sw v131:
  `SpeechRecognizer` مستقیم به‌جای `RecognizerIntent`، پنجرهٔ «دارم گوش می‌دم…» با کلمه‌ها و «لغو» توی صفحه، صدا فقط بعد از کلید واقعی
  ریموت (یافتهٔ بازبینی امنیتی خودکار)، ریموت توی پنجره‌ها می‌مونه و بعد از جواب روی «ثبت» می‌ره. harness: پنجره، کلمه‌های نیمه، Back =
  لغو با حلقه روی میکروفون، جملهٔ کامل → «کار تازه».
  → همون روز روی تلویزیون کاربر (اپ 1.3 با adb): OK روی میکروفون → `callingApp: app.madar.tv, locale: fa-IR`، `onMicrophoneOpened` و
  پنجرهٔ «دارم گوش می‌دم…» اومد؛ یعنی مشکل اجازه حل شد. دو ایراد: «لغو» بعد از ۲۰ ثانیه جواب نمی‌داد (هایلایت با بی‌کاری رفته بود) و
  گوش دادن با صدای اتاق تموم نمی‌شد. اپ 1.4 (`tv-v6`) + sw v132: سقف ۱۵ ثانیه، هایلایت توی پنجره می‌مونه، و یافته‌های بازبینی امنیتی
  خودکار (فقط OK، هر فشار یه بار، نه در حالت مهمان، صفحه بی‌جواب = `voice.stop`). گفتن واقعی هنوز با خود کاربره.
  → 1.4 با adb روی تلویزیون کاربر: OK روی میکروفون → گوش دادن؛ OK روی «لغو» → `#cancel` و میکروفون بسته؛ بدون حرف، ثانیهٔ ۱۵
  `stopListening` → خطای ۷ (`none`، «چیزی نشنیدم») و میکروفون بسته. نکته: از هایلایت قفل، پایین به «جلسهٔ امروز» می‌ره نه میکروفون؛
  راه رسیدن به میکروفون: کارهای امروز ← بالا.
- **۲۰۲۶-۱۲-۰۴، طراحی پیام‌های تلویزیون (sw v133):** کاربر پیام‌هایی مثل «چیزی نشنیدم» و «زیر یه دقیقه بود، ثبت نشد» رو زشت دید
  (✕ نامتقارن، نوار به پهنای کل صفحه). علت: روی تلویزیون همون toast گوشی بود (`bottom-24 inset-x-4`، متن ۱۲px، تیک سبز حتی برای
  خطا، ✕ که ریموت بهش نمی‌رسید). حالا `tvNotice` (بالا، «راهنمای کار») با متن‌های دوخطی و آیکون و رنگ درست برای هر پیام صدا، جلسهٔ
  انگلیسی، قفل و ذخیره. «جلسه تموم شد» وقتی تایمر بزرگ بازه دیگه دوباره نمیاد. پنجرهٔ «دارم گوش می‌دم» از نو (میکروفون به متن
  چسبیده بود چون `mb-5` توی tailwind.css نبود؛ پالس مثل بارگذاری بود؛ پنجره با هر کلمه قد عوض می‌کرد). صفحه‌های قفل: «یه لحظه…» و
  «اپ جواب نداد» با نشان. tailwind.css دوباره ساخته شد: `bg-indigo-600/15` (برنامهٔ انتخاب‌شده) و `border-indigo-600` (گزینهٔ انتخاب‌شدهٔ
  صفحهٔ قفل، که حاشیهٔ کم‌رنگ داشت) هم نبودن. تست: harness ۹۶۰×۵۴۰ با هر سه پوسته (پیام‌ها، گوش دادن، کار تازه با صدا، توقف جلسه زیر یه
  دقیقه، صفحهٔ قفل و حالت‌هاش) + toast گوشی ۳۷۵×۸۱۲. روی شبیه‌ساز و تلویزیون کاربر دیده نشده. چیزهای بومی (صفحهٔ «اینترنت نیست» اپ،
  پنجره‌های رمز) دست نخوردن؛ اون‌ها APK تازه می‌خوان.
