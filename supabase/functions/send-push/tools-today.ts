/* «ابزارها» (ui-tools.js) for the server. A tool's name, shape and everything written in it are sealed; it may
   know only when to remind (remind_at, or remind_ticks: an hour for each of a day's ticks, by the tick's random id),
   its last day (until), whether the tool is a list or a log (kind), whether «سررسیدها» has it (brief) and, per entry, a day
   (on_day: in a list the day its turn starts, in a log the day it was written for) and which of those ids are ticked.
   No imports and no I/O, so tests/reminders/check.mjs runs this file as it is. */

export type ToolRow = {
  id: string; name: string; kind: "list" | "log"; remind_at: string | null; reminded_on: string | null;
  reminded_hm?: string | null; remind_ticks?: { id: string; at: string }[] | null; until?: string | null;
  ring?: boolean; // the phone's alarm instead of a notification
};
export type Ring = { id: string | null; at: string };

const FA = "۰۱۲۳۴۵۶۷۸۹";
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => FA[+d]);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
const LATE_MIN = 120; // a reminder the cron missed by hours is dropped, not sent late

/** «تا چند هفته» is behind it: no reminder, nothing in the morning. */
export const toolOver = (t: { until?: string | null }, today: string) => !!t.until && t.until < today;

/** The tool's reminders to go out at hm (HH:MM) today, each once a day. id: the tick it is for, null for the whole tool. */
export function toolRings(t: ToolRow, today: string, hm: string): Ring[] {
  if (toolOver(t, today) || (t.reminded_on && t.reminded_on > today)) return [];
  // dealt with up to this minute; a day with no minute is dealt with whole
  const upTo = t.reminded_on === today ? t.reminded_hm || "24:00" : "";
  // remind_ticks is whatever a client wrote: only a text hour is looked at
  const all: Ring[] = t.remind_at ? [{ id: null, at: t.remind_at }] : Array.isArray(t.remind_ticks) ? t.remind_ticks : [];
  return all.filter((r) => typeof r?.at === "string" && HM.test(r.at) && (r.id === null || typeof r.id === "string") && r.at > upTo && min(hm) >= min(r.at) && min(hm) - min(r.at) < LATE_MIN);
}

/** What the tool waits for, in words; "" when nothing. n: a list's entries whose turn has come, a log's entries of today. */
export function toolWaits(kind: string, n: number): string {
  if (kind === "log") return n ? "" : "امروز هنوز ثبت نشده";
  return n ? `${fa(n)} مورد نوبتشه` : "";
}

/** Ticks with their own hours: the ones ringing now that are not in `ticked`, and the same in words. */
export const ticksLeft = (rings: Ring[], ticked: string[]) => rings.filter((r) => r.id && !ticked.includes(r.id));
export function ticksWait(left: Ring[]): string {
  return left.length ? `نوبت ساعت ${[...new Set(left.map((r) => fa(r.at)))].join(" و ")} هنوز تیک نخورده` : "";
}
