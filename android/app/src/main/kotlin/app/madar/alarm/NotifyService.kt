package app.madar.alarm

import android.app.Notification
import android.util.Log
import com.google.androidbrowserhelper.trusted.DelegationService

/**
 * The site's push notifications come through here to be shown as this app's. A task reminder's push
 * isn't shown: it rings (Alarms). Everything else, and a reminder that can't ring, goes on as it was.
 */
class NotifyService : DelegationService() {
  override fun onNotifyNotificationWithChannel(platformTag: String, platformId: Int, notification: Notification, channelName: String): Boolean {
    val rings = runCatching {
      val title = AlarmRules.plain(notification.extras?.getCharSequence(Notification.EXTRA_TITLE))
      if (!platformTag.contains(TAG_PREFIX) && title != TITLE) false
      else {
        // the service worker stamps it with the reminder's own time; without that, it's about now
        val at = notification.`when`.takeIf { it > 0 } ?: System.currentTimeMillis()
        Alarms.push(this, AlarmRules.plain(notification.extras?.getCharSequence(Notification.EXTRA_TEXT)), at)
      }
    }.onFailure { Log.w("MadarAlarm", "push", it) }.getOrDefault(false)
    if (rings) return true
    return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName)
  }

  private companion object {
    // as send-push names a task reminder (taskReminderRun)
    const val TAG_PREFIX = "medar-task-"
    const val TITLE = "یادآوری کار"
  }
}
