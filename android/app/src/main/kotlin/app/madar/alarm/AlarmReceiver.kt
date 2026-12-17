package app.madar.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** A reminder's moment, the «تأیید» of its notification, and what makes the phone forget its alarms. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      FIRE -> Alarms.fire(context)
      CONFIRM -> Alarms.confirm(context)
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED,
      -> Alarms.wake(context)
    }
  }

  companion object {
    const val FIRE = "app.madar.alarm.FIRE"
    const val CONFIRM = "app.madar.alarm.CONFIRM"
  }
}
