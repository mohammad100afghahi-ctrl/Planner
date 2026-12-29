import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import jalaali from "npm:jalaali-js@1.2.8";
import { ringingToday, taskTitleAads, turnRingingToday } from "./reminders-today.ts";
import { morningDue, notifyAllowed, notifyAt, NotifyPrefs, notifySilent } from "./notify-prefs.ts";
import { ticksLeft, ticksWait, toolOver, toolRings, ToolRow, toolWaits } from "./tools-today.ts";

/* ---------- اعلان روی گوشی ----------
   Three ways in:
     x-cron-secret + {action:"tasks"}    — the every-minute pg_cron job, the only one: task reminders,
                                          the morning summary at the user's own time (morningRun),
                                          «انگلیسی» nudges (englishRun) and practice timers that ran out
                                          (englishTimerRun), the evening streak warning (streakWarnRun)
                                          and the reminders of «ابزارها» (toolRemindRun)
     user JWT + {action:"publicKey"}     — the app asks for the VAPID public key before subscribing
     user JWT + {action:"test"}          — «آزمایش»: one fixed line to the caller's devices
   What comes, on which days and with a sound or not is the user's («اعلان و زنگ» in تنظیمات, notify_prefs):
   every sender asks notifyAllowed first. What was sent is kept for 7 days as kind + time, never its text
   (notify_log: «چی اومد»).
   The morning summary: how many tasks in the title, then the most urgent of «سررسیدها» by name and «مادر» on its
   days; a tap opens امروز. A subscription rings on its own on the warning day its user picked.
   The VAPID pair is generated here on first use and kept in private.cron_secrets
   (via init_vapid_keys), so the private key never exists anywhere else. */

const TZ_OFFSET_HOURS = 3; // Asia/Baghdad, matches the rest of the app's assumed timezone
const VAPID_SUBJECT = "https://byqowlvyupcusjjyxwaf.supabase.co";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const fa = (n: number | string) => String(n).replace(/\d/g, (d) => FA_DIGITS[+d]);
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/* Persian digits are bidi class EN, so right after a Latin name they join its
   left-to-right run: «Claude Pro — ۱۴ روز» comes out as «۱۴ — Claude Pro روز».
   A right-to-left mark in front of each number cuts it loose from the name. */
