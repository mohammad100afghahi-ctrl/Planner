package app.madar.lock

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.DrawableRes
import app.madar.LauncherActivity
import app.madar.R
import app.madar.widget.WidgetOpenActivity
import app.madar.widget.Widgets
import kotlin.math.min

/** What shows over a closed app: Madar's page that leaves by itself, and black over floating windows. */
class BlockScreen(private val service: AccessibilityService) {
  private val wm = service.getSystemService(WindowManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val hide = Runnable { hideMessage() }
  private val audio = service.getSystemService(AudioManager::class.java)

  /** Never over a phone call: the moment it rings, the message goes. */
  private val watchCall = object : Runnable {
    override fun run() {
      if (message == null) return
      if (audio.mode != AudioManager.MODE_NORMAL) hideMessage() else main.postDelayed(this, 300)
    }
  }
  private var message: View? = null
  private val covers = ArrayList<View>()
  private var covered = emptyList<Rect>()

  /**
   * What was closed: [icon] the app's own (greyed in the emblem), or [glyph] in its place; [chip] the
   * reason in a word or two (with [chipGlyph]), or [note] when it takes a sentence. [go]: a view of
   * Madar the main button opens (Widgets.VIEWS), with [goLabel] on it, in place of Madar's front page.
   */
  class Block(
    val title: String,
    val icon: Drawable? = null,
    @DrawableRes val glyph: Int = 0,
    val chip: String = "",
    @DrawableRes val chipGlyph: Int = 0,
    val note: String = "",
    val go: String = "",
    val goLabel: String = "",
  )

  /**
   * Madar's own page over the closed app, for a few seconds: its name on top, the emblem (BlockArt),
   * what was closed and why, the way back to Madar. Whole from its very first frame (only the emblem
   * settles a little, and the planet goes round): on a Samsung the frames after the first sometimes
   * didn't come till the screen was touched, and a page that faded in stayed black (2026-12-17). One tick
   * of the vibration; a line under the buttons runs down the seconds until it leaves by itself.
   * [then] (sending the app away) runs once the page is on screen, or at once when there is no page.
   */
  fun show(block: Block, then: () -> Unit = {}) {
    if (audio.mode != AudioManager.MODE_NORMAL) return then()
    main.removeCallbacks(hide)
    main.postDelayed(hide, SHOW_MS)
    hideMessage(keepTimer = true)
    val ui = Ui(service)
    val res = service.resources
    val dm = res.displayMetrics
    val bar = { name: String -> res.getIdentifier(name, "dimen", "android").takeIf { it != 0 }?.let { res.getDimensionPixelSize(it) } ?: 0 }
    val art = BlockArt(service, block.icon, block.glyph.takeIf { it != 0 }?.let { service.getDrawable(it) }, service.getDrawable(R.drawable.lock_glyph_lock))
    // a phone on its side (a video when it closed): no name on top, smaller emblem, buttons side by side
    val compact = dm.heightPixels < ui.dp(560)
    val artSize = if (compact) (dm.heightPixels * 0.30f).toInt() else min(ui.dp(260), (dm.heightPixels * 0.34f).toInt())

    val brand = LinearLayout(service).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      addView(BrandMark(service), LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { marginEnd = ui.dp(8) })
      addView(ui.text(service.getString(R.string.lock_brand), 18f, 0xEBFFFFFF.toInt(), weight = 900))
    }
    val title = ui.text(block.title, if (block.title.length > 18) 24f else 29f, Ui.WHITE, center = true, weight = 900).apply {
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
      setLineSpacing(0f, 1.1f)
    }
    val reason: View? = when {
      block.chip.isNotEmpty() -> LinearLayout(service).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        background = GradientDrawable().apply {
          setColor(0x298E101C)
          setStroke(ui.dp(1), 0x59F06868)
          cornerRadius = ui.dp(100).toFloat()
        }
        setPadding(ui.dp(16), ui.dp(7), ui.dp(16), ui.dp(7))
        if (block.chipGlyph != 0) addView(
          ImageView(service).apply { setImageDrawable(service.getDrawable(block.chipGlyph)?.mutate()?.apply { setTint(Ui.CRIMSON_TEXT) }) },
          LinearLayout.LayoutParams(ui.dp(15), ui.dp(15)).apply { marginEnd = ui.dp(7) },
        )
        addView(ui.text(block.chip, 13f, Ui.CRIMSON_TEXT, weight = 700))
      }
      block.note.isNotEmpty() -> ui.text(block.note, 14f, Ui.MUTED, center = true, weight = 500)
      else -> null
    }
    val toMadar = ui.button(block.goLabel.ifEmpty { service.getString(R.string.lock_to_madar) }, primary = true) {
      hideMessage()
      service.startActivity(
        if (block.go.isEmpty()) Intent(service, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        else Intent(service, WidgetOpenActivity::class.java).putExtra(Widgets.EXTRA_VIEW, block.go).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }.apply { typeface = Fonts.get(service, 900); minHeight = ui.dp(54) }
    val ok = ui.button(service.getString(R.string.lock_ok)) { hideMessage() }.apply { typeface = Fonts.get(service, 800); minHeight = ui.dp(54) }
    val buttons = LinearLayout(service).apply {
      orientation = if (compact) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
      if (compact) {
        addView(toMadar, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        addView(ok, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = ui.dp(10) })
      } else {
        addView(toMadar, ui.margins())
        addView(ok, ui.margins(top = 10))
      }
    }
    val left = View(service).apply { background = GradientDrawable().apply { setColor(Ui.CRIMSON_TEXT); cornerRadius = ui.dp(2).toFloat() } }
    val time = FrameLayout(service).apply {
      background = GradientDrawable().apply { setColor(Ui.LINE); cornerRadius = ui.dp(2).toFloat() }
      addView(left, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    val column = LinearLayout(service).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      setPadding(ui.dp(28), bar("status_bar_height") + ui.dp(if (compact) 8 else 22), ui.dp(28), bar("navigation_bar_height") + ui.dp(if (compact) 12 else 26))
      if (!compact) addView(brand, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      addView(View(service), LinearLayout.LayoutParams(1, 0, 1f))
      addView(art, LinearLayout.LayoutParams(artSize, artSize))
      addView(title, ui.margins(top = 6))
      reason?.let { addView(it, (if (it is TextView) ui.margins(top = 12) else ui.margins(top = 16, wrap = true))) }
      addView(View(service), LinearLayout.LayoutParams(1, 0, 1.3f))
      addView(buttons, ui.margins())
      addView(time, LinearLayout.LayoutParams(ui.dp(72), ui.dp(3)).apply { topMargin = ui.dp(if (compact) 12 else 22) })
    }
    val view = FrameLayout(service).apply {
      // Madar's black, a shade deeper towards the bottom
      background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Ui.PAGE, 0xFF0C0C0E.toInt()))
      addView(column, FrameLayout.LayoutParams(min(dm.widthPixels, ui.dp(480)), ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER_HORIZONTAL))
    }

    val lp = params(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT).apply {
      flags = flags or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
    }
    if (runCatching { wm.addView(view, lp) }.isFailure) return then()
    message = view
    main.postDelayed(watchCall, 300)

    var went = false
    val go = Runnable { if (!went) { went = true; then() } }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) view.viewTreeObserver.registerFrameCommitCallback { main.post(go) }
    main.postDelayed(go, 150) // no frame by then: send the app away anyway

    // the emblem settles with a little overshoot; everything is already visible
    art.scaleX = 0.9f
    art.scaleY = 0.9f
    art.animate().scaleX(1f).scaleY(1f).setDuration(520).setInterpolator(OvershootInterpolator(1.5f)).start()
    left.post {
      left.pivotX = if (left.layoutDirection == View.LAYOUT_DIRECTION_RTL) left.width.toFloat() else 0f
      left.animate().scaleX(0f).setDuration(SHOW_MS).setInterpolator(LinearInterpolator()).start()
    }
    view.post {
      view.performHapticFeedback(
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS,
      )
    }
  }

