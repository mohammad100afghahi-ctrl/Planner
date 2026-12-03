package app.madar.tv.lock

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.InputType
import android.text.method.PasswordTransformationMethod
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.annotation.DrawableRes

/**
 * The line height as a share of the text's size, as the site's leading-* (Vazirmatn's own lines are
 * much taller than CSS's, so a multiplier on them spreads a wrapped title far apart).
 */
internal fun TextView.leading(times: Float) {
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
    includeFontPadding = false
    lineHeight = (textSize * times).toInt()
  } else {
    setLineSpacing(0f, times / 1.6f)
  }
}

/**
 * The app's own window for a question, drawn as the TV page's (.tv-modal / .tv-modal-card in ui.css,
 * renderTvVoice in ui-tv.js) instead of the system's dialog: a dark card over the dimmed screen, a
 * small label with its crimson glyph, a large line saying what this is about, then fields and buttons
 * of the same size side by side. The remote has the crimson ring; it starts on the first field (or
 * the button that does it), and Back is «cancel».
 */
class Panel(private val a: Activity, @DrawableRes glyph: Int, label: String) {
  val ui = Ui(a)
  private val dialog = Dialog(a)
  private val card = LinearLayout(a).apply {
    orientation = LinearLayout.VERTICAL
    layoutDirection = View.LAYOUT_DIRECTION_RTL
    background = GradientDrawable().apply {
      setColor(Ui.CARD)
      cornerRadius = ui.dp(24).toFloat()
      setStroke(ui.dp(1), Ui.BORDER)
    }
    setPadding(ui.dp(32), ui.dp(28), ui.dp(32), ui.dp(32))
    clipToPadding = false // the rings round the fields and buttons reach into the padding
    clipChildren = false
  }
  private val head = LinearLayout(a).apply {
    orientation = LinearLayout.HORIZONTAL
    clipChildren = false
    gravity = Gravity.CENTER_VERTICAL
    minimumHeight = ui.dp(28)
  }
  private val busyViews = ArrayList<View>()
  private var first: View? = null
  private var noteView: TextView? = null
  private var isBusy = false
  private var go: (() -> Unit)? = null
  private var cancelled: () -> Unit = {}

  init {
    head.addView(
      ImageView(a).apply { setImageDrawable(a.getDrawable(glyph)?.mutate()?.apply { setTint(Ui.CRIMSON_TEXT) }) },
      LinearLayout.LayoutParams(ui.dp(16), ui.dp(16)).apply { marginEnd = ui.dp(8) },
    )
    head.addView(ui.text(label, 13f, Ui.MUTED, weight = 900), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    card.addView(head)
  }

  /** A quiet way out at the other end of the label (e.g. «رمز رو گم کردم»): up from the field reaches it. */
  fun link(label: String, onClick: () -> Unit) = apply {
    val ring = ui.dp(Ui.RING)
    head.addView(ui.text(label, 13f, Ui.TEXT_400, center = true, weight = 800).apply {
      gravity = Gravity.CENTER
      background = ui.ringed(Color.TRANSPARENT, Ui.BORDER, 12)
      setPadding(ui.dp(12) + ring, ui.dp(6) + ring, ui.dp(12) + ring, ui.dp(6) + ring)
      isFocusable = true
      isClickable = true
      setOnClickListener { if (isEnabled) onClick() }
    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
      marginEnd = -ring
      topMargin = -ring
      bottomMargin = -ring
    })
  }

  /** What this is about, in words the person holding the remote can't misread. Never cut short. */
  fun title(s: String) = apply {
    card.addView(ui.text(s, 24f, Ui.WHITE, weight = 900).apply { leading(1.35f) }, ui.margins(top = 14))
  }

  fun text(s: String) = apply {
    card.addView(ui.text(s, 16f, Ui.TEXT_300, weight = 600).apply { leading(1.6f) }, ui.margins(top = 10))
  }

  /** A password field (the site's input: slate-950, rounded-2xl). The keyboard's «done» on the last one does what the first button does. */
  fun field(hint: String, last: Boolean = true): EditText {
    val ring = ui.dp(Ui.RING)
    val f = EditText(a).apply {
      this.hint = hint
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
      // no full-screen keyboard (a TV is always landscape): the window stays in sight above it
      imeOptions = (if (last) EditorInfo.IME_ACTION_DONE else EditorInfo.IME_ACTION_NEXT) or
        EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
      isSingleLine = true
      transformationMethod = PasswordTransformationMethod.getInstance() // isSingleLine resets the dots
      typeface = Fonts.get(a, 600) // a password field turns monospace, hint and all
      textSize = 18f
      setTextColor(Ui.WHITE)
      setHintTextColor(Ui.TEXT_700)
      textDirection = View.TEXT_DIRECTION_FIRST_STRONG_RTL
      textAlignment = View.TEXT_ALIGNMENT_VIEW_START
      background = ui.ringed(Ui.PAGE, Ui.BORDER, 16)
      setPadding(ui.dp(18) + ring, ui.dp(10) + ring, ui.dp(18) + ring, ui.dp(10) + ring)
      setOnEditorActionListener { _, id, _ ->
        if (id == EditorInfo.IME_ACTION_DONE && !isBusy) go?.invoke()
        id == EditorInfo.IME_ACTION_DONE
      }
    }
    card.addView(f, ui.ringRow(top = if (card.childCount == 1) 16 else 12))
    busyViews += f
    if (first == null) first = f
    return f
  }

  /** The line for «that's not it»: its room is kept, so the card doesn't jump when it shows. */
  fun note(): TextView = ui.text(" ", 14f, Ui.CRIMSON_TEXT, weight = 700).also {
    it.visibility = View.INVISIBLE
    card.addView(it, ui.margins(top = 6))
    noteView = it
  }

  /** Shows [s] on the note line. */
  fun say(s: String) {
    noteView?.apply { text = s; visibility = View.VISIBLE }
  }

  /** The buttons, the same width side by side; the first is the one that does it (crimson). */
  fun buttons(vararg b: Pair<String, () -> Unit>) = apply {
    val row = LinearLayout(a).apply { orientation = LinearLayout.HORIZONTAL; clipChildren = false }
    b.forEachIndexed { i, (label, onClick) ->
      val v = ui.tvButton(label, primary = i == 0) { onClick() }
      row.addView(v, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
        if (i > 0) marginStart = ui.dp(12) - 2 * ui.dp(Ui.RING)
      })
      busyViews += v
      if (i == 0) {
        go = onClick
        if (first == null) first = v
      }
    }
    card.addView(row, ui.ringRow(top = if (card.getChildAt(card.childCount - 1) === noteView) 10 else 24))
  }

