# سایت — راهنمای کار

**پیش‌نمایش و تست.** `preview_start` با `planner-harness` (پورت ۸۷۷۱) اپ واقعی رو روی
دادهٔ نمونه باز می‌کنه: `/app?view=<view>` (`&app=android` = مثل اپ نصب‌شده)؛ نوشتن‌ها فقط توی `window.__writes` جمع می‌شن.
گوشی ۳۷۵×۸۱۲، دسکتاپ از ۱۲۰۰ پیکسل به بالا. هیچ‌وقت با حساب کاربر وارد
نشو و توی سایت واقعی تابع ذخیره صدا نزن.
اگه یه بار ریشهٔ harness (`/`) باز شده باشه، service worker روی localhost ثبت می‌شه و فایل‌های قدیمی رو می‌ده: بعد از هر تغییر
`navigator.serviceWorker.getRegistrations()` ← `unregister()` و `caches.delete` همهٔ کش‌ها، بعد صفحه رو از نو باز کن.
لمس واقعی (کشیدن، نگه داشتن، اسکرول): Chrome شبیه‌ساز روی `http://10.0.2.2:<پورت>/app` (اونجا SW نیست چون http ـه) با
`adb shell "input motionevent DOWN x y; sleep 1.2; screencap -p /sdcard/a.png; input motionevent MOVE …; input motionevent UP …"`
— همه توی یه `adb shell` تا زمان‌بندی درست بمونه؛ خوندن state با `tests/android/cdp.mjs` (فیلتر آدرسش رو عوض کن).

**«پروژه‌ها» (`ui-projects.js`، `sql/projects.sql`، از ۲۰۲۶-۱۲-۱۸).** ایراد، ایده و سؤال پروژه‌های در حال ساخت، جدا از «ایده‌ها» (فکرهای شخصی).
- نوشتن فقط از کادر خود صفحه‌ست (`projectComposer`: متن، دسته، عکس، میکروفون، «ثبت»)، توی پروژهٔ باز؛ روی گوشی فقط توی مرحلهٔ «تازه».
  دکمهٔ «نوشتن سریع» و برگه‌اش برداشته شدن (کاربر: با کادر فرقی نداشت). متن نیمه‌کاره توی `state.projectQuick` می‌مونه.
- جدول‌ها: `projects`، `project_items` (`kind` = bug/idea/question، `stage` = new/ai/done، `note` = چی هنوز مونده)، `project_item_images`.
  `stage_at` زمان رسیدن به مرحله‌ست (فهرست‌ها با اون مرتب می‌شن؛ trigger هم پرش می‌کنه). پاک شدن پروژه موردها و عکس‌ها رو هم می‌بره (cascade).
- «تازه»: دایرهٔ اول هر مورد مستقیم می‌بردش «حل شد» (کاربر بیشتر وقت‌ها خودش جور دیگه به AI می‌گه؛ پروژه بیشتر یادآوره).
  دکمهٔ «انتخاب» (`state.projectPicking`) دایره‌ها رو مربع انتخاب می‌کنه و نوار پایین دو راه داره: «دادم به AI» (فقط جابه‌جا، بدون کپی)
  و «کپی برای AI»: به یه متن تبدیل می‌شن (`projectCopyText`) و **فقط اگه کپی موفق بود** می‌رن «دادم به AI». هر دو واگرد دارن.
- اسم «تموم شد» با دسته عوض می‌شه (`projectDoneLabel`): ایراد «حل شد»، ایده «انجام شد»، سؤال «جواب گرفتم». «کنار گذاشتم» نخواست.
  «هنوز خرابه»/«برگردون» برمی‌گردونه «تازه» و توضیحش توی کپی بعدی هم میاد. عکس‌ها کپی نمی‌شن (توی متن «عکس داره»). جواب سؤال نگه داشته نمی‌شه.
- ترتیب پروژه‌ها (`sortedProjects`): اول اونایی که مورد حل‌نشده دارن، به ترتیب تازه‌ترین مورد (رسیدن به «تازه» یا ساخته شدن)؛ بقیه به ترتیب ساختن.
- گوشی: چیپ پروژه‌ها و یه مرحله در هر لحظه؛ دسکتاپ: سه ستون. زدن دوبارهٔ چیپ پروژهٔ باز = ویرایش/حذفش.
- MCP: بخش‌های `projects` و `project_items` (اسم پروژه هم به‌جای `project_id` قبوله). از بریف و اعلان‌ها بیرونه (زمان‌دار نیست).

