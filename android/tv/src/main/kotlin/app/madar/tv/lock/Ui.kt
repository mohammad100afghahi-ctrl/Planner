package app.madar.tv.lock

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import java.time.Instant

/** Persian digits and times. */
object Fa {
  fun digits(v: Any) = v.toString().map { if (it in '0'..'9') '۰' + (it - '0') else it }.joinToString("")
  fun clock(minutes: Int) = digits("%02d:%02d".format(java.util.Locale.ROOT, minutes / 60 % 24, minutes % 60))
  fun time(context: Context, at: Long) =
    Instant.ofEpochMilli(at).atZone(TvClock.zone(context)).toLocalTime().let { clock(it.hour * 60 + it.minute) }
  /** A length of time to the minute: «۴۵ دقیقه», «۱ ساعت», «۱ ساعت و ۳۰ دقیقه». */
  fun length(ms: Long): String {
    val m = ms / 60_000
    val h = m / 60
    val r = m % 60
    return when {
      h == 0L -> "${digits(m)} دقیقه"
      r == 0L -> "${digits(h)} ساعت"
      else -> "${digits(h)} ساعت و ${digits(r)} دقیقه"
    }
  }
  fun span(ms: Long): String {
    val m = (ms + 59_999) / 60_000
    return when {
      m < 60 -> "${digits(m)} دقیقه"
      m < 24 * 60 -> "${digits((m + 59) / 60)} ساعت"
      else -> "${digits((m + 24 * 60 - 1) / (24 * 60))} روز"
    }
  }
}

/** The site's font, Vazirmatn (variable; SIL OFL, licence next to it in assets/fonts), at any weight. */
object Fonts {
  private val made = HashMap<Int, Typeface>()

  fun get(context: Context, weight: Int): Typeface = synchronized(made) {
    made.getOrPut(weight) {
      runCatching {
        Typeface.Builder(context.assets, "fonts/Vazirmatn.ttf").setFontVariationSettings("'wght' $weight").setWeight(weight).build()
      }.getOrNull() ?: Typeface.create(Typeface.DEFAULT, if (weight >= 600) Typeface.BOLD else Typeface.NORMAL)
    }
  }
}

/** The site's cards and buttons, as plain views. */
class Ui(private val context: Context) {
  fun dp(v: Int) = (context.resources.displayMetrics.density * v).toInt()

  fun margins(top: Int = 0, start: Int = 0, wrap: Boolean = false) = LinearLayout.LayoutParams(
    if (wrap) ViewGroup.LayoutParams.WRAP_CONTENT else ViewGroup.LayoutParams.MATCH_PARENT,
    ViewGroup.LayoutParams.WRAP_CONTENT,
  ).apply { topMargin = dp(top); marginStart = dp(start) }

  fun text(s: CharSequence, size: Float, color: Int, bold: Boolean = false, center: Boolean = false, weight: Int = if (bold) 800 else 400) = TextView(context).apply {
    text = s
    textSize = size
    setTextColor(color)
    typeface = Fonts.get(context, weight)
    textDirection = View.TEXT_DIRECTION_RTL
    textAlignment = if (center) View.TEXT_ALIGNMENT_CENTER else View.TEXT_ALIGNMENT_VIEW_START
    setLineSpacing(0f, 1.25f)
  }

  private fun shape(fill: Int, line: Int, radius: Int) = GradientDrawable().apply {
    setColor(fill)
    cornerRadius = dp(radius).toFloat()
    setStroke(dp(1), line)
  }

  fun button(label: String, primary: Boolean = false, onClick: () -> Unit) = text(label, 14f, WHITE, bold = true, center = true).apply {
    gravity = Gravity.CENTER
    minHeight = dp(48)
    setPadding(dp(16), dp(12), dp(16), dp(12))
    background = RippleDrawable(
      ColorStateList.valueOf(0x33FFFFFF), if (primary) shape(CRIMSON, CRIMSON, 16) else shape(LINE, 0xFF36363C.toInt(), 16), null,
    )
    isClickable = true
    isFocusable = true
    setOnClickListener { onClick() }
  }

  fun card() = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    background = shape(CARD, LINE, 24)
    setPadding(dp(18), dp(16), dp(18), dp(16))
  }

  fun row(title: String, sub: String, subColor: Int = MUTED, icon: View? = null, onClick: (() -> Unit)?) = LinearLayout(context).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    minimumHeight = dp(56)
    setPadding(0, dp(8), 0, dp(8))
    icon?.let { addView(it, LinearLayout.LayoutParams(dp(32), dp(32)).apply { marginEnd = dp(12) }) }
    addView(text(title, 14f, WHITE, bold = true), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    addView(text(sub, 12f, subColor), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(12) })
    if (onClick != null) {
      background = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), null, shape(Color.WHITE, Color.WHITE, 12))
      isClickable = true
      isFocusable = true
      setOnClickListener { onClick() }
    }
  }

  companion object {
    const val PAGE = 0xFF131316.toInt()
    const val CARD = 0xFF1B1B1F.toInt()
    const val LINE = 0xFF26262B.toInt()
    const val WHITE = Color.WHITE
    const val MUTED = 0xFFC4C4CA.toInt()
    const val CRIMSON = 0xFF8E101C.toInt()
    const val CRIMSON_TEXT = 0xFFF06868.toInt()
    const val GREEN = 0xFF34D399.toInt()
  }
}
