-- «زمان‌بندی بلوکی» (ui-blocks.js): the pieces a day is cut into.
--   day, start_min, end_min   when (minutes from midnight, the user's own clock)
--   title                     a block's own name («ناهار»), sealed (vault.js); empty = its tasks name it
--   task_ids                  the tasks done in it. No foreign key inside an array: the trigger below takes a deleted task out
--   carried                   its time passed with a task still open, and that was planned again further on
-- No AI reads it («no ai»).
--
-- ⏳ NOT applied yet: waits for the user's word on the feature. Before applying, compare private.backup_tables() with the live one.

create table if not exists public.time_blocks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day         date not null,
  start_min   smallint not null check (start_min >= 0 and start_min < 1440),
  end_min     smallint not null check (end_min <= 1440),
  title       text not null default '',
  task_ids    uuid[] not null default '{}',
  carried     boolean not null default false,
  created_at  timestamptz not null default now(),
  check (end_min > start_min)
);
create index if not exists time_blocks_user_day_idx on public.time_blocks (user_id, day);
create index if not exists time_blocks_task_ids_idx on public.time_blocks using gin (task_ids);

alter table public.time_blocks enable row level security;
drop policy if exists "owner only" on public.time_blocks;
create policy "owner only" on public.time_blocks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "strong session" on public.time_blocks;
create policy "strong session" on public.time_blocks as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));
drop policy if exists "no ai" on public.time_blocks;
create policy "no ai" on public.time_blocks as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));
revoke all on public.time_blocks from anon;
revoke truncate, trigger, references on public.time_blocks from authenticated;
grant select, insert, update, delete on public.time_blocks to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'time_blocks') then
    alter publication supabase_realtime add table public.time_blocks;
  end if;
end $$;

drop trigger if exists vault_guard on public.time_blocks;
create trigger vault_guard before insert or update on public.time_blocks
  for each row execute function private.vault_guard('title');

-- a deleted task leaves its blocks; a block that was only that task goes with it
create or replace function private.time_blocks_forget_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.time_blocks where user_id = old.user_id and task_ids = array[old.id] and title = '';
  update public.time_blocks set task_ids = array_remove(task_ids, old.id) where user_id = old.user_id and task_ids @> array[old.id];
  return old;
end $$;
revoke all on function private.time_blocks_forget_task() from public, anon, authenticated;
drop trigger if exists time_blocks_forget_task on public.tasks;
create trigger time_blocks_forget_task after delete on public.tasks
  for each row execute function private.time_blocks_forget_task();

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
    'tools','tool_entries','time_blocks'];
$$;
