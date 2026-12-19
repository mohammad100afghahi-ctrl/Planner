-- ============================================================
--  مدار — ورود دومرحله‌ای (TOTP) که خود دیتابیس اجراش می‌کنه (2026-12-19)
--  Applied as migration mfa_strong_session. Plan: docs/security.md (مرحلهٔ ۱).
--
--  The code screen in the site alone would be for show: whoever has the
--  password gets an aal1 token and can talk to the REST API directly. So every
--  table gets a restrictive policy «strong session»: once the account has a
--  verified TOTP factor, a request goes through only if its session is
--    * aal2 (password + code), or
--    * an AI's token (client_id claim; mcp_security.sql already keeps those to
--      madar-mcp and to what it allows), or
--    * a device session tv-pair made: the TV app and the phone widgets' hidden
--      page can't type a code. tv-pair mints their magic-link token
--      (device_link_add), and the device, once signed in with it, claims it for
--      its session (device_link_claim). A magic link from the e-mail flow, which
--      anyone who has the mailbox could ask for, was never added, so its session
--      stays out.
--  Before a factor is verified nothing changes.
--  Lost the authenticator app: delete the user's row from auth.mfa_factors.
-- ============================================================

create table if not exists public.device_sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('tv', 'widget')),
  session_id uuid,
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
create index if not exists device_sessions_session_idx on public.device_sessions (session_id);
alter table public.device_sessions enable row level security;
revoke all on public.device_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.device_sessions to service_role;

-- the TV and the widgets' page that are signed in today: their sessions came from tv-pair (the site has no e-mail sign-in)
insert into public.device_sessions (token_hash, user_id, kind, session_id, claimed_at)
select 'legacy:' || s.id, s.user_id, 'tv', s.id, now()
  from auth.sessions s
 where exists (select 1 from auth.mfa_amr_claims c where c.session_id = s.id and c.authentication_method = 'otp')
on conflict (token_hash) do nothing;

create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or coalesce(auth.jwt() ->> 'client_id', '') <> ''
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
      or exists (select 1 from public.device_sessions d
                  where d.user_id = auth.uid()
                    and d.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
$$;
revoke all on function private.session_ok() from public, anon;
grant execute on function private.session_ok() to authenticated;

-- the site asks before it trusts an answer: under a weak session the tables answer with no rows, not an error
create or replace function public.session_ok() returns boolean
language sql stable set search_path = '' as $$ select private.session_ok() $$;
revoke all on function public.session_ok() from public, anon;
grant execute on function public.session_ok() to authenticated;

-- tv-pair (service role) only
create or replace function public.device_link_add(p_hash text, p_user uuid, p_kind text) returns void
language sql security definer set search_path = '' as $$
  delete from public.device_sessions
   where (session_id is null and created_at < now() - interval '2 hours')
      or (session_id is not null and not exists (select 1 from auth.sessions s where s.id = session_id));
  insert into public.device_sessions (token_hash, user_id, kind) values (p_hash, p_user, p_kind)
  on conflict (token_hash) do nothing;
$$;
create or replace function public.device_link_claim(p_hash text, p_user uuid, p_session uuid) returns boolean
language sql security definer set search_path = '' as $$
  with done as (
    update public.device_sessions set session_id = p_session, claimed_at = now()
     where token_hash = p_hash and user_id = p_user and session_id is null
       and created_at > now() - interval '2 hours'
       and exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user)
    returning 1)
  select exists (select 1 from done)
