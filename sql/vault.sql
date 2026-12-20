-- ============================================================
--  مدار — صندوق رمزدار (2026-12-19). Plan: docs/security.md (مرحلهٔ ۲).
--  Part 1 applied as migration vault_keys.
--
--  The key that opens the locked columns (the DEK) is made on the user's device
--  and never comes here in the open. This table keeps it twice, sealed
--  (AES-256-GCM, format v1: + base64(iv ‖ ciphertext), see vault.js):
--    pass_wrap — under a key PBKDF2-SHA256 makes from «رمز صندوق» (pass_salt,
--                pass_iter rounds); rewritten when the رمز changes;
--    rec_wrap  — under the «کلید نجات» (32 random bytes shown once); never
--                rewritten, so whoever holds a strong session can at worst spoil
--                the رمز copy, never the way back;
--    check_value — a known text sealed with the DEK: tells a device its key is
--                this vault's.
--  Only the owner reads it (strong session, no AI). Nobody writes it directly:
--  vault_init makes it once, vault_set_pass changes the رمز copy.
-- ============================================================

create table if not exists public.vault_keys (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  pass_salt   text not null,
  pass_iter   integer not null,
  pass_wrap   text not null,
  rec_wrap    text not null,
  check_value text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.vault_keys enable row level security;
revoke all on public.vault_keys from public, anon, authenticated;
grant select on public.vault_keys to authenticated;
grant select, insert, update, delete on public.vault_keys to service_role;

drop policy if exists "owner only" on public.vault_keys;
create policy "owner only" on public.vault_keys for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "no ai" on public.vault_keys;
create policy "no ai" on public.vault_keys as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));
drop policy if exists "strong session" on public.vault_keys;
create policy "strong session" on public.vault_keys as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));

-- another device made the vault: this one learns at once that it's locked here
alter publication supabase_realtime add table public.vault_keys;

