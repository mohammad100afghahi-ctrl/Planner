package app.madar.lock

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.PixelFormat
import android.graphics.Rect
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.LinearLayout
import app.madar.LauncherActivity
import app.madar.R

/** What shows over a closed app: a message that leaves by itself, and black over floating windows. */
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

  fun show(title: String, text: String) {
    if (audio.mode != AudioManager.MODE_NORMAL) return
    main.removeCallbacks(hide)
    main.postDelayed(hide, SHOW_MS)
    hideMessage(keepTimer = true)
    val ui = Ui(service)
    val view = LinearLayout(service).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      setBackgroundColor(Ui.PAGE)
      setPadding(ui.dp(32), ui.dp(32), ui.dp(32), ui.dp(32))
      addView(ui.text(title, 22f, Ui.WHITE, bold = true, center = true))
      if (text.isNotEmpty()) addView(ui.text(text, 14f, Ui.MUTED, center = true), ui.margins(top = 10))
      addView(
        ui.button(service.getString(R.string.lock_to_madar), primary = true) {
          hideMessage()
          service.startActivity(Intent(service, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        },
        ui.margins(top = 36),
      )
      addView(ui.button(service.getString(R.string.lock_ok)) { hideMessage() }, ui.margins(top = 10))
    }
    val lp = params(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    if (runCatching { wm.addView(view, lp) }.isSuccess) {
      message = view
      main.postDelayed(watchCall, 300)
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
