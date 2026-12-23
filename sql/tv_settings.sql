-- «تلویزیون» در تنظیمات: what the TV dashboard (ui-tv.js) shows and does beyond the tasks —
-- the age (birth_date → «N سال، N ماه و N روز»), the temperature of one place (a name and its
-- coordinates, picked from Open-Meteo's place search; the TV asks Open-Meteo for the weather
-- there), and the night hours the TV's screen is off (sleep_from → sleep_to, the TV's local time;
-- null = never off). One row per account, set from settings on the phone or the desktop.
-- Personal (the birthday, the town): kept here only, never in the code.
--
-- ✅ اجرا شده روی پروژهٔ Planner (migration tv_settings، ۲۰۲۶-۱۲-۱۹).
--    این فایل فقط سند ساختاره؛ لازم نیست دوباره اجراش کنی.
-- ⚠️ sleep_from / sleep_to: no longer used since 2026-12-23 («خاموشی شب» was removed); kept, empty, so older backups restore.

create table if not exists public.tv_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  birth_date  date check (birth_date is null or birth_date >= date '1900-01-01'),
  place_name  text check (place_name is null or char_length(place_name) between 1 and 120),
  place_lat   double precision check (place_lat is null or place_lat between -90 and 90),
  place_lon   double precision check (place_lon is null or place_lon between -180 and 180),
  sleep_from  text check (sleep_from is null or sleep_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  sleep_to    text check (sleep_to is null or sleep_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  updated_at  timestamptz not null default now(),
  constraint tv_settings_place check ((place_name is null) = (place_lat is null) and (place_lat is null) = (place_lon is null)),
  constraint tv_settings_sleep check ((sleep_from is null) = (sleep_to is null) and (sleep_from is null or sleep_from <> sleep_to))
);

alter table public.tv_settings enable row level security;
drop policy if exists "owner only" on public.tv_settings;
create policy "owner only" on public.tv_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- like every table madar-mcp reads (mcp_security.sql): a connected AI only through madar-mcp
drop policy if exists "ai only via mcp" on public.tv_settings;
create policy "ai only via mcp" on public.tv_settings as restrictive for all to authenticated
  using ((select private.request_ok())) with check ((select private.request_ok()));
revoke all on public.tv_settings from anon;
revoke truncate, trigger, references on public.tv_settings from authenticated;
grant select, insert, update, delete on public.tv_settings to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tv_settings') then
    alter publication supabase_realtime add table public.tv_settings;
  end if;
end $$;

-- parents before children (restore inserts in this order, «replace» deletes in reverse)
create or replace function private.backup_tables() returns text[]
language sql immutable set search_path = '' as $$
  select array['tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images','ai_reports',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'english_settings','english_homework','english_chunks','english_practice',
    'english_sessions','english_misses',
    'projects','project_items','project_item_images',
    'tv_settings'];
$$;
