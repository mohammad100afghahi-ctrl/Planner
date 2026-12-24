/* «ابزارها» (ui-tools.js) for the server. A tool's name, shape and everything written in it are sealed; it may
   know only when to remind (remind_at), whether the tool is a list or a log (kind), whether بریف has it (brief)
   and, per entry, a day (on_day): in a list the day its turn starts, in a log the day it was written for.
   No imports and no I/O, so tests/reminders/check.mjs runs this file as it is. */

export type ToolRow = { id: string; name: string; kind: "list" | "log"; remind_at: string | null; reminded_on: string | null };

const FA = "۰۱۲۳۴۵۶۷۸۹";
const min = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
const LATE_MIN = 120; // a reminder the cron missed by hours is dropped, not sent late

/** Is this tool's reminder to go out at hm (HH:MM) today? Once a day. */
export function toolRings(t: ToolRow, today: string, hm: string): boolean {
  if (!t.remind_at || (t.reminded_on && t.reminded_on >= today)) return false;
  const late = min(hm) - min(t.remind_at);
  return late >= 0 && late < LATE_MIN;
}

/** What the tool waits for, in words; "" when nothing. n: a list's entries whose turn has come, a log's entries of today. */
export function toolWaits(kind: string, n: number): string {
  if (kind === "log") return n ? "" : "امروز هنوز ثبت نشده";
  return n ? `${String(n).replace(/\d/g, (d) => FA[+d])} مورد نوبتشه` : "";
}