create or replace function public.vault_init(p_pass_salt text, p_pass_iter integer, p_pass_wrap text, p_rec_wrap text, p_check_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.not_ai() or not private.session_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(p_pass_iter, 0) < 100000 or length(coalesce(p_pass_salt, '')) < 20
     or coalesce(p_pass_wrap, '') !~ '^v1:' or coalesce(p_rec_wrap, '') !~ '^v1:' or coalesce(p_check_value, '') !~ '^v1:' then
    raise exception 'bad vault' using errcode = '22023';
  end if;
  insert into public.vault_keys (user_id, pass_salt, pass_iter, pass_wrap, rec_wrap, check_value)
  values (auth.uid(), p_pass_salt, p_pass_iter, p_pass_wrap, p_rec_wrap, p_check_value);
exception when unique_violation then
  raise exception 'vault exists' using errcode = '23505';
end $$;

create or replace function public.vault_set_pass(p_pass_salt text, p_pass_iter integer, p_pass_wrap text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.not_ai() or not private.session_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(p_pass_iter, 0) < 100000 or length(coalesce(p_pass_salt, '')) < 20 or coalesce(p_pass_wrap, '') !~ '^v1:' then
    raise exception 'bad vault' using errcode = '22023';
  end if;
  update public.vault_keys set pass_salt = p_pass_salt, pass_iter = p_pass_iter, pass_wrap = p_pass_wrap, updated_at = now()
   where user_id = auth.uid();
  if not found then raise exception 'no vault' using errcode = '22023'; end if;
end $$;

revoke all on function public.vault_init(text, integer, text, text, text) from public, anon;
revoke all on function public.vault_set_pass(text, integer, text) from public, anon;
grant execute on function public.vault_init(text, integer, text, text, text) to authenticated;
grant execute on function public.vault_set_pass(text, integer, text) to authenticated;

/* Backups: the sealed copies go into every backup (first, before anything they
   open), so a downloaded file opens with the کلید نجات even if this project is
   gone. A restore only ever adds a vault that's missing: it never deletes the
   current one («replace») or writes over it — the rows already here were sealed
   with it. Rows a restore brings in the open (from before the vault) are sealed
   again by the first device that has the key (vault.js, vaultSealSoon). */
create or replace function private.backup_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array['vault_keys',
    'tags','recurring_templates','tasks','subtasks','task_tags','task_date_changes',
    'tag_goals','recurring_template_tags','ideas','idea_tags','idea_images','ai_reports',
    'purchases','subscriptions','reminders','prompts','wins',
    'mother_care','mother_care_items',
    'home_repairs','home_repair_parts','home_maintenance',
    'english_settings','english_homework','english_chunks','english_practice',
    'english_sessions','english_misses',
    'projects','project_items','project_item_images',
    'tv_settings'];
$$;

create or replace function private.restore_payload(uid uuid, p jsonb, p_mode text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pre public.backups;
  t text;
  tbls text[] := private.backup_tables();
  i int;
  cols text;
  sel text;
  pk text;
  upd text;
begin
  if p is null or p->>'app' is distinct from 'madar' or jsonb_typeof(p->'tables') is distinct from 'object' then
    raise exception 'invalid backup file' using errcode = '22023';
  end if;
  if (p->>'version')::int > 1 then
    raise exception 'backup from a newer version' using errcode = '22023';
  end if;
  if p_mode not in ('merge', 'replace') then
    raise exception 'bad mode' using errcode = '22023';
  end if;

  pre := private.store_backup(uid, 'pre-restore');

  if p_mode = 'replace' then
    for i in reverse array_length(tbls, 1) .. 1 loop
      continue when tbls[i] = 'vault_keys';
      execute format('delete from public.%I where user_id = $1', tbls[i]) using uid;
    end loop;
  end if;

  foreach t in array tbls loop
    if jsonb_typeof(p->'tables'->t) is distinct from 'array' or jsonb_array_length(p->'tables'->t) = 0 then
      continue;
    end if;
    select string_agg(format('%I', column_name), ', ' order by ordinal_position),
           string_agg(case when column_name = 'user_id' then '$2' else format('r.%I', column_name) end, ', ' order by ordinal_position)
      into cols, sel
      from information_schema.columns where table_schema = 'public' and table_name = t;
    select string_agg(format('%I', kcu.column_name), ', ' order by kcu.ordinal_position)
      into pk
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu using (constraint_schema, constraint_name, table_name)
      where tc.table_schema = 'public' and tc.table_name = t and tc.constraint_type = 'PRIMARY KEY';
    select string_agg(format('%1$I = excluded.%1$I', c.column_name), ', ')
      into upd
      from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = t and c.column_name <> 'user_id'
        and c.column_name not in (
          select kcu.column_name from information_schema.table_constraints tc
          join information_schema.key_column_usage kcu using (constraint_schema, constraint_name, table_name)
          where tc.table_schema = 'public' and tc.table_name = t and tc.constraint_type = 'PRIMARY KEY');
    if t = 'vault_keys' then upd := null; end if; -- the vault here stays as it is
    execute format(
      'insert into public.%1$I (%2$s) select %3$s from jsonb_populate_recordset(null::public.%1$I, $1) r on conflict (%4$s) %5$s',
      t, cols, sel, pk,
      case when upd is null then 'do nothing'
           else format('do update set %s where public.%I.user_id = excluded.user_id', upd, t) end)
      using p->'tables'->t, uid;
  end loop;

  return pre.id;
end $$;

-- ============================================================
--  Part 2 (same day, migration vault_mother): «مادر», the pilot.
--  * Once the account has a vault, the database itself refuses a locked column
--    that comes in the open from the app or an AI (current_user authenticated):
--    an old copy of the site still on a phone can't write the text back readable.
--    A restore (runs as the owner) may bring old rows in the open; the first
--    device with the key seals them (vault.js, vaultSealSoon).
--  * While the pilot runs, the text a row had in the open is copied aside the
--    moment it is replaced by sealed text: private.vault_plain_copy (service role
--    only). Deleted once the user confirms «مادر» reads well on every device —
--    drop the table and the copy stops (vault_keep_plain checks it's there).
--    2026-12-20: emptied (402 rows, each checked sealed first) and dropped at the user's request
--    (migration vault_plain_copy_drop); vault_keep_plain does nothing now.
--  * AIs no longer reach «مادر» at all («no ai»; madar-mcp dropped the sections).
-- ============================================================
create table if not exists private.vault_plain_copy (
  id bigserial primary key,
  user_id uuid not null,
  table_name text not null,
  row_key text not null,
  column_name text not null,
  value text not null,
  copied_at timestamptz not null default now()
);
revoke all on private.vault_plain_copy from public, anon, authenticated;

create or replace function private.vault_exists(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vault_keys k where k.user_id = p_user)
$$;
create or replace function private.vault_keep_plain(p_user uuid, p_table text, p_key text, p_col text, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('private.vault_plain_copy') is null then return; end if;
  execute 'insert into private.vault_plain_copy (user_id, table_name, row_key, column_name, value) values ($1, $2, $3, $4, $5)'
    using p_user, p_table, p_key, p_col, p_value;
end $$;
revoke all on function private.vault_exists(uuid), private.vault_keep_plain(uuid, text, text, text, text) from public, anon;
grant execute on function private.vault_exists(uuid), private.vault_keep_plain(uuid, text, text, text, text) to authenticated;

-- security invoker on purpose: current_user tells a request (authenticated) from a restore (the owner)
create or replace function private.vault_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  c text;
  v text;
  o text;
begin
  if current_user <> 'authenticated' or not private.vault_exists(new.user_id) then return new; end if;
  foreach c in array tg_argv loop
    v := to_jsonb(new) ->> c;
    if v is not null and v <> '' and left(v, 3) <> 'v1:' then
      raise exception 'vault: %.% must arrive sealed', tg_table_name, c using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' then
      o := to_jsonb(old) ->> c;
      if o is not null and o <> '' and left(o, 3) <> 'v1:' and v is distinct from o then
        perform private.vault_keep_plain(new.user_id, tg_table_name, coalesce(to_jsonb(new) ->> 'id', 'self'), c, o);
      end if;
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists vault_guard on public.mother_care;
create trigger vault_guard before insert or update on public.mother_care
  for each row execute function private.vault_guard('why');
drop trigger if exists vault_guard on public.mother_care_items;
create trigger vault_guard before insert or update on public.mother_care_items
  for each row execute function private.vault_guard('category', 'body');

do $$
declare t text;
begin
  foreach t in array array['mother_care', 'mother_care_items'] loop
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;

-- ============================================================
--  Part 3 (2026-12-20, migration vault_wins): «تونستم», and a stricter guard.
--  * A locked value counts as sealed only if it looks like one the site makes
--    (vault.js VAULT_SEALED: v1: + base64 of at least the iv and the tag), not
--    anything that merely starts with «v1:».
--  * An update may leave a locked column as it was, even in the open (the rows
--    from before, until a device with the key seals them); only a new or changed
--    value must arrive sealed.
--  * wins: title, hardship and why travel sealed; happened_on and tag_ids stay
--    plain (the page sorts and filters by them). The text they had in the open is
--    copied aside when sealed, like «مادر»'s (private.vault_plain_copy).
--  * AIs no longer reach wins («no ai»; madar-mcp v20 dropped the section and
--    the wins of activity_report).
-- ============================================================
create or replace function private.vault_sealed(v text) returns boolean
language sql immutable set search_path = '' as $$
  select v ~ '^v1:[A-Za-z0-9+/]{37,}={0,2}$'
$$;
revoke all on function private.vault_sealed(text) from public, anon;
grant execute on function private.vault_sealed(text) to authenticated;

create or replace function private.vault_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  c text;
  v text;
  o text;
begin
  if current_user <> 'authenticated' or not private.vault_exists(new.user_id) then return new; end if;
  foreach c in array tg_argv loop
    v := to_jsonb(new) ->> c;
    o := case when tg_op = 'UPDATE' then to_jsonb(old) ->> c end;
    if v is not null and v <> '' and not private.vault_sealed(v) and (tg_op = 'INSERT' or v is distinct from o) then
      raise exception 'vault: %.% must arrive sealed', tg_table_name, c using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' and o is not null and o <> '' and not private.vault_sealed(o) and v is distinct from o then
      perform private.vault_keep_plain(new.user_id, tg_table_name, coalesce(to_jsonb(new) ->> 'id', 'self'), c, o);
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists vault_guard on public.wins;
create trigger vault_guard before insert or update on public.wins
  for each row execute function private.vault_guard('title', 'hardship', 'why');

drop policy if exists "ai only via mcp" on public.wins;
drop policy if exists "no ai" on public.wins;
create policy "no ai" on public.wins as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));

-- ============================================================
--  Part 4 (2026-12-20, migration vault_ideas_prompts_projects): ایده‌ها،
--  پرامپت‌ها، پروژه‌ها — the user chose to lock all three; no AI sees them.
--  Locked: ideas.body, idea_images.data_url, prompts title/body/category/note,
--  projects.name, project_items body/note, project_item_images.data_url.
--  Plain: projects.color, project_items kind and stage (the table checks them).
--  The pictures travel embedded in their idea / item; vault.js opens them there.
-- ============================================================
do $$
declare
  t text;
  spec text[][] := array[
    ['ideas', 'body'], ['idea_images', 'data_url'], ['prompts', 'title, body, category, note'],
    ['projects', 'name'], ['project_items', 'body, note'], ['project_item_images', 'data_url']];
  i int;
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    execute format('drop trigger if exists vault_guard on public.%I', t);
    execute format('create trigger vault_guard before insert or update on public.%I for each row execute function private.vault_guard(%s)',
      t, (select string_agg(quote_literal(trim(c)), ', ') from unnest(string_to_array(spec[i][2], ',')) c));
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;

-- ============================================================
--  Part 5 (2026-12-20, migration vault_finance): مالی — خریدها و اشتراک‌ها.
--  Locked: purchases title/price, subscriptions name/note. price becomes
--  text so the amount travels sealed too (the page turns it back into a
--  number). Plain: priority, bought, cycle, next_renewal, notify_days_before,
--  active — send-push picks the renewal day from them and puts the name it
--  can't read in the push sealed (the phone opens it, sw.js).
-- ============================================================
alter table public.purchases alter column price type text using price::text;

do $$
declare
  t text;
  spec text[][] := array[['purchases', 'title, price'], ['subscriptions', 'name, note']];
  i int;
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    execute format('drop trigger if exists vault_guard on public.%I', t);
    execute format('create trigger vault_guard before insert or update on public.%I for each row execute function private.vault_guard(%s)',
      t, (select string_agg(quote_literal(trim(c)), ', ') from unnest(string_to_array(spec[i][2], ',')) c));
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;

-- ============================================================
--  Part 6 (2026-12-20, migration vault_hooshavar): هوشاور › گزارش شبانه.
--  Locked: hooshavar_night mood, did, step (its place is the day: aad
--  hooshavar_night:<col>:<day>). mood becomes text so the number travels
--  sealed too; its 0–10 check moves to the page. The length checks are
--  loosened to fit sealed text. Plain: day, zero_day, tomorrow, complete
--  and the prefs' notify_at (send-push rings then). No AI reads it any more.
--  The plain copy of a replaced value is keyed by id, else by day.
--  The retired exercises' tables (hooshavar_morning, hooshavar_english_*):
--  nothing read or wrote them, so nothing could seal them; with the user's
--  yes they were dropped, data and all (migration hooshavar_drop_retired).
-- ============================================================
alter table public.hooshavar_night drop constraint if exists hooshavar_night_mood_check;
alter table public.hooshavar_night alter column mood type text using mood::text;
alter table public.hooshavar_night drop constraint if exists hooshavar_night_did_check;
alter table public.hooshavar_night add constraint hooshavar_night_did_check check (did is null or length(did) <= 6000);
alter table public.hooshavar_night drop constraint if exists hooshavar_night_step_check;
alter table public.hooshavar_night add constraint hooshavar_night_step_check check (step is null or length(step) <= 1000);
alter table public.hooshavar_night add constraint hooshavar_night_mood_len check (length(mood) <= 200);

create or replace function private.vault_guard() returns trigger language plpgsql set search_path = '' as $$
declare
  c text;
  v text;
  o text;
begin
  if current_user <> 'authenticated' or not private.vault_exists(new.user_id) then return new; end if;
  foreach c in array tg_argv loop
    v := to_jsonb(new) ->> c;
    o := case when tg_op = 'UPDATE' then to_jsonb(old) ->> c end;
    if v is not null and v <> '' and not private.vault_sealed(v) and (tg_op = 'INSERT' or v is distinct from o) then
      raise exception 'vault: %.% must arrive sealed', tg_table_name, c using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' and o is not null and o <> '' and not private.vault_sealed(o) and v is distinct from o then
      perform private.vault_keep_plain(new.user_id, tg_table_name,
        coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'day', 'self'), c, o);
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists vault_guard on public.hooshavar_night;
create trigger vault_guard before insert or update on public.hooshavar_night
  for each row execute function private.vault_guard('mood', 'did', 'step');

drop policy if exists "ai only via mcp" on public.hooshavar_night;
drop policy if exists "no ai" on public.hooshavar_night;
create policy "no ai" on public.hooshavar_night as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));