**«تاس» عقب‌افتاده‌ها (ui-today.js، از ۲۰۲۶-۱۲-۱۹).** آیکون تاس کنار عنوان «عقب‌افتاده» (گوشی و دسکتاپ): ۳ کار تصادفی از عقب‌افتاده‌های
غیرتکراری (`overduePool`) فقط پیش‌نمایش می‌شن (`state.overduePick`)؛ زدن دوباره ترکیب تازه می‌ده و تا همه یه بار نیومدن تکرار نمی‌کنه
(`state.overdueSeen`). «قبول» تاریخشون رو امروز می‌کنه (+ `task_date_changes`) با واگرد. خواستهٔ کاربر: عدد ثابت ۳، کاملاً تصادفی، اول پیش‌نمایش.

**جدول تازه.**
1. ستون `user_id uuid default auth.uid()` + `enable row level security` + policy
   «owner only»: `user_id = (select auth.uid())` برای `authenticated`.
2. `grant select, insert, update, delete` به `authenticated` (نه anon) و به `service_role`
   (edge functionها). جای خالی grant = خطای 42501 بی‌صدا.
3. `alter publication supabase_realtime add table …` + یه `registerRealtimeSync` در index.html.
4. policy هوش: جدولی که مال یکی از بخش‌های «هوش مصنوعی‌های وصل» ـه، چهار policy ِ «ai … by access» طبق `sql/ai_access.sql`
   (و اسمش توی `private.ai_area_of`، `VAULT_AI_AREAS` و `TABLE_AREA` ِ madar-mcp)؛ بقیه «no ai» طبق `sql/mcp_security.sql`، **و** policy محدودکنندهٔ «strong session» طبق `sql/mfa.sql` (ورود دومرحله‌ای؛ بدونش رمز تنها
   اون جدول رو باز می‌کنه).
5. پشتیبان: جدول توی `private.backup_tables()` (بعد از والدهاش) با `create or replace`،
   + برچسب در `BACKUP_TABLE_LABELS` و شمارش در `currentBackupCounts`. اگه پشتیبان‌های
   قدیمی می‌شکنن، `version` در `private.backup_payload` بالا بره.
6. MCP: بخش در `SECTIONS` (و hooks) در `madar-mcp/index.ts`؛ کلید غیر `id` → `PK`.
7. شِما در `sql/<بخش>.sql`؛ اعمال با `apply_migration`.
8. صندوق رمزدار: هر ستون متنی باید توی یکی از فهرست‌های `vault.js` باشه (`VAULT_FIELDS` قفل، `VAULT_PLAIN` عمداً باز،
   `VAULT_LATER` نوبتش بعداً، `VAULT_SYSTEM` مال سرور) و ستون‌ها توی `tests/vault/schema.json`؛ وگرنه `node tests/vault/check.mjs`
   خطا می‌ده. جدول قفل: سرور متنش رو نمی‌فهمه (docs/security.md، مرحلهٔ ۲).

