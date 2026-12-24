-- ============================================================
--  مدار — اختیار هوش مصنوعی (docs/security.md، مرحلهٔ ۳). 2026-12-20,
--  migration ai_access.
--
--  * ai_access: one row per account and «بخش» (area): 'none' | 'read' |
--    'write'. No row = 'none'. One choice for every connected AI (the user's
--    decision), set only from the app (strong session, «no ai»: an AI never
--    changes its own access).
--  * An area the user opens comes out of the vault: the device writes its text
--    back readable (vault.js), because an AI has to read it. The guard lets
--    that text in while the area is open; closing it again makes the device
--    seal it once more, and the plain text it replaces is NOT copied aside
--    (private.vault_plain_copy is only for the rows from before the vault).
--    Pictures (idea_images, project_item_images) stay sealed even when their
--    area is open: an AI sees only how many there are.
--  * The tables of an area say what an AI may do there: read with 'read' or
--    'write', add, change and delete with 'write' — and only through madar-mcp
--    (request_ok), like before. Everything else keeps «no ai».
--  * ai_reads: what an AI read (tool, areas, how many rows), kept 30 days, shown
--    on the connected-AIs page next to what it changed (mcp_history).
--  * An AI's access lasts 30 days from when the user let it in: after that its
--    session no longer counts (session_ok) and it has to be let in again.
-- ============================================================

create table if not exists public.ai_access (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area text not null check (area in ('tasks', 'ideas', 'projects', 'prompts', 'purchases', 'subscriptions', 'wins', 'repairs', 'english', 'hooshavar')),
  level text not null default 'none' check (level in ('none', 'read', 'write')),
  updated_at timestamptz not null default now(),
  primary key (user_id, area),
  constraint ai_access_hooshavar_read_only check (area <> 'hooshavar' or level <> 'write')
);
alter table public.ai_access enable row level security;
revoke all on public.ai_access from public, anon;
grant select, insert, update, delete on public.ai_access to authenticated;
grant all on public.ai_access to service_role;
drop policy if exists "owner only" on public.ai_access;
create policy "owner only" on public.ai_access for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "strong session" on public.ai_access;
create policy "strong session" on public.ai_access as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));
drop policy if exists "no ai" on public.ai_access;
create policy "no ai" on public.ai_access as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));
do $$ begin
  alter publication supabase_realtime add table public.ai_access;
exception when duplicate_object then null; end $$;

create table if not exists public.ai_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client text check (length(client) <= 100),
  tool text not null check (length(tool) <= 40),
  areas text[] not null default '{}',
  row_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_reads_user_created on public.ai_reads (user_id, created_at desc);
alter table public.ai_reads enable row level security;
revoke all on public.ai_reads from public, anon;
grant select, insert, delete on public.ai_reads to authenticated;
grant all on public.ai_reads to service_role;
drop policy if exists "owner only" on public.ai_reads;
create policy "owner only" on public.ai_reads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "strong session" on public.ai_reads;
create policy "strong session" on public.ai_reads as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));
drop policy if exists "ai only via mcp" on public.ai_reads;
create policy "ai only via mcp" on public.ai_reads as restrictive for all to authenticated
  using ((select private.request_ok())) with check ((select private.request_ok()));

-- which area a table belongs to (null = never for an AI)
create or replace function private.ai_area_of(t text) returns text
language sql immutable set search_path = '' as $$
  select case
    when t in ('tasks', 'subtasks', 'tags', 'task_tags', 'tag_goals', 'recurring_templates', 'recurring_template_tags', 'task_date_changes') then 'tasks'
    when t in ('ideas', 'idea_tags', 'idea_images') then 'ideas'
    when t in ('projects', 'project_items', 'project_item_images') then 'projects'
    when t = 'prompts' then 'prompts'
    when t = 'purchases' then 'purchases'
    when t = 'subscriptions' then 'subscriptions'
    when t = 'wins' then 'wins'
    when t in ('home_repairs', 'home_repair_parts', 'home_maintenance') then 'repairs'
    when t in ('english_homework', 'english_chunks', 'english_settings', 'english_practice', 'english_sessions', 'english_misses') then 'english'
    when t = 'hooshavar_night' then 'hooshavar'
  end
$$;
-- the account's level for an area: 'read' | 'write', or null when it is closed
create or replace function private.ai_level(p_user uuid, p_area text) returns text
language sql stable security definer set search_path = '' as $$
  select a.level from public.ai_access a where a.user_id = p_user and a.area = p_area and a.level <> 'none'
$$;
-- the area was opened at some point (its plain text then is no copy worth keeping)
create or replace function private.ai_area_ever(p_user uuid, p_area text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ai_access a where a.user_id = p_user and a.area = p_area)
$$;
revoke all on function private.ai_area_of(text), private.ai_level(uuid, text), private.ai_area_ever(uuid, text) from public, anon;
grant execute on function private.ai_area_of(text), private.ai_level(uuid, text), private.ai_area_ever(uuid, text) to authenticated;

-- the guard (vault.sql) with the open areas let through
create or replace function private.vault_guard() returns trigger language plpgsql set search_path = '' as $$
declare
  c text;
  v text;
  o text;
  sec_area text;
  ever boolean := false;
