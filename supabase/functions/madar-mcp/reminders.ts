/* What a reminder means when an AI writes or reads one. No imports and no I/O, so
   tests/reminders/check.mjs runs this file as it is. */

const OFFSET = "+03:00"; // Asia/Baghdad
const OFFSET_MS = 3 * 3600_000;
const KINDS = ["once", "always", "deadline", "yearly"];

const local = (iso: string) => new Date(Date.parse(iso) + OFFSET_MS).toISOString();
export const localDay = (iso: string) => local(iso).slice(0, 10);
/** «2026-12-19 19:30», in the user's time */
export const localLabel = (iso: string) => local(iso).slice(0, 16).replace("T", " ");
const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

/** reminder_at as the database must get it. A time without a zone is the user's time:
 *  left to Postgres it would be read as UTC and ring three hours late. */
export function normalizeReminderAt(value: unknown): string | null {
  if (value === null || value === "") return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i);
  if (!m) throw new Error(`reminder_at needs a day and an hour, like 2026-12-19T19:30:00${OFFSET} (got «${s}»). If the user gave no hour, ask them for one.`);
  let zone = m[5] ? m[5].toUpperCase() : OFFSET;
  if (/^[+-]\d{2}$/.test(zone)) zone += ":00";
  else if (/^[+-]\d{4}$/.test(zone)) zone = zone.slice(0, 3) + ":" + zone.slice(3);
  const t = Date.parse(`${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:${m[4] || "00"}${zone}`);
  const day = Date.parse(m[1] + "T00:00:00Z");
  if (!Number.isFinite(t) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== m[1]) throw new Error(`reminder_at is not a real day and time: «${s}»`);
  return new Date(t).toISOString();
}

/** Checks and normalizes the reminder fields of a task about to be written, in place.
 *  `before` is the rows being changed; empty for a new task. */
export function prepareTaskReminder(row: Record<string, unknown>, before: any[], now: number) {
  if ("reminder_kind" in row) {
    row.reminder_kind ??= "once";
    if (!KINDS.includes(String(row.reminder_kind))) throw new Error(`reminder_kind must be one of ${KINDS.join(", ")}`);
  }
  if (!("reminder_at" in row)) return;
  const at = normalizeReminderAt(row.reminder_at);
  row.reminder_at = at;
  if (!at || row.done || (before.length && before.every((b) => b.done || (b.reminder_at && Date.parse(b.reminder_at) === Date.parse(at))))) return;
  if (Date.parse(at) <= now) throw new Error(`reminder_at ${localLabel(at)} has already passed — it is ${localLabel(new Date(now).toISOString())} for the user. Pick a moment in the future.`);
}

/** Checks and normalizes the fields of a weekly task about to be written, in place. */
export function prepareTemplate(row: Record<string, unknown>, creating: boolean) {
  if (creating || "weekdays" in row) {
    const d = row.weekdays;
    if (!Array.isArray(d) || !d.length || !d.every((x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 6)) throw new Error("weekdays must be a non-empty array of days: 0=Sunday … 6=Saturday");
  }
  if ("reminder_time" in row) {
    if (row.reminder_time === null || row.reminder_time === "") row.reminder_time = null;
    else {
      const m = String(row.reminder_time).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
      if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`reminder_time must be HH:MM in the user's time, like 19:30 (got «${row.reminder_time}»)`);
      row.reminder_time = `${m[1].padStart(2, "0")}:${m[2]}`;
    }
  }
  if ("reminder_days_before" in row) {
    const n = row.reminder_days_before ?? 0;
    if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > 30) throw new Error("reminder_days_before must be a whole number from 0 to 30");
    row.reminder_days_before = n;
  }
}

/** The turns of weekly tasks in the next `days` days that have no task row yet (the app
 *  makes each row on its own day), soonest first. `made`: task rows of these templates. */
export function comingTurns(templates: any[], made: any[], today: string, days: number) {
  const out: any[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    for (const t of templates) {
      if (!t.active || !(t.weekdays || []).includes(weekday)) continue;
      if (made.some((x) => x.recurring_template_id === t.id && x.date === day)) continue;
      out.push({
        recurring_template_id: t.id, title: t.title, date: day,
        reminder_local: t.reminder_time ? `${addDays(day, -(t.reminder_days_before || 0))} ${String(t.reminder_time).slice(0, 5)}` : null,
      });
    }
  }
  return out;
}
