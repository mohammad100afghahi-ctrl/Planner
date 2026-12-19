package app.madar.tv

import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.view.WindowManager
import androidx.core.content.edit
import java.util.Calendar

/**
 * «خاموشی شب»: the night hours the user chose in settings (tv_settings, sent by the page with
 * «sync», ui-tv.js tvSyncNative). Inside them مدار stops holding the screen on ([Watch]), so the TV
 * goes to sleep as it would with any other app (its own display timeout after the last key); a key
 * on the remote meanwhile keeps it on as usual. At their end [WakeReceiver] turns the screen back on
 * and brings مدار to the front. There are no hours until the user sets them: never off by default.
 * Minutes of the day in the TV's own time, -1 = off.
 */
object Night {
  private const val TAG = "MadarTv"
  private const val FROM = "from"
  private const val TO = "to"

  private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("night", Context.MODE_PRIVATE)

  fun save(context: Context, from: Int, to: Int) {
    val ok = from in 0 until DAY && to in 0 until DAY && from != to
    val f = if (ok) from else -1
    val t = if (ok) to else -1
    val p = prefs(context)
    if (p.getInt(FROM, -1) == f && p.getInt(TO, -1) == t) return
    p.edit { putInt(FROM, f); putInt(TO, t) }
    schedule(context)
  }

  fun asleep(context: Context, now: Calendar = Calendar.getInstance()): Boolean {
    val p = prefs(context)
    val from = p.getInt(FROM, -1)
    val to = p.getInt(TO, -1)
    if (from < 0 || to < 0) return false
    val m = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
    return if (from < to) m in from until to else m >= from || m < to
  }

  /** The alarm at the night's end (or none): set again after each one and when the hours change. */
  fun schedule(context: Context) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    val wake = PendingIntent.getBroadcast(
      context, 0, Intent(context, WakeReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val to = prefs(context).getInt(TO, -1)
    if (to < 0) return alarms.cancel(wake)
    val at = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, to / 60); set(Calendar.MINUTE, to % 60); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= System.currentTimeMillis() + 1_000) add(Calendar.DAY_OF_MONTH, 1)
    }.timeInMillis
    // exact when the TV allows it (Android 12+ asks), else within a few minutes
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
    runCatching {
      if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake)
      else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake)
    }.onFailure { Log.w(TAG, "couldn't set the night's end", it) }
  }

  /** Holds the screen on for [activity] outside the night hours only; looks again every half minute. */
  class Watch(private val activity: Activity) {
    private val main = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
      override fun run() {
        if (asleep(activity)) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        main.postDelayed(this, EVERY_MS)
      }
    }
    fun start() { main.removeCallbacks(tick); main.post(tick) }
    fun stop() = main.removeCallbacks(tick)
  }

  /** The night is over: the screen on, مدار in front, and the next night's end. */
  class WakeReceiver : BroadcastReceiver() {
    @Suppress("DEPRECATION") // the one wake lock that turns a sleeping screen on
    override fun onReceive(context: Context, intent: Intent) {
      schedule(context)
      if (asleep(context)) return // the hours changed meanwhile
      runCatching {
        context.getSystemService(PowerManager::class.java)
          .newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP or PowerManager.ON_AFTER_RELEASE, "madar:night-end")
          .acquire(10_000)
      }.onFailure { Log.w(TAG, "couldn't wake the screen", it) }
      StayService.start(context)
      if (Settings.canDrawOverlays(context)) runCatching { TvActivity.open(context, wake = true) }
        .onFailure { Log.w(TAG, "couldn't come to the front", it) }
    }
  }

  private const val DAY = 24 * 60
  private const val EVERY_MS = 30_000L
}
