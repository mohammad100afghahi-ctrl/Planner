package app.madar.tv

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import app.madar.tv.lock.BrandMark
import app.madar.tv.lock.Fa
import app.madar.tv.lock.Ui

/**
 * What the TV shows when the site can't be reached the very first time (afterwards the service worker
 * serves it offline): مدار's own page, as the site's tvPageState at the size of the screen — the name
 * at the top, the glyph in its tile, what's wrong, when it tries again, and a line that runs down
 * to the next try.
 */
class OfflineView(context: Context, retryMs: Long) : FrameLayout(context) {
  private val ui = Ui(context)
  private val runner = View(context)

  init {
    layoutDirection = View.LAYOUT_DIRECTION_RTL
    background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Ui.PAGE, 0xFF0C0C0E.toInt()))
    isClickable = true // nothing under it is reached

    fun brand() = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      addView(BrandMark(context), LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { marginEnd = ui.dp(8) })
      addView(ui.text(context.getString(R.string.app_name), 18f, 0xEBFFFFFF.toInt(), weight = 900))
    }
    val tile = FrameLayout(context).apply {
      background = GradientDrawable().apply {
        setColor(Ui.CARD)
        cornerRadius = ui.dp(22).toFloat()
        setStroke(ui.dp(1), Ui.BORDER)
      }
      addView(
        ImageView(context).apply { setImageResource(R.drawable.glyph_wifi_off) },
        FrameLayout.LayoutParams(ui.dp(34), ui.dp(34), Gravity.CENTER),
      )
    }
    runner.background = GradientDrawable().apply { setColor(Ui.CRIMSON_TEXT); cornerRadius = ui.dp(2).toFloat() }
    val time = FrameLayout(context).apply {
      background = GradientDrawable().apply { setColor(Ui.LINE); cornerRadius = ui.dp(2).toFloat() }
      addView(runner, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(ui.dp(48), ui.dp(30), ui.dp(48), ui.dp(30))
      addView(brand(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      addView(View(context), LinearLayout.LayoutParams(1, 0, 1f))
      addView(tile, LinearLayout.LayoutParams(ui.dp(80), ui.dp(80)))
      addView(ui.text(context.getString(R.string.offline_title), 26f, Ui.WHITE, center = true, weight = 900), ui.margins(top = 22))
      addView(ui.text(context.getString(R.string.offline_retry, Fa.digits(retryMs / 1000)), 16f, Ui.MUTED, center = true, weight = 600), ui.margins(top = 6))
      addView(time, LinearLayout.LayoutParams(ui.dp(56), ui.dp(3)).apply { topMargin = ui.dp(22) })
      addView(View(context), LinearLayout.LayoutParams(1, 0, 1f))
      // as tall as the name at the top, so the middle is the middle of the screen
      addView(brand().apply { visibility = View.INVISIBLE }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
    addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  /** The line runs down over [ms], to the next try; each try starts it again. */
  fun countdown(ms: Long) {
    runner.animate().cancel()
    runner.scaleX = 1f
    runner.post {
      runner.pivotX = runner.width.toFloat() // runs down towards the left, as on the cards
      runner.animate().scaleX(0f).setDuration(ms).setInterpolator(LinearInterpolator()).start()
    }
  }
}
