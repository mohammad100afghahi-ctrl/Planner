package app.madar.tv.lock

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import androidx.core.content.edit
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * The TV's lock, on this TV only (like the phone's LockStore: no database, no MCP, nothing sent):
 * which apps count as watching, how long a day ([limitMin]), the closed hours, a gentle nudge every
 * [nudgeMin] of watching in a row, today's watching time and a salted hash of the password. The
 * password is the one the person who holds it chose; they type it here once (Password.set).
 */
object TvLock {
  private const val APPS = "apps"
  private const val LIMIT = "limit_min"
  private const val NUDGE = "nudge_min"
  private const val FROM = "from"
  private const val TO = "to"
  private const val OPEN_UNTIL = "open_until"
  private const val GUARD_OFF_UNTIL = "guard_off_until"
  private const val HASH = "pw_hash"
  private const val SALT = "pw_salt"
  private const val FAILS = "pw_fails"
  private const val WAIT_UNTIL = "pw_wait_until"
  private const val RESET_AT = "pw_reset_at"
  private const val USED_DAY = "used_day"
  private const val USED = "used_ms"
  const val MIN_PASSWORD = 6
  private const val RESET_AFTER_MS = 7 * 24 * 3600_000L

  fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences("lock", Context.MODE_PRIVATE)

  /** [from]/[to]: minutes of the day, -1 = no closed hours. 0 minutes = off. */
  data class Settings(val apps: Set<String>, val limitMin: Int, val nudgeMin: Int, val from: Int, val to: Int) {
    val hasHours get() = from in 0..1439 && to in 0..1439 && from != to

    fun inHours(minute: Int) = hasHours && if (from < to) minute in from until to else minute >= from || minute < to

    /** Anything that lets more watching through than before; the nudge is only a reminder, so it never counts. */
    fun loosenedBy(n: Settings): Boolean {
      if (apps.any { it !in n.apps }) return true
      if (limitMin > 0 && (n.limitMin == 0 || n.limitMin > limitMin)) return true
      return hasHours && (0 until 1440).any { inHours(it) && !n.inHours(it) }
    }
  }

  fun settings(context: Context): Settings {
    val p = prefs(context)
    return Settings(
      p.getStringSet(APPS, emptySet()).orEmpty().toSet(), p.getInt(LIMIT, 0), p.getInt(NUDGE, 0), p.getInt(FROM, -1), p.getInt(TO, -1),
    )
  }

  fun save(context: Context, s: Settings) {
    prefs(context).edit {
      putStringSet(APPS, s.apps); putInt(LIMIT, s.limitMin); putInt(NUDGE, s.nudgeMin)
      putInt(FROM, if (s.hasHours) s.from else -1); putInt(TO, if (s.hasHours) s.to else -1)
    }
    TvClock.pinZone(context)
    TvLockService.poke()
  }

  // ---- opened for a while with the password (the block screen's «وقت بیشتر»)

  fun openUntil(context: Context) = prefs(context).getLong(OPEN_UNTIL, 0)

  fun setOpenUntil(context: Context, at: Long) {
    prefs(context).edit { putLong(OPEN_UNTIL, at) }
    TvLockService.poke()
  }

  /** The settings pages that could switch the lock off, let through for a while with the password. */
  fun guardOffUntil(context: Context) = prefs(context).getLong(GUARD_OFF_UNTIL, 0)

  fun setGuardOffUntil(context: Context, at: Long) = prefs(context).edit { putLong(GUARD_OFF_UNTIL, at) }

  // ---- why a watching app is closed right now, if it is

  enum class Why { LIMIT, HOURS, ENGLISH }

  fun closed(context: Context, now: Long = TvClock.now(context)): Why? {
    if (now < openUntil(context)) return null
    val s = settings(context)
    if (s.inHours(TvClock.minuteOfDay(context, now))) return Why.HOURS
    if (s.limitMin > 0 && usedMs(context) >= s.limitMin * 60_000L) return Why.LIMIT
    if (TvEnglish.closed(context, now)) return Why.ENGLISH
    return null
  }

  // ---- today's watching

  private fun today(context: Context) = TvClock.day(context, TvClock.now(context)).toString()

  fun usedMs(context: Context): Long {
    val p = prefs(context)
    return if (p.getString(USED_DAY, null) == today(context)) p.getLong(USED, 0) else 0
  }

  fun addUse(context: Context, ms: Long) {
    if (ms <= 0) return
    val used = usedMs(context) + ms
    prefs(context).edit { putString(USED_DAY, today(context)); putLong(USED, used) }
  }

  // ---- password (as the phone's: PBKDF2, a longer wait after each run of wrong tries)

  fun hasPassword(context: Context) = prefs(context).contains(HASH)

  /** Without a password the lock is the user's own word: everything can be loosened freely. */
  fun guarded(context: Context) = hasPassword(context)

  fun setPassword(context: Context, password: String) {
    val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
    prefs(context).edit {
      putString(SALT, b64(salt)); putString(HASH, b64(hash(password, salt)))
      remove(FAILS); remove(WAIT_UNTIL); remove(RESET_AT)
    }
    TvClock.pinZone(context)
    TvLockService.poke()
  }

  fun clearPassword(context: Context) {
    prefs(context).edit { listOf(HASH, SALT, FAILS, WAIT_UNTIL, RESET_AT).forEach { remove(it) } }
    TvLockService.poke()
  }

  /** Millis to wait before another try (after wrong ones), 0 = go ahead. */
  fun waitMs(context: Context) = (prefs(context).getLong(WAIT_UNTIL, 0) - TvClock.now(context)).coerceAtLeast(0)

  fun check(context: Context, password: String): Boolean {
    if (waitMs(context) > 0) return false
    val p = prefs(context)
    val salt = Base64.decode(p.getString(SALT, "") ?: "", Base64.NO_WRAP)
    val want = Base64.decode(p.getString(HASH, "") ?: "", Base64.NO_WRAP)
    if (want.isNotEmpty() && MessageDigest.isEqual(want, hash(password, salt))) {
      p.edit { remove(FAILS); remove(WAIT_UNTIL) }
      return true
    }
    val fails = p.getInt(FAILS, 0) + 1
    val wait = if (fails < 4) 0L else minOf(5 * 60_000L shl minOf(fails - 4, 8), 24 * 3600_000L)
    p.edit { putInt(FAILS, fails); if (wait > 0) putLong(WAIT_UNTIL, TvClock.now(context) + wait) }
    return false
  }

  private fun hash(password: String, salt: ByteArray): ByteArray {
    val spec = PBEKeySpec(password.toCharArray(), salt, 120_000, 256)
    return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
  }

  private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)

  // ---- lost password: falls away after a week, so nobody stays locked out for good

  fun resetAt(context: Context) = prefs(context).getLong(RESET_AT, 0)

  fun startReset(context: Context) = prefs(context).edit { putLong(RESET_AT, TvClock.now(context) + RESET_AFTER_MS) }

  fun cancelReset(context: Context) = prefs(context).edit { remove(RESET_AT) }

  /** Only time from outside counts here: otherwise setting the date ahead would skip the week. */
  fun finishResetIfDue(context: Context): Boolean {
    val at = resetAt(context)
    val now = TvClock.networkNow(context) ?: return false
    if (at == 0L || now < at) return false
    clearPassword(context)
    return true
  }
}
