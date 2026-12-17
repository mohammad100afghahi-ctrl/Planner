/* Checks sql/task-reminder-follows-date.sql (with reset_task_reminder_delivery) on a
   temporary copy of public.tasks. Run it whole in the SQL editor or with the Supabase
   MCP's execute_sql: it reads no rows of public.tasks and ends in rollback.
   A failing case raises its name; all good returns «reminder trigger ok». */
begin;

create temp table reminder_check (like public.tasks including defaults);
create trigger follow_task_date_reminder before update of date on reminder_check
  for each row execute function public.task_reminder_follows_date();
create trigger reset_task_reminder_delivery before insert or update on reminder_check
  for each row execute function public.reset_task_reminder_delivery();

do $$
declare
  today date := (now() at time zone 'Asia/Baghdad')::date;
  d0 date := today + 5;
  function_at timestamptz;
  got reminder_check;
  id1 uuid := gen_random_uuid();
begin
  function_at := (d0 + time '19:30') at time zone 'Asia/Baghdad';
  insert into reminder_check (id, user_id, title, date, reminder_at) values (id1, gen_random_uuid(), 'x', d0, function_at);
  update reminder_check set reminder_sent_at = now() where id = id1;

  update reminder_check set title = 'y' where id = id1 returning * into got;
  if got.reminder_at <> function_at or got.reminder_sent_at is null then raise exception 'an edit that is not a move changed the reminder'; end if;

  update reminder_check set date = d0 + 2 where id = id1 returning * into got;
  if got.reminder_at <> ((d0 + 2 + time '19:30') at time zone 'Asia/Baghdad') then raise exception 'the reminder did not follow its task'; end if;
  if got.reminder_sent_at is not null then raise exception 'the moved reminder still counts as sent'; end if;

  update reminder_check set date = d0 + 3, reminder_at = function_at where id = id1 returning * into got;
  if got.reminder_at <> function_at then raise exception 'a reminder set in the same write was overridden'; end if;

  -- it is now on another day than its task (d0 against d0 + 3)
  update reminder_check set date = d0 + 9 where id = id1 returning * into got;
  if got.reminder_at <> function_at then raise exception 'a reminder for another day was moved'; end if;

  update reminder_check set date = d0 where id = id1;
  update reminder_check set date = today - 2 where id = id1 returning * into got;
  if got.reminder_at <> function_at then raise exception 'a reminder was moved into the past'; end if;

  update reminder_check set date = d0, done = true where id = id1;
  update reminder_check set date = d0 + 4 where id = id1 returning * into got;
  if got.reminder_at <> function_at then raise exception 'a done task had its reminder moved'; end if;

  update reminder_check set date = d0, done = false where id = id1;
  update reminder_check set date = null where id = id1 returning * into got;
  if got.reminder_at <> function_at then raise exception 'unscheduling a task changed its reminder'; end if;
end $$;

select 'reminder trigger ok' as result;
rollback;