**کشیدن دوبارهٔ صفحه.** `render()` کل `#app` رو عوض می‌کنه. پس render ِ پس‌زمینه (realtime، تایمر) وقتی انگشت روی صفحه‌ست
صبر می‌کنه تا ضربه بشینه (`pressing` در index.html؛ وگرنه ضربه گم می‌شه و باید دو بار زد)، و render توی handler ِ realtime فقط
`renderSoon()` ـه تا یه دسته تغییر یه بار کشیده بشه. چیزی که وسط نگه داشتن انگشت باید بکشه (بلند کردن کاشی «بخش‌ها») با
`renderThroughPress` رد می‌شه.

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
**تنظیمات (`ui-system.js`).** بخش‌ها توی ۶ گروه‌ان (`SETTINGS_GROUPS`: تگ‌ها و اهداف، اعلان و زنگ، تلویزیون، امنیت و دستگاه‌ها،
هوش مصنوعی، پشتیبان و حساب). دسکتاپ: فهرست گروه‌ها ستون راست و گروه باز کنارش (`.set-layout`). گوشی: فهرست گروه‌ها با یه خط
خلاصه (`settingsGroupNote`) و هر گروه صفحهٔ خودش؛ «برگشت» گوشی (popstate، `settingsSubPage`) به فهرست برمی‌گرده. `state.settingsGroup`
موقع ورود به تنظیمات `null` می‌شه؛ لینک مستقیم به یه گروه: `openSettings('data')`، از بیرون `?view=settings&group=ai`.
«وصل‌ها و تغییرها» صفحهٔ جداست (`oauth-consent.html`): فهرستش از ۱۰۰۰ پیکسل به بالا سه‌ستونه‌ست (`.is-list` توی `<style>` خودش)؛ ورود، کد و «اجازه بده» همون کارت باریک.
**هر تنظیم یه ردیفه** (`setRow` توی `setCard`): اسم راست، مقدار یا کنترل چپ؛ ردیفی که محتوا داره همون‌جا باز می‌شه
(`state.settingsOpen`، هر بار یکی). تنظیم تازه هم همین شکل؛ توضیح فقط برای رفتاری که دیده نمی‌شه. ساعت‌ها ۲۴ ساعته‌ان
(`timeBtn` + `timeDialog`، فیلدها توی `TIME_FIELDS`)، نه `input type="time"`؛ تاریخ تولد شمسیه (سه فهرست). تگ‌های دسکتاپ
جدول فشرده‌ان (هر تگ یه خط)؛ گوشی هر تگ یه ردیف.
**مانیتور بزرگ (`ui.css`).** کل اپ با `zoom` روی `#app` بزرگ می‌شه (از عرض ۱۶۰۰: ۱٫۱۲، از ۱۸۸۰: ۱٫۲۵، از ۲۵۰۰: ۱٫۵؛ `--ui-zoom`).
واحدهای viewport هم بزرگ می‌شن، پس جعبهٔ تمام‌قد تازه (`h-screen`، `vh`) باید بر `--ui-zoom` تقسیم بشه. تلویزیون جدا (`--tv-zoom`).

پوسته (`skins.css`): از ۲۰۲۶-۱۲-۱۹ فقط «برجسته» (کلاسیک و شیشه‌ای و انتخابش در تنظیمات حذف شدن؛ خواستهٔ کاربر).
قانون‌هاش با `:root` شروع می‌شن (همون وزن `[data-skin]` قبلی). فقط سطح، گوشه، سایه و دکمه — هیچ padding/width/margin/حاشیهٔ
ضخیم‌تر (نوار زرشکی کنار ردیف‌ها سایهٔ داخلیه، نه حاشیه). ردیف تازه‌ای که باید نوار بگیره، کلاسش به فهرست اون قانون اضافه بشه
(مثل `.tv-task`). نسخهٔ بومی همین ظاهر: ویجت‌ها (`drawable/widget_*`) و پنجره‌های اپ تلویزیون (`Ui.card`، `Ui.ringed(…, edge)`).
آیکون Font Awesome 6.4، فونت وزیرمتن، متن فارسی خودمونی. letter-spacing روی فارسی نه.
**جهت متن کاربر:** هر جا متنی که کاربر نوشته نشون داده یا تایپ می‌شه `dir="auto"` بذار؛ خود مرورگر با `auto` اولین حرف رو نگاه
می‌کنه و «CrewAI یه …» رو چپ‌به‌راست و به‌هم‌ریخته می‌کرد. `settleTextDir` (ui-shell.js، با MutationObserver) همهٔ `dir="auto"`ها رو
عوض می‌کنه: یه حرف فارسی هم باشه راست‌به‌چپ، فقط لاتین چپ‌به‌راست؛ متن چندخطی (`whitespace-pre-line`) خط به خط؛ کادر تایپ موقع تایپ.
ویجت‌های اپ همین رو با `android:textDirection="anyRtl"` دارن (۲۰۲۶-۱۲-۱۷).