$$;
revoke all on function public.device_link_add(text, uuid, text) from public, anon, authenticated;
revoke all on function public.device_link_claim(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.device_link_add(text, uuid, text) to service_role;
grant execute on function public.device_link_claim(text, uuid, uuid) to service_role;

-- every table of مدار (tv_pairings and device_sessions have no policies at all: service role only)
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
            and tablename not in ('tv_pairings', 'device_sessions') loop
    execute format('drop policy if exists "strong session" on public.%I', t);
    execute format('create policy "strong session" on public.%I as restrictive for all to authenticated
      using ((select private.session_ok())) with check ((select private.session_ok()))', t);
  end loop;
end $$;

-- the backup RPCs run as their owner (RLS doesn't apply), so they check for themselves
create or replace function public.backup_now()
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
  r public.backups;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not private.not_ai() then raise exception 'not allowed for connected apps'; end if;
  if not private.session_ok() then raise exception 'second step needed'; end if;
  r := private.store_backup(uid, 'download');
  return r.data;
end $function$;

create or replace function public.restore_backup(p_data jsonb, p_mode text default 'merge'::text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not private.not_ai() then raise exception 'not allowed for connected apps'; end if;
  if not private.session_ok() then raise exception 'second step needed'; end if;
  return private.restore_payload(auth.uid(), p_data, p_mode);
end $function$;

create or replace function public.restore_backup_id(p_id uuid, p_mode text default 'merge'::text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  payload jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not private.not_ai() then raise exception 'not allowed for connected apps'; end if;
  if not private.session_ok() then raise exception 'second step needed'; end if;
  select data into payload from public.backups where id = p_id and user_id = auth.uid();
  if payload is null then raise exception 'backup not found' using errcode = '22023'; end if;
  return private.restore_payload(auth.uid(), payload, p_mode);
end $function$;

-- ============================================================
--  Part 2 (same day, migration mfa_ai_clients): an AI's token no longer passes
--  just for being an AI's. Whoever has only the password could approve a
--  client of their own straight at the OAuth server (it doesn't look at aal)
--  and get through with its token. Now the client must also be in ai_clients,
--  which only a strong session can write — oauth-consent.html adds it right
--  before approving. AIs can't add themselves («no ai»).
-- ============================================================
create table if not exists public.ai_clients (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.ai_clients enable row level security;
revoke all on public.ai_clients from public, anon, authenticated;
grant select, insert, delete on public.ai_clients to authenticated;
grant select, insert, update, delete on public.ai_clients to service_role;
drop policy if exists "owner only" on public.ai_clients;
create policy "owner only" on public.ai_clients for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "no ai" on public.ai_clients;
create policy "no ai" on public.ai_clients as restrictive for all to authenticated
  using ((select private.not_ai())) with check ((select private.not_ai()));
drop policy if exists "strong session" on public.ai_clients;
create policy "strong session" on public.ai_clients as restrictive for all to authenticated
  using ((select private.session_ok())) with check ((select private.session_ok()));

-- the AIs connected before this (approved before any code existed)
insert into public.ai_clients (user_id, client_id)
select user_id, client_id from auth.oauth_consents where revoked_at is null
on conflict do nothing;

create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
      or exists (select 1 from public.ai_clients a
                  where a.user_id = auth.uid()
                    and a.client_id::text = lower(nullif(auth.jwt() ->> 'client_id', '')))
      or exists (select 1 from public.device_sessions d
                  where d.user_id = auth.uid()
                    and d.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
$$;

-- tv-pair asks the database whether the account has a code, instead of the user object it got
create or replace function public.user_has_mfa(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified')
$$;
revoke all on function public.user_has_mfa(uuid) from public, anon, authenticated;
grant execute on function public.user_has_mfa(uuid) to service_role;

-- ============================================================
--  Part 3 (same day, migration mfa_ai_windows): a client being allowed was not
--  enough. Once a client has a grant, the OAuth server hands a new code to any
--  signed-in session of the user without asking (that's the «already
--  approved» shortcut), and for a public client (no secret, PKCE) whoever
--  started that flow can swap the code for a token. So the password alone
--  could still mint a working token for an allowed client.
--  Now ai_clients holds windows: a strong session opens one (oauth-consent.html,
--  each time an AI comes through the page to connect), and an AI's token counts
--  only if its session (auth.sessions, kept across refreshes) was created inside
--  a window of its client: from opened_at to 15 minutes later. A session made
--  outside any window — the password-only route — never counts.
--  One-shot (applied once, don't re-run): the windows of the two AI sessions
--  alive today, made before any code existed.
-- ============================================================
alter table public.ai_clients add column if not exists opened_at timestamptz not null default now();
alter table public.ai_clients drop constraint if exists ai_clients_pkey;
alter table public.ai_clients add primary key (user_id, client_id, opened_at);
delete from public.ai_clients;
insert into public.ai_clients (user_id, client_id, opened_at)
select s.user_id, s.oauth_client_id, s.created_at - interval '1 minute'
  from auth.sessions s where s.oauth_client_id is not null
on conflict do nothing;

create or replace function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
      or exists (select 1 from auth.sessions s
                   join public.ai_clients a on a.user_id = s.user_id and a.client_id = s.oauth_client_id
                  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
                    and s.user_id = auth.uid()
                    and s.created_at >= a.opened_at and s.created_at < a.opened_at + interval '15 minutes')
      or exists (select 1 from public.device_sessions d
                  where d.user_id = auth.uid()
                    and d.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
$$;

-- ============================================================
--  Part 4 (same day, migration mfa_ai_authorization_client): the consent page
--  must ask before opening a window even when the AI was approved before —
--  else a link with someone else's authorization_id, opened by the signed-in
--  user, would open one silently. For that it needs to know, before the OAuth
--  server's «already approved» shortcut fires, which client the request is
--  for and whether it was approved before. Only for a request that is still
--  nobody's or is the caller's own, and only under a strong, non-AI session.
-- ============================================================
create or replace function public.ai_authorization_client(p_authorization_id text)
returns table (client_id uuid, client_name text, redirect_uri text, consented boolean)
language sql stable security definer set search_path = '' as $$
  select a.client_id, c.client_name, a.redirect_uri,
         exists (select 1 from auth.oauth_consents k where k.user_id = auth.uid() and k.client_id = a.client_id and k.revoked_at is null)
    from auth.oauth_authorizations a
    join auth.oauth_clients c on c.id = a.client_id
   where a.authorization_id = p_authorization_id
     and (a.user_id is null or a.user_id = auth.uid())
     and a.expires_at > now()
     and auth.uid() is not null and private.not_ai() and private.session_ok()
$$;
revoke all on function public.ai_authorization_client(text) from public, anon;
grant execute on function public.ai_authorization_client(text) to authenticated;
