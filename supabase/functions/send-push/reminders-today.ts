/* The alarms that ring today, for the morning digest — the same rule as the app's
   remindersToday (task-reminders.js). A weekly task has no task row until its day, so
   its alarm is read off the template. No imports and no I/O, so
   tests/reminders/check.mjs runs this file as it is. */

const OFFSET_MS = 3 * 3600_000; // Asia/Baghdad
const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
const local = (iso: string) => new Date(Date.parse(iso) + OFFSET_MS).toISOString();

/** The day a template's alarm of today belongs to, or null when it doesn't ring today. */
export function turnRingingToday(tpl: any, today: string): string | null {
  if (!tpl.reminder_time) return null;
  const day = addDays(today, tpl.reminder_days_before || 0);
  return (tpl.weekdays || []).includes(new Date(day + "T00:00:00Z").getUTCDay()) ? day : null;
}

/** Where a task's title may be sealed (صندوق رمزدار, vault.js): its own row, or — a copy the server made
 *  and the app hasn't written again yet — the row it was copied from (VAULT_FIELDS.tasks.from). */
export function taskTitleAads(t: any): string[] {
  return [
    `tasks:title:${t.id}`,
    ...(t.recurring_template_id ? [`recurring_templates:title:${t.recurring_template_id}`] : []),
    ...(t.annual_parent_id ? [`tasks:title:${t.annual_parent_id}`] : []),
    ...(t.legacy_reminder_id ? [`reminders:title:${t.legacy_reminder_id}`] : []),
  ];
}

/** tasks: the account's open, unshelved tasks with a reminder_at.
 *  templates: its active templates. made: task rows of those templates (done or not).
 *  aad: where each title is sealed, for the push (send-push sealedText). */
export function ringingToday(tasks: any[], templates: any[], made: any[], today: string) {
  const out: { title: string; time: string; aad: string[] }[] = [];
  for (const t of tasks) {
    if (!t.reminder_at || t.reminder_kind === "always") continue;
    const at = local(t.reminder_at);
    if (at.slice(0, 10) === today) out.push({ title: t.title, time: at.slice(11, 16), aad: taskTitleAads(t) });
  }
  for (const tpl of templates || []) {
    const day = turnRingingToday(tpl, today);
    if (!day || made.some((x) => x.recurring_template_id === tpl.id && x.date === day)) continue;
    out.push({ title: tpl.title, time: String(tpl.reminder_time).slice(0, 5), aad: [`recurring_templates:title:${tpl.id}`] });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
