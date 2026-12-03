-- ============================================================
--  مدار — ورود تلویزیون با QR (tv_pairings)
--
--  ✅ این مایگریشن‌ها روی پروژهٔ Planner اجرا شدن (create_tv_pairings، tv_pairings_user_code،
--     tv_pair_attempt).
--     این فایل فقط سند ساختاره؛ لازم نیست دوباره اجراش کنی.
--
--  The TV app (android/tv) has no keyboard worth typing a password on, so it
--  signs in the way TV apps do: it shows a QR code, the phone that's already
--  signed in scans it and says yes, and the TV gets a session of its own.
--  Only the edge function tv-pair (service_role) touches this table:
--    start   (TV, anon)        a row with a public id (in the QR), the hash of a
--                              secret only the TV knows, and a 4-digit code the
--                              TV shows beside the QR; 10 minutes to live
--    approve (phone, user JWT) with the code typed from the TV screen: the
--                              signed-in account mints a one-time magic-link
--                              token for itself and leaves it on the row
--    poll    (TV, id+secret)   hands the token over once and deletes the row;
--                              the TV turns it into a session with verifyOtp
--  Why the code: the id travels as a link, and anyone can start a pairing and
--  send its link to someone; the code is in neither the QR nor the link, so
--  only a person in front of the waiting TV can say yes. tv_pair_attempt counts
--  a try before the code is looked at, in one statement, so requests sent side
--  by side get no more than 5 looks between them. Open codes are capped per
--  caller address (ip_hash) and in all, so no one can fill the table and keep
--  the TV from signing in.
--  Nothing here is the user's data: rows live for minutes, so the table is not
--  in the backup, the MCP or the brief, and has no realtime.
--  No policies and no grants for anon/authenticated: the REST API can't see it.
-- ============================================================

create table public.tv_pairings (
  id          text primary key,              -- public: it's in the QR code
  secret_hash text not null,                 -- sha-256 (hex) of the TV's secret
  user_id     uuid references auth.users(id) on delete cascade,  -- set on approve
  token_hash  text,                          -- one-time magic-link token, set on approve
  approved_at timestamptz,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index tv_pairings_expires_at_idx on public.tv_pairings (expires_at);

alter table public.tv_pairings enable row level security;
revoke all on public.tv_pairings from anon, authenticated;
grant select, insert, update, delete on public.tv_pairings to service_role;

-- tv_pairings_user_code
alter table public.tv_pairings
  add column user_code text,                 -- 4 digits, shown on the TV only
  add column tries int not null default 0,   -- approve attempts so far (tv_pair_attempt)
  add column ip_hash text;                   -- sha-256 of "tv-pair:" + the caller's address, for the per-address cap
create index tv_pairings_ip_hash_idx on public.tv_pairings (ip_hash);

-- tv_pair_attempt: count the try and return the row, in one statement
create or replace function public.tv_pair_attempt(p_id text)
returns table (tries int, user_code text, expires_at timestamptz, approved_at timestamptz)
language sql
set search_path = ''
as $$
  update public.tv_pairings p set tries = p.tries + 1 where p.id = p_id
  returning p.tries, p.user_code, p.expires_at, p.approved_at;
$$;
revoke execute on function public.tv_pair_attempt(text) from public, anon, authenticated;
grant execute on function public.tv_pair_attempt(text) to service_role;
