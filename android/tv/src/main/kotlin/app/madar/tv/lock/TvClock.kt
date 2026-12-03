package app.madar.tv.lock

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.core.content.edit
import app.madar.tv.BuildConfig
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * A clock that moving the TV's date or time can't fool (the phone's LockClock, plus a server's
 * time): network time when Android has it (13+); otherwise the time of the last HTTPS answer from
 * the site (its Date header, learnt every hour by StayService) carried on by the uptime since; and
 * without either, the last trusted time plus the uptime. After a restart with no network it never
 * goes back.
 */
object TvClock {
  private const val WALL = "clock_wall"
  private const val ELAPSED = "clock_elapsed"
  private const val BOOT = "clock_boot"
  private const val ZONE = "clock_zone"
  private const val SERVER = "server_time"
  private const val SERVER_ELAPSED = "server_elapsed"
  private const val SERVER_BOOT = "server_boot"
  private var savedAt = 0L

  private fun boot(context: Context) = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)

  /** Time from outside the TV, or null when there's none since it was turned on. */
  fun networkNow(context: Context): Long? {
    if (Build.VERSION.SDK_INT >= 33) runCatching { SystemClock.currentNetworkTimeClock().millis() }.getOrNull()?.let { return it }
    val p = TvLock.prefs(context)
    val at = p.getLong(SERVER, 0)
    val el = p.getLong(SERVER_ELAPSED, 0)
    val elapsed = SystemClock.elapsedRealtime()
    if (at == 0L || p.getInt(SERVER_BOOT, -1) != boot(context) || elapsed < el) return null
    return at + (elapsed - el)
  }

  /** Asks the site's server for the time (any HTTPS answer carries it). Off the main thread. */
  fun learn(context: Context) {
    runCatching {
      val conn = URL(BuildConfig.SITE_URL).openConnection() as HttpURLConnection
      conn.requestMethod = "HEAD"
      conn.connectTimeout = 15_000
      conn.readTimeout = 15_000
      conn.useCaches = false
      try {
        conn.responseCode
        val date = conn.date
        if (date > 0) TvLock.prefs(context).edit {
          putLong(SERVER, date); putLong(SERVER_ELAPSED, SystemClock.elapsedRealtime()); putInt(SERVER_BOOT, boot(context))
        }
      } finally {
        conn.disconnect()
      }
    }.onFailure { Log.i("MadarLock", "no server time: ${it.message}") }
  }

  fun now(context: Context): Long {
    val prefs = TvLock.prefs(context)
    val elapsed = SystemClock.elapsedRealtime()
    val boot = boot(context)
    val wall = prefs.getLong(WALL, 0)
    val sameBoot = wall > 0 && prefs.getInt(BOOT, -1) == boot && elapsed >= prefs.getLong(ELAPSED, 0)
    val now = networkNow(context)
      ?: if (sameBoot) wall + (elapsed - prefs.getLong(ELAPSED, 0)) else maxOf(System.currentTimeMillis(), wall)
    if (!sameBoot || elapsed - savedAt > 60_000) {
      savedAt = elapsed
      prefs.edit { putLong(WALL, now); putLong(ELAPSED, elapsed); putInt(BOOT, boot) }
    }
    return now
  }

  /** The zone the lock was set up in: changing the TV's zone shifts nothing. */
  fun zone(context: Context): ZoneId {
    val saved = TvLock.prefs(context).getString(ZONE, null) ?: return ZoneId.systemDefault()
    return runCatching { ZoneId.of(saved) }.getOrDefault(ZoneId.systemDefault())
  }

  fun pinZone(context: Context) = TvLock.prefs(context).edit { putString(ZONE, ZoneId.systemDefault().id) }

  fun day(context: Context, now: Long): LocalDate = Instant.ofEpochMilli(now).atZone(zone(context)).toLocalDate()

  fun minuteOfDay(context: Context, now: Long): Int =
    Instant.ofEpochMilli(now).atZone(zone(context)).toLocalTime().let { it.hour * 60 + it.minute }
}
