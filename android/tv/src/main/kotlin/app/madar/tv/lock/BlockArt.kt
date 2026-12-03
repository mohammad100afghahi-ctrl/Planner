package app.madar.tv.lock

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.LinearInterpolator
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * The emblem over a closed app: Madar's orbit (the logo's tilted ring and its planet) held round the
 * app's greyed icon, with a crimson lock on it. The planet goes behind the icon and comes round in
 * front of it; a crimson glow breathes behind it all. Drawn, not an image: sharp at any size.
 * [icon] is the app's own; without one, [glyph] (a site, the phone, a settings page) in its place.
 */
class BlockArt(context: Context, appIcon: Drawable?, private val glyph: Drawable?, private val lock: Drawable?) : View(context) {
  private val d = resources.displayMetrics.density
  private val icon: Drawable? = appIcon?.let { bounded(it) }
  private val glow = Paint(Paint.ANTI_ALIAS_FLAG)
  private val back = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = 0x55F06868 }
  private val front = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 3 * d; strokeCap = Paint.Cap.ROUND }
  private val faint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1 * d; color = 0x26FFFFFF }
  private val plate = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ui.CARD }
  private val sheen = Paint(Paint.ANTI_ALIAS_FLAG)
  private val plateLine = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = d; color = 0xFF34343B.toInt() }
  private val planet = Paint(Paint.ANTI_ALIAS_FLAG)
  private val halo = Paint(Paint.ANTI_ALIAS_FLAG)
  private val badge = Paint(Paint.ANTI_ALIAS_FLAG)
  private val badgeRing = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ui.PAGE }

  private val orbit = RectF()
  private val outer = RectF()
  private val plateRect = RectF()
  private var s = 0f
  private var planetR = 0f

  private var turn = 0f // the planet's way round, 0..1
  private var breath = 0f // the glow, 0..1 and back
  private val spin = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = 5600
    repeatCount = ValueAnimator.INFINITE
    interpolator = LinearInterpolator()
    addUpdateListener { turn = it.animatedValue as Float; invalidate() }
  }
  private val breathe = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = 2400
    repeatCount = ValueAnimator.INFINITE
    repeatMode = ValueAnimator.REVERSE
    interpolator = AccelerateDecelerateInterpolator()
    addUpdateListener { breath = it.animatedValue as Float }
  }

  /**
   * Another app's icon, drawn once into a small bitmap of our own: a broken or enormous one comes out
   * as nothing (the glyph shows instead) rather than taking the lock service down with it.
   */
  private fun bounded(src: Drawable): Drawable? = runCatching {
    val px = 192
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    src.setBounds(0, 0, px, px)
    src.draw(Canvas(bmp))
    BitmapDrawable(resources, bmp)
  }.getOrNull()

  init {
    icon?.mutate()?.let {
      it.colorFilter = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(0f) })
      it.alpha = 190
    }
    glyph?.mutate()?.let { it.setTint(Color.WHITE); it.alpha = 170 }
    lock?.mutate()?.setTint(Color.WHITE)
    turn = 0.18f // starts in front, top right of the icon: where the logo has it
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    spin.setCurrentFraction(turn)
    spin.start()
    breathe.start()
  }

  override fun onDetachedFromWindow() {
    spin.cancel()
    breathe.cancel()
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    s = min(w, h).toFloat()
    val cx = w / 2f
    val cy = h / 2f
    glow.shader = RadialGradient(
      cx, cy, s * 0.5f,
      intArrayOf(0xAA8E101C.toInt(), 0x448E101C, 0x00131316),
      floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP,
    )
    orbit.set(cx - s * 0.45f, cy - s * 0.16f, cx + s * 0.45f, cy + s * 0.16f)
    outer.set(cx - s * 0.49f, cy - s * 0.11f, cx + s * 0.49f, cy + s * 0.11f)
    front.shader = LinearGradient(
      orbit.left, cy, orbit.right, cy,
      intArrayOf(0xFF8E101C.toInt(), 0xFFE0414F.toInt(), 0xFFF06868.toInt()), null, Shader.TileMode.CLAMP,
    )
    val p = s * 0.40f
    plateRect.set(cx - p / 2, cy - p / 2, cx + p / 2, cy + p / 2)
    sheen.shader = LinearGradient(0f, plateRect.top, 0f, plateRect.bottom, 0x14FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP)
    planetR = s * 0.038f
    // lit from the top left, wherever it is on the orbit
    planet.shader = RadialGradient(
      -planetR * 0.35f, -planetR * 0.4f, planetR * 1.5f,
      intArrayOf(0xFFFFB4B4.toInt(), 0xFFE0414F.toInt(), 0xFF6E0A14.toInt()), floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP,
    )
    halo.shader = RadialGradient(0f, 0f, planetR * 3.2f, 0x66F06868, 0x00F06868, Shader.TileMode.CLAMP)
    badge.shader = LinearGradient(0f, -s * 0.08f, 0f, s * 0.08f, 0xFFB3182A.toInt(), 0xFF7A0C17.toInt(), Shader.TileMode.CLAMP)
  }

  override fun onDraw(c: Canvas) {
    if (s == 0f) return
    val cx = width / 2f
    val cy = height / 2f
    glow.alpha = (165 + 90 * breath).toInt()
    c.drawCircle(cx, cy, s * 0.5f, glow)

    // a second, wider and fainter orbit the other way round: depth
    c.save()
    c.rotate(22f, cx, cy)
    c.drawOval(outer, faint)
    c.restore()

    // on screen y runs down, so the lower half of the orbit (0°..180°) is the near side
    val a = turn * 2 * Math.PI
    val near = sin(a) > 0
    c.save()
    c.rotate(TILT, cx, cy)
    c.drawArc(orbit, 180f, 180f, false, back)
    if (!near) drawPlanet(c, a)
    c.restore()

    drawPlate(c)

    c.save()
    c.rotate(TILT, cx, cy)
    c.drawArc(orbit, 0f, 180f, false, front)
    if (near) drawPlanet(c, a)
    c.restore()

    drawBadge(c)
  }

  private fun drawPlanet(c: Canvas, a: Double) {
    val x = orbit.centerX() + orbit.width() / 2 * cos(a).toFloat()
    val y = orbit.centerY() + orbit.height() / 2 * sin(a).toFloat()
    val depth = sin(a).toFloat() // -1 far … 1 near
    c.save()
    c.translate(x, y)
    c.rotate(-TILT)
    val k = 1f + 0.22f * depth
    c.scale(k, k)
    halo.alpha = (200 + 55 * depth).toInt()
    c.drawCircle(0f, 0f, planetR * 3.2f, halo)
    planet.alpha = (205 + 50 * depth).toInt()
    c.drawCircle(0f, 0f, planetR, planet)
    c.restore()
  }

  private fun drawPlate(c: Canvas) {
    val r = plateRect.width() * 0.28f
    c.drawRoundRect(plateRect, r, r, plate)
    c.drawRoundRect(plateRect, r, r, sheen)
    c.drawRoundRect(plateRect, r, r, plateLine)
    val art = icon ?: glyph ?: return
    val inset = plateRect.width() * if (icon != null) 0.17f else 0.27f
    art.setBounds(
      (plateRect.left + inset).toInt(), (plateRect.top + inset).toInt(),
      (plateRect.right - inset).toInt(), (plateRect.bottom - inset).toInt(),
    )
    art.draw(c)
  }

  private fun drawBadge(c: Canvas) {
    val r = s * 0.072f
    val x = plateRect.left + plateRect.width() * 0.10f
    val y = plateRect.bottom - plateRect.height() * 0.10f
    c.drawCircle(x, y, r + 3.5f * d, badgeRing)
    c.save()
    c.translate(x, y)
    c.drawCircle(0f, 0f, r, badge)
    c.restore()
    lock?.let {
      val g = r * 0.58f
      it.setBounds((x - g).toInt(), (y - g).toInt(), (x + g).toInt(), (y + g).toInt())
      it.draw(c)
    }
  }

  private companion object {
    const val TILT = -28f // the logo's
  }
}

/** Madar's mark beside its name: the same orbit, small and still. */
class BrandMark(context: Context) : View(context) {
  private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0xE6FFFFFF.toInt() }
  private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE0414F.toInt() }
  private val oval = RectF()

  override fun onDraw(c: Canvas) {
    val s = min(width, height).toFloat()
    val cx = width / 2f
    val cy = height / 2f
    ring.strokeWidth = s * 0.13f
    oval.set(cx - s * 0.42f, cy - s * 0.22f, cx + s * 0.42f, cy + s * 0.22f)
    c.save()
    c.rotate(-32f, cx, cy)
    c.drawOval(oval, ring)
    val a = -0.32 * Math.PI // top right, as in the logo
    c.drawCircle(cx + oval.width() / 2 * cos(a).toFloat(), cy + oval.height() / 2 * sin(a).toFloat(), s * 0.17f, dot)
    c.restore()
  }
}
