package app.madar.tv.lock

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.StateListDrawable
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

/**
 * An app's name as it may stand in a sentence of مدار's own (the password window says what opens):
 * apps name themselves, so no line breaks, direction marks or other invisible characters, no «» that
 * would end the quote it stands in, and not too long. The half-space (ZWNJ) of Persian names stays.
 * As the phone's plainName (android/app lock/Rules.kt).
 */
fun plainName(name: String): String {
  val out = StringBuilder()
  var n = 0
  var i = 0
  while (i < name.length && n < 40) {
    val cp = name.codePointAt(i)
    i += Character.charCount(cp)
    if (Character.isWhitespace(cp) || Character.isSpaceChar(cp)) {
      if (out.isEmpty() || out.last() == ' ') continue
      out.append(' ')
    } else {
      if (cp == '«'.code || cp == '»'.code || cp != ZWNJ && Character.getType(cp).toByte() in INVISIBLE) continue
      out.appendCodePoint(cp)
    }
    n++
  }
  return out.trim { it == ' ' || it.code == ZWNJ }.toString().ifEmpty { "?" }
}

private const val ZWNJ = 0x200C
private val INVISIBLE = setOf(Character.CONTROL, Character.FORMAT, Character.SURROGATE, Character.PRIVATE_USE, Character.UNASSIGNED)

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

  private fun shape(fill: Int, line: Int, radius: Float) = GradientDrawable().apply {
    setColor(fill)
    cornerRadius = radius
    if (line != 0) setStroke(dp(1), line)
  }

  /**
   * A card in the site's one skin, «برجسته» (skins.css): solid, its edge one step lighter than the page,
   * standing on a dark ledge 2 below it (the site's `0 2px 0` shadow). The ledge is inside the view's
   * bounds, so nothing around it moves.
   */
  fun card(radius: Int, fill: Int = CARD) = LayerDrawable(arrayOf(shape(LEDGE, 0, dp(radius).toFloat()), shape(fill, EDGE, dp(radius).toFloat()))).apply {
    setLayerInset(0, 0, dp(2), 0, 0)
    setLayerInset(1, 0, 0, 0, dp(2))
  }

  /**
   * The site's .tv-focus on a native control: its face is [RING] in from the edge, and the one the
   * remote is on gets the crimson ring round it (3 wide, 2 off the face), as on the dashboard.
   * [edge]: the «برجسته» button's darker bottom edge (3 deep) under the face.
   */
  fun ringed(fill: Int, line: Int, radius: Int, edge: Int = 0) = StateListDrawable().apply {
    val r = dp(radius).toFloat()
    val inset = dp(RING)
    fun face() = InsetDrawable(
      if (edge == 0) shape(fill, line, r)
      else LayerDrawable(arrayOf(shape(edge, 0, r), shape(fill, line, r))).apply { setLayerInset(1, 0, 0, 0, dp(3)) },
      inset,
    )
    val ring = GradientDrawable().apply {
      setColor(Color.TRANSPARENT)
      cornerRadius = r + inset
      setStroke(dp(3), FOCUS)
    }
    addState(intArrayOf(android.R.attr.state_focused), LayerDrawable(arrayOf(ring, face())))
    addState(intArrayOf(), face())
  }

  /** The TV page's buttons: rounded-2xl («برجسته»: 12), font-black; crimson with its darker edge for the one that does it, slate-950 for the rest. */
  fun tvButton(label: String, primary: Boolean, size: Float = 16f, onClick: () -> Unit) =
    text(label, size, if (primary) WHITE else TEXT_400, center = true, weight = 900).apply {
      gravity = Gravity.CENTER
      maxLines = 1
      val ring = dp(RING)
      minHeight = dp(52) + 2 * ring
      background = ringed(if (primary) CRIMSON else PAGE, if (primary) 0 else BORDER, 12, if (primary) CRIMSON_EDGE else 0)
      setPadding(dp(18) + ring, dp(12) + ring, dp(18) + ring, dp(12) + ring) // after the background, which brings its own
      isFocusable = true
      isClickable = true
      setOnClickListener { if (isEnabled) onClick() }
    }

  /** A row of controls drawn with [ringed]: pulled out by the ring so their faces line up with the text. */
  fun ringRow(top: Int = 0) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
    topMargin = dp(top) - dp(RING)
    marginStart = -dp(RING)
    marginEnd = -dp(RING)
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
    // the rest of themes.css the TV's own windows use
    const val BORDER = 0xFF2E2E34.toInt() // border-slate-800
    const val TEXT_300 = 0xFFE4E4E8.toInt()
    const val TEXT_400 = 0xFFD4D4D8.toInt()
    const val TEXT_700 = 0xFF96969C.toInt()
    const val FOCUS = 0xFFE24E50.toInt() // the ring: indigo-500 (crimson)
    // «برجسته» (skins.css): a card's edge (b-slate-900), the ledge under it, a field's edge (b-slate-700), the main button's bottom edge (indigo-800)
    const val EDGE = 0xFF232328.toInt()
    const val LEDGE = 0x73000000
    const val FIELD_EDGE = 0xFF46464D.toInt()
    const val CRIMSON_EDGE = 0xFF5C0B14.toInt()

    /** How far a [ringed] face sits in from its view's edge. */
    const val RING = 5
  }
}