-- ============================================================
--  Part 7 (2026-12-20, migration vault_english): انگلیسی.
--  Locked: the user's own words — english_homework title, unit;
--  english_chunks title; english_misses note (its place is the day). Plain:
--  days, class times, minutes, ticks, difficulty, skip and miss reasons,
--  timer sessions — send-push, the streak and «اول انگلیسی» on the phone
--  and the TV work with them. A ریز کار's title goes in its push sealed.
--  No AI reads or writes any of the six English tables any more (madar-mcp
--  has none of them); the teacher gets «خلاصهٔ هفته», which the user copies.
-- ============================================================
do $$
declare
  t text;
  spec text[][] := array[['english_homework', 'title, unit'], ['english_chunks', 'title'], ['english_misses', 'note']];
  i int;
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    execute format('drop trigger if exists vault_guard on public.%I', t);
    execute format('create trigger vault_guard before insert or update on public.%I for each row execute function private.vault_guard(%s)',
      t, (select string_agg(quote_literal(trim(c)), ', ') from unnest(string_to_array(spec[i][2], ',')) c));
  end loop;
  foreach t in array array['english_homework','english_chunks','english_misses','english_settings','english_practice','english_sessions'] loop
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;

-- ============================================================
--  Part 8 (2026-12-20, migration vault_repairs): تعمیرات.
--  Locked: home_repairs title, room, trade, note, est_cost, actual_cost;
--  home_repair_parts name; home_maintenance title, room, trade, note. The
--  costs become text so the amounts travel sealed too (their >= 0 checks
--  move to the page). Plain: urgency, who, status, every_months and the days
--  — send-push picks the morning's urgent repairs and due upkeep by them and
--  puts their titles in the push sealed. No AI reads or writes them any more.
-- ============================================================
alter table public.home_repairs drop constraint if exists home_repairs_est_cost_check;
alter table public.home_repairs drop constraint if exists home_repairs_actual_cost_check;
alter table public.home_repairs alter column est_cost type text using est_cost::text;
alter table public.home_repairs alter column actual_cost type text using actual_cost::text;

