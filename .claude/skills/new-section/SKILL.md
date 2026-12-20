---
name: new-section
description: چک‌لیست اضافه یا حذف کردن یه بخش، جدول یا نوع دادهٔ تازه در مدار، تا به دیتابیس، پشتیبان، MCP، بریف و اعلان صبح وصل بشه.
---

# بخش یا دادهٔ تازه

بدون پرسیدن از کاربر، همه رو توی همون تغییر انجام بده:

1. **جدول** (اگه لازمه): مراحل «جدول تازه» در `docs/site.md`: `user_id`، RLS فقط مالک، grant به `authenticated` و
   `service_role`، realtime و `registerRealtimeSync`، policy MCP طبق `sql/mcp_security.sql`، policy «strong session» طبق `sql/mfa.sql`، فایل `sql/<بخش>.sql`، اعمال با
   `apply_migration`.
2. **پشتیبان:** جدول در `private.backup_tables()` با برچسب فارسی (`BACKUP_TABLE_LABELS`) و شمارش. حذف بخش یعنی بیرون از پشتیبان.
3. **MCP:** بخش در `SECTIONS` (و hooks) در `supabase/functions/madar-mcp/index.ts`، بعد deploy. هوش فقط بخش‌هایی رو می‌بینه که
   کاربر باز کرده: جدول تازه یا مال یه بخش موجود می‌شه (`TABLE_AREA`، `private.ai_area_of`، `VAULT_AI_AREAS`، policyهای «by access»
   طبق `sql/ai_access.sql`) یا «no ai» می‌مونه. بخش هوش تازه یعنی هر سه فهرست و چک `area` ِ جدول `ai_access`.
4. **بریف و اعلان صبح:** اگه داده زمان‌داره (موعد، سررسید)، یه ردیف در `briefSections` (ui-today.js) و همون در `digestFor`
   (send-push). اعلان جدا فقط برای چیزی که ساعت مشخص داره یا از دست دادنش هزینه داره.
5. **ویجت:** اگه زمان‌داره و به درد ویجت می‌خوره، توی `widgetSnapshot` (ui-widget.js) هم بیاد.
6. **صندوق رمزدار:** ستون‌های متنی جدول توی یکی از فهرست‌های `vault.js` (`VAULT_FIELDS`/`VAULT_PLAIN`/`VAULT_LATER`/`VAULT_SYSTEM`)
   و توی `tests/vault/schema.json`؛ بعد `node tests/vault/check.mjs`. سرور (اعلان، MCP) متن جدول قفل رو نمی‌خونه، مگه بخشش برای هوش باز باشه.
7. گوشی و دسکتاپ، واگرد برای حذف‌ها، `CACHE_NAME`.

استثناها: داده‌های «هوشاور» توی پشتیبان نمی‌رن ولی توی MCP هستن. `tv_pairings` (لولهٔ موقت ورود) هیچ‌جا نمی‌ره.
