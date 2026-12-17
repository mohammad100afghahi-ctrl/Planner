package app.madar.lock

import android.content.Context
import androidx.core.content.edit
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters

/**
 * «اول انگلیسی»: on a practice day the phone stays as in «قفل کل گوشی» (what's open in it stays open)
 * until today's English is done: the English page's goal for the day, counted by this phone's own
 * clock (LockClock) from the timer started in Madar on this phone. The page only says start and stop,
 * so a manual entry, the minimum version or a timer on another device never open it. Days run
 * 07:00 → 07:00, like the English page's. Once the goal is reached the day stays open.
 *
 * The page can't loosen it: a lower goal waits for «off» (with the password), and a new rest day
 * counts from the next Saturday, so moving it never frees more than one day a week.
 *
 * [State.top]: only the [State.count] apps used most lately are closed (Usage), not the whole phone.
 * Going from everything to those, or to fewer of them, loosens, so it takes the password like «off»
 * ([scopeLoosens]); back to everything or to more of them is free.
 */
object English {
  private const val KEY = "english"
  private const val DAY_START_H = 7L
  const val NONE = -1

  /** [rest]: the weekly rest day in the page's getDay() order (0 = Sunday … 5 = Friday, 6 = Saturday). */
  data class State(
    val on: Boolean = false,
    val goal: Int = 30,
    val rest: Int = 5,
    /** a new rest day, from the Saturday [restFrom] on */
    val restNext: Int = NONE,
    val restFrom: String = "",
    /** minutes timed on this phone on the app day [day] */
    val day: String = "",
    val doneMs: Long = 0,
    /** the timer running now (LockClock time it started at; 0 = none), how long it runs, its app day */
    val runAt: Long = 0,
    val runMs: Long = 0,
    val runDay: String = "",
    /** the day the goal was reached on: open till its end, whatever the goal does after */
    val openDay: String = "",
    /** close only the most used apps (Usage.top), not everything; how many of them (one of Usage.COUNTS) */
    val top: Boolean = false,
    val count: Int = Usage.TOP,
  )

  // ---- the rules, on plain values (EnglishTest)

  fun appDay(now: Long, zone: ZoneId): LocalDate =
    Instant.ofEpochMilli(now).atZone(zone).minusHours(DAY_START_H).toLocalDate()

  fun weekday(d: LocalDate) = d.dayOfWeek.value % 7

  fun saturday(d: LocalDate): LocalDate = d.with(TemporalAdjusters.previousOrSame(DayOfWeek.SATURDAY))

  fun restOn(s: State, d: LocalDate): Int =
    if (s.restNext != NONE && s.restFrom.isNotEmpty() && !saturday(d).isBefore(LocalDate.parse(s.restFrom))) s.restNext else s.rest

  fun isRest(s: State, d: LocalDate) = restOn(s, d) == weekday(d)

  private fun running(s: State, now: Long) = s.runAt > 0 && now - s.runAt < s.runMs

  /** A timer that has run its time is added to its day; a waiting rest day whose week has come takes over. */
  fun settle(s: State, now: Long, zone: ZoneId): State {
    var n = s
    if (n.runAt > 0 && now - n.runAt >= n.runMs) n = add(n, n.runDay, n.runMs).copy(runAt = 0, runMs = 0, runDay = "")
    val today = appDay(now, zone)
    if (n.restNext != NONE && n.restFrom.isNotEmpty() && !saturday(today).isBefore(LocalDate.parse(n.restFrom))) {
      n = n.copy(rest = n.restNext, restNext = NONE, restFrom = "")
    }
    if (n.on && n.openDay != today.toString() && doneMs(n, now, zone) >= n.goal * 60_000L) n = n.copy(openDay = today.toString())
    return n
  }

  private fun add(s: State, day: String, ms: Long): State = when {
    day.isEmpty() || ms <= 0 -> s
    day == s.day -> s.copy(doneMs = s.doneMs + ms)
    day > s.day -> s.copy(day = day, doneMs = ms)
    else -> s // a day already gone by
  }

  /** Today's minutes so far, in ms: the ones timed and the timer running now. */
  fun doneMs(s: State, now: Long, zone: ZoneId): Long {
    val today = appDay(now, zone).toString()
    val base = if (s.day == today) s.doneMs else 0
    val run = if (s.runAt > 0 && s.runDay == today) (now - s.runAt).coerceIn(0, s.runMs) else 0
    return base + run
  }

  fun closed(s: State, now: Long, zone: ZoneId): Boolean {
    if (!s.on) return false
    val today = appDay(now, zone)
    return s.openDay != today.toString() && !isRest(s, today) && doneMs(s, now, zone) < s.goal * 60_000L
  }

  fun turnOn(s: State, goal: Int, rest: Int, top: Boolean, count: Int, now: Long, zone: ZoneId) =
    settle(s.copy(on = true, goal = goal, rest = rest, restNext = NONE, restFrom = "", openDay = "", top = top, count = count), now, zone)

  /** Would closing only the [count] most used apps (or everything, ![top]) let more through than [s] does now? */
  fun scopeLoosens(s: State, top: Boolean, count: Int) = s.on && top && (!s.top || count < s.count)

