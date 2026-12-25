package app.madar.lock

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * Everything about the lock lives on this phone only: the rules, today's use and a salted
 * hash of the password. Nothing the service sees on screen is stored or sent anywhere.
 */
object LockStore {
  private const val RULES = "rules"
  private const val ALWAYS_OPEN = "always_open"
  private const val OPEN_UNTIL = "open_until"
  private const val LOCK_UNTIL = "lock_until"
  private const val HASH = "pw_hash"
  private const val SALT = "pw_salt"
  private const val FAILS = "pw_fails"
  private const val WAIT_UNTIL = "pw_wait_until"
  private const val RESET_AT = "pw_reset_at"
  private const val USED_DAY = "used_day"
  private const val USED = "used"
  private const val STOPS = "stops"
  private const val STORE_KNOWN = "store_known"
  private const val STORE_CLOSED = "store_closed"
  const val MIN_PASSWORD = 6
  private const val RESET_AFTER_MS = 7 * 24 * 3600_000L

  fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences("lock", Context.MODE_PRIVATE)

  // ---- rules

  @Volatile private var cached: List<Rule>? = null

  fun rules(context: Context): List<Rule> = cached ?: read(context).also { cached = it }

  private fun read(context: Context): List<Rule> {
    val arr = JSONArray(prefs(context).getString(RULES, "[]"))
    return List(arr.length()) { i ->
      val o = arr.getJSONObject(i)
      Rule(
        Kind.valueOf(o.getString("kind")), o.getString("target"), o.getString("label"),
        Mode.valueOf(o.getString("mode")), o.optInt("minutes"), o.optInt("from"), o.optInt("to"),
      )
    }
  }

  /** An edited rule keeps its place in the list; a new one goes last. */
  fun put(context: Context, rule: Rule) {
    val now = rules(context)
    save(context, if (now.any { it.key == rule.key }) now.map { if (it.key == rule.key) rule else it } else now + rule)
  }

  /** Several listed rules changed at once; one that has left the list meanwhile stays out. */
  fun putAll(context: Context, changed: List<Rule>) {
    val new = changed.associateBy { it.key }
    save(context, rules(context).map { new[it.key] ?: it })
  }

  fun remove(context: Context, rule: Rule) = save(context, rules(context).filter { it.key != rule.key })

  /** The rules the page and the widget show: an uninstalled app StoreWatch closed is still closed, just not listed. */
  fun listed(context: Context): List<Rule> =
    Stores.listed(rules(context), storeClosed(context), Phone.launchable(context).map { it.pkg }.toSet())

  private fun save(context: Context, rules: List<Rule>) {
    // «بدون نصب تازه»: what is on the phone when the first such rule is made is not new (StoreWatch)
    val wasNoInstall = LockStore.rules(context).any { it.mode == Mode.NO_INSTALL }
    val isNoInstall = rules.any { it.mode == Mode.NO_INSTALL }
    if (isNoInstall && !wasNoInstall) setStoreKnown(context, Phone.launchable(context).map { it.pkg }.toSet())
    if (!isNoInstall && wasNoInstall) setStoreKnown(context, emptySet())
    val arr = JSONArray()
    rules.forEach {
      arr.put(
        JSONObject().put("kind", it.kind.name).put("target", it.target).put("label", it.label)
          .put("mode", it.mode.name).put("minutes", it.minutes).put("from", it.from).put("to", it.to),
      )
    }
    prefs(context).edit { putString(RULES, arr.toString()) }
    cached = rules
    LockService.poke()
  }

  /** The apps a NO_INSTALL store can't newly install any more: on the phone when the mode was chosen, or already handled. */
  fun storeKnown(context: Context): Set<String> = prefs(context).getStringSet(STORE_KNOWN, emptySet()).orEmpty().toSet()

  fun setStoreKnown(context: Context, packages: Set<String>) = prefs(context).edit { putStringSet(STORE_KNOWN, packages) }

  /** The apps StoreWatch closed itself (not the user): their row isn't listed while they are uninstalled. */
  fun storeClosed(context: Context): Set<String> = prefs(context).getStringSet(STORE_CLOSED, emptySet()).orEmpty().toSet()

  fun setStoreClosed(context: Context, packages: Set<String>) = prefs(context).edit { putStringSet(STORE_CLOSED, packages) }

