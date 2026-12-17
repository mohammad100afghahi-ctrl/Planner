package app.madar.alarm

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.ColorStateList
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import app.madar.R
import app.madar.lock.Fa
import app.madar.lock.Ui

/**
 * What a ringing reminder looks like, over the lock screen too: the hour, what to remember and one
 * button. «تأیید» stops it; going away from this screen doesn't.
 */
class RingActivity : Activity() {
  private val quiet = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = finishAndRemoveTask()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    ContextCompat.registerReceiver(this, quiet, IntentFilter(Alarms.ACTION_QUIET), ContextCompat.RECEIVER_NOT_EXPORTED)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }

  override fun onResume() {
    super.onResume()
    val ringing = Alarms.ringing(this)
    if (ringing.isEmpty()) finishAndRemoveTask() else draw(ringing)
  }

  override fun onDestroy() {
    unregisterReceiver(quiet)
    super.onDestroy()
  }

  private fun draw(ringing: List<Reminder>) {
    val ui = Ui(this)
    val page = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(Ui.PAGE)
      layoutDirection = View.LAYOUT_DIRECTION_RTL
    }
    ViewCompat.setOnApplyWindowInsetsListener(page) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      v.setPadding(bars.left + ui.dp(28), bars.top + ui.dp(24), bars.right + ui.dp(28), bars.bottom + ui.dp(28))
      insets
    }

    val bell = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(0x388E101C)
        setStroke(ui.dp(1), 0x668E101C)
      }
      addView(
        ImageView(this@RingActivity).apply {
          setImageResource(R.drawable.wi_bell)
          imageTintList = ColorStateList.valueOf(Ui.CRIMSON_TEXT)
        },
        FrameLayout.LayoutParams(ui.dp(52), ui.dp(52), Gravity.CENTER),
      )
    }
    ObjectAnimator.ofPropertyValuesHolder(
      bell, PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.1f), PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.1f),
    ).apply {
      duration = 900
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      start()
    }

    val middle = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      addView(bell, LinearLayout.LayoutParams(ui.dp(112), ui.dp(112)))
      addView(ui.text(Fa.time(this@RingActivity, ringing.first().at), 76f, Ui.WHITE, center = true, weight = 800), ui.margins(top = 28))
      addView(ui.text(getString(R.string.alarm_label), 15f, Ui.MUTED, center = true, weight = 600), ui.margins(top = 4))
      ringing.forEachIndexed { i, r ->
        addView(ui.text(r.title, 26f, Ui.WHITE, bold = true, center = true), ui.margins(top = if (i == 0) 28 else 16))
      }
    }
    val scroll = ScrollView(this).apply {
      isFillViewport = true
      isVerticalScrollBarEnabled = false
      addView(middle, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
    page.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    page.addView(
      ui.button(getString(R.string.alarm_confirm), primary = true) {
        Alarms.confirm(this)
        finishAndRemoveTask()
      }.apply {
        textSize = 21f
        minHeight = ui.dp(72)
      },
      ui.margins(top = 16),
    )
    setContentView(page)
  }

  companion object {
    fun intent(c: Context): Intent = Intent(c, RingActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  }
}