**اعلان‌ها (send-push).** cron `daily-push-digest` ساعت ۸ بغداد → `digestFor()`؛ actionهای
جدا برای انگلیسی و هوشاور. شاخهٔ cron باید action ناشناخته رو رد کنه، وگرنه هر تیک خلاصهٔ
صبح می‌فرسته. کلیدهای VAPID توی دیتابیس‌ان؛ هیچ‌وقت محلی نخونشون.
از ۲۰۲۶-۱۱-۲۸ قاعده اینه: **فقط چیزی که ساعت مشخص داره یا از دست دادنش هزینه داره زنگ می‌زنه؛ بقیه
می‌ره توی صفحهٔ «بریف».** صبح فقط یه اعلان «مدار — بریف امروز» (فوری‌ترین ردیف + خط «مادر» + «و N
مورد دیگه»، با زدن صفحهٔ بریف باز می‌شه). اشتراک فقط روز هشدار خودش اعلان جدا داره؛ زنجیره ساعت‌های خود کاربر (پایین‌تر)؛
پشتیبان اعلان نداره. انگلیسی، یادآوری تسک و تایمر دست نخوردن. هر دادهٔ زمان‌دار تازه = یه ردیف در
`briefSections` و همون ردیف در `digestFor`. اعلان تازه فقط با همین قاعده اضافه بشه.

**یادآوری.** دو منبع داره و فقط همین دو تا: `tasks.reminder_at` (یه بار) و `recurring_templates.reminder_time` (هر هفته). کار تکراری
**تا روز خودش (یا لحظهٔ زنگش) هیچ ردیفی توی `tasks` نداره**، پس هر جایی که «یادآوری‌ها» یا «کارهای بعدی» رو نشون می‌ده باید نوبت‌های
نیومده رو از خود قالب هم بخونه: `upcomingTurns` / `remindersToday` در task-reminders.js و `reminders-today.ts` در send-push
(و `comingTurns` در `madar-mcp/reminders.ts`، وقتی «کارها» برای هوش بازه). ساعت بی‌منطقه = ساعت بغداد. عوض شدن روز تسک، یادآوریِ همون روز رو با خودش می‌بره
(trigger `follow_task_date_reminder`). بعد از هر تغییر توی این مسیرها: `node tests/reminders/check.mjs` (و اگه trigger عوض شد
`tests/reminders/trigger.sql`).

**زنگ یادآوری (اپ اندروید، `android/…/alarm/`).** هر یادآوری از دو راه به گوشی می‌رسه و یه بار زنگ می‌زنه: (۱) `alarms` توی snapshot ویجت
(`reminderAlarms` در task-reminders.js ← `widgetSnapshot`)، که اپ برای نزدیک‌ترینش یه `setAlarmClock` می‌ذاره، پس بی‌اینترنت و بعد از ریستارت هم
زنگ می‌زنه؛ صفحهٔ پنهان ویجت‌ها (ساعتی، نیمه‌شب و ده دقیقه قبل از زنگ) تازه‌ش می‌کنه، حتی اگه هیچ ویجتی گذاشته نشده. (۲) push سر ساعت
send-push (`at` + urgency high؛ sw.js اون رو `timestamp` اعلان می‌کنه): `NotifyService` اعلانی رو که tagش `medar-task-` داره نشون نمی‌ده و زنگش
رو می‌زنه. یکی بودنِ دو گزارش با عنوان و زمان (`AlarmRules`، تست JVM داره). زنگ = `RingService` (صدای زنگ ساعت گوشی روی صدای آلارم) +
`RingActivity` روی صفحهٔ قفل؛ فقط «تأیید» قطعش می‌کنه و اسنوز نداره. اعلان‌های دیگه دست نمی‌خورن.

**هشدار زنجیره (`streak_settings`، از ۲۰۲۶-۱۲-۲۰).** روزی که هنوز کاری تموم نشده و زنجیره بالای صفره: اعلان سر `warn_time`
(`streakWarnRun` روی cron هر دقیقهٔ task-reminders، همهٔ دستگاه‌ها)، زنگ گوشی سر `ring_time` و اگه کاربر خواست زنگ دوم سر `ring2_time`.
زنگ‌ها از `streakAlarms` (task-reminders.js) کنار `reminderAlarms` توی `alarms` snapshot ویجت می‌رن، پس اپ گوشی نسخهٔ تازه نخواست؛ با تموم
شدن یه کار snapshot بعدی برشون می‌داره. ساعت‌ها فقط دست کاربره (تنظیمات ← «هشدار زنجیره»). بدون ردیف = ۲۱:۰۰، ۲۲:۳۰، زنگ دوم خاموش.