do $$
declare
  t text;
  spec text[][] := array[['home_repairs', 'title, room, trade, note, est_cost, actual_cost'], ['home_repair_parts', 'name'],
    ['home_maintenance', 'title, room, trade, note']];
  i int;
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    execute format('drop trigger if exists vault_guard on public.%I', t);
    execute format('create trigger vault_guard before insert or update on public.%I for each row execute function private.vault_guard(%s)',
      t, (select string_agg(quote_literal(trim(c)), ', ') from unnest(string_to_array(spec[i][2], ',')) c));
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;

-- ============================================================
--  Part 9 (2026-12-20, migration vault_tasks): کارها — the last section.
--  Locked: tasks title, notes; subtasks title; recurring_templates title,
--  notes; tags name; tag_goals reason; the old reminders title, note; and
--  the TV's birthday and town (tv_settings birth_date, place_name,
--  place_lat, place_lon — birth_date and the coordinates become text, their
--  range checks move to the page). Plain: days, times, done, minutes,
--  priority, kinds, colours, the links and sleep_from / sleep_to — send-push
--  rings by them (a task's title goes in its push sealed) and the TV's app
--  turns the screen off by them.
--  * The server copies a title without reading it: a weekly template's into
--    the day's task (create_reminded_recurring_task), a yearly task's and its
--    subtasks' into next year's (renew_annual_task), a legacy reminder's into
--    its task. Such a copy stays sealed for the row it came from; the page
--    opens it there and writes it again for its own row (vault.js
--    VAULT_FIELDS.tasks.from). A subtask copy now says which one it came
--    from (copied_from).
--  * vault_handoffs: the TV can't type the رمز well; its QR carries a one-time
--    key (after #, never sent to a server), the phone leaves the vault's key
--    here sealed with it, the TV takes it and the row goes (ui-tv.js).
--  * No AI reaches any of it («no ai»): the task tables and their links,
--    task_date_changes, tv_settings, and the parked مرور هفته's ai_reports
--    (still readable here — the user decides about them with the other plain
--    copies). madar-mcp v26 has only streak_settings left.
-- ============================================================
alter table public.tv_settings drop constraint if exists tv_settings_birth_date_check;
alter table public.tv_settings drop constraint if exists tv_settings_place_lat_check;
alter table public.tv_settings drop constraint if exists tv_settings_place_lon_check;
alter table public.tv_settings drop constraint if exists tv_settings_place_name_check;
alter table public.tv_settings alter column birth_date type text using birth_date::text;
alter table public.tv_settings alter column place_lat type text using place_lat::text;
alter table public.tv_settings alter column place_lon type text using place_lon::text;
alter table public.tv_settings add constraint tv_settings_locked_len
  check (coalesce(length(birth_date), 0) <= 200 and coalesce(length(place_name), 0) <= 600
    and coalesce(length(place_lat), 0) <= 200 and coalesce(length(place_lon), 0) <= 200);

alter table public.subtasks add column if not exists copied_from uuid;
create or replace function public.renew_annual_task(p_task_id uuid,p_next_date date)
returns uuid language plpgsql set search_path='' as $$
declare t public.tasks; next_id uuid;
begin
  select * into t from public.tasks where id=p_task_id for update;
  if t.id is null or not t.done or t.reminder_kind<>'yearly' or t.annual_renewed then return null; end if;
  if p_next_date<=t.date then raise exception 'next date must be later'; end if;
  insert into public.tasks(title,notes,priority,date,duration_min,user_id,reminder_at,reminder_kind,reminder_lead_days,annual_parent_id)
  values(t.title,t.notes,t.priority,p_next_date,t.duration_min,t.user_id,
    t.reminder_at+(p_next_date-t.date)*interval '1 day','yearly',t.reminder_lead_days,t.id)
  returning id into next_id;
  insert into public.task_tags(task_id,tag_id,user_id) select next_id,tag_id,t.user_id from public.task_tags where task_id=t.id;
  -- the title is sealed for the subtask it came from (صندوق رمزدار): copied_from says which
  insert into public.subtasks(task_id,title,done,position,user_id,copied_from)
    select next_id,title,false,position,t.user_id,id from public.subtasks where task_id=t.id;
  update public.tasks set annual_renewed=true where id=t.id;
  return next_id;
end $$;
revoke all on function public.renew_annual_task(uuid,date) from public,anon,authenticated;
grant execute on function public.renew_annual_task(uuid,date) to service_role;

-- the plain copy's row key: tag_goals is one row per tag
create or replace function private.vault_guard() returns trigger language plpgsql set search_path = '' as $$
declare
  c text;
  v text;
  o text;
begin
  if current_user <> 'authenticated' or not private.vault_exists(new.user_id) then return new; end if;
  foreach c in array tg_argv loop
    v := to_jsonb(new) ->> c;
    o := case when tg_op = 'UPDATE' then to_jsonb(old) ->> c end;
    if v is not null and v <> '' and not private.vault_sealed(v) and (tg_op = 'INSERT' or v is distinct from o) then
      raise exception 'vault: %.% must arrive sealed', tg_table_name, c using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' and o is not null and o <> '' and not private.vault_sealed(o) and v is distinct from o then
      perform private.vault_keep_plain(new.user_id, tg_table_name,
        coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'day', to_jsonb(new) ->> 'tag_id', 'self'), c, o);
    end if;
  end loop;
  return new;
end $$;

create table if not exists public.vault_handoffs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box text check (box is null or private.vault_sealed(box)),
  created_at timestamptz not null default now()
);
alter table public.vault_handoffs enable row level security;
revoke all on public.vault_handoffs from public, anon;
grant select, insert, update, delete on public.vault_handoffs to authenticated;
drop policy if exists "owner only" on public.vault_handoffs;
create policy "owner only" on public.vault_handoffs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "strong session" on public.vault_handoffs;
create policy "strong session" on public.vault_handoffs as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));

do $$
declare
  t text;
  spec text[][] := array[['tasks', 'title, notes'], ['subtasks', 'title'], ['recurring_templates', 'title, notes'],
    ['tags', 'name'], ['tag_goals', 'reason'], ['reminders', 'title, note'],
    ['tv_settings', 'birth_date, place_name, place_lat, place_lon']];
  i int;
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    execute format('drop trigger if exists vault_guard on public.%I', t);
    execute format('create trigger vault_guard before insert or update on public.%I for each row execute function private.vault_guard(%s)',
      t, (select string_agg(quote_literal(trim(c)), ', ') from unnest(string_to_array(spec[i][2], ',')) c));
  end loop;
  foreach t in array array['tasks', 'subtasks', 'recurring_templates', 'tags', 'tag_goals', 'reminders', 'tv_settings',
    'task_tags', 'recurring_template_tags', 'idea_tags', 'task_date_changes', 'ai_reports', 'vault_handoffs'] loop
    execute format('drop policy if exists "ai only via mcp" on public.%I', t);
    execute format('drop policy if exists "no ai" on public.%I', t);
    execute format('create policy "no ai" on public.%I as restrictive for all to authenticated
      using ((select private.not_ai())) with check ((select private.not_ai()))', t);
  end loop;
end $$;