begin
  -- on its own and first: the server's role (send-push) may not even look into the schema private, so nothing
  -- of it can be named before this line — not in declare, not in the same condition
  if current_user <> 'authenticated' then return new; end if;
  if not private.vault_exists(new.user_id) then return new; end if;
  sec_area := private.ai_area_of(tg_table_name);
  -- an area open to AI lives in the open: the device writes it back readable, an AI writes it as it is
  if sec_area is not null and private.ai_level(new.user_id, sec_area) is not null then return new; end if;
  if sec_area is not null then ever := private.ai_area_ever(new.user_id, sec_area); end if;
  foreach c in array tg_argv loop
    v := to_jsonb(new) ->> c;
    o := case when tg_op = 'UPDATE' then to_jsonb(old) ->> c end;
    if v is not null and v <> '' and not private.vault_sealed(v) and (tg_op = 'INSERT' or v is distinct from o) then
      raise exception 'vault: %.% must arrive sealed', tg_table_name, c using errcode = '22023';
    end if;
    if not ever and tg_op = 'UPDATE' and o is not null and o <> '' and not private.vault_sealed(o) and v is distinct from o then
      perform private.vault_keep_plain(new.user_id, tg_table_name,
        coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'day', to_jsonb(new) ->> 'tag_id', 'self'), c, o);
    end if;
  end loop;
  return new;
end $$;

-- the areas' tables: an AI in through madar-mcp reads with 'read' or 'write', writes with 'write'
do $$
declare
  t text;
  a text;
  rd text;
  wr text;
begin
  foreach t in array array['tasks', 'subtasks', 'tags', 'task_tags', 'tag_goals', 'recurring_templates', 'recurring_template_tags', 'task_date_changes',
    'ideas', 'idea_tags', 'idea_images', 'projects', 'project_items', 'project_item_images', 'prompts', 'purchases', 'subscriptions', 'wins',
    'home_repairs', 'home_repair_parts', 'home_maintenance',
    'english_homework', 'english_chunks', 'english_settings', 'english_practice', 'english_sessions', 'english_misses', 'hooshavar_night'] loop
    a := private.ai_area_of(t);
    rd := format('(select private.not_ai()) or ((select private.request_ok()) and (select private.ai_level((select auth.uid()), %L)) in (''read'', ''write''))', a);
    wr := format('(select private.not_ai()) or ((select private.request_ok()) and (select private.ai_level((select auth.uid()), %L)) = ''write'')', a);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "ai reads by access" on public.%I', t);
    execute format('drop policy if exists "ai adds by access" on public.%I', t);
    execute format('drop policy if exists "ai changes by access" on public.%I', t);
    execute format('drop policy if exists "ai deletes by access" on public.%I', t);
    execute format('create policy "ai reads by access" on public.%I as restrictive for select to authenticated using (%s)', t, rd);
    execute format('create policy "ai adds by access" on public.%I as restrictive for insert to authenticated with check (%s)', t, wr);
    execute format('create policy "ai changes by access" on public.%I as restrictive for update to authenticated using (%s) with check (%s)', t, wr, wr);
    execute format('create policy "ai deletes by access" on public.%I as restrictive for delete to authenticated using (%s)', t, wr);
  end loop;
end $$;

-- an AI's session counts for 30 days from when the user let it in (oauth-consent.html opened its window)
create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s0
                  where s0.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s0.user_id = auth.uid())
     and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
      or exists (select 1 from auth.sessions s
                   join public.ai_clients a on a.user_id = s.user_id and a.client_id = s.oauth_client_id
                  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
                    and s.user_id = auth.uid()
                    and s.created_at >= a.opened_at and s.created_at < a.opened_at + interval '15 minutes'
                    and s.created_at > now() - interval '30 days')
      or exists (select 1 from public.device_sessions d
                  where d.user_id = auth.uid()
                    and d.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid))
     -- an AI's token: only through its window, and only for 30 days (the branches above can't stand in)
     and (coalesce(auth.jwt() ->> 'client_id', '') = ''
      or exists (select 1 from auth.sessions s
                   join public.ai_clients a on a.user_id = s.user_id and a.client_id = s.oauth_client_id
                  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
                    and s.user_id = auth.uid()
                    and s.created_at >= a.opened_at and s.created_at < a.opened_at + interval '15 minutes'
                    and s.created_at > now() - interval '30 days'))
$$;

-- the connected-AIs page: when each AI's access runs out (its newest window + 30 days)
create or replace function public.ai_access_until() returns table (client_id uuid, until timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.oauth_client_id, max(s.created_at) + interval '30 days'
    from auth.sessions s
    join public.ai_clients a on a.user_id = s.user_id and a.client_id = s.oauth_client_id
   where s.user_id = auth.uid() and s.oauth_client_id is not null
     and s.created_at >= a.opened_at and s.created_at < a.opened_at + interval '15 minutes'
     and private.not_ai() and private.session_ok()
   group by s.oauth_client_id
$$;
revoke all on function public.ai_access_until() from public, anon;
grant execute on function public.ai_access_until() to authenticated;
