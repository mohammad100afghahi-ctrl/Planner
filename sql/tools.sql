-- «ابزارها» (ui-tools.js): the user's own small sections, put together from ready pieces.
--   tools         one row per tool: its name and its shape (config, JSON) — both sealed (vault.js)
--   tool_entries  what is written in it: data (JSON) sealed whole
-- Plain, for send-push (tools-today.ts) — when, never what: kind (list / log), brief, ring (a notification or the phone's alarm), remind_at (HH:MM), remind_ticks (a few
-- ticks a day: [{ id, at }], the tick's random id and its hour), until (the last day of «تا چند هفته»), reminded_on and reminded_hm (the
-- day and minute its reminders are dealt with up to), ticked (the random ids ticked in the entry) and on_day (a list: the day the entry's turn starts; a log: the day it was kept).

create table if not exists public.tools (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null,
  config      text not null,
  position    integer not null default 0,
  kind        text not null default 'list' check (kind in ('list', 'log')),
  brief       boolean not null default false,
  ring        boolean not null default false,
  remind_at   text check (remind_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  reminded_on date,
  reminded_hm text check (reminded_hm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  remind_ticks jsonb,
  until       date,
  created_at  timestamptz not null default now()
);
create table if not exists public.tool_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool_id     uuid not null references public.tools(id) on delete cascade,
  data        text not null,
  on_day      date,
  ticked      text[],
  created_at  timestamptz not null default now()
);
create index if not exists tools_user_id_idx on public.tools (user_id);
create index if not exists tool_entries_user_id_idx on public.tool_entries (user_id);
create index if not exists tool_entries_tool_day_idx on public.tool_entries (tool_id, on_day);

do $$
declare t text;
begin
  foreach t in array array['tools', 'tool_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('create policy "owner only" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "strong session" on public.%I', t);
    execute format('create policy "strong session" on public.%I as restrictive for all to authenticated
      using ((select private.session_ok())) with check ((select private.session_ok()))', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

drop trigger if exists vault_guard on public.tools;
create trigger vault_guard before insert or update on public.tools
  for each row execute function private.vault_guard('name', 'config');
drop trigger if exists vault_guard on public.tool_entries;
create trigger vault_guard before insert or update on public.tool_entries
  for each row execute function private.vault_guard('data');

-- both are in the weekly backup, a tool before its entries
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
    'tv_settings','streak_settings',
    'tools','tool_entries'];
$$;
