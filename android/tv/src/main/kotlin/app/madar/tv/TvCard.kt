package app.madar.tv

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.annotation.DrawableRes
import app.madar.tv.lock.Ui

/**
 * A small مدار card in the top corner of the screen, over whatever is playing (YouTube, Netflix,
 * مدار itself): a reminder whose time has come (StayService), or a word from the TV's lock
 * (TvLockService: «an hour of watching», «5 minutes left today»). It never takes the remote's keys
 * and goes by itself after [showMs]; one at a time, a new one takes the old one's place.
 * From the lock's accessibility service it's an accessibility overlay; from anywhere else it needs
 * «Display over other apps», and without it there's no card.
 */
object TvCard {
  private val main = Handler(Looper.getMainLooper())
  private val hide = Runnable { hideNow() }
  private var shown: Pair<WindowManager, View>? = null

  /** A card is on screen now (a reminder waits for it to go, rather than cutting it short). */
  val showing get() = shown != null

  fun show(context: Context, label: String, title: String, sub: String, @DrawableRes glyph: Int, showMs: Long = 15_000) {
    main.post { showNow(context, label, title, sub, glyph, showMs) }
  }

  private fun showNow(context: Context, label: String, title: String, sub: String, @DrawableRes glyph: Int, showMs: Long) {
    val type = when {
      context is AccessibilityService -> WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
      Settings.canDrawOverlays(context) -> WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      else -> return
    }
    hideNow()
    val wm = context.getSystemService(WindowManager::class.java)
    val ui = Ui(context)
    val badge = FrameLayout(context).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(0x298E101C)
        setStroke(ui.dp(1), 0x59F06868)
      }
      addView(
        ImageView(context).apply { setImageDrawable(context.getDrawable(glyph)?.mutate()?.apply { setTint(Ui.CRIMSON_TEXT) }) },
        FrameLayout.LayoutParams(ui.dp(22), ui.dp(22), Gravity.CENTER),
      )
    }
    val left = View(context).apply { background = GradientDrawable().apply { setColor(Ui.CRIMSON_TEXT); cornerRadius = ui.dp(2).toFloat() } }
    val time = FrameLayout(context).apply {
      background = GradientDrawable().apply { setColor(Ui.LINE); cornerRadius = ui.dp(2).toFloat() }
      addView(left, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
    val texts = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      addView(ui.text(label, 12f, Ui.MUTED, weight = 700))
      addView(ui.text(title, 19f, Ui.WHITE, weight = 900).apply {
        maxLines = 2
        ellipsize = TextUtils.TruncateAt.END
        setLineSpacing(0f, 1.15f)
      }, ui.margins(top = 2))
      if (sub.isNotEmpty()) addView(ui.text(sub, 13f, Ui.CRIMSON_TEXT, weight = 700).apply { maxLines = 2 }, ui.margins(top = 4))
      addView(time, LinearLayout.LayoutParams(ui.dp(56), ui.dp(3)).apply { topMargin = ui.dp(12) })
    }
    val card = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      gravity = Gravity.CENTER_VERTICAL
      background = GradientDrawable().apply {
        setColor(0xF21B1B1F.toInt())
        cornerRadius = ui.dp(24).toFloat()
        setStroke(ui.dp(1), 0xFF34343B.toInt())
      }
      setPadding(ui.dp(18), ui.dp(16), ui.dp(18), ui.dp(16))
      addView(badge, LinearLayout.LayoutParams(ui.dp(48), ui.dp(48)).apply { marginEnd = ui.dp(14) })
      addView(texts, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    }
    val lp = WindowManager.LayoutParams(
      ui.dp(400), ViewGroup.LayoutParams.WRAP_CONTENT, type,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
      PixelFormat.TRANSLUCENT,
    ).apply {
      // the start of a right-to-left page, inside the TV's 5% overscan
      gravity = Gravity.TOP or Gravity.RIGHT
      x = ui.dp(48)
      y = ui.dp(32)
    }
    if (runCatching { wm.addView(card, lp) }.isFailure) return
    shown = wm to card
    card.alpha = 0f
    card.translationX = ui.dp(40).toFloat()
    card.animate().alpha(1f).translationX(0f).setDuration(380).setInterpolator(DecelerateInterpolator(1.6f)).start()
    left.post {
      left.pivotX = left.width.toFloat() // runs down towards the left, like the phone's block screen
      left.animate().scaleX(0f).setDuration(showMs).setInterpolator(LinearInterpolator()).start()
    }
    main.postDelayed(hide, showMs)
  }

  fun hideNow() {
    main.removeCallbacks(hide)
    shown?.let { (wm, v) -> runCatching { wm.removeView(v) } }
    shown = null
  }
}