// an hour («۲۱:۳۰») is one number: a mark inside it would turn it round
const bidi = (text: string) => String(text || "").replace(/[۰-۹]+(?::[۰-۹]+)*/g, "\u200F$&");
const clip = (text: string, max: number) => text.length > max ? text.slice(0, max - 1) + "…" : text;
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function localToday(): string {
  return new Date(Date.now() + TZ_OFFSET_HOURS * 3600_000).toISOString().slice(0, 10);
}
function addDaysKey(day: string, n: number): string {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
}
function daysUntil(dateStr: string, today: string): number {
  return Math.round((Date.parse(dateStr + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400_000);
}

async function vapidKeys(sb: SupabaseClient): Promise<{ publicKey: string; privateKey: string }> {
  const { data, error } = await sb.rpc("get_vapid_keys");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (row?.public_key && row?.private_key) return { publicKey: row.public_key, privateKey: row.private_key };

  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const pub = b64url(new Uint8Array([4, ...fromB64url(jwk.x!), ...fromB64url(jwk.y!)]));
  const { data: stored, error: e2 } = await sb.rpc("init_vapid_keys", { pub, priv: jwk.d });
  if (e2) throw e2;
  const s = Array.isArray(stored) ? stored[0] : stored; // another call may have won the race — use what's stored
  return { publicKey: s.public_key, privateKey: s.private_key };
}

/* Mirrors the app's reminderVisible / reminderDueLabel and subState / subDueLabel,
   so the notification says exactly what the امروز page would. */
function reminderLabel(r: any, n: number): string {
  if (r.kind === "deadline") {
    if (n < 0) return `${fa(-n)} روز از مهلتش گذشته`;
    if (n === 0) return "امروز آخرین مهلته";
    if (n === 1) return "فردا مهلتش تموم می‌شه";
    return `${fa(n)} روز تا تموم شدن مهلت`;
  }
  if (n < 0) return `${fa(-n)} روز گذشته`;
  if (n === 0) return "همین امروزه";
  if (n === 1) return "فرداست";
  return `${fa(n)} روز مونده`;
}
const GREG_MONTHS_FA = ["ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"];
const gregFa = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${fa(d)} ${GREG_MONTHS_FA[m - 1]}`; };
function subLabel(n: number, once = false): string {
  if (once) {
    if (n < 0) return `${fa(-n)} روزه تموم شده`;
    if (n === 0) return "امروز تموم می‌شه";
    if (n === 1) return "فردا تموم می‌شه";
    return `${fa(n)} روز تا پایان`;
  }
  if (n < 0) return `${fa(-n)} روز از تمدیدش گذشته`;
  if (n === 0) return "امروز تمدید می‌شه";
  if (n === 1) return "فردا تمدید می‌شه";
  return `${fa(n)} روز تا تمدید`;
}

/* sealed: text from a locked column (صندوق رمزدار, vault.js) the server can't read. It travels as it is,
   and {{sealed:N}} in the title or body is where the phone puts it once sw.js has opened it with the
   key this device keeps (aad says which table:column:id it was sealed for — or, for a copy the server made
   of a task's title, the places it may be sealed for, tried in turn). A phone without the key shows `or`,
   cut to `max` characters like clip(). */
type Sealed = { aad: string | string[]; v: string; max: number; or: string };
/* A locked column (صندوق رمزدار) goes in the push as it is on the server: a {{sealed:N}} the phone fills
   with the text opened by its own key (sw.js openSealed), or with `or` where it can't. Plain text is cut here. */
function sealedText(list: Sealed[], text: string, aad: string | string[], max: number, or: string): string {
  const t = String(text || "");
  if (!t.startsWith("v1:")) return clip(t, max);
  list.push({ aad, v: t, max, or });
  return `{{sealed:${list.length - 1}}}`;
}
type Payload = { title: string; body: string; tag: string; silent?: boolean; view?: string; at?: number; sealed?: Sealed[]; kind: string }; // view: the page a tap opens; at: a task reminder's time; kind: its row in «اعلان و زنگ» (notify-prefs.ts), not sent along

/* «مادر»: on the chosen weekdays, one consideration for Mom. Same count
   as the app's motherItemForDay — reminder days since 1970-01-01, walking the
   list in order — so the push and the app show the same one. Only plain columns
   choose (remind_days, the order by created_at and id): the text is locked. */
function motherItem(care: any, items: any[], today: string): any | null {
  if (!items.length) return null;
  const days: number[] = (care?.remind_days || []).map(Number);
  const e = Math.round(Date.parse(today + "T00:00:00Z") / 86400_000);
  if (!days.includes((e + 4) % 7)) return null;
  let n = Math.floor(e / 7) * days.length;
  for (let x = e - (e % 7); x <= e; x++) if (days.includes((x + 4) % 7)) n++;
  return items[(n - 1) % items.length];
}

/* «تعمیرات خونه»: urgent repairs nag every morning until they're fixed; upkeep
   shows up from MAINT_LEAD_DAYS before it's due, alongside the reminders. Their
   titles are locked (صندوق رمزدار): they go in the push sealed. */
const MAINT_LEAD_DAYS = 7;
function maintLabel(n: number): string {
  if (n < 0) return `${fa(-n)} روز از موعدش گذشته`;
  if (n === 0) return "موعدش امروزه";
  if (n === 1) return "موعدش فرداست";
  return `${fa(n)} روز تا موعدش`;
}
function urgentRepairsLine(repairs: any[], sealed: Sealed[]): string {
  if (!repairs.length) return "";
  const names = repairs.slice(0, 2)
    .map((r) => sealedText(sealed, r.title, `home_repairs:title:${r.id}`, 30, repairs.length === 1 ? "یکی از تعمیرها" : "یکی")).join("، ");
  return repairs.length === 1
    ? `تعمیر فوری: ${names}`
    : `${fa(repairs.length)} تعمیر فوری مونده: ${names}${repairs.length > 2 ? " و…" : ""}`;
}

/* ---------- «انگلیسی» ----------
   Three nudges, each at its own time of day. englishFor() is asked every minute
   and gives whatever has just come due:
     after    — the class just ended and no homework is written down for today
     practice — the daily practice time, unless today is already done
     eve      — the night before a class (21:00, or the hour the user picked), while ریز کارها are still open
   english_settings.pushed remembers the day each one last went out, so a nudge
   goes once a day however often the cron runs; ENGLISH_WINDOW_MIN stops a late
   cron from ringing in the middle of the night. */
const ENGLISH_WINDOW_MIN = 120;
const ENGLISH_EVE_AT = "21:00";
const hhmmToMin = (t: string) => { const [h, m] = String(t || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const weekdayOf = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
const localDayOf = (iso: string) => new Date(Date.parse(iso) + TZ_OFFSET_HOURS * 3600_000).toISOString().slice(0, 10);

// each class day can start at its own time (class_times); a day without one uses class_time
const classTimeOn = (s: any, day: string) => (s.class_times || {})[weekdayOf(day)] || s.class_time;

async function englishData(sb: SupabaseClient, uid: string, today: string) {
  const [chunks, practice, sessions, shelved] = await Promise.all([
    sb.from("english_chunks").select("id, title, minutes, day, done, done_at, homework_id, position").eq("user_id", uid)
      .or(`done.eq.false,done_at.gte.${new Date(Date.parse(addDaysKey(today, -3) + "T00:00:00Z")).toISOString()}`)
      .order("day", { ascending: true }).order("position", { ascending: true }),
    // the minimum version counts only with both ticks
    sb.from("english_practice").select("day").eq("user_id", uid).eq("spoke", true).eq("listened", true).gte("day", addDaysKey(today, -2)),
    sb.from("english_sessions").select("day").eq("user_id", uid).gt("minutes", 0).gte("day", addDaysKey(today, -2)),
    // a shelved homework («کنار بذار») is off every list, its ریز کارها too
    sb.from("english_homework").select("id").eq("user_id", uid).not("shelved_at", "is", null),
  ]);
  if (chunks.error) throw chunks.error;
  if (practice.error) throw practice.error;
  if (sessions.error) throw sessions.error;
  if (shelved.error) throw shelved.error;
  const practiced = new Set<string>((practice.data || []).map((p: any) => p.day));
  for (const x of sessions.data || []) practiced.add(x.day);
  for (const c of chunks.data || []) if (c.done && c.done_at) practiced.add(localDayOf(c.done_at));
  const off = new Set((shelved.data || []).map((h: any) => h.id));
  const open = (chunks.data || []).filter((c: any) => !c.done && !off.has(c.homework_id));
  return { open, practiced };
}

// the morning summary's one line about English: what's on today, and whether it's a class day
async function englishDigestLine(sb: SupabaseClient, uid: string, today: string): Promise<string> {
  const { data: s } = await sb.from("english_settings").select("class_days, class_time, class_times").eq("user_id", uid).maybeSingle();
  const { open } = await englishData(sb, uid, today);
  const due = open.filter((c: any) => c.day <= today);
  const classToday = !!s && (s.class_days || []).map(Number).includes(weekdayOf(today));
  const mins = due.reduce((n: number, c: any) => n + (c.minutes || 0), 0);
  if (classToday && open.length) return `انگلیسی: امروز ساعت ${fa(classTimeOn(s, today))} کلاس داری و ${fa(open.length)} ریز کار از تکلیف مونده`;
  if (due.length) return `انگلیسی: ${fa(due.length)} ریز کار از تکلیف مونده (${fa(mins)} دقیقه)`;
  if (classToday) return `انگلیسی: امروز ساعت ${fa(classTimeOn(s, today))} کلاس داری`;
  return "";
}

async function englishFor(sb: SupabaseClient, uid: string, prefs: NotifyPrefs): Promise<Payload[]> {
  const { data: s, error } = await sb.from("english_settings").select("*").eq("user_id", uid).maybeSingle();
  if (error) throw error;
  if (!s) return [];
  const local = new Date(Date.now() + TZ_OFFSET_HOURS * 3600_000);
  const today = local.toISOString().slice(0, 10);
  const nowMin = local.getUTCHours() * 60 + local.getUTCMinutes();
  const days: number[] = (s.class_days || []).map(Number);
  const pushed: Record<string, string> = { ...(s.pushed || {}) };
  const classToday = days.includes(weekdayOf(today));
  const classStart = hhmmToMin(classTimeOn(s, today));
  const classEnd = Math.min(classStart + (s.class_minutes || 90), 23 * 60 + 50);
  const practiceAt = hhmmToMin(s.practice_time);
  const inWindow = (at: number) => nowMin >= at && nowMin < at + ENGLISH_WINDOW_MIN;

  const may = (kind: string) => notifyAllowed(prefs, kind, today);
  const wantAfter = may("en_after") && classToday && inWindow(classEnd) && pushed.after !== today;
  const inClass = classToday && nowMin >= classStart && nowMin < classEnd;
  // the habit table's rest day («جدول عادت», rest_day) is left alone
  const restToday = !!s.habit_start && s.habit_start <= today && Number(s.rest_day ?? 5) === weekdayOf(today);
  const wantPractice = may("en_practice") && inWindow(practiceAt) && !inClass && !restToday && pushed.practice !== today;
  const wantEve = may("en_eve") && days.includes(weekdayOf(addDaysKey(today, 1))) && nowMin >= hhmmToMin(notifyAt(prefs, "en_eve", ENGLISH_EVE_AT)) && pushed.eve !== today;
  if (!wantAfter && !wantPractice && !wantEve) return [];

  const { open, practiced } = await englishData(sb, uid, today);
  const out: Payload[] = [];

  if (wantAfter) {
    pushed.after = today;
    const { count } = await sb.from("english_homework").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("assigned_on", today);
    if (!count) out.push({
      title: "انگلیسی — تکلیف امروز چی بود؟",
      body: "تا یادته ثبتش کن و اگه خواستی ریز کارهاش رو هم بنویس.",
      tag: "medar-english-class", kind: "en_after",
    });
  }

  let eveSent = false;
  if (wantEve) {
    pushed.eve = today;
    if (open.length) {
      const mins = open.reduce((n: number, c: any) => n + (c.minutes || 0), 0);
      // a ریز کار's title is locked (صندوق رمزدار): it goes sealed, the phone opens it with its own key
      const sealed: Sealed[] = [];
      const first = sealedText(sealed, open[0].title, `english_chunks:title:${open[0].id}`, 40, "اولی");
      out.push({
        title: "انگلیسی — فردا کلاس داری",
        body: `${fa(open.length)} ریز کار مونده، حدود ${fa(mins)} دقیقه وقت می‌بره. همین امشب با «${first}» شروع کن.`,
        tag: "medar-english", kind: "en_eve", ...(sealed.length ? { sealed } : {}),
      });
      eveSent = true;
    }
  }

  if (wantPractice) {
    pushed.practice = today;
    // the night-before warning already says what's left — don't ring twice
    if (!eveSent && !practiced.has(today)) {
      const due = open.filter((c: any) => c.day <= today);
      const sealed: Sealed[] = [];
      out.push(due.length
        ? {
          title: "انگلیسی — فقط همین یه ریز کار",
          body: `«${sealedText(sealed, due[0].title, `english_chunks:title:${due[0].id}`, 60, "ریز کار امروز")}» — ${fa(due[0].minutes)} دقیقه${due.length > 1 ? ` (و ${fa(due.length - 1)} ریز کار دیگه)` : ""}.`,
          tag: "medar-english", kind: "en_practice", ...(sealed.length ? { sealed } : {}),
        }
        : {
          title: "انگلیسی — وقت جلسهٔ امروزه",
          body: "«شروع جلسه» رو بزن. روز سختیه؟ نسخهٔ حداقل هم حسابه.",
          tag: "medar-english", kind: "en_practice", view: "english",
        });
    }
  }

  const { error: e2 } = await sb.from("english_settings").update({ pushed }).eq("user_id", uid);
  if (e2) throw e2; // without the mark the same nudge would go out again in a minute
  return out;
}

/* ---------- استریک ----------
   The same replay as computeStreak() in index.html — keep the two in step: a
   day counts when a task, an English ریز کار, a practice session or the
   minimum version (both ticks) was done on it, every STREAK_FREEZE_EVERY active days earn a freeze (at most
   STREAK_FREEZE_MAX), a missed day spends one.
   streakWarnRun() rides the every-minute `task-reminders` cron and warns once,
   at the user's own warn_time (streak_settings, default 21:00), while today is
   still empty. Nothing is stored: the cron lands on that minute exactly once.
   The alarms after it (ring_time, ring2) are the phone's: the site hands them
   to the Android app (streakAlarms in task-reminders.js). */
const STREAK_FREEZE_EVERY = 7;
const STREAK_FREEZE_MAX = 2;
const STREAK_WARN_DEFAULT = "21:00";

async function streakState(sb: SupabaseClient, uid: string, today: string) {
  const days = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("tasks").select("date, completed_at").eq("user_id", uid).eq("done", true)
      .order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const t of data || []) {
      const day = t.completed_at ? localDayOf(t.completed_at) : t.date;
      if (day) days.add(day);
    }
    if (!data || data.length < 1000) break;
  }
  const [chunks, practice, sessions] = await Promise.all([
    sb.from("english_chunks").select("done_at").eq("user_id", uid).eq("done", true).not("done_at", "is", null),
    sb.from("english_practice").select("day").eq("user_id", uid).eq("spoke", true).eq("listened", true),
    sb.from("english_sessions").select("day").eq("user_id", uid).gt("minutes", 0),
  ]);
  if (chunks.error) throw chunks.error;
  if (practice.error) throw practice.error;
  if (sessions.error) throw sessions.error;
  for (const c of chunks.data || []) days.add(localDayOf(c.done_at));
  for (const p of practice.data || []) days.add(p.day);
  for (const x of sessions.data || []) days.add(x.day);
  let streak = 0, freezes = 0, towardFreeze = 0;
  const first = [...days].sort()[0];
  if (first && first <= today) {
    for (let day = first; day <= today; day = addDaysKey(day, 1)) {
      if (days.has(day)) {
        streak++;
        if (++towardFreeze >= STREAK_FREEZE_EVERY) {
          towardFreeze = 0;
          if (freezes < STREAK_FREEZE_MAX) freezes++;
        }
      } else if (day === today) {
        // today isn't over yet
      } else if (streak > 0 && freezes > 0) {
        freezes--;
      } else {
        streak = 0; towardFreeze = 0;
      }
    }
  }
  return { streak, freezes, doneToday: days.has(today) };
}

async function streakWarnRun(sb: SupabaseClient, prefs: Prefs) {
  const local = new Date(Date.now() + TZ_OFFSET_HOURS * 3600_000);
  const hm = local.toISOString().slice(11, 16);
  const [subs, settings] = await Promise.all([
    sb.from("push_subscriptions").select("user_id"),
    sb.from("streak_settings").select("user_id, warn_time"),
  ]);
  if (subs.error) throw subs.error;
  if (settings.error) throw settings.error;
  const warnAt = new Map((settings.data || []).map((r: any) => [r.user_id as string, r.warn_time as string]));
  const results: any[] = [];
  for (const uid of new Set((subs.data || []).map((r: any) => r.user_id as string))) {
    if ((warnAt.get(uid) || STREAK_WARN_DEFAULT) !== hm) continue;
    try {
      if (!notifyAllowed(prefs.get(uid), "streak_warn", local.toISOString().slice(0, 10))) continue;
      const d = await streakFor(sb, uid, local);
      results.push(d.length ? await sendAll(sb, uid, d, prefs.get(uid)) : { skipped: "no streak at stake" });
    } catch (e) { console.error(e); results.push({ error: String((e as any)?.message ?? e) }); }
  }
  return results;
}

async function streakFor(sb: SupabaseClient, uid: string, local: Date): Promise<Payload[]> {
  const { streak, freezes, doneToday } = await streakState(sb, uid, local.toISOString().slice(0, 10));
  if (!streak || doneToday) return [];
  const cost = freezes ? "وگرنه یه فریز خرج می‌شه" : "فریز هم نداری، وگرنه صفر می‌شه";
  return [{
    title: `زنجیرهٔ ${fa(streak)} روزه‌ت در خطره`,
    body: `امروز هنوز کاری تموم نکردی. یه کار کوچیک هم کافیه — ${cost}.`,
    tag: "medar-streak", kind: "streak_warn",
  }];
}

/* ---------- انگلیسی › تایمر «جلسهٔ امروز» ----------
   Rides the every-minute `task-reminders` cron ({action:"tasks"}). Closes a
   practice timer whose time is up — so it counts even if the app is never
   opened again — and says «جلسه تموم شد.» once. The app closes it itself when
   it's open at that moment; whichever update finds ended_at still empty rings. */
const TIMER_QUIET_AFTER_MS = 3600_000; // a timer closed hours late (cron was down) is closed quietly
async function englishTimerRun(sb: SupabaseClient, prefs: Prefs) {
  const results: any[] = [];
  const { data, error } = await sb.from("english_sessions").select("id, user_id, started_at, target_min")
    .eq("source", "timer").is("ended_at", null).not("started_at", "is", null);
  if (error) throw error;
  for (const x of data || []) {
    const end = Date.parse(x.started_at) + (x.target_min || 0) * 60_000;
    if (Date.now() < end) continue;
    const ended = new Date(end).toISOString();
    const { data: closed, error: e2 } = await sb.from("english_sessions")
      .update({ ended_at: ended, minutes: x.target_min, completed: true }).eq("id", x.id).is("ended_at", null).select("id");
    if (e2) { results.push({ error: e2.message }); continue; }
    if (!closed?.length || Date.now() - end > TIMER_QUIET_AFTER_MS || !notifyAllowed(prefs.get(x.user_id), "en_timer", localToday())) continue;
    try {
      results.push(await sendTo(sb, x.user_id, {
        title: "جلسه تموم شد.", body: `${fa(x.target_min)} دقیقه انگلیسی ثبت شد.`, tag: "medar-english-timer", kind: "en_timer", view: "english",
      }, prefs.get(x.user_id)));
    } catch (e) { results.push({ error: String((e as any)?.message ?? e) }); }
  }
  return results;
}

/* One read of everyone's «اعلان و زنگ» a run; an account without a row has everything on. */
type Prefs = Map<string, NotifyPrefs>;
async function loadPrefs(sb: SupabaseClient): Promise<Prefs> {
  const { data, error } = await sb.from("notify_prefs").select("user_id, morning_at, items, quiet_on, morning_day");
  if (error) throw error;
  return new Map((data || []).map((r: any) => [r.user_id as string, r]));
}
async function pushUsers(sb: SupabaseClient): Promise<string[]> {
  const { data, error } = await sb.from("push_subscriptions").select("user_id");
  if (error) throw error;
  return [...new Set((data || []).map((r: any) => r.user_id as string))];
}
async function englishRun(sb: SupabaseClient, prefs: Prefs) {
  const results: any[] = [];
  for (const uid of await pushUsers(sb)) {
    try {
      const d = await englishFor(sb, uid, prefs.get(uid));
      if (d.length) results.push(await sendAll(sb, uid, d, prefs.get(uid)));
    } catch (e) { console.error("english", e); results.push({ error: String((e as any)?.message ?? e) }); }
  }
  return results;
}
/* The morning summary and the subscriptions that ring today, once a day from morning_at on. The day is marked
   first: of two runs over the same minute only one gets the row back. */
async function morningRun(sb: SupabaseClient, prefs: Prefs) {
  const local = new Date(Date.now() + TZ_OFFSET_HOURS * 3600_000).toISOString(), today = local.slice(0, 10), hm = local.slice(11, 16);
  const results: any[] = [];
  for (const uid of await pushUsers(sb)) {
    const p = prefs.get(uid);
    if (!morningDue(p, today, hm)) continue;
    try {
      const { error: e1 } = await sb.from("notify_prefs").upsert({ user_id: uid }, { onConflict: "user_id", ignoreDuplicates: true });
      if (e1) throw e1;
      const { data: mine, error: e2 } = await sb.from("notify_prefs").update({ morning_day: today }).eq("user_id", uid)
        .or(`morning_day.is.null,morning_day.neq.${today}`).select("user_id");
      if (e2) throw e2;
      if (!mine?.length) continue;
      const d = (await digestFor(sb, uid, notifyAllowed(p, "sub", today))).filter((x) => notifyAllowed(p, x.kind, today));
      results.push(d.length ? await sendAll(sb, uid, d, p) : { skipped: "nothing today" });
    } catch (e) { console.error("morning", e); results.push({ error: String((e as any)?.message ?? e) }); }
  }
  return results;
}

async function remindersFor(sb: SupabaseClient, uid: string, today: string) {
  const start = Date.parse(today + "T00:00:00Z") - TZ_OFFSET_HOURS * 3600_000;
  const [tasks, templates] = await Promise.all([
    sb.from("tasks").select("id, title, reminder_at, reminder_kind, recurring_template_id, annual_parent_id, legacy_reminder_id").eq("user_id", uid).eq("done", false).is("shelved_at", null)
      .gte("reminder_at", new Date(start).toISOString()).lt("reminder_at", new Date(start + 86400_000).toISOString()),
    sb.from("recurring_templates").select("id, title, weekdays, reminder_time, reminder_days_before").eq("user_id", uid).eq("active", true).not("reminder_time", "is", null),
  ]);
  if (tasks.error) throw tasks.error;
  if (templates.error) throw templates.error;
  const days = [...new Set((templates.data || []).map((t: any) => turnRingingToday(t, today)).filter(Boolean))];
  let made: any[] = [];
  if (days.length) {
    const r = await sb.from("tasks").select("recurring_template_id, date").eq("user_id", uid).not("recurring_template_id", "is", null).in("date", days);
    if (r.error) throw r.error;
    made = r.data || [];
  }
  return ringingToday(tasks.data || [], templates.data || [], made, today);
}

// subRings: a subscription has its own notification on its warning day; switched off, it stays a line here
async function digestFor(sb: SupabaseClient, uid: string, subRings: boolean): Promise<Payload[]> {
  const today = localToday();
  const [rem, subs, tasks, overdue, care, careItems, repairs, maint] = await Promise.all([
    sb.from("reminders").select("id, title, kind, date, lead_days").eq("user_id", uid).eq("done", false).is("migrated_task_id", null).neq("kind", "always").not("date", "is", null),
    sb.from("subscriptions").select("id, name, cycle, next_renewal, notify_days_before").eq("user_id", uid).eq("active", true).not("next_renewal", "is", null),
    sb.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("date", today).eq("done", false).is("shelved_at", null),
    sb.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).lt("date", today).eq("done", false).is("shelved_at", null),
    sb.from("mother_care").select("remind_days, push").eq("user_id", uid).maybeSingle(),
    sb.from("mother_care_items").select("id, kind, body").eq("user_id", uid).order("created_at", { ascending: true }).order("id", { ascending: true }),
    sb.from("home_repairs").select("id, title").eq("user_id", uid).eq("urgency", "urgent").neq("status", "done").order("created_at", { ascending: true }),
    sb.from("home_maintenance").select("id, title, next_due").eq("user_id", uid).lte("next_due", addDaysKey(today, MAINT_LEAD_DAYS)),
  ]);
  for (const r of [rem, subs, tasks]) if (r.error) throw r.error;

  /* A subscription rings on its own once — named in the title — on the day
     its user chose (N days before). Every other day of its window, and an
     unrenewed recurring one, it is a line of the morning. A one-time (cycle "once")
     subscription that has ended is never mentioned again. */
  const subNotes: Payload[] = [];
  const sealed: Sealed[] = []; // the morning digest's
  const renewals = (subs.data || [])
    .map((s: any) => ({ s, n: daysUntil(s.next_renewal, today), lead: s.notify_days_before ?? 3, once: s.cycle === "once" }))
    .filter(({ n, lead, once }) => n <= lead && !(once && n < 0))
    .map((x) => {
      const { s, n, lead, once } = x;
      if (n !== lead || !subRings) return { ...x, pushed: false };
      const when = n === 0 ? "" : ` (${gregFa(s.next_renewal)})`;
      const own: Sealed[] = [];
      subNotes.push({
        title: `${once ? "پایان" : "تمدید"} ${sealedText(own, s.name, `subscriptions:name:${s.id}`, 40, "یه اشتراک")}`,
        body: once
          ? `${subLabel(n, true)}${when}.${n === 0 ? " اگه ادامه نمی‌دی، کنارش بذار." : ""}`
          : `${subLabel(n)}${when}.`,
        tag: `medar-sub-${s.id}`, kind: "sub",
        view: "subscriptions",
        ...(own.length ? { sealed: own } : {}),
      });
      return { ...x, pushed: true };
    });

  /* What waits today: the app's «سررسیدها» (dueRows, ui-today.js), the day's reminders and English. The most
     urgent are named, the rest counted; how many tasks there are is the title. */
  type Row = { line: string; rank: number; n?: number; extra?: boolean }; // extra: counted, never named
  const rows: Row[] = [];
  const taskCount = tasks.count || 0, lateCount = overdue.error ? 0 : overdue.count || 0;
  let englishLine = "";
  try { englishLine = await englishDigestLine(sb, uid, today); } catch (e) { console.error("english digest", e); }
  if (englishLine) rows.push({ line: englishLine, rank: 4 });
  // what rings today: named with its hour, so the morning already knows about it
  try {
    // «کارها» is locked (صندوق رمزدار): the title goes sealed, the phone names it
    for (const r of await remindersFor(sb, uid, today)) rows.push({ line: `${sealedText(sealed, r.title, r.aad, 40, "یه یادآوری")} — یادآوری ${fa(r.time)}`, rank: 0, n: 0 });
  } catch (e) { console.error("reminders digest", e); }
  const dated = [
    ...(rem.data || []).map((r: any) => ({ r, n: daysUntil(r.date, today) })).filter(({ r, n }) => n <= (r.lead_days || 0))
      .map(({ r, n }) => ({ n, line: `${sealedText(sealed, r.title, `reminders:title:${r.id}`, 40, "یه یادآوری")} — ${reminderLabel(r, n)}` })),
    ...renewals.filter((r) => !r.pushed).map(({ s, n, once }) => ({ n, line: `${sealedText(sealed, s.name, `subscriptions:name:${s.id}`, 40, "یه اشتراک")} — ${subLabel(n, once)}` })),
    ...(maint.error ? [] : maint.data || []).map((m: any) => {
      const n = daysUntil(m.next_due, today);
      return { n, line: `${sealedText(sealed, m.title, `home_maintenance:title:${m.id}`, 40, "یه کار دوره‌ای خونه")} — ${maintLabel(n)}` };
    }),
  ];
  // due today or late goes first; what's still coming waits behind the day's own rows
  for (const d of dated) rows.push({ ...d, rank: d.n <= 0 ? 0 : 5 });
  // «ابزارها» with «توی سررسیدها» on: one line a tool, and every entry of a list counts as a row like in the app
  try {
    const { data: tools, error } = await sb.from("tools").select("id, name, kind, until").eq("user_id", uid).eq("brief", true);
    if (error) throw error;
    for (const t of tools || []) {
      if (toolOver(t, today)) continue;
      const n = await toolCount(sb, uid, t as ToolRow, today), waits = toolWaits(t.kind, n);
      if (!waits) continue;
      rows.push({ line: `${sealedText(sealed, t.name, `tools:name:${t.id}`, 40, "یکی از ابزارها")} — ${waits}`, rank: t.kind === "list" ? 0 : 5, n: 0 });
      for (let i = 1; t.kind === "list" && i < n; i++) rows.push({ line: "", rank: 5, extra: true });
    }
  } catch (e) { console.error("tools digest", e); }
  const repairLine = repairs.error ? "" : urgentRepairsLine(repairs.data || [], sealed);
  if (repairLine) rows.push({ line: repairLine, rank: 1 });
  const item = care.error || careItems.error ? null : motherItem(care.data, careItems.data || [], today);
  const motherText = (body: string, id: string) => sealedText(sealed, body, `mother_care_items:body:${id}`, 70, "نکتهٔ امروز توی مدار");
  const motherLine = item && care.data?.push
    ? `مادر — ${item.kind === "dont" ? "نکن: " : ""}${motherText(item.body, item.id)}`
    : "";

  const named = rows.filter((r) => !r.extra).sort((a, b) => a.rank - b.rank || (a.n ?? 0) - (b.n ?? 0)).slice(0, MORNING_ROWS);
  const out: Payload[] = [];
  if (named.length || motherLine || taskCount || lateCount) {
    const lines = named.map((r) => r.line);
    const rest = rows.length - named.length;
    if (rest > 0) lines.push(`و ${fa(rest)} مورد دیگه`);
    if (motherLine) lines.push(motherLine);
    const counts = [taskCount ? `${fa(taskCount)} کار` : "", lateCount ? `${fa(lateCount)} عقب‌افتاده` : ""].filter(Boolean).join("، ");
    out.push({ title: counts ? `امروز: ${counts}` : "خلاصهٔ امروز", ...onlyUsed(lines.join("\n"), sealed), tag: "medar-digest", view: "today", kind: "morning" });
  }
  out.push(...subNotes);
  return out;
}
const MORNING_ROWS = 3;
// only the locked texts the body really names go along: a push has room for about 4 KB
function onlyUsed(body: string, sealed: Sealed[]): { body: string; sealed?: Sealed[] } {
  const used: Sealed[] = [];
  const text = body.replace(/\{\{sealed:(\d+)\}\}/g, (_m, i) => `{{sealed:${used.push(sealed[+i]) - 1}}}`);
  return { body: text, ...(used.length ? { sealed: used } : {}) };
}

/* ---------- «ابزارها» ----------
   «یادم بنداز» of a tool: once a day at its own time, a plain notification. A list says how many entries' turn
   has come, a log that today is still empty, a few ticks a day each at its own hour; nothing waiting, nothing sent.
   «زنگ»: the push is a task reminder's to the Android app (tag medar-task-…, NotifyService), which rings by it; its
   body is the name alone, like the site's own alarm for the same moment (toolAlarms, ui-tools.js), so it rings once. */
async function toolCount(sb: SupabaseClient, uid: string, t: ToolRow, today: string): Promise<number> {
  const q = sb.from("tool_entries").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("tool_id", t.id);
  const { count, error } = await (t.kind === "log" ? q.eq("on_day", today) : q.lte("on_day", today));
  if (error) throw error;
  return count || 0;
}
async function toolTicked(sb: SupabaseClient, uid: string, t: ToolRow, today: string): Promise<string[]> {
  const { data, error } = await sb.from("tool_entries").select("ticked").eq("user_id", uid).eq("tool_id", t.id).eq("on_day", today);
  if (error) throw error;
  return (data || []).flatMap((e: any) => e.ticked || []);
}
async function toolRemindRun(sb: SupabaseClient, prefs: Prefs) {
  const local = new Date(Date.now() + TZ_OFFSET_HOURS * 3600_000).toISOString(), today = local.slice(0, 10), hm = local.slice(11, 16);
  const { data, error } = await sb.from("tools").select("id, user_id, name, kind, remind_at, remind_ticks, ring, until, reminded_on, reminded_hm")
    .or("remind_at.not.is.null,remind_ticks.not.is.null");
  if (error) throw error;
  const results: any[] = [];
  for (const t of (data || []) as (ToolRow & { user_id: string })[]) {
    try {
      const rings = toolRings(t, today, hm);
      if (!rings.length) continue;
      const left = t.remind_at ? rings : ticksLeft(rings, await toolTicked(sb, t.user_id, t, today));
      const waits = t.remind_at ? toolWaits(t.kind, await toolCount(sb, t.user_id, t, today)) : ticksWait(left);
      // the minute is marked first: of two runs over the same minute only one gets the row back
      const { data: mine, error: e2 } = await sb.from("tools").update({ reminded_on: today, reminded_hm: hm }).eq("id", t.id)
        .or(`reminded_on.is.null,reminded_on.lt.${today},and(reminded_on.eq.${today},reminded_hm.lt."${rings.map((r) => r.at).sort()[0]}")`).select("id");
      if (e2) throw e2;
      const kind = `tool:${t.id}`, p = prefs.get(t.user_id);
      if (!waits || !mine?.length || !notifyAllowed(p, kind, today)) continue;
      const sealed: Sealed[] = [];
      const title = sealedText(sealed, t.name, `tools:name:${t.id}`, t.ring ? 160 : 40, "یکی از ابزارها");
      if (t.ring) {
        const hm = left[left.length - 1].at;
        results.push(await sendTo(sb, t.user_id, { title: "یادآوری", body: title, tag: `medar-task-tool-${t.id}-${hm}`, view: "tools", kind,
          at: Date.parse(`${today}T${hm}:00+03:00`), ...(sealed.length ? { sealed } : {}) }, p));
        continue;
      }
      results.push(await sendTo(sb, t.user_id, { title, body: `${waits}${t.until === today ? "؛ امروز روز آخره" : ""}.`, tag: `medar-tool-${t.id}${t.remind_at ? "" : "-" + rings[0].at}`, view: "tools", kind, ...(sealed.length ? { sealed } : {}) }, p));
    } catch (e) { console.error("tool reminder", t.id, e); results.push({ error: String((e as any)?.message ?? e) }); }
  }
  return results;
}

/* Several notifications for one account: the endpoints are read once per send,
   so a device that died on the first is already gone for the second. */
async function sendAll(sb: SupabaseClient, uid: string, payloads: Payload[], prefs?: NotifyPrefs) {
  let last = { devices: 0, sent: 0 };
  for (const p of payloads) last = await sendTo(sb, uid, p, prefs);
  return { ...last, notifications: payloads.length };
}

const LOG_DAYS = 7;
async function sendTo(sb: SupabaseClient, uid: string, { kind, ...payload }: Payload, prefs?: NotifyPrefs) {
  const message = JSON.stringify({ ...payload, ...(notifySilent(prefs, kind) ? { silent: true } : {}), title: bidi(payload.title), body: bidi(payload.body) });
  const { data: subs, error } = await sb.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", uid);
  if (error) throw error;
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        message,
        // a task reminder rings on the phone: it must not wait for the phone to wake up
        { TTL: 12 * 3600, urgency: payload.at ? "high" : "normal" },
      );
      sent++;
      await sb.from("push_subscriptions").update({ last_sent_at: new Date().toISOString() }).eq("id", s.id);
    } catch (e: any) {
      // the device unsubscribed or the browser data was cleared — this endpoint is dead for good
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await sb.from("push_subscriptions").delete().eq("id", s.id);
      } else {
        console.error("push failed", s.endpoint.slice(0, 60), e?.statusCode, e?.body ?? e?.message);
      }
    }
  }
  if (sent && kind !== "test") {
    // «چی اومد»: a note that fails must not look like a push that failed
    const { error: e2 } = await sb.from("notify_log").insert({ user_id: uid, kind });
    if (e2) console.error("notify log", e2);
    await sb.from("notify_log").delete().eq("user_id", uid).lt("at", new Date(Date.now() - LOG_DAYS * 86400_000).toISOString());
  }
  return { devices: (subs || []).length, sent };
}

/* Minute-based task reminders. Claims expire on failure; successful delivery is
   marked only after at least one device accepts the push. Stable tags keep retries
   from stacking notifications on a phone. No reminder is sent for a done task. */
function nextAnniversary(day: string, today: string): string {
  let date=day;
  do {
    const [y,m,d]=date.split("-").map(Number), j=jalaali.toJalaali(y,m,d);
    const jy=j.jy+1, jd=Math.min(j.jd,jalaali.jalaaliMonthLength(jy,j.jm));
    const g=jalaali.toGregorian(jy,j.jm,jd);
    date=String(g.gy)+"-"+String(g.gm).padStart(2,"0")+"-"+String(g.gd).padStart(2,"0");
  } while(date<=today);
  return date;
}
async function taskReminderRun(sb: SupabaseClient, prefs: Prefs) {
  const today=localToday();
  const {data: annual,error: annualError}=await sb.from("tasks").select("id,date")
    .eq("done",true).eq("reminder_kind","yearly").eq("annual_renewed",false).not("date","is",null);
  if(annualError) throw annualError;
  // one row that fails here must not hold up every reminder after it — log it and go on
  for(const task of annual || []) {
    const {error}=await sb.rpc("renew_annual_task",{p_task_id:task.id,p_next_date:nextAnniversary(task.date,today)});
    if(error) console.error("renew annual task",task.id,error);
  }
  // Create a recurring occurrence when its alarm becomes due, even with the app closed.
  const {data: templates,error: tplError}=await sb.from("recurring_templates").select("id,weekdays,reminder_time,reminder_days_before")
    .eq("active",true).not("reminder_time","is",null);
  if(tplError) throw tplError;
  for(const tpl of templates || []) {
    const day=addDaysKey(today,tpl.reminder_days_before || 0);
    if(!(tpl.weekdays || []).includes(weekdayOf(day))) continue;
    const at=new Date(today+"T"+tpl.reminder_time.slice(0,5)+":00+03:00").toISOString();
    if(Date.parse(at)>Date.now()) continue;
    const {error}=await sb.rpc("create_reminded_recurring_task",{p_template_id:tpl.id,p_day:day,p_at:at});
    if(error) console.error("recurring reminder occurrence",tpl.id,error);
  }
  const {data: devices,error}=await sb.from("push_subscriptions").select("user_id");
  if(error) throw error;
  const results=[];
  for(const uid of new Set((devices || []).map((s: any)=>s.user_id as string))) {
    const {data: tasks,error: claimError}=await sb.rpc("claim_task_reminders",{p_user_id:uid});
    if(claimError){results.push({error:claimError.message});continue;}
    for(const task of tasks || []) {
      try {
        // Recheck immediately before delivery: completion or rescheduling cancels a claim.
        const {data: current,error: checkError}=await sb.from("tasks").select("done,reminder_at,reminder_claimed_at").eq("id",task.id).maybeSingle();
        if(checkError) throw checkError;
        if(!current || current.done || current.reminder_at!==task.reminder_at || current.reminder_claimed_at!==task.reminder_claimed_at) continue;
        // switched off in «اعلان و زنگ»: dealt with quietly, so turning it back on doesn't bring the old ones
        const quiet=!notifyAllowed(prefs.get(uid),"task",today);
        // the title is locked (صندوق رمزدار): it goes sealed and the phone opens it with its own key
        const sealed: Sealed[] = [];
        const body=sealedText(sealed,task.title,taskTitleAads(task),160,"یه کار");
        const delivered=quiet ? {devices:0,sent:0} : await sendTo(sb,uid,{title:"یادآوری کار",kind:"task",body,tag:"medar-task-"+task.id,at:Date.parse(task.reminder_at),...(sealed.length ? { sealed } : {})},prefs.get(uid));
        if(quiet || delivered.sent>0){
          const {error: markError}=await sb.from("tasks").update({reminder_sent_at:new Date().toISOString(),reminder_claimed_at:null})
            .eq("id",task.id).eq("reminder_at",task.reminder_at).eq("reminder_claimed_at",task.reminder_claimed_at).eq("done",false);
          if(markError) throw markError;
        } else {
          await sb.from("tasks").update({reminder_claimed_at:null}).eq("id",task.id).eq("reminder_claimed_at",task.reminder_claimed_at);
        }
        results.push(delivered);
      } catch(e){console.error("task reminder failed",task.id,e);results.push({error:String(e)});}
    }
  }
  return {annualRenewed:(annual || []).length,results};
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    let action = "";
    try { action = (await req.json())?.action || action; } catch (_e) { /* no body */ }

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const keys = await vapidKeys(sb);
    webpush.setVapidDetails(VAPID_SUBJECT, keys.publicKey, keys.privateKey);

    const cronSecret = req.headers.get("x-cron-secret");
    if (cronSecret) {
      const { data: ok } = await sb.rpc("check_cron_secret", { s: cronSecret });
      if (!ok) return json({ error: "unauthorized" }, 401);
      if (action !== "tasks") return json({ error: "unknown action" }, 400);
      // not readable for a moment: better everything than nothing
      const prefs = await loadPrefs(sb).catch((e) => { console.error("notify prefs", e); return new Map() as Prefs; });
      const out: Record<string, unknown> = {};
      // each part stands alone: task reminders failing must not leave a practice timer open or the morning unsent
      const parts: [string, (sb: SupabaseClient, prefs: Prefs) => Promise<unknown>][] = [["tasks", taskReminderRun], ["morning", morningRun], ["english", englishRun],
        ["englishTimers", englishTimerRun], ["streakWarn", streakWarnRun], ["tools", toolRemindRun]];
      for (const [name, run] of parts) {
        try { out[name] = await run(sb, prefs); } catch (e) { console.error(name, e); out[name] = { error: String((e as any)?.message ?? e) }; }
      }
      return json(out);
    }

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return json({ error: "برای این کار باید وارد حسابت شده باشی." }, 401);

    if (action === "publicKey") return json({ publicKey: keys.publicKey });
    if (action === "test") {
      return json(await sendTo(sb, user.id, { title: "مدار", body: "اعلان‌ها روشنه ✓", tag: "medar-test", kind: "test" }));
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as any)?.message ?? e) }, 500);
  }
});
