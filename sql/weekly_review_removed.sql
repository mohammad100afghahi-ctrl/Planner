-- مرور هفته removed (2026-12-20, the user's call): the page had been hidden since 2026-11-05 and the user
-- no longer knew it. Its old reports were deleted earlier the same day. Gone with it:
--   * public.ai_reports — the reports (weekly_review.sql, replan.sql, weekly_ritual.sql's ritual columns)
--   * public.ai_health — «هوشواره متوقف شده»: only generate-ai-report and english-plan wrote it, both gone
--   * the cron job daily-ai-report-check (it was paused)
--   * ai_reports in the backups (private.backup_tables). An old backup that still has it restores without it.
-- generate-ai-report answers «410 gone». tasks.shelved_at («کنار گذاشته‌ها») stays: an AI can still shelve a task.

do $$ begin
  if exists (select 1 from cron.job where jobname = 'daily-ai-report-check') then perform cron.unschedule('daily-ai-report-check'); end if;
end $$;

create or replace function private.backup_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array['vault_keys',
    'tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'english_settings','english_homework','english_chunks','english_practice',
    'english_sessions','english_misses',
    'projects','project_items','project_item_images',
    'tv_settings','streak_settings'];
$$;

drop table if exists public.ai_reports;
drop table if exists public.ai_health;