  fun cover(rects: List<Rect>) {
    if (rects == covered) return // redrawing is a window change too, and would go round in circles
    covered = rects
    covers.forEach { runCatching { wm.removeView(it) } }
    covers.clear()
    val top = (service.resources.displayMetrics.density * 44).toInt()
    rects.filter { it.height() > top && it.width() > 0 }.forEach { r ->
      val v = View(service).apply { setBackgroundColor(Ui.PAGE); isClickable = true }
      val lp = params(r.width(), r.height() - top).apply {
        gravity = Gravity.TOP or Gravity.LEFT
        x = r.left
        y = r.top + top
      }
      if (runCatching { wm.addView(v, lp) }.isSuccess) covers += v
    }
  }

  fun clear() {
    main.removeCallbacks(hide)
    hideMessage()
    cover(emptyList())
  }

  fun hideMessage(keepTimer: Boolean = false) {
    if (!keepTimer) main.removeCallbacks(hide)
    main.removeCallbacks(watchCall)
    message?.let { runCatching { wm.removeView(it) } }
    message = null
  }

  private fun params(w: Int, h: Int) = WindowManager.LayoutParams(
    w, h, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
      WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
    PixelFormat.OPAQUE,
  )

  private companion object {
    const val SHOW_MS = 6_000L
  }
}
