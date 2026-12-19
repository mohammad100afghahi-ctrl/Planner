package app.madar.tv

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import app.madar.tv.lock.TvClock

/**
 * Keeps مدار on the TV: whenever the TV is turned on (screen on after standby,
 * or a cold boot via BootReceiver) it brings TvActivity to the front, and every
 * few hours it looks for a new version (TvUpdater). Every few seconds it shows the reminder card
 * that's due (Reminders, TvCard), and every hour it learns the time from the site's server for the
 * lock (TvClock).
 *
 * A foreground service, because ACTION_SCREEN_ON only reaches a receiver that is
 * registered by a running process. Android lets an app come to the front by
 * itself only with "display over other apps" (SYSTEM_ALERT_WINDOW); without it
 * the TV just shows its home screen as usual.
 */
class StayService : Service() {

  private val main = Handler(Looper.getMainLooper())

  private val screenOn = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      // after the launcher has put itself on top, so مدار lands above it
      main.removeCallbacks(bringBack)
      main.postDelayed(bringBack, WAKE_DELAY_MS)
    }
  }

  private val bringBack = Runnable {
    if (TvActivity.onScreen) return@Runnable
    if (!Settings.canDrawOverlays(this)) {
      Log.i(TAG, "screen on, but no 'display over other apps': leaving the TV's home screen")
      return@Runnable
    }
    runCatching { TvActivity.open(this) }.onFailure { Log.w(TAG, "couldn't come to the front", it) }
  }

  private val reminderTick = object : Runnable {
    override fun run() {
      if (!TvCard.showing) Reminders.takeDue(this@StayService)?.let { r ->
        TvCard.show(this@StayService, getString(R.string.card_reminder), r.title, r.sub, Reminders.glyph(r.icon))
      }
      main.postDelayed(this, REMINDER_EVERY_MS)
    }
  }

  private val clockCheck = object : Runnable {
    override fun run() {
      Thread { TvClock.learn(applicationContext) }.start()
      main.postDelayed(this, CLOCK_EVERY_MS)
    }
  }

  private val updateCheck = object : Runnable {
    override fun run() {
      Thread { runCatching { TvUpdater(applicationContext).check() }.onFailure { Log.w(TAG, "update check failed", it) } }.start()
      main.postDelayed(this, UPDATE_EVERY_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.stay_channel), NotificationManager.IMPORTANCE_MIN))
    val note = Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_notification)
      .setContentTitle(getString(R.string.app_name))
      .setContentText(getString(R.string.stay_text))
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTE_ID, note)
    }
    registerReceiver(screenOn, IntentFilter(Intent.ACTION_SCREEN_ON))
    main.postDelayed(updateCheck, FIRST_UPDATE_MS)
    main.post(reminderTick)
    main.postDelayed(clockCheck, 5_000)
    Night.schedule(this) // after a boot or an update the night's end has no alarm yet
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.getBooleanExtra(EXTRA_OPEN, false) == true) {
      main.removeCallbacks(bringBack)
      main.postDelayed(bringBack, WAKE_DELAY_MS)
    }
    return START_STICKY
  }

  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    runCatching { unregisterReceiver(screenOn) }
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    private const val TAG = "MadarTv"
    private const val CHANNEL = "stay"
    private const val NOTE_ID = 1
    private const val EXTRA_OPEN = "open"
    private const val WAKE_DELAY_MS = 2_000L
    private const val FIRST_UPDATE_MS = 60_000L
    private const val UPDATE_EVERY_MS = 6 * 60 * 60 * 1000L
    private const val REMINDER_EVERY_MS = 10_000L
    private const val CLOCK_EVERY_MS = 60 * 60 * 1000L

    /** open = also bring مدار to the front (the TV was just switched on, or مدار was just updated). */
    fun start(context: Context, open: Boolean = false) {
      val intent = Intent(context, StayService::class.java).putExtra(EXTRA_OPEN, open)
      runCatching { context.startForegroundService(intent) }.onFailure { Log.w(TAG, "couldn't start", it) }
    }
  }
}
