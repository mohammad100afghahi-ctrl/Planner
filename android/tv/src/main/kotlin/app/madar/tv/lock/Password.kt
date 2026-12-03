package app.madar.tv.lock

import android.app.Activity
import app.madar.tv.R
import kotlin.concurrent.thread

/**
 * The only place the lock's password is typed: the app's own window (Panel), never the web page (the
 * phone's rule). Each loosening asks on its own and says exactly what it lets through, so whoever
 * holds the password sees what they're agreeing to. Without a password nothing is asked.
 * The password is checked off the main thread (PBKDF2 takes a moment on a TV); meanwhile nothing in
 * the window can be pressed again.
 */
object Password {

  private fun alive(a: Activity) = !a.isFinishing && !a.isDestroyed

  private fun waitNote(a: Activity, ms: Long) {
    lateinit var p: Panel
    p = Panel(a, R.drawable.lock_glyph_hourglass, a.getString(R.string.pw_title))
      .title(a.getString(R.string.pw_wait_title))
      .text(a.getString(R.string.pw_wait, Fa.span(ms)))
      .buttons(a.getString(R.string.ok) to { p.close() })
      .show()
  }

  /** [what] is shown as it is: «با این رمز …» — the exact thing that opens. */
  fun ask(a: Activity, what: String, onOk: () -> Unit) {
    if (!TvLock.guarded(a)) return onOk()
    TvLock.waitMs(a).takeIf { it > 0 }?.let { return waitNote(a, it) }
    lateinit var p: Panel
    p = Panel(a, R.drawable.lock_glyph_lock, a.getString(R.string.pw_title))
      .link(a.getString(R.string.pw_lost)) { p.close(); lost(a) }
      .title(a.getString(R.string.pw_what, what))
    val pw = p.field(a.getString(R.string.pw_hint))
    p.note()
    val open: () -> Unit = open@{
      val typed = pw.text.toString()
      // an empty OK is a slip of the remote, not a wrong try
      if (typed.isEmpty()) {
        pw.requestFocus()
        return@open
      }
      p.busy(true)
      thread {
        val right = TvLock.check(a, typed)
        a.runOnUiThread {
          if (!alive(a) || !p.showing) return@runOnUiThread
          p.busy(false)
          if (right) {
            p.close()
            onOk()
            return@runOnUiThread
          }
          pw.text.clear()
          val wait = TvLock.waitMs(a)
          if (wait > 0) {
            p.close()
            waitNote(a, wait)
          } else {
            p.say(a.getString(R.string.pw_wrong))
            pw.requestFocus()
          }
        }
      }
    }
    p.buttons(a.getString(R.string.pw_open) to open, a.getString(R.string.cancel) to { p.cancel() })
    p.show()
  }

  /** A new password (the person who holds it types it); changing one asks for the old one first. */
  fun set(a: Activity, onDone: () -> Unit) {
    if (TvLock.hasPassword(a)) return ask(a, a.getString(R.string.pw_change_what)) { choose(a, onDone) }
    choose(a, onDone)
  }

  private fun choose(a: Activity, onDone: () -> Unit) {
    lateinit var p: Panel
    p = Panel(a, R.drawable.lock_glyph_lock, a.getString(R.string.pw_title))
      .title(a.getString(R.string.pw_set_title))
      .text(a.getString(R.string.pw_set_text, Fa.digits(TvLock.MIN_PASSWORD)))
    val one = p.field(a.getString(R.string.pw_new), last = false)
    val two = p.field(a.getString(R.string.pw_again))
    p.note()
    val save: () -> Unit = save@{
      val pw = one.text.toString()
      if (pw.length < TvLock.MIN_PASSWORD) {
        p.say(a.getString(R.string.pw_short, Fa.digits(TvLock.MIN_PASSWORD)))
        one.requestFocus()
        return@save
      }
      if (pw != two.text.toString()) {
        p.say(a.getString(R.string.pw_mismatch))
        two.text.clear()
        two.requestFocus()
        return@save
      }
      p.busy(true)
      thread {
        TvLock.setPassword(a, pw)
        a.runOnUiThread {
          if (!alive(a)) return@runOnUiThread
          p.close()
          onDone()
        }
      }
    }
    p.buttons(a.getString(R.string.pw_save) to save, a.getString(R.string.cancel) to { p.cancel() })
    p.show()
  }

  /** Lost password: it falls away a week after this, so nobody stays locked out for good. */
  fun lost(a: Activity, onChange: () -> Unit = {}) {
    val at = TvLock.resetAt(a)
    lateinit var p: Panel
    p = Panel(a, R.drawable.lock_glyph_hourglass, a.getString(R.string.pw_lost))
    if (at == 0L) {
      p.title(a.getString(R.string.pw_lost_title))
        .text(a.getString(R.string.pw_lost_text))
        .buttons(
          a.getString(R.string.pw_lost_start) to { p.close(); TvLock.startReset(a); onChange() },
          a.getString(R.string.cancel) to { p.cancel() },
        )
    } else {
      p.title(a.getString(R.string.pw_lost_running, Fa.span(at - TvClock.now(a))))
        .text(a.getString(R.string.pw_lost_running_text))
        .buttons(
          a.getString(R.string.ok) to { p.close() },
          a.getString(R.string.pw_lost_cancel) to { p.close(); TvLock.cancelReset(a); onChange() },
        )
    }
    p.show()
  }
}