  /** Choices instead of buttons (one tap picks): a big word and a small line under it, side by side. */
  fun choices(vararg c: Triple<String, String, () -> Unit>) = apply {
    val row = LinearLayout(a).apply { orientation = LinearLayout.HORIZONTAL; clipChildren = false }
    val ring = ui.dp(Ui.RING)
    c.forEachIndexed { i, (big, small, onClick) ->
      val v = LinearLayout(a).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        background = ui.ringed(Ui.PAGE, Ui.BORDER, 16)
        setPadding(ui.dp(12) + ring, ui.dp(16) + ring, ui.dp(12) + ring, ui.dp(16) + ring)
        isFocusable = true
        isClickable = true
        setOnClickListener { onClick() }
        addView(ui.text(big, 20f, Ui.WHITE, center = true, weight = 900))
        addView(ui.text(small, 13f, Ui.MUTED, center = true, weight = 700), ui.margins(top = 2))
      }
      row.addView(v, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
        if (i > 0) marginStart = ui.dp(12) - 2 * ring
      })
      if (first == null) first = v
    }
    card.addView(row, ui.ringRow(top = 20))
  }

  fun onCancel(f: () -> Unit) = apply { cancelled = f }

  /** While the password is checked (a second or so on a TV): nothing can be pressed twice. */
  fun busy(on: Boolean) {
    isBusy = on
    busyViews.forEach { it.isEnabled = !on }
    busyViews.filterIsInstance<TextView>().filter { it !is EditText }.forEach { it.alpha = if (on) 0.55f else 1f }
  }

  val showing get() = dialog.isShowing

  fun close() {
    if (dialog.isShowing && !a.isDestroyed) runCatching { dialog.dismiss() }
  }

  fun show(): Panel {
    if (a.isFinishing || a.isDestroyed) return this
    // the scrim (the page's bg-slate-950/72) is the window itself, so the card can sit in the middle
    // of whatever room the keyboard leaves, and scroll if there's less than it needs
    val scrim = FrameLayout(a).apply { setBackgroundColor(0xB8131316.toInt()) }
    val holder = FrameLayout(a)
    holder.addView(card, FrameLayout.LayoutParams(ui.dp(560), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER).apply {
      topMargin = ui.dp(24)
      bottomMargin = ui.dp(24)
    })
    scrim.addView(ScrollView(a).apply {
      isFillViewport = true
      isVerticalScrollBarEnabled = false
      addView(holder, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    dialog.setContentView(scrim)
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
      clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
      setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN)
      setWindowAnimations(0)
      decorView.layoutDirection = View.LAYOUT_DIRECTION_RTL
    }
    dialog.setCancelable(true)
    dialog.setOnCancelListener { cancelled() }
    dialog.setOnShowListener {
      first?.requestFocus()
      scrim.alpha = 0f
      scrim.animate().alpha(1f).setDuration(160).start()
      card.scaleX = 0.96f
      card.scaleY = 0.96f
      card.animate().scaleX(1f).scaleY(1f).setDuration(240).setInterpolator(DecelerateInterpolator(1.6f)).start()
    }
    runCatching { dialog.show() }
    return this
  }

  /** Back, or a «cancel» button. */
  fun cancel() {
    if (dialog.isShowing) dialog.cancel()
  }
}
