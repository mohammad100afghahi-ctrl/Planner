package app.madar.lock

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.edit
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * A clock that moving the phone's date or time can't fool: network time when Android has
 * it (13+), otherwise the last trusted time plus the uptime since. After a restart with
 * no network it never goes back.
 */
object LockClock {
  private const val WALL = "clock_wall"
  private const val ELAPSED = "clock_elapsed"
  private const val BOOT = "clock_boot"
  private const val ZONE = "clock_zone"
  private var savedAt = 0L

  fun networkNow(): Long? =
    if (Build.VERSION.SDK_INT >= 33) runCatching { SystemClock.currentNetworkTimeClock().millis() }.getOrNull() else null

  fun now(context: Context): Long {
    val prefs = LockStore.prefs(context)
    val elapsed = SystemClock.elapsedRealtime()
    val boot = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)
    val wall = prefs.getLong(WALL, 0)
    val sameBoot = wall > 0 && prefs.getInt(BOOT, -1) == boot && elapsed >= prefs.getLong(ELAPSED, 0)
    val now = networkNow()
      ?: if (sameBoot) wall + (elapsed - prefs.getLong(ELAPSED, 0)) else maxOf(System.currentTimeMillis(), wall)
    if (!sameBoot || elapsed - savedAt > 60_000) {
      savedAt = elapsed
      prefs.edit { putLong(WALL, now); putLong(ELAPSED, elapsed); putInt(BOOT, boot) }
    }
    return now
  }

  /** The zone the lock was set up in: changing the phone's zone shifts nothing. */
  fun zone(context: Context): ZoneId {
    val prefs = LockStore.prefs(context)
    val saved = prefs.getString(ZONE, null)
    if (saved != null) return runCatching { ZoneId.of(saved) }.getOrDefault(ZoneId.systemDefault())
    return ZoneId.systemDefault()
  }

  fun pinZone(context: Context) = LockStore.prefs(context).edit { putString(ZONE, ZoneId.systemDefault().id) }

  fun day(context: Context, now: Long): LocalDate = Instant.ofEpochMilli(now).atZone(zone(context)).toLocalDate()

  fun minuteOfDay(context: Context, now: Long): Int =
    Instant.ofEpochMilli(now).atZone(zone(context)).toLocalTime().let { it.hour * 60 + it.minute }
}
