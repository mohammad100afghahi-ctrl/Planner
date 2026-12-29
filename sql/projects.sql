-- ============================================================
--  مدار — «پروژه‌ها» (2026-12-18)
--  Applied as migration projects.
--
--  Bugs, ideas and questions of the things being built, kept apart from
--  «ایده‌ها». One folder per project; each item has a stage:
--    new  = تازه
--    ai   = دادم به AI: gone from the app since 2026-12-29, which reads it as 'new'
--           (still allowed, for older backups)
--    done = حل شد
--  note: what is still wrong with an item that came back from 'ai' (older items only);
--  it goes out with the next copy.
--
--  Also here: owner-only RLS, the «ai only via mcp» policy (the connector has
--  these sections), grants, realtime, and the tables joining the backup.
-- ============================================================

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text not null default '#e24e50',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade
);

create table if not exists public.project_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null default 'bug' check (kind in ('bug', 'idea', 'question')),
  stage text not null default 'new' check (stage in ('new', 'ai', 'done')),
  body text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  stage_at timestamptz not null default now(), -- when it reached its stage
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade
);

create table if not exists public.project_item_images (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.project_items(id) on delete cascade,
  data_url text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade
);

create index if not exists projects_user_id_idx on public.projects (user_id);
create index if not exists project_items_user_id_idx on public.project_items (user_id);
create index if not exists project_items_project_id_idx on public.project_items (project_id);
create index if not exists project_item_images_user_id_idx on public.project_item_images (user_id);
create index if not exists project_item_images_item_id_idx on public.project_item_images (item_id);

-- stage_at follows the stage whoever changes it (the app, the connector, an undo keeps its own)
create or replace function private.project_item_stage_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage is distinct from old.stage and new.stage_at is not distinct from old.stage_at then
    new.stage_at := now();
  end if;
  return new;
end $$;
revoke all on function private.project_item_stage_at() from public, anon, authenticated;
drop trigger if exists project_item_stage_at on public.project_items;
create trigger project_item_stage_at before update on public.project_items
  for each row execute function private.project_item_stage_at();

do $$
declare t text;
begin
  foreach t in array array['projects', 'project_items', 'project_item_images'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('create policy "owner only" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('create policy "ai only via mcp" on public.%I as restrictive for all to authenticated
      using ((select private.request_ok())) with check ((select private.request_ok()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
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
    'projects','project_items','project_item_images'];
$$;