**هوشاور.** تمرین تازه = `hooshavar-<اسم>.js` با `hooshavarRegister({id, order, load,
gate?, card, overlay?, summary?})` + `sql/hooshavar_<اسم>.sql` (خط‌های «حذف تمرین» بالاش)
+ یه `<script>` در index.html + فهرست کش sw.js + SOURCES در tools/tailwind-build.html.
اعلانش در `send-push/hooshavar-<اسم>.ts` با یه import و یه خط action (نمونه: `hooshavar-night.ts` روی cron هر دقیقهٔ
`tasks`، با `pushed_day` در جدول تنظیمات خودش تا روزی یه بار بشه). داده‌هاش قفل (صندوق رمزدار، از ۲۰۲۶-۱۲-۲۰): ستون‌های
نوشته و عدد کاربر توی `VAULT_FIELDS` (vault.js؛ کلید `day` اگه کلیدش `(user_id, day)` ـه)، نگهبان `vault_guard` و policy «no ai»
روی جدول، بیرون از MCP؛ تمرین `locked:() => vaultHides('<جدول>')` می‌ده تا صفحه کارت «باز کن» نشون بده، و بعد از خوندن کامل
`vaultFreshTable('<جدول>')` رو صدا می‌زنه (هوشاور جدا از loadAll بار می‌شه). تمرین‌ها با
رویدادهای document به هم وصل می‌شن (مثلاً `hv-morning-done` که با لنگر صبح رفت).
کنار گذاشتن تمرین با «داده‌ها بمونن»: فایل و خط‌هاش حذف، اعلان/cron برداشته، جدول‌ها می‌مونن ولی
از MCP بیرون و policy «no ai» (نمونه: ۲۰۲۶-۱۱-۲۸ در تاریخچه).

**جاهایی که منطق دو جا تکرار شده (هر دو رو با هم عوض کن).**
- انتخاب مورد روز «مادر»: `motherItemForDay` در index.html و در send-push.
- روزهای کلاس انگلیسی: اپ و send-push.
- انگلیسی «جدول عادت»: روز استراحت (rest_day) در اپ و englishFor در send-push؛ «انجام‌شده» (جلسه‌ها + نسخهٔ حداقل با هر دو تیک) در computeStreak و streakState.
- تایمر «جلسهٔ امروز»: اپ (enFinishSession) و send-push (englishTimerRun روی cron هر دقیقهٔ task-reminders) — هر کدوم اول ببندش زنگ می‌زنه.
- ظرفیت روزانه: `dailyCapacity()` در index.html.
- ردیف‌های «بریف»: `briefSections` در ui-today.js و `digestFor` در send-push (اعلان صبح ردیف‌ها رو می‌شمره).
- تمام شدن تسک → `syncHomeJobsFromTask` (تعمیر/نگهداری وصل‌شده).


**مرور هفته برداشته شد (۲۰۲۶-۱۲-۲۰، به خواست کاربر).** صفحه، جدول‌های `ai_reports` و `ai_health`، cron و
`generate-ai-report` (حالا فقط «410 gone») رفتن (`sql/weekly_review_removed.sql`). «کنار گذاشته‌ها» (`tasks.shelved_at`) مونده:
پرس‌وجوهای تازهٔ سرور روی تسک‌های باز باید `.is("shelved_at", null)` داشته باشن.
`send-push` هنوز توی `digestFor` یه پرس‌وجوی `ai_reports` و action ِ `notify` داره که دیگه کاری نمی‌کنن (جدول نیست، خطاش
بی‌صدا رد می‌شه): دفعهٔ بعد که send-push به هر دلیلی deploy شد، پاکشون کن.

**تصمیم‌های کاربر دربارهٔ بخش‌ها (بدون پرسیدن اضافه‌شون نکن).**
- انگلیسی: تمرین داخل مدار رد شد — تمرین روزانهٔ ساخت هوش مصنوعی، فلش‌کارت مرور فاصله‌دار،
  خلاصه برای معلم. ریز کارها دستی‌ان (تقسیم هوشمند حذف شد).
- تعمیرات خونه: عکس و دفترچهٔ آدرس استادکارها «فعلاً نه» — شاید بعداً.

**نسخهٔ supabase-js** قفل‌شده با SRI در index.html، oauth-consent.html و sw.js؛ برای
به‌روزرسانی هر سه + `CACHE_NAME`.
