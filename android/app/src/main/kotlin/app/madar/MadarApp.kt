package app.madar

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import app.madar.lock.LockWatch
import app.madar.update.UpdateNotifier
import app.madar.update.UpdateWorker
import app.madar.widget.Widgets
import kotlin.concurrent.thread

class MadarApp : Application() {
  override fun onCreate() {
    super.onCreate()
    UpdateNotifier.createChannel(this)
    UpdateWorker.schedulePeriodic(this)
    LockWatch.schedule(this)
    widgetClock()
    // after a restart the home screen has nothing of the widgets until they are drawn again: this
    // process comes up at boot (the lock's service, WorkManager), so draw them here
    thread { runCatching { Widgets.renderAll(this) } }
  }

  /**
   * While this process is up (it is, as long as «قفل» runs), the widgets' «بعدی» and «قفل» count down
   * by the minute; when it isn't, WidgetSync redraws them now and then.
   */
  private fun widgetClock() {
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_TIME_TICK)
      addAction(Intent.ACTION_TIME_CHANGED)
      addAction(Intent.ACTION_TIMEZONE_CHANGED)
    }
    ContextCompat.registerReceiver(this, object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val r = goAsync()
        thread { runCatching { Widgets.minute(context) }; r.finish() }
      }
    }, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
  }
}
