-- «تگ خودکار» (ui-tagger.js, 2027-01-02): who put a task's tags. true = the on-device model, false = the user set or
-- changed them, null = from before the model. The model learns only from false and null.
alter table public.tasks add column if not exists tags_auto boolean;
alter table public.recurring_templates add column if not exists tags_auto boolean;
