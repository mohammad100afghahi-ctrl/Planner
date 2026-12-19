-- ============================================================
--  مدار — «دستگاه‌های وارد شده» (2026-12-19)
--  Applied as migration sessions_page. Plan: docs/security.md (مرحلهٔ ۱).
--
--  Settings lists every session of the account (browsers, the TV, the
--  widgets' hidden page, connected AIs) and can end any of them except the one
--  in use. Ending = deleting the auth.sessions row: its refresh tokens go with
--  it (cascade), so it can't get a new token. The access token it already has
--  would still be good for up to an hour, so session_ok() now also wants the
--  token's session to exist — ending is immediate for every table.
--  Both functions only for a strong, non-AI session: a password-only intruder
--  can't throw the owner out, and an AI can't see or end anything here.
-- ============================================================

create or replace function public.my_sessions()
returns table (id uuid, kind text, client_name text, user_agent text, created_at timestamptz, last_used timestamptz, is_current boolean)
language sql stable security definer set search_path = '' as $$
  select s.id,
         case when s.oauth_client_id is not null then 'ai'
              else coalesce((select d.kind from public.device_sessions d where d.session_id = s.id limit 1), 'browser') end,
         c.client_name,
         s.user_agent,
         s.created_at,
         greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'),
         s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    from auth.sessions s
    left join auth.oauth_clients c on c.id = s.oauth_client_id
   where s.user_id = auth.uid() and private.not_ai() and private.session_ok()
   order by 6 desc
$$;
revoke all on function public.my_sessions() from public, anon;
grant execute on function public.my_sessions() to authenticated;

create or replace function public.end_sessions(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null or not private.not_ai() or not private.session_ok() then raise exception 'not allowed'; end if;
  delete from auth.sessions
   where user_id = auth.uid() and id = any(p_ids)
     and id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.end_sessions(uuid[]) from public, anon;
grant execute on function public.end_sessions(uuid[]) to authenticated;

-- the token's session must still exist (ended = out at once), then the rules of sql/mfa.sql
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
                    and s.created_at >= a.opened_at and s.created_at < a.opened_at + interval '15 minutes')
      or exists (select 1 from public.device_sessions d
                  where d.user_id = auth.uid()
                    and d.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid))
$$;
