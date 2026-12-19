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