  /** What the page knows of the English page now: more minutes count at once, fewer wait for «off»; a rest day, from next week. */
  fun sync(s: State, goal: Int, rest: Int, now: Long, zone: ZoneId): State {
    if (!s.on) return s.copy(goal = goal, rest = rest, restNext = NONE, restFrom = "")
    val today = appDay(now, zone)
    var n = if (goal > s.goal) s.copy(goal = goal) else s
    n = when (rest) {
      // the day in force this week (a waiting change whose week has come, too) becomes the rest day itself
      restOn(n, today) -> n.copy(rest = rest, restNext = NONE, restFrom = "")
      n.restNext -> n
      else -> n.copy(restNext = rest, restFrom = saturday(today).plusDays(7).toString())
    }
    return settle(n, now, zone)
  }

  fun start(s: State, minutes: Int, now: Long, zone: ZoneId): State {
    val n = settle(s, now, zone)
    if (running(n, now)) return n
    return n.copy(runAt = now, runMs = minutes * 60_000L, runDay = appDay(now, zone).toString())
  }

  /** «توقف»: the minutes run so far count, the rest of the timer doesn't. */
  fun stop(s: State, now: Long, zone: ZoneId): State {
    val n = settle(s, now, zone)
    if (n.runAt == 0L) return n
    return settle(add(n, n.runDay, (now - n.runAt).coerceIn(0, n.runMs)).copy(runAt = 0, runMs = 0, runDay = ""), now, zone)
  }

  // ---- on this phone (LockStore's file, like the rest of the lock)

  @Volatile private var cached: State? = null

  fun load(c: Context): State = cached ?: read(c).also { cached = it }

  private fun read(c: Context): State {
    val o = runCatching { JSONObject(LockStore.prefs(c).getString(KEY, null) ?: return State()) }.getOrNull() ?: return State()
    return State(
      o.optBoolean("on"), o.optInt("goal", 30), o.optInt("rest", 5), o.optInt("restNext", NONE), o.optString("restFrom"),
      o.optString("day"), o.optLong("doneMs"), o.optLong("runAt"), o.optLong("runMs"), o.optString("runDay"), o.optString("openDay"),
      o.optBoolean("top"), o.optInt("count", Usage.TOP).takeIf { it in Usage.COUNTS } ?: Usage.TOP,
    )
  }

  private fun save(c: Context, s: State) {
    if (s == cached) return
    val o = JSONObject().put("on", s.on).put("goal", s.goal).put("rest", s.rest).put("restNext", s.restNext).put("restFrom", s.restFrom)
      .put("day", s.day).put("doneMs", s.doneMs).put("runAt", s.runAt).put("runMs", s.runMs).put("runDay", s.runDay).put("openDay", s.openDay)
      .put("top", s.top).put("count", s.count)
    LockStore.prefs(c).edit { putString(KEY, o.toString()) }
    cached = s
    LockService.poke()
  }

  private fun change(c: Context, f: (State, Long, ZoneId) -> State): State {
    val n = f(load(c), LockClock.now(c), LockClock.zone(c))
    save(c, n)
    return n
  }

  fun now(c: Context): State = change(c) { s, now, zone -> settle(s, now, zone) }

  fun closed(c: Context, now: Long): Boolean {
    val s = load(c)
    return s.on && closed(s, now, LockClock.zone(c))
  }

  fun on(c: Context, goal: Int, rest: Int, top: Boolean, count: Int) =
    change(c) { s, now, zone -> turnOn(s, goal, rest, top, count, now, zone) }

  fun setScope(c: Context, top: Boolean, count: Int) = change(c) { s, now, zone -> settle(s.copy(top = top, count = count), now, zone) }

  /** While today's English waits: does it close [pkg] (one that isn't open anyway in «قفل کل گوشی»)? */
  fun closes(c: Context, pkg: String): Boolean = load(c).let { s -> !s.top || Usage.top(c, s.count)?.contains(pkg) ?: true }

  fun off(c: Context) = change(c) { s, _, _ -> s.copy(on = false, restNext = NONE, restFrom = "", openDay = "") }

  fun sync(c: Context, goal: Int, rest: Int) = change(c) { s, now, zone -> sync(s, goal, rest, now, zone) }

  fun start(c: Context, minutes: Int) = change(c) { s, now, zone -> start(s, minutes, now, zone) }

  fun stop(c: Context) = change(c) { s, now, zone -> stop(s, now, zone) }

  /** For the page and the widget. */
  fun info(c: Context): JSONObject {
    val s = now(c)
    val now = LockClock.now(c)
    val zone = LockClock.zone(c)
    val today = appDay(now, zone)
    val o = JSONObject().put("on", s.on).put("goal", s.goal).put("rest", s.rest)
      .put("doneMin", doneMs(s, now, zone) / 60_000).put("restToday", isRest(s, today)).put("closed", closed(s, now, zone))
      .put("running", running(s, now)).put("top", s.top).put("count", s.count)
    if (running(s, now)) o.put("runEndsAt", s.runAt + s.runMs)
    if (s.restNext != NONE) o.put("restNext", s.restNext).put("restFrom", s.restFrom)
    return o
  }
}
