package app.madar.lock

import android.os.SystemClock

/**
 * Whether Madar's own page is on screen, as the browser tells the app (TAB_SHOWN / TAB_HIDDEN on the
 * page's session) — not guessed from the window, whose title and task newer browsers and some
 * phones don't give out. A launch counts for a few seconds, before the browser says anything.
 * Only for the browser Madar opened its page in; [LockService] forgets it as soon as no window
 * of that browser is on screen, so a browser that died without a word can't leave it on.
 */
object MadarTab {
  @Volatile private var shown = false
  @Volatile private var shownAt = 0L
  @Volatile private var launchedAt = 0L
  @Volatile var browser: String? = null

  fun shown() { shown = true; shownAt = SystemClock.elapsedRealtime() }
  fun hidden() { shown = false }
  fun launching() { launchedAt = SystemClock.elapsedRealtime() }
  fun justLaunched() = SystemClock.elapsedRealtime() - launchedAt < 6_000

  /** No window of the browser on screen: the page isn't up (after a moment for its window to come). */
  fun noBrowserWindow() {
    val now = SystemClock.elapsedRealtime()
    if (now - launchedAt > 6_000 && now - shownAt > 3_000) shown = false
  }

  fun onScreen(pkg: String): Boolean = (browser == null || browser == pkg) && (shown || justLaunched())
}
