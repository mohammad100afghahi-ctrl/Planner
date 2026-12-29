-- «اعلان و زنگ» در تنظیمات: which notifications come, on which days, with a sound or not.
-- notify_prefs: one row per account, no row = everything on. items = { kind: { off, days:[0=یکشنبه…6], silent, at } }, only
-- what differs from the default; kinds: send-push/notify-prefs.ts and notify.js. The hours stay where they were
-- (streak_settings, english_settings.practice_time, tools); here only the morning's (morning_at) and the evening before
-- class (items.en_eve.at). quiet_on = «امروز ساکت»: that day only task reminders come. morning_day = send-push's own
-- mark: the day the morning summary was last dealt with.
-- notify_log: «چی اومد» — which kind was sent and when, never its text. send-push writes it and drops it after 7 days.
--
-- ✅ اجرا شده روی پروژهٔ Planner (migration notify_prefs_and_log، ۲۰۲۶-۱۲-۲۹).
--    این فایل فقط سند ساختاره؛ لازم نیست دوباره اجراش کنی.

create table if not exists public.notify_prefs (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  morning_at  text not null default '08:00' check (morning_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  items       jsonb not null default '{}'::jsonb check (jsonb_typeof(items) = 'object'),
  quiet_on    date,
  morning_day date,
  updated_at  timestamptz not null default now()
);

create table if not exists public.notify_log (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  kind     text not null,
  at       timestamptz not null default now()
);
create index if not exists notify_log_user_at on public.notify_log (user_id, at desc);

do $$ declare t text; begin
  foreach t in array array['notify_prefs', 'notify_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated using ((select private.not_ai())) with check ((select private.not_ai()))', t);
    execute format('drop policy if exists "strong session" on public.%I', t);
    execute format('create policy "strong session" on public.%I as restrictive for all to authenticated using ((select private.session_ok())) with check ((select private.session_ok()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
create policy "owner only" on public.notify_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner only" on public.notify_log for select to authenticated using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.notify_prefs to authenticated;
grant select on public.notify_log to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notify_prefs') then
    alter publication supabase_realtime add table public.notify_prefs;
  end if;
end $$;

-- پشتیبان: notify_prefs؛ notify_log نه (خودش بعد از ۷ روز پاک می‌شه)
create or replace function private.backup_tables()
 returns text[] language sql immutable set search_path to ''
as $function$
  select array['vault_keys',
    'tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'english_settings','english_homework','english_chunks','english_practice',
    'english_sessions','english_misses',
    'projects','project_items','project_item_images',
    'tv_settings','streak_settings','notify_prefs',
    'tools','tool_entries'];
$function$;
