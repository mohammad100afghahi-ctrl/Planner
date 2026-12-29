package app.madar.tv.lock

import android.accessibilityservice.AccessibilityService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.core.content.edit
import app.madar.tv.R
import app.madar.tv.Reminders
import app.madar.tv.TvCard

/**
 * The TV's lock (TvLock): counts the time an app the user chose is on screen, and
 *  - every [TvLock.Settings.nudgeMin] of watching in a row, a gentle card («an hour of watching»,
 *    with what's next from مدار) — not in guest mode;
 *  - 5 minutes before the day's limit or the closed hours, a card saying so;
 *  - at the limit or in the closed hours, the app goes and BlockActivity takes the screen.
 * With a password set it also keeps the settings pages that would switch it off (Guard) closed.
 * Reads the screen on the TV only; nothing is stored but today's minutes.
 */
class TvLockService : AccessibilityService() {

  private val main = Handler(Looper.getMainLooper())
  private val checkRun = Runnable { checkNow() }
  private var checkAt = Long.MAX_VALUE
  private var lastCheck = 0L
  private var lastPkg = ""
  private var runMs = 0L // watching in a row
  private var lastWatched = 0L
  private var nudges = 0
  private var warned = "" // the warning already given today (limit / hours), so it comes once
  private var blockedAt = 0L
  private var eventPkg = "" // the app of the last event, for a window that can't be read
  private var namedAt = 0L // when مدار's name was last on a settings page

  override fun onServiceConnected() {
    instance = this
    TvLock.prefs(this).edit { remove("english") } // «اول انگلیسی» is gone (1.14)
    lastCheck = SystemClock.elapsedRealtime()
    tick()
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    main.removeCallbacksAndMessages(null)
    super.onDestroy()
  }

  override fun onInterrupt() = Unit

  override fun onAccessibilityEvent(event: AccessibilityEvent) {
    val pkg = event.packageName?.toString().orEmpty()
    if (pkg.isNotEmpty()) eventPkg = pkg
    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
      if (Guard.watches(pkg)) check(250)
    } else {
      check(30)
    }
  }

  private fun check(delay: Long) {
    val at = SystemClock.uptimeMillis() + delay
    if (at >= checkAt) return
    main.removeCallbacks(checkRun)
    checkAt = at
    main.postAtTime(checkRun, at)
  }

  /** Limits run out and hours begin with nothing happening on screen. */
  private fun tick() {
    check(0)
    main.postDelayed({ tick() }, if (lastPkg in TvLock.settings(this).apps) 5_000 else 15_000)
  }

  private fun foreground(): Pair<String, AccessibilityNodeInfo?> {
    val w = runCatching { windows }.getOrNull().orEmpty()
      .filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
      .let { list -> list.firstOrNull { it.isActive } ?: list.maxByOrNull { it.layer } }
    val root = runCatching { w?.root ?: rootInActiveWindow }.getOrNull()
    return (root?.packageName?.toString().orEmpty()) to root
  }

  private fun checkNow() {
    checkAt = Long.MAX_VALUE
    TvLock.finishResetIfDue(this)
    val up = SystemClock.elapsedRealtime()
    val since = (up - lastCheck).coerceIn(0, 20_000)
    lastCheck = up
    val awake = getSystemService(PowerManager::class.java).isInteractive
    val s = TvLock.settings(this)
    // the time since the last look goes to whatever was on screen then
    if (awake && lastPkg in s.apps) {
      TvLock.addUse(this, since)
      runMs += since
      lastWatched = up
    } else if (up - lastWatched > BREAK_MS) {
      runMs = 0
      nudges = 0
    }
    val (pkg, root) = if (awake) foreground() else ("" to null)
    lastPkg = pkg
    val now = TvClock.now(this)
    val guarding = TvLock.guarded(this) && now >= TvLock.guardOffUntil(this)
    // Android 14 and later hide an accessibility service's on/off page (and the settings window as
    // soon as the remote is on that service, its switch showing beside the list) from every other
    // service: a settings window that can't be read, a moment after مدار's name was on it, is that
    if (awake && root == null && guarding && Guard.watches(eventPkg) && up - namedAt < UNREADABLE_MS) {
      return block(eventPkg, BlockActivity.TAMPER)
    }
    if (pkg.isEmpty() || pkg == packageName) return

    if (root != null && Guard.watches(pkg) && guarding) {
      val (tamper, named) = Guard.look(this, root)
      if (named) namedAt = up
      if (tamper) return block(pkg, BlockActivity.TAMPER)
    }
    if (pkg !in s.apps) return
    when (TvLock.closed(this, now)) {
      TvLock.Why.LIMIT -> return block(pkg, BlockActivity.LIMIT)
      TvLock.Why.HOURS -> return block(pkg, BlockActivity.HOURS)
      null -> Unit
    }
    cards(s, now)
  }

  private fun cards(s: TvLock.Settings, now: Long) {
    val day = TvClock.day(this, now).toString()
    val open = now < TvLock.openUntil(this)
    if (!open && s.limitMin > 0) {
      val left = s.limitMin * 60_000L - TvLock.usedMs(this)
      if (left in 1..WARN_MS && warned != "limit$day") {
        warned = "limit$day"
        return TvCard.show(this, getString(R.string.card_lock), getString(R.string.card_limit_soon, Fa.span(left)), "", R.drawable.lock_glyph_hourglass)
      }
    }
    if (!open && s.hasHours) {
      val minute = TvClock.minuteOfDay(this, now)
      val until = (s.from - minute + 1440) % 1440
      if (until in 1..(WARN_MS / 60_000) && warned != "hours$day") {
        warned = "hours$day"
        return TvCard.show(this, getString(R.string.card_lock), getString(R.string.card_hours_soon, Fa.clock(s.from)), "", R.drawable.lock_glyph_clock)
      }
    }
    if (s.nudgeMin > 0 && runMs >= (nudges + 1) * s.nudgeMin * 60_000L && !Reminders.guest(this)) {
      nudges = (runMs / (s.nudgeMin * 60_000L)).toInt()
      TvCard.show(this, getString(R.string.card_lock), getString(R.string.card_nudge, Fa.length(runMs)), Reminders.next(this), R.drawable.card_glyph_tv)
    }
  }

  private fun block(pkg: String, why: String) {
    if (BlockActivity.onScreen) return
    val t = SystemClock.elapsedRealtime()
    if (t - blockedAt < 1_500) return
    blockedAt = t
    Log.i(TAG, "block $why $pkg")
    performGlobalAction(GLOBAL_ACTION_HOME)
    main.postDelayed({ BlockActivity.open(this, pkg, why) }, 250)
  }

  companion object {
    private const val TAG = "MadarLock"
    private const val BREAK_MS = 5 * 60_000L // this long away from the watching apps starts the count over
    private const val WARN_MS = 5 * 60_000L
    private const val UNREADABLE_MS = 10_000L

    @Volatile private var instance: TvLockService? = null

    val running get() = instance != null

    /** On in the TV's accessibility settings (it may still be starting). */
    fun enabled(context: Context): Boolean {
      val me = ComponentName(context, TvLockService::class.java).flattenToString()
      val on = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
      return on.split(':').any { it.equals(me, ignoreCase = true) }
    }

    /** The rules changed: look again now. */
    fun poke() {
      instance?.let { s -> s.main.post { s.check(0) } }
    }
  }
}
