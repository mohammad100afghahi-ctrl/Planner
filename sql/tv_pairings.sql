-- ============================================================
--  مدار — ورود تلویزیون با QR (tv_pairings)
--
--  ✅ این مایگریشن روی پروژهٔ Planner اجرا شده (create_tv_pairings).
--     این فایل فقط سند ساختاره؛ لازم نیست دوباره اجراش کنی.
--
--  The TV app (android/tv) has no keyboard worth typing a password on, so it
--  signs in the way TV apps do: it shows a QR code, the phone that's already
--  signed in scans it and says yes, and the TV gets a session of its own.
--  Only the edge function tv-pair (service_role) touches this table:
--    start   (TV, anon)        a row with a public id (in the QR) and the hash
--                              of a secret only the TV knows; 10 minutes to live
--    approve (phone, user JWT) the signed-in account mints a one-time magic-link
--                              token for itself and leaves it on the row
--    poll    (TV, id+secret)   hands the token over once and deletes the row;
--                              the TV turns it into a session with verifyOtp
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
