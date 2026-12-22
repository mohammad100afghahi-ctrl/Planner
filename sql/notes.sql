-- ============================================================
--  «دفتر» (2026-12-22, migration notes_daftar) — the page that took
--  the place of «ایده‌ها». Same table (public.ideas), so its RLS, AI
--  access, realtime, backups and pictures (idea_images) stay as they were.
--    title       the note's own title (locked)
--    doc         the note itself: JSON { v, blocks, links } (locked). links say
--                which line became which task / project item
--    body        the same note as plain text (locked): what an AI reads and writes
--    pinned, updated_at   order of the list
--    rev         a random mark, new on every write. A device saves only over the
--                rev it last saw, so two devices can't silently overwrite each other
--  The columns can be null on purpose: private.restore_payload puts null in a
--  column an older backup doesn't have.
--  «ذهن‌خالی‌کن» (the inbox) is the row whose id is the user's own id: every device
--  finds the same one, and it can't exist twice.
-- ============================================================
alter table public.ideas
  add column if not exists title text,
  add column if not exists doc text,
  add column if not exists pinned boolean default false,
  add column if not exists updated_at timestamptz default now(),
  add column if not exists rev text;

drop trigger if exists vault_guard on public.ideas;
create trigger vault_guard before insert or update on public.ideas
  for each row execute function private.vault_guard('title', 'body', 'doc');
