package app.madar.lock

import android.os.SystemClock

/**
 * Whether Madar's own page is on screen, as Chrome tells the app (TAB_SHOWN / TAB_HIDDEN on the
 * page's session) — not guessed from the window, whose title and task newer browsers and some
 * phones don't give out. A launch counts for a few seconds, before the browser says anything.
 */
object MadarTab {
  @Volatile private var shown = false
  @Volatile private var launchedAt = 0L

  fun shown() { shown = true }
  fun hidden() { shown = false }
  fun launching() { launchedAt = SystemClock.elapsedRealtime() }

  fun onScreen(): Boolean = shown || SystemClock.elapsedRealtime() - launchedAt < 6_000
}
