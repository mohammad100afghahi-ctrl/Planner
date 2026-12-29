/* «اعلان و زنگ» (تنظیمات): may this kind be sent today, and with a sound? The app has the same rule in notify.js
   (notifyAllowed). Kinds: morning, sub, task, streak_warn, en_practice, en_after, en_eve, en_timer, tool:<id>
   (ring, ring2 are the phone's own alarms: notify.js only). «مادر» is a line of the morning (mother_care.push).
   No imports and no I/O, so tests/reminders/check.mjs runs this file as it is. */

export type NotifyItem = { off?: boolean; days?: number[]; silent?: boolean; at?: string };
export type NotifyPrefs = { morning_at?: string; items?: Record<string, NotifyItem>; quiet_on?: string | null; morning_day?: string | null } | null | undefined;

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const LATE_MIN = 120; // what the cron missed by hours is dropped, not sent late
const min = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };

export const notifyItem = (p: NotifyPrefs, kind: string): NotifyItem => (p?.items && p.items[kind]) || {};

/** day: the local day, YYYY-MM-DD. «امروز ساکت» leaves only what the user set or started by hand: a task's reminder, a running timer. */
export function notifyAllowed(p: NotifyPrefs, kind: string, day: string): boolean {
  const it = notifyItem(p, kind);
  if (it.off) return false;
  if (p?.quiet_on === day && kind !== "task" && kind !== "en_timer") return false;
  return !Array.isArray(it.days) || it.days.includes(new Date(day + "T00:00:00Z").getUTCDay());
}
export const notifySilent = (p: NotifyPrefs, kind: string) => !!notifyItem(p, kind).silent;
export const notifyAt = (p: NotifyPrefs, kind: string, or: string) => { const at = notifyItem(p, kind).at; return at && HM.test(at) ? at : or; };

/** Is it time for the morning summary: once a day, from its minute on. hm: now, HH:MM. */
export function morningDue(p: NotifyPrefs, day: string, hm: string): boolean {
  const at = p?.morning_at && HM.test(p.morning_at) ? p.morning_at : "08:00";
  return p?.morning_day !== day && min(hm) >= min(at) && min(hm) - min(at) < LATE_MIN;
}
