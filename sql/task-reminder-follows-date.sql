/* A reminder that is on its task's own day moves with the task. Without this,
   moving a task (the editor, تقویم's «از تسک‌ها», plan_tasks over MCP) left its
   alarm on the old day. A reminder set for some other day, or changed in the same
   write, is left alone, and so is one whose hour has already passed on the new day.

   Triggers fire in name order: this one runs before reset_task_reminder_delivery,
   which then marks the moved alarm as not sent yet.
   Checked by tests/reminders/trigger.sql. */
create or replace function public.task_reminder_follows_date()
returns trigger
language plpgsql
set search_path to ''
as $$
declare moved timestamptz;
begin
  if new.date is distinct from old.date and new.date is not null and old.date is not null
     and old.reminder_at is not null and new.reminder_at is not distinct from old.reminder_at
     and not coalesce(new.done, false)
     and (old.reminder_at at time zone 'Asia/Baghdad')::date = old.date then
    moved := ((old.reminder_at at time zone 'Asia/Baghdad') + (new.date - old.date) * interval '1 day') at time zone 'Asia/Baghdad';
    if moved > now() then new.reminder_at := moved; end if;
  end if;
  return new;
end $$;

drop trigger if exists follow_task_date_reminder on public.tasks;
create trigger follow_task_date_reminder
  before update of date on public.tasks
  for each row execute function public.task_reminder_follows_date();
