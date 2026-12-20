-- «هوشاور › گزارش شبانه» (از ۲۰۲۶-۱۲-۰۷، درخواست مشاور): هر شب یه ردّ کوچیک از روز.
-- «حالت امروز از ۰ تا ۱۰ چند بود؟» (گام ۰.۵، اجباری) → «یه کاری که امروز کردم:» یا «امروز روز صفر بود»
-- → «فردا:» یه قدم کوچیک (با متن) / فردا استراحت → «ثبت». «فقط عدد کافیه، ثبت کن» بعد از عدد همون‌جا ثبت می‌کنه.
-- یه ردیف برای هر روز (۰۷:۰۰ → ۰۷:۰۰): گزارش دوم همون روز جای اولی رو می‌گیره. از لحظهٔ انتخاب عدد
-- ذخیره می‌شه، پس ول کردن وسط کار = «فقط عدد» (complete = false) با هر چی تا اون لحظه نوشته شده.
-- send-push (hooshavar-night.ts، روی cron هر دقیقهٔ `task-reminders`، action "tasks") روزی یه بار سر
-- ساعت تنظیم‌شده (پیش‌فرض ۰۴:۰۰ = شبِ همون روز) اعلان می‌ده، مگه اینکه گزارش اون روز ثبت شده باشه.
-- Client: hooshavar-night.js. توی پشتیبان و گزارش هوش مصنوعی نیست. از ۲۰۲۶-۱۲-۲۰ قفله (vault.sql بخش ۶): mood، did و step
-- فقط رمزشده (mood حالا متنیه)، policy «no ai» و بیرون از MCP.
--
-- ✅ مایگریشن hooshavar_night روی پروژهٔ Planner اجرا شده. این فایل فقط سند ساختاره.
--
-- حذف تمرین: hooshavar-night.js + خطش در index.html، sw.js و tools/tailwind-build.html؛
-- import و خط hooshavarNightRun در send-push/index.ts + فایل hooshavar-night.ts (و دوباره deploy)؛
-- بخش hooshavar_night و PK ـش در madar-mcp/index.ts (و دوباره deploy)؛ بعد
--   drop table public.hooshavar_night, public.hooshavar_night_prefs;
-- (یا اگه داده‌ها باید بمونن: جدول‌ها بمونن، از MCP بیرون و policy «no ai»، مثل ۲۰۲۶-۱۱-۲۸.)

create table if not exists public.hooshavar_night (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day        date not null,                       -- 07:00 → 07:00: a report at 02:00 belongs to the day before
  created_at timestamptz not null default now(),  -- the day's report was first saved (the number was picked)
  saved_at   timestamptz not null default now(),  -- last saved («ثبت», «فقط عدد» or a later edit)
  mood       numeric(3,1) not null check (mood between 0 and 10 and mood * 2 = trunc(mood * 2)),
  did        text check (did is null or length(did) <= 1000),  -- «یه کاری که امروز کردم» (200 until 2026-12-07)
  zero_day   boolean not null default false,                  -- «امروز روز صفر بود» (then did is null)
  tomorrow   text check (tomorrow in ('step', 'rest')),      -- «یه قدم کوچیک» / «فردا استراحت»; null = skipped
  step       text check (step is null or length(step) <= 200),  -- «چی؟» for 'step'
  complete   boolean not null default false,  -- finished with «ثبت»; false = «فقط عدد» or left after the number
  primary key (user_id, day),
  check (not (zero_day and did is not null)),
  check (tomorrow = 'step' or step is null)
);
-- 2026-12-07: «کاری که کردم» 200 → 1000 letters (for a table made before)
alter table public.hooshavar_night drop constraint if exists hooshavar_night_did_check;
alter table public.hooshavar_night add constraint hooshavar_night_did_check check (did is null or length(did) <= 1000);

create table if not exists public.hooshavar_night_prefs (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  notify_at  text not null default '04:00' check (notify_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), -- local time (Baghdad)
  pushed_day date                                   -- the report day the reminder was last sent (or found done)
);

alter table public.hooshavar_night enable row level security;
create policy "owner hooshavar_night" on public.hooshavar_night for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.hooshavar_night to authenticated, service_role;
alter publication supabase_realtime add table public.hooshavar_night;

alter table public.hooshavar_night_prefs enable row level security;
create policy "owner hooshavar_night_prefs" on public.hooshavar_night_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.hooshavar_night_prefs to authenticated, service_role;

-- MCP (sql/mcp_security.sql): the reports only through madar-mcp (read-only there), the prefs never
create policy "ai only via mcp" on public.hooshavar_night as restrictive for all to authenticated
  using ((select private.request_ok())) with check ((select private.request_ok()));
create policy "no ai" on public.hooshavar_night_prefs as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));
