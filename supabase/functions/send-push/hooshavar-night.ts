import { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/* ---------- هوشاور › گزارش شبانه ----------
   Rides the every-minute `task-reminders` cron ({action:"tasks"}, index.ts).
   Once a night, at the time set on the card (hooshavar_night_prefs.notify_at,
   default 04:00 Baghdad), says «گزارش شبانه: فقط یه عدد هم کافیه.» — unless
   that day's report is already in. The day runs 07:00 → 07:00 as in the app,
   so a time before 07:00 is the night after (04:00 = the end of that day).
   pushed_day keeps it to once. A missed day gets nothing extra the day after.
   Remove with the exercise: this file, its import and its line in index.ts. */

const TZ_OFFSET_HOURS = 3;
const DAY_START_H = 7;
const DEFAULT_AT = "04:00";
const LATE_MS = 3 * 3600_000; // a reminder the cron missed by hours is dropped, not sent late

type Send = (sb: SupabaseClient, uid: string, payload: any) => Promise<{ devices: number; sent: number }>;

export async function hooshavarNightRun(sb: SupabaseClient, sendTo: Send) {
  const results: any[] = [];
  const { data: subs, error } = await sb.from("push_subscriptions").select("user_id");
  if (error) throw error;
  const users = [...new Set((subs || []).map((r: any) => r.user_id as string))];
  if (!users.length) return { results };
  const { data: prefs, error: e2 } = await sb.from("hooshavar_night_prefs").select("user_id, notify_at, pushed_day").in("user_id", users);
  if (e2) throw e2;
  const byUser = new Map((prefs || []).map((p: any) => [p.user_id, p]));

  // local clock written as UTC, so date maths needs no timezone library
  const local = Date.now() + TZ_OFFSET_HOURS * 3600_000;
  const day = new Date(local - DAY_START_H * 3600_000).toISOString().slice(0, 10);
  for (const uid of users) {
    try {
      const p: any = byUser.get(uid);
      if (p?.pushed_day === day) continue;
      const [h, m] = String(p?.notify_at || DEFAULT_AT).split(":").map(Number);
      const due = Date.parse(day + "T00:00:00Z") + ((h < DAY_START_H ? 24 : 0) + h) * 3600_000 + m * 60_000;
      if (local < due) continue;
      const { data: done, error: e3 } = await sb.from("hooshavar_night").select("day").eq("user_id", uid).eq("day", day).limit(1);
      if (e3) throw e3;
      if (!done?.length && local - due < LATE_MS) {
        results.push(await sendTo(sb, uid, {
          title: "گزارش شبانه",
          body: "فقط یه عدد هم کافیه.",
          tag: "medar-hv-night", view: "hooshavar",
        }));
      }
      const { error: e4 } = await sb.from("hooshavar_night_prefs").upsert({ user_id: uid, pushed_day: day }, { onConflict: "user_id" });
      if (e4) throw e4;
    } catch (e) {
      console.error(e);
      results.push({ error: String((e as any)?.message ?? e) });
    }
  }
  return { results };
}