  /** A rule the user changed or removed is theirs from then on, listed like any other. */
  fun yours(context: Context, rule: Rule) {
    val closed = storeClosed(context)
    if (rule.kind == Kind.APP && rule.target in closed) setStoreClosed(context, closed - rule.target)
  }

  // ---- whole-phone lock and what stays open in it

  fun alwaysOpen(context: Context): Set<String> = prefs(context).getStringSet(ALWAYS_OPEN, emptySet()).orEmpty().toSet()

  fun setAlwaysOpen(context: Context, packages: Set<String>) {
    prefs(context).edit { putStringSet(ALWAYS_OPEN, packages) }
    LockService.poke()
  }

  fun lockUntil(context: Context) = prefs(context).getLong(LOCK_UNTIL, 0)

  fun setLockUntil(context: Context, at: Long) {
    prefs(context).edit { putLong(LOCK_UNTIL, at) }
    LockService.poke()
  }

  /** Opened for a while with the password. */
  fun openUntil(context: Context) = prefs(context).getLong(OPEN_UNTIL, 0)

  fun setOpenUntil(context: Context, at: Long) {
    prefs(context).edit { putLong(OPEN_UNTIL, at) }
    LockService.poke()
  }

  // ---- today's use (for daily limits)

  private fun today(context: Context): String = LockClock.day(context, LockClock.now(context)).toString()

  private fun usedMap(context: Context): JSONObject {
    val p = prefs(context)
    if (p.getString(USED_DAY, null) != today(context)) return JSONObject()
    return JSONObject(p.getString(USED, "{}").orEmpty())
  }

  fun used(context: Context, key: String): Long = usedMap(context).optLong(key)

  fun addUse(context: Context, keys: Collection<String>, ms: Long) {
    if (keys.isEmpty() || ms <= 0) return
    val map = usedMap(context)
    keys.forEach { map.put(it, map.optLong(it) + ms) }
    prefs(context).edit { putString(USED_DAY, today(context)); putString(USED, map.toString()) }
  }

  fun stopsToday(context: Context): Int = used(context, STOPS).toInt()

  fun countStop(context: Context) = addUse(context, listOf(STOPS), 1)

  // ---- password

  fun hasPassword(context: Context) = prefs(context).contains(HASH)

  /** The lock only holds on to itself once someone has the password and there is something to hold. */
  fun guarded(context: Context) = hasPassword(context)

  fun setPassword(context: Context, password: String) {
    val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
    prefs(context).edit {
      putString(SALT, b64(salt)); putString(HASH, b64(hash(password, salt)))
      remove(FAILS); remove(WAIT_UNTIL); remove(RESET_AT)
    }
    LockClock.pinZone(context)
    LockService.poke()
  }

  fun clearPassword(context: Context) {
    prefs(context).edit { listOf(HASH, SALT, FAILS, WAIT_UNTIL, RESET_AT, LOCK_UNTIL).forEach { remove(it) } }
    LockService.poke()
  }

  /** Millis to wait before another try (after wrong ones), 0 = go ahead. */
  fun waitMs(context: Context) = (prefs(context).getLong(WAIT_UNTIL, 0) - LockClock.now(context)).coerceAtLeast(0)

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
    p.edit { putInt(FAILS, fails); if (wait > 0) putLong(WAIT_UNTIL, LockClock.now(context) + wait) }
    return false
  }

  private fun hash(password: String, salt: ByteArray): ByteArray {
    val spec = PBEKeySpec(password.toCharArray(), salt, 120_000, 256)
    return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
  }

  private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)

  // ---- lost password: falls away after a week, so nobody stays locked out for good

  fun resetAt(context: Context) = prefs(context).getLong(RESET_AT, 0)

  fun startReset(context: Context) = prefs(context).edit { putLong(RESET_AT, LockClock.now(context) + RESET_AFTER_MS) }

  fun cancelReset(context: Context) = prefs(context).edit { remove(RESET_AT) }

  /** Only network time counts here: otherwise setting the date ahead would skip the week. */
  fun finishResetIfDue(context: Context): Boolean {
    val at = resetAt(context)
    val now = LockClock.networkNow() ?: return false
    if (at == 0L || now < at) return false
    clearPassword(context)
    return true
  }
}
