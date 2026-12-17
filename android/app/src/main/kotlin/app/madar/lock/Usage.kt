package app.madar.lock

import android.content.Context
import androidx.core.content.edit
import org.json.JSONObject

/**
 * How long each app was on screen, counted by LockService from the windows it already looks at (no
 * usage-access permission, nothing leaves the phone): per day, the last [DAYS] days, in LockStore's file.
 * «اول انگلیسی» set to «۱۰ اپ پرکار» (English.State.top) closes the [TOP] apps used most over those
 * days, so the list follows the user: an app used less drops out of it, a new favourite comes in.
 * The essentials, the always-open apps and Madar itself are never on it (they stay open anyway).
 */
object Usage {
  private const val KEY = "usage"
  private const val SINCE = "usage_since"
  const val DAYS = 7
  const val TOP = 10

  /** Less than a day counted can't tell the usual apps: till then «اول انگلیسی» closes everything, as before. */
  const val LEARN_MS = 24 * 3600_000L

  /** An app needs at least this much in the days counted to be on the list at all. */
  private const val MIN_MS = 60_000L

  // ---- the rule, on plain values (UsageTest)

  /** The [n] apps with the most time on the days from [from] on (yyyy-MM-dd), leaving out [skip]. */
  fun rank(days: Map<String, Map<String, Long>>, from: String, skip: Set<String>, n: Int = TOP): List<String> {
    val sum = HashMap<String, Long>()
    days.filterKeys { it >= from }.values.forEach { day -> day.forEach { (pkg, ms) -> if (pkg !in skip) sum[pkg] = (sum[pkg] ?: 0) + ms } }
    return sum.filterValues { it >= MIN_MS }.entries.sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
      .take(n).map { it.key }
  }

  /** Only the last [DAYS] days are kept. */
  fun prune(days: Map<String, Map<String, Long>>, from: String) = days.filterKeys { it >= from }

  // ---- on this phone

  private val pending = HashMap<String, Long>()
  private var pendingDay = ""
  private var savedAt = 0L
  @Volatile private var days: Map<String, Map<String, Long>>? = null
  @Volatile private var top: Triple<Long, Set<String>, List<String>?>? = null // (when, always-open then, the list or null)

  /** [pkgs] were on screen for [ms] just now. Kept in memory and written a minute at a time. */
  @Synchronized
  fun add(c: Context, pkgs: Collection<String>, ms: Long) {
    if (pkgs.isEmpty() || ms <= 0) return
    val now = LockClock.now(c)
    val day = LockClock.day(c, now).toString()
    if (day != pendingDay) { save(c); pendingDay = day }
    pkgs.forEach { pending[it] = (pending[it] ?: 0) + ms }
    val prefs = LockStore.prefs(c)
    if (!prefs.contains(SINCE)) prefs.edit { putLong(SINCE, now) }
    if (now - savedAt > 60_000) save(c)
  }

  @Synchronized
  fun save(c: Context) {
    savedAt = LockClock.now(c)
    if (pending.isEmpty() || pendingDay.isEmpty()) return
    val all = load(c).toMutableMap()
    val today = (all[pendingDay] ?: emptyMap()).toMutableMap()
    pending.forEach { (pkg, ms) -> today[pkg] = (today[pkg] ?: 0) + ms }
    pending.clear()
    all[pendingDay] = today
    val kept = prune(all, firstDay(c))
    val o = JSONObject()
    kept.forEach { (d, m) -> o.put(d, JSONObject().apply { m.forEach { (pkg, ms) -> put(pkg, ms) } }) }
    LockStore.prefs(c).edit { putString(KEY, o.toString()) }
    days = kept
  }

  private fun load(c: Context): Map<String, Map<String, Long>> = days ?: run {
    val o = runCatching { JSONObject(LockStore.prefs(c).getString(KEY, null) ?: "{}") }.getOrDefault(JSONObject())
    o.keys().asSequence().associateWith { d -> o.getJSONObject(d).let { m -> m.keys().asSequence().associateWith { m.getLong(it) } } }
  }.also { days = it }

  private fun firstDay(c: Context) = LockClock.day(c, LockClock.now(c)).minusDays(DAYS - 1L).toString()

  fun learning(c: Context): Boolean {
    val since = LockStore.prefs(c).getLong(SINCE, 0)
    return since == 0L || LockClock.now(c) - since < LEARN_MS
  }

  /**
   * The apps «اول انگلیسی» closes when set to the top ten; null while it is still learning (then
   * everything is closed). Worked out again every ten minutes, or at once when the always-open list changes.
   */
  fun top(c: Context): List<String>? {
    val now = LockClock.now(c)
    val always = LockStore.alwaysOpen(c)
    top?.let { (at, was, list) -> if (now - at in 0 until 10 * 60_000 && was == always) return list }
    val list = if (learning(c)) null else synchronized(this) {
      val counted = load(c).toMutableMap()
      if (pending.isNotEmpty()) counted[pendingDay] = (counted[pendingDay] ?: emptyMap()) + pending.mapValues { (pkg, ms) -> ms + (counted[pendingDay]?.get(pkg) ?: 0) }
      rank(counted, firstDay(c), Phone.essentials(c) + always + c.packageName)
    }
    top = Triple(now, always, list)
    return list
  }
}
