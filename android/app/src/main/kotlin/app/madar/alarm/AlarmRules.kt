package app.madar.alarm

import kotlin.math.abs

/** A reminder that is to ring: what it says, and when (epoch ms). */
data class Reminder(val title: String, val at: Long)

/**
 * Which reminders ring, and when. A reminder reaches the phone twice: in the site's snapshot (so it
 * rings on time, offline too) and as the push the server sends at its time (so one made a few minutes
 * ago somewhere else rings too). It rings once. Nothing of Android here: AlarmRulesTest runs it.
 */
object AlarmRules {
  /** The phone was off, or heard of it late: within this a reminder still rings, after it never does. */
  const val LATE_MS = 6 * 3600_000L

  /** Two reports of one reminder are no further apart than this. */
  const val SAME_MS = 90_000L

  private val MARKS = Regex("[\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]")

  /** A title without the direction marks the server and the service worker put into it. */
  fun plain(s: CharSequence?): String = s?.toString().orEmpty().replace(MARKS, "").trim()

  fun sameTitle(a: String, b: String): Boolean {
    val x = plain(a)
    val y = plain(b)
    if (x == y) return true
    // the push cuts a long title and ends it with «…»
    fun cut(long: String, short: String) = short.length > 100 && short.endsWith("…") && long.startsWith(short.dropLast(1))
    return cut(x, y) || cut(y, x)
  }

  fun among(list: List<Reminder>, r: Reminder) = list.any { sameTitle(it.title, r.title) && abs(it.at - r.at) <= SAME_MS }

  private fun waiting(items: List<Reminder>, rung: List<Reminder>, now: Long) =
    items.filter { it.at > now - LATE_MS && !among(rung, it) }

  /** What starts ringing now, earliest first; one reminder reported twice is one. */
  fun due(items: List<Reminder>, rung: List<Reminder>, now: Long): List<Reminder> {
    val out = ArrayList<Reminder>()
    for (r in waiting(items, rung, now).filter { it.at <= now + 1000 }.sortedBy { it.at }) if (!among(out, r)) out += r
    return out
  }

  /** The next moment to wake up for, or null when there is none. */
  fun next(items: List<Reminder>, rung: List<Reminder>, now: Long): Long? = waiting(items, rung, now).minOfOrNull { it.at }
}
