package app.madar.lock

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.text.method.PasswordTransformationMethod
import android.text.method.ScrollingMovementMethod
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.net.toUri
import app.madar.BuildConfig
import app.madar.LauncherActivity
import app.madar.R
import kotlin.concurrent.thread

/**
 * The phone's side of the site's «قفل» view: madar://lock/<what>, opened by the page.
 * Settings pages it can't open itself, and the password, which is typed here and never on
 * the page (Chrome would offer to save it, a keyboard could learn it). The sheet is drawn
 * like the site's own dialogs. No path (the icon's shortcut, the accessibility settings
 * button, the warning notification): the site, at its «قفل» view.
 */
class LockLinkActivity : Activity() {
  private val ui by lazy { Ui(this) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    when (intent?.data?.path?.trim('/').orEmpty()) {
      "a11y" -> open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
      "admin" -> open(
        Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
          .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, Guard.admin(this))
          .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, getString(R.string.lock_admin_description)),
      )
      "appinfo" -> open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:$packageName".toUri()))
      "password" -> LockOps.waiting()?.let { return askPassword(it) }
      "new-password" -> if (!LockStore.hasPassword(this)) return newPassword()
      "reset" -> if (LockStore.hasPassword(this) && LockStore.resetAt(this) == 0L) return askReset()
      // the page itself says it has no line to the phone: always from scratch
      "reconnect" -> openPage(fresh = true)
      else -> openPage()
    }
    finish()
  }

  override fun finish() {
    super.finish()
    if (Build.VERSION.SDK_INT >= 34) overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    else @Suppress("DEPRECATION") overridePendingTransition(0, 0)
  }

  private fun open(intent: Intent) {
    runCatching { startActivity(intent) }
  }

  /**
   * The page is up and connected (this activity came up in its task, in front of it): it just
   * switches to «قفل». Otherwise from scratch, the way the icon does after Chrome was gone: a fresh
   * page has a fresh line to the phone.
   */
  private fun openPage(fresh: Boolean = false) {
    // alone in the task (a launcher shortcut clears it): there's no page behind this one any more
    if (!fresh && !isTaskRoot && LockBridge.show("lock")) return
    startActivity(
      Intent(Intent.ACTION_VIEW, (BuildConfig.SITE_URL + "?view=lock").toUri(), this, LauncherActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK).putExtra(LauncherActivity.EXTRA_FRESH, true),
    )
  }

  // ---- password

  /** Shows what will be let through, written on the phone (LockOps), so nobody types the password blind. */
  private fun askPassword(waiting: LockOps.Pending) {
    // many rules at once (rules.put) make it long: it scrolls, so the field and the buttons stay on screen
    val what = ui.text(waiting.what, 13f, Ui.MUTED).apply {
      maxHeight = ui.dp(170)
      movementMethod = ScrollingMovementMethod()
    }
    val input = field("رمز")
    val error = note()
    sheet("رمز قفل", listOf(what, input, error), "باز کن", onCancel = { LockOps.pending = null }) { ok ->
      val wait = LockStore.waitMs(this)
      if (wait > 0) {
        error.show("چند بار اشتباه زدی؛ ${Fa.span(wait)} دیگه دوباره امتحان کن")
        return@sheet
      }
      ok.isEnabled = false
      val typed = input.text.toString()
      thread {
        val right = LockStore.check(this, typed)
        // only the change this sheet showed: if another took its place meanwhile, nothing runs
        val op = if (right && LockOps.pending === waiting) LockOps.runPending() else null
        runOnUiThread {
          if (right) {
            LockBridge.pushState(this, op)
            finish()
            return@runOnUiThread
          }
          ok.isEnabled = true
          input.text.clear()
          val again = LockStore.waitMs(this)
          error.show(if (again > 0) "اشتباه بود؛ ${Fa.span(again)} دیگه دوباره امتحان کن" else "اشتباهه")
        }
      }
    }
    val wait = LockStore.waitMs(this)
    if (wait > 0) error.show("چند بار اشتباه زدی؛ ${Fa.span(wait)} دیگه دوباره امتحان کن")
  }

  private fun newPassword() {
    val first = field("رمز (دست‌کم ${Fa.digits(LockStore.MIN_PASSWORD)} حرف یا عدد)")
    val second = field("دوباره همون رمز")
    val error = note()
    sheet("گوشی رو بده به کسی که رمز دستش می‌مونه", listOf(first, second, error), "ثبت رمز", onCancel = {}) { ok ->
      val pw = first.text.toString()
      when {
        pw.length < LockStore.MIN_PASSWORD -> error.show("رمز کوتاهه")
        pw != second.text.toString() -> error.show("دو تا رمز یکی نیستن")
        else -> {
          ok.isEnabled = false
          thread {
            LockStore.setPassword(this, pw)
            runOnUiThread { LockBridge.pushState(this); finish() }
          }
        }
      }
    }
  }

  /** The way out when the password is lost: a week, started only by a tap here, never by the page. */
  private fun askReset() {
    val text = ui.text("رمز ۷ روز دیگه برداشته می‌شه. تا اون موقع همه‌چیز بسته می‌مونه.", 13f, Ui.MUTED)
    sheet("رمز گم شده", listOf(text), "شروع کن", onCancel = {}) { ok ->
      ok.isEnabled = false
      thread {
        if (LockStore.resetAt(this) == 0L) LockStore.startReset(this)
        runOnUiThread { LockBridge.pushState(this); finish() }
      }
    }
  }

  // ---- the site's dialog (renderDialog on the phone): a sheet from the bottom

  private fun sheet(title: String, body: List<View>, okLabel: String, onCancel: () -> Unit, onOk: (TextView) -> Unit) {
    var closing = false
    fun cancel() {
      if (closing) return
      closing = true
      onCancel()
      finish()
    }
    val root = FrameLayout(this).apply {
      setBackgroundColor(0xB3131316.toInt()) // bg-slate-950/70
      setOnClickListener { cancel() }
    }
    val box = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      isClickable = true // taps inside don't close it
      background = GradientDrawable().apply {
        setColor(Ui.PAGE)
        val r = ui.dp(24).toFloat()
        cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
        setStroke(ui.dp(1), Ui.LINE)
      }
    }
    val head = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(ui.dp(24), ui.dp(20), ui.dp(24), ui.dp(20))
      addView(ui.text(title, 14f, Ui.WHITE, bold = true), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(ui.text("✕", 16f, SLATE_600, center = true).apply {
        contentDescription = "بستن"
        setPadding(ui.dp(8), 0, 0, 0)
        setOnClickListener { cancel() }
      })
    }
    box.addView(head)
    box.addView(View(this).apply { setBackgroundColor(Ui.LINE) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ui.dp(1)))
    val content = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(ui.dp(24), ui.dp(24), ui.dp(24), ui.dp(24))
      body.forEachIndexed { i, v -> addView(v, ui.margins(top = if (i == 0) 0 else 12)) }
    }
    box.addView(content)
    lateinit var ok: TextView
    val foot = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(ui.dp(24), 0, ui.dp(24), ui.dp(24))
      ok = button(okLabel, primary = true) { onOk(ok) }
      addView(ok, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(button("بی‌خیال", primary = false) { cancel() }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = ui.dp(12) })
    }
    box.addView(foot)
    root.addView(box, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
    root.setOnApplyWindowInsetsListener { _, insets ->
      val bottom = if (Build.VERSION.SDK_INT >= 30) {
        insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime()).bottom
      } else {
        @Suppress("DEPRECATION") insets.systemWindowInsetBottom
      }
      box.setPadding(0, 0, 0, maxOf(bottom, ui.dp(20)))
      insets
    }
    setContentView(root)
    // the site's sheet slides up over a fading backdrop
    root.alpha = 0f
    root.animate().alpha(1f).setDuration(180).start()
    box.translationY = ui.dp(320).toFloat()
    box.animate().translationY(0f).setDuration(220).start()
    (body.firstOrNull { it is EditText } as EditText?)?.let { first ->
      first.requestFocus()
      window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    }
    (body.lastOrNull { it is EditText } as EditText?)?.setOnEditorActionListener { _, id, _ ->
      if (id == EditorInfo.IME_ACTION_DONE && ok.isEnabled) onOk(ok)
      true
    }
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    LockOps.pending = null
    @Suppress("DEPRECATION") super.onBackPressed()
  }

  /** The site's inputCls: slate-900 box, slate-800 line, rounded-2xl. */
  private fun field(hint: String) = EditText(this).apply {
    this.hint = hint
    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
    imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    isSingleLine = true
    // isSingleLine resets the dots of a password field
    transformationMethod = PasswordTransformationMethod.getInstance()
    typeface = Fonts.get(this@LockLinkActivity, 400) // a password field turns monospace, hint and all
    textSize = 14f
    setTextColor(0xFFE4E4E8.toInt())
    setHintTextColor(SLATE_600)
    textDirection = View.TEXT_DIRECTION_FIRST_STRONG_RTL
    textAlignment = View.TEXT_ALIGNMENT_VIEW_START
    setPadding(ui.dp(16), ui.dp(16), ui.dp(16), ui.dp(16))
    background = GradientDrawable().apply {
      setColor(Ui.CARD)
      cornerRadius = ui.dp(16).toFloat()
      setStroke(ui.dp(1), Ui.LINE)
    }
  }

  private class Note(context: android.content.Context) : TextView(context) {
    fun show(s: String) {
      text = s
      visibility = View.VISIBLE
    }
  }

  private fun note() = Note(this).apply {
    textSize = 12f
    setTextColor(Ui.CRIMSON_TEXT)
    typeface = Fonts.get(this@LockLinkActivity, 700)
    textDirection = View.TEXT_DIRECTION_RTL
    textAlignment = View.TEXT_ALIGNMENT_VIEW_START
    visibility = View.GONE
  }

  /** dlgPrimary / dlgSecondary: rounded-xl, text-xs, font-black. */
  private fun button(label: String, primary: Boolean, onClick: () -> Unit) = ui.text(label, 12f, if (primary) Ui.WHITE else 0xFFD4D4D8.toInt(), bold = true, center = true).apply {
    gravity = Gravity.CENTER
    setPadding(ui.dp(24), ui.dp(12), ui.dp(24), ui.dp(12))
    val shape = GradientDrawable().apply {
      setColor(if (primary) Ui.CRIMSON else Ui.CARD)
      cornerRadius = ui.dp(12).toFloat()
    }
    background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), shape, null)
    isClickable = true
    isFocusable = true
    setOnClickListener { if (isEnabled) onClick() }
  }

  private companion object {
    const val SLATE_600 = 0xFFB0B0B6.toInt()
  }
}
