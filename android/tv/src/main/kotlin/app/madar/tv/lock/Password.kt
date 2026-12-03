package app.madar.tv.lock

import android.app.Activity
import android.app.AlertDialog
import android.text.InputType
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
import app.madar.tv.R

/**
 * The only place the lock's password is typed: the app's own dialog, never the web page (the
 * phone's rule). Each loosening asks on its own and says exactly what it lets through, so whoever
 * holds the password sees what they're agreeing to. Without a password nothing is asked.
 */
object Password {

  private fun field(a: Activity, hint: Int) = EditText(a).apply {
    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
    setHint(hint)
    textDirection = View.TEXT_DIRECTION_LTR
    typeface = Fonts.get(a, 500)
  }

  private fun box(a: Activity, message: String, vararg views: View): LinearLayout {
    val ui = Ui(a)
    return LinearLayout(a).apply {
      orientation = LinearLayout.VERTICAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      setPadding(ui.dp(24), ui.dp(8), ui.dp(24), 0)
      if (message.isNotEmpty()) addView(ui.text(message, 15f, Ui.MUTED, weight = 500))
      views.forEach { addView(it, ui.margins(top = 12)) }
    }
  }

  private fun dialog(a: Activity, title: Int, body: View) = AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert)
    .setTitle(title).setView(body)

  private fun AlertDialog.rtl() = apply {
    setOnShowListener { window?.decorView?.layoutDirection = View.LAYOUT_DIRECTION_RTL }
  }

  private fun waitNote(a: Activity, ms: Long) {
    AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert)
      .setTitle(R.string.pw_title).setMessage(a.getString(R.string.pw_wait, Fa.span(ms)))
      .setPositiveButton(R.string.ok, null).create().rtl().show()
  }

  /** [what] is shown as it is: «با این رمز …» — the exact thing that opens. */
  fun ask(a: Activity, what: String, onOk: () -> Unit) {
    if (!TvLock.guarded(a)) return onOk()
    TvLock.waitMs(a).takeIf { it > 0 }?.let { return waitNote(a, it) }
    val pw = field(a, R.string.pw_hint)
    val error = Ui(a).text("", 13f, Ui.CRIMSON_TEXT, weight = 700)
    val d = dialog(a, R.string.pw_title, box(a, a.getString(R.string.pw_what, what), pw, error))
      .setPositiveButton(R.string.pw_open, null)
      .setNegativeButton(R.string.cancel, null)
      .setNeutralButton(R.string.pw_lost, null)
      .create()
    d.setOnShowListener {
      d.window?.decorView?.layoutDirection = View.LAYOUT_DIRECTION_RTL
      pw.requestFocus()
      d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        if (TvLock.check(a, pw.text.toString())) {
          d.dismiss()
          onOk()
          return@setOnClickListener
        }
        pw.text.clear()
        val wait = TvLock.waitMs(a)
        if (wait > 0) {
          d.dismiss()
          waitNote(a, wait)
        } else {
          error.text = a.getString(R.string.pw_wrong)
        }
      }
      d.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener { d.dismiss(); lost(a) }
    }
    d.show()
  }

  /** A new password (the person who holds it types it); changing one asks for the old one first. */
  fun set(a: Activity, onDone: () -> Unit) {
    if (TvLock.hasPassword(a)) return ask(a, a.getString(R.string.pw_change_what)) { choose(a, onDone) }
    choose(a, onDone)
  }

  private fun choose(a: Activity, onDone: () -> Unit) {
    val one = field(a, R.string.pw_new)
    val two = field(a, R.string.pw_again)
    val error = Ui(a).text("", 13f, Ui.CRIMSON_TEXT, weight = 700)
    val d = dialog(a, R.string.pw_set_title, box(a, a.getString(R.string.pw_set_text, Fa.digits(TvLock.MIN_PASSWORD)), one, two, error))
      .setPositiveButton(R.string.pw_save, null)
      .setNegativeButton(R.string.cancel, null)
      .create()
    d.setOnShowListener {
      d.window?.decorView?.layoutDirection = View.LAYOUT_DIRECTION_RTL
      one.requestFocus()
      d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        val p = one.text.toString()
        error.text = when {
          p.length < TvLock.MIN_PASSWORD -> a.getString(R.string.pw_short, Fa.digits(TvLock.MIN_PASSWORD))
          p != two.text.toString() -> a.getString(R.string.pw_mismatch)
          else -> {
            TvLock.setPassword(a, p)
            d.dismiss()
            onDone()
            ""
          }
        }
      }
    }
    d.show()
  }

  /** Lost password: it falls away a week after this, so nobody stays locked out for good. */
  fun lost(a: Activity, onChange: () -> Unit = {}) {
    val at = TvLock.resetAt(a)
    val b = AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle(R.string.pw_lost)
    if (at == 0L) {
      b.setMessage(R.string.pw_lost_text)
        .setPositiveButton(R.string.pw_lost_start) { _, _ -> TvLock.startReset(a); onChange() }
        .setNegativeButton(R.string.cancel, null)
    } else {
      b.setMessage(a.getString(R.string.pw_lost_running, Fa.span(at - TvClock.now(a))))
        .setPositiveButton(R.string.ok, null)
        .setNegativeButton(R.string.pw_lost_cancel) { _, _ -> TvLock.cancelReset(a); onChange() }
    }
    b.create().rtl().show()
  }
}
