-- «انگلیسی» removed (2026-12-29, the user's call, data included): the page, «اول انگلیسی» on the phone and the TV,
-- the practice timer, its notifications, its part of the streak and its area for AIs. Gone with it, for good:
--   * public.english_homework, english_chunks, english_settings, english_practice, english_sessions, english_misses
--   * the six tables in the backups (private.backup_tables). An old backup that still has them restores without them.
--   * the area 'english' (private.ai_area_of, the check on ai_access.area)
-- The streak counts days with a finished task only; the user's tag «انگلیسی» and its tasks are ordinary tasks and stay.
--
-- ✅ Applied to the Planner project (migration english_removed). For reference only; don't run it again.

create or replace function private.backup_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array['vault_keys',
    'tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'projects','project_items','project_item_images',
    'tv_settings','streak_settings','notify_prefs',
    'tools','tool_entries'];
$$;

create or replace function private.ai_area_of(t text)
returns text language sql immutable set search_path = '' as $$
  select case
    when t in ('tasks', 'subtasks', 'tags', 'task_tags', 'tag_goals', 'recurring_templates', 'recurring_template_tags', 'task_date_changes') then 'tasks'
    when t in ('ideas', 'idea_tags', 'idea_images') then 'ideas'
    when t in ('projects', 'project_items', 'project_item_images') then 'projects'
    when t = 'prompts' then 'prompts'
    when t = 'purchases' then 'purchases'
    when t = 'subscriptions' then 'subscriptions'
    when t = 'wins' then 'wins'
    when t in ('home_repairs', 'home_repair_parts', 'home_maintenance') then 'repairs'
  end
$$;

alter table public.ai_access drop constraint if exists ai_access_area_check;
alter table public.ai_access add constraint ai_access_area_check
  check (area in ('tasks', 'ideas', 'projects', 'prompts', 'purchases', 'subscriptions', 'wins', 'repairs'));

drop table if exists public.english_misses;
drop table if exists public.english_sessions;
drop table if exists public.english_practice;
drop table if exists public.english_chunks;
drop table if exists public.english_homework;
drop table if exists public.english_settings;
