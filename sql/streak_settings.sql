-- «هشدار زنجیره» در تنظیمات: when the evening warning comes on a day nothing is done yet and the chain
-- is at stake. warn_time = the notification (send-push streakFor, every device), ring_time = the phone's
-- alarm (the Android app rings it like an alarm clock: reminderAlarms → widget snapshot), ring2 = a second
-- alarm at ring2_time, only if the user wants it. Times are the user's local HH:MM. One row per account;
-- no row = the defaults below.
--
-- ✅ اجرا شده روی پروژهٔ Planner (migration streak_settings، ۲۰۲۶-۱۲-۲۰).
--    این فایل فقط سند ساختاره؛ لازم نیست دوباره اجراش کنی.

create table if not exists public.streak_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  warn_time   text not null default '21:00' check (warn_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ring_time   text not null default '22:30' check (ring_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ring2       boolean not null default false,
  ring2_time  text not null default '23:30' check (ring2_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  updated_at  timestamptz not null default now()
);

alter table public.streak_settings enable row level security;
drop policy if exists "owner only" on public.streak_settings;
create policy "owner only" on public.streak_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- like every table madar-mcp reads (mcp_security.sql): a connected AI only through madar-mcp
drop policy if exists "ai only via mcp" on public.streak_settings;
create policy "ai only via mcp" on public.streak_settings as restrictive for all to authenticated
  using ((select private.request_ok())) with check ((select private.request_ok()));
-- ورود دومرحله‌ای (mfa.sql)
drop policy if exists "strong session" on public.streak_settings;
create policy "strong session" on public.streak_settings as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));
revoke all on public.streak_settings from anon;
revoke truncate, trigger, references on public.streak_settings from authenticated;
grant select, insert, update, delete on public.streak_settings to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'streak_settings') then
    alter publication supabase_realtime add table public.streak_settings;
  end if;
end $$;

-- پشتیبان
create or replace function private.backup_tables()
 returns text[] language sql immutable set search_path to ''
as $function$
  select array['vault_keys',
    'tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images','ai_reports',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'english_settings','english_homework','english_chunks','english_practice',
    'english_sessions','english_misses',
    'projects','project_items','project_item_images',
    'tv_settings','streak_settings'];
$function$;
