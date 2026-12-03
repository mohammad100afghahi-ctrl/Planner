package app.madar.tv.lock

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import app.madar.tv.R
import app.madar.tv.TvActivity

/**
 * What the TV shows instead of a watching app at the day's limit or in the closed hours, and
 * instead of a settings page that would switch the lock off (TvLockService). مدار's page, like the
 * phone's block screen: the emblem round the app's own icon, why, and two buttons for the remote —
 * back to مدار (OK, or Back), or more time with the password (Password.ask says how much).
 */
class BlockActivity : Activity() {

  private lateinit var pkg: String
  private lateinit var why: String

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    pkg = intent.getStringExtra(EXTRA_PKG).orEmpty()
    why = intent.getStringExtra(EXTRA_WHY) ?: LIMIT
    build()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    pkg = intent.getStringExtra(EXTRA_PKG).orEmpty()
    why = intent.getStringExtra(EXTRA_WHY) ?: LIMIT
    build()
  }

  override fun onResume() {
    super.onResume()
    onScreen = true
  }

  override fun onPause() {
    super.onPause()
    onScreen = false
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() = toMadar()

  private fun toMadar() {
    TvActivity.open(this)
    finish()
  }

  private fun build() {
    val ui = Ui(this)
    val s = TvLock.settings(this)
    val icon = if (why == TAMPER) null else runCatching { packageManager.getApplicationIcon(pkg) }.getOrNull()
    val glyph = getDrawable(if (why == TAMPER) R.drawable.lock_glyph_shield else R.drawable.card_glyph_tv)
    val art = BlockArt(this, icon, glyph, getDrawable(R.drawable.lock_glyph_lock))
    val title = getString(
      when (why) {
        TAMPER -> R.string.block_tamper_title
        HOURS -> R.string.block_hours_title
        else -> R.string.block_limit_title
      },
    )
    val chip = when (why) {
      TAMPER -> getString(R.string.block_tamper_text)
      HOURS -> getString(R.string.block_hours_chip, Fa.clock(s.to))
      else -> getString(R.string.block_limit_chip, Fa.length(s.limitMin * 60_000L))
    }
    val chipGlyph = when (why) {
      TAMPER -> R.drawable.lock_glyph_shield
      HOURS -> R.drawable.lock_glyph_clock
      else -> R.drawable.lock_glyph_hourglass
    }

    val brand = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      addView(BrandMark(this@BlockActivity), LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { marginEnd = ui.dp(8) })
      addView(ui.text(getString(R.string.app_name), 18f, 0xEBFFFFFF.toInt(), weight = 900))
    }
    val titleView = ui.text(title, 30f, Ui.WHITE, center = true, weight = 900)
    val reason = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        setColor(0x298E101C)
        setStroke(ui.dp(1), 0x59F06868)
        cornerRadius = ui.dp(100).toFloat()
      }
      setPadding(ui.dp(16), ui.dp(7), ui.dp(16), ui.dp(7))
      addView(
        ImageView(this@BlockActivity).apply { setImageDrawable(getDrawable(chipGlyph)?.mutate()?.apply { setTint(Ui.CRIMSON_TEXT) }) },
        LinearLayout.LayoutParams(ui.dp(15), ui.dp(15)).apply { marginEnd = ui.dp(7) },
      )
      addView(ui.text(chip, 14f, Ui.CRIMSON_TEXT, weight = 700))
    }
    val home = button(ui, getString(R.string.block_to_madar), primary = true) { toMadar() }
    val more = button(ui, getString(if (why == TAMPER) R.string.block_open_settings else R.string.block_more), primary = false) {
      if (why == TAMPER) openSettings() else moreTime()
    }
    val buttons = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      addView(home, LinearLayout.LayoutParams(ui.dp(230), ViewGroup.LayoutParams.WRAP_CONTENT))
      addView(more, LinearLayout.LayoutParams(ui.dp(230), ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = ui.dp(14) })
    }
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      setPadding(ui.dp(48), ui.dp(30), ui.dp(48), ui.dp(30))
      addView(brand, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      addView(View(this@BlockActivity), LinearLayout.LayoutParams(1, 0, 1f))
      addView(art, LinearLayout.LayoutParams(ui.dp(210), ui.dp(210)))
      addView(titleView, ui.margins(top = 4))
      addView(reason, ui.margins(top = 14, wrap = true))
      addView(View(this@BlockActivity), LinearLayout.LayoutParams(1, 0, 1f))
      addView(buttons, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
    setContentView(FrameLayout(this).apply {
      background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Ui.PAGE, 0xFF0C0C0E.toInt()))
      addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    })
    home.requestFocus()

    // in: the emblem settles with a little overshoot, the words rise after it
    art.alpha = 0f
    art.scaleX = 0.84f
    art.scaleY = 0.84f
    art.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(560).setInterpolator(OvershootInterpolator(1.5f)).start()
    listOf(titleView, reason, buttons).forEachIndexed { i, v ->
      v.alpha = 0f
      v.translationY = ui.dp(14).toFloat()
      v.animate().alpha(1f).translationY(0f).setStartDelay(110L + 60L * i).setDuration(380).setInterpolator(DecelerateInterpolator(1.6f)).start()
    }
  }

  /** The remote moves between these; the one it's on has a crimson ring. */
  private fun button(ui: Ui, label: String, primary: Boolean, onClick: () -> Unit): TextView {
    fun shape(fill: Int, line: Int, width: Int) = GradientDrawable().apply {
      setColor(fill)
      cornerRadius = ui.dp(16).toFloat()
      setStroke(ui.dp(width), line)
    }
    val fill = if (primary) Ui.CRIMSON else Ui.LINE
    return ui.text(label, 16f, Ui.WHITE, center = true, weight = 800).apply {
      gravity = Gravity.CENTER
      minHeight = ui.dp(54)
      setPadding(ui.dp(16), ui.dp(12), ui.dp(16), ui.dp(12))
      background = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused), shape(fill, Ui.WHITE, 3))
        addState(intArrayOf(), shape(fill, if (primary) Ui.CRIMSON else 0xFF36363C.toInt(), 1))
      }
      isFocusable = true
      isClickable = true
      setOnClickListener { onClick() }
    }
  }

  private fun moreTime() {
    val choices = intArrayOf(15, 30, 60)
    AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
      .setTitle(R.string.block_more)
      .setItems(choices.map { Fa.length(it * 60_000L) }.toTypedArray()) { _, i ->
        val until = TvClock.now(this) + choices[i] * 60_000L
        Password.ask(this, getString(R.string.pw_what_more, Fa.time(this, until))) {
          TvLock.setOpenUntil(this, until)
          val back = packageManager.getLeanbackLaunchIntentForPackage(pkg) ?: packageManager.getLaunchIntentForPackage(pkg)
          if (back != null) runCatching { startActivity(back.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
          finish()
        }
      }
      .create().apply { setOnShowListener { window?.decorView?.layoutDirection = View.LAYOUT_DIRECTION_RTL } }
      .show()
  }

  private fun openSettings() {
    Password.ask(this, getString(R.string.pw_what_settings, Fa.digits(GUARD_OFF_MIN))) {
      TvLock.setGuardOffUntil(this, TvClock.now(this) + GUARD_OFF_MIN * 60_000L)
      finish()
    }
  }

  companion object {
    const val LIMIT = "limit"
    const val HOURS = "hours"
    const val TAMPER = "tamper"
    private const val EXTRA_PKG = "pkg"
    private const val EXTRA_WHY = "why"
    private const val GUARD_OFF_MIN = 10

    @Volatile var onScreen = false
      private set

    fun open(context: Context, pkg: String, why: String) {
      context.startActivity(
        Intent(context, BlockActivity::class.java).putExtra(EXTRA_PKG, pkg).putExtra(EXTRA_WHY, why)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      )
    }
  }
}
