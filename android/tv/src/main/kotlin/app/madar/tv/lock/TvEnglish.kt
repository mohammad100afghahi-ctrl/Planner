package app.madar.tv.lock

import android.content.Context
import androidx.core.content.edit
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters

/**
 * «اول انگلیسی» on the TV: the watching apps stay closed until today's English is done. The TV
 * doesn't time anything itself: the dashboard tells it today's minutes from the English page's
 * timer (ui-tv.js tvEnglishSync; manual entries and the minimum version don't count), for the
 * TV's own app day (07:00 → 07:00, by TvClock). Once the goal is reached the day stays open.
 * As on the phone, a lower goal waits for «off» (with the password) and a new rest day counts
 * from the next Saturday.
 */
object TvEnglish {
  private const val KEY = "english"
  private const val DAY_START_H = 7L
  const val NONE = -1

  /** [rest]: the page's getDay() order (0 = Sunday … 5 = Friday, 6 = Saturday). */
  data class State(
    val on: Boolean = false,
    val goal: Int = 30,
    val rest: Int = 5,
    val restNext: Int = NONE,
    val restFrom: String = "",
    /** the minutes the dashboard last told for the app day [day] */
    val day: String = "",
    val doneMin: Int = 0,
    val openDay: String = "",
  )

  fun appDay(now: Long, zone: ZoneId): LocalDate =
    Instant.ofEpochMilli(now).atZone(zone).minusHours(DAY_START_H).toLocalDate()

  private fun weekday(d: LocalDate) = d.dayOfWeek.value % 7

  private fun saturday(d: LocalDate): LocalDate = d.with(TemporalAdjusters.previousOrSame(DayOfWeek.SATURDAY))

  private fun restOn(s: State, d: LocalDate) =
    if (s.restNext != NONE && s.restFrom.isNotEmpty() && !saturday(d).isBefore(LocalDate.parse(s.restFrom))) s.restNext else s.rest

  fun isRest(s: State, d: LocalDate) = restOn(s, d) == weekday(d)

  fun doneMin(s: State, now: Long, zone: ZoneId) = if (s.day == appDay(now, zone).toString()) s.doneMin else 0

  fun closed(s: State, now: Long, zone: ZoneId): Boolean {
    if (!s.on) return false
    val today = appDay(now, zone)
    return s.openDay != today.toString() && !isRest(s, today) && doneMin(s, now, zone) < s.goal
  }

  private fun settle(s: State, now: Long, zone: ZoneId): State {
    var n = s
    val today = appDay(now, zone)
    if (n.restNext != NONE && n.restFrom.isNotEmpty() && !saturday(today).isBefore(LocalDate.parse(n.restFrom))) {
      n = n.copy(rest = n.restNext, restNext = NONE, restFrom = "")
    }
    if (n.on && n.openDay != today.toString() && doneMin(n, now, zone) >= n.goal) n = n.copy(openDay = today.toString())
    return n
  }

  private fun goalAndRest(s: State, goal: Int, rest: Int, now: Long, zone: ZoneId): State {
    if (!s.on) return s.copy(goal = goal, rest = rest, restNext = NONE, restFrom = "")
    val today = appDay(now, zone)
    val n = if (goal > s.goal) s.copy(goal = goal) else s
    return when (rest) {
      // the day in force this week (a waiting change whose week has come, too) becomes the rest day itself
      restOn(n, today) -> n.copy(rest = rest, restNext = NONE, restFrom = "")
      n.restNext -> n
      else -> n.copy(restNext = rest, restFrom = saturday(today).plusDays(7).toString())
    }
  }

  /** What the dashboard says now; minutes for another day than the TV's own today are left out. */
  fun report(s: State, day: String, doneMin: Int, goal: Int, rest: Int, now: Long, zone: ZoneId): State {
    var n = goalAndRest(s, goal, rest, now, zone)
    if (day == appDay(now, zone).toString()) n = n.copy(day = day, doneMin = doneMin)
    return settle(n, now, zone)
  }

  fun turnOn(s: State, goal: Int, rest: Int, now: Long, zone: ZoneId) =
    settle(s.copy(on = true, goal = goal, rest = rest, restNext = NONE, restFrom = "", openDay = ""), now, zone)

  // ---- on this TV (TvLock's file)

  fun load(c: Context): State {
    val o = runCatching { JSONObject(TvLock.prefs(c).getString(KEY, null) ?: return State()) }.getOrNull() ?: return State()
    return State(
      o.optBoolean("on"), o.optInt("goal", 30), o.optInt("rest", 5), o.optInt("restNext", NONE), o.optString("restFrom"),
      o.optString("day"), o.optInt("doneMin"), o.optString("openDay"),
    )
  }

  private fun save(c: Context, s: State) {
    val o = JSONObject().put("on", s.on).put("goal", s.goal).put("rest", s.rest).put("restNext", s.restNext).put("restFrom", s.restFrom)
      .put("day", s.day).put("doneMin", s.doneMin).put("openDay", s.openDay)
    TvLock.prefs(c).edit { putString(KEY, o.toString()) }
    TvClock.pinZone(c)
    TvLockService.poke()
  }

  private fun change(c: Context, f: (State, Long, ZoneId) -> State): State {
    val old = load(c)
    val n = f(old, TvClock.now(c), TvClock.zone(c))
    if (n != old) save(c, n)
    return n
  }

  fun closed(c: Context, now: Long) = closed(load(c), now, TvClock.zone(c))

  fun report(c: Context, day: String, doneMin: Int, goal: Int, rest: Int) = change(c) { s, now, zone -> report(s, day, doneMin, goal, rest, now, zone) }

  fun on(c: Context, goal: Int, rest: Int) = change(c) { s, now, zone -> turnOn(s, goal, rest, now, zone) }

  fun off(c: Context) = change(c) { s, _, _ -> s.copy(on = false, restNext = NONE, restFrom = "", openDay = "") }

  fun info(c: Context): JSONObject {
    val s = change(c) { s, now, zone -> settle(s, now, zone) }
    val now = TvClock.now(c)
    val zone = TvClock.zone(c)
    val o = JSONObject().put("on", s.on).put("goal", s.goal).put("rest", s.rest).put("doneMin", doneMin(s, now, zone))
      .put("restToday", isRest(s, appDay(now, zone))).put("closed", closed(s, now, zone))
    if (s.restNext != NONE) o.put("restNext", s.restNext).put("restFrom", s.restFrom)
    return o
  }
}
